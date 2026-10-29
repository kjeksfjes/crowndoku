import type { Puzzle } from '../engine/types'
import { attackedCells } from '../engine/rules'
import type { Hint } from '../engine/hints'

/**
 * Framework-free game state for one puzzle: marks, transactions and undo.
 *
 * Only player intent is stored: manual crosses and crowns. Automatic crosses
 * are derived from the crowns whenever auto-elimination is on, so undoing a
 * crown or toggling the setting can never leave stale auto crosses behind.
 * Wrong crown attempts never stay on the board; they become a manual cross.
 */

export const EMPTY = 0
export const CROSS = 1
export const CROWN = 2
export type Mark = typeof EMPTY | typeof CROSS | typeof CROWN

export interface Change {
  cell: number
  from: Mark
  to: Mark
}

export type TxKind = 'tap' | 'drag' | 'crown' | 'uncrown' | 'miss' | 'hint'

export interface Transaction {
  kind: TxKind
  cell: number
  changes: Change[]
}

export interface SessionState {
  marks: Mark[]
  history: Transaction[]
  mistakes: number
  hintsUsed: number
  complete: boolean
}

export type TapResult = 'crossed' | 'cleared' | 'ignored'
export type CrownResult = 'placed' | 'removed' | 'miss' | 'blocked' | 'ignored'
export type DragMode = 'cross' | 'erase'

/** Oldest transactions are dropped beyond this, to bound memory and storage. */
export const HISTORY_LIMIT = 400

export class GameSession {
  readonly state: SessionState
  autoEliminate: boolean
  private drag: { mode: DragMode; tx: Transaction; visited: Set<number> } | null = null
  /** The last tap, while it may still turn into a double tap or a drag. */
  private provisional: Transaction | null = null

  constructor(
    readonly puzzle: Puzzle,
    options: { autoEliminate: boolean; state?: Partial<SessionState>; wrap?: <T extends object>(x: T) => T },
  ) {
    const n = puzzle.size * puzzle.size
    const wrap = options.wrap ?? (<T,>(x: T) => x)
    this.autoEliminate = options.autoEliminate
    this.state = wrap({
      marks: options.state?.marks ?? new Array<Mark>(n).fill(EMPTY),
      history: options.state?.history ?? [],
      mistakes: options.state?.mistakes ?? 0,
      hintsUsed: options.state?.hintsUsed ?? 0,
      complete: false,
    })
    this.state.complete = this.crownCount() === puzzle.size
  }

  get size() {
    return this.puzzle.size
  }

  get dragging() {
    return this.drag !== null
  }

  get dragMode(): DragMode | null {
    return this.drag?.mode ?? null
  }

  isSolutionCell(cell: number): boolean {
    return this.puzzle.solution[Math.floor(cell / this.size)] === cell % this.size
  }

  crownCells(): number[] {
    const out: number[] = []
    this.state.marks.forEach((m, cell) => m === CROWN && out.push(cell))
    return out
  }

  crossCells(): number[] {
    const out: number[] = []
    this.state.marks.forEach((m, cell) => m === CROSS && out.push(cell))
    return out
  }

  crownCount(): number {
    return this.state.marks.reduce<number>((n, m) => n + (m === CROWN ? 1 : 0), 0)
  }

  /** Cells ruled out by placed crowns (row, column, region, touching). */
  attackedMask(): Uint8Array {
    const mask = new Uint8Array(this.size * this.size)
    for (const crown of this.crownCells()) for (const c of attackedCells(this.puzzle, crown)) mask[c] = 1
    return mask
  }

  /** Automatic crosses currently shown: attacked cells without a manual mark. */
  autoCrossMask(): Uint8Array {
    if (!this.autoEliminate) return new Uint8Array(this.size * this.size)
    const mask = this.attackedMask()
    this.state.marks.forEach((m, cell) => m !== EMPTY && (mask[cell] = 0))
    return mask
  }

  private isAutoCrossed(cell: number): boolean {
    return this.autoEliminate && this.state.marks[cell] === EMPTY && this.attackedMask()[cell] === 1
  }

  private set(tx: Transaction, cell: number, to: Mark) {
    const from = this.state.marks[cell]
    if (from === to) return
    tx.changes.push({ cell, from, to })
    this.state.marks[cell] = to
  }

  private push(tx: Transaction) {
    if (!tx.changes.length) return
    this.state.history.push(tx)
    if (this.state.history.length > HISTORY_LIMIT) this.state.history.splice(0, this.state.history.length - HISTORY_LIMIT)
  }

  private revert(tx: Transaction) {
    for (let i = tx.changes.length - 1; i >= 0; i--) {
      const { cell, from } = tx.changes[i]
      this.state.marks[cell] = from
    }
  }

  private get locked() {
    return this.state.complete
  }

  /** Single tap: toggle a manual cross. Crowns and auto crosses are left alone. */
  tap(cell: number): TapResult {
    this.provisional = null
    if (this.locked || this.drag) return 'ignored'
    const mark = this.state.marks[cell]
    if (mark === CROWN || this.isAutoCrossed(cell)) return 'ignored'
    const tx: Transaction = { kind: 'tap', cell, changes: [] }
    this.set(tx, cell, mark === CROSS ? EMPTY : CROSS)
    this.push(tx)
    this.provisional = tx
    return mark === CROSS ? 'cleared' : 'crossed'
  }

  /**
   * Double tap: the first tap of the pair already toggled a cross, so that
   * transaction is rolled back (it was provisional) before the crown toggle.
   */
  doubleTap(cell: number): CrownResult {
    if (this.locked || this.drag) return 'ignored'
    const tap = this.takeProvisional(cell)
    if (tap) this.revert(tap)
    return this.toggleCrown(cell)
  }

  /** Crown toggle without gesture bookkeeping (keyboard, programmatic). */
  toggleCrown(cell: number): CrownResult {
    this.provisional = null
    if (this.locked || this.drag) return 'ignored'
    const mark = this.state.marks[cell]
    if (mark === CROWN) {
      const tx: Transaction = { kind: 'uncrown', cell, changes: [] }
      this.set(tx, cell, EMPTY)
      this.push(tx)
      return 'removed'
    }
    // Already shown as ruled out by a crown: not a fresh guess, so no mistake.
    if (this.isAutoCrossed(cell)) return 'blocked'
    if (this.isSolutionCell(cell)) {
      const tx: Transaction = { kind: 'crown', cell, changes: [] }
      this.set(tx, cell, CROWN)
      this.push(tx)
      this.state.complete = this.crownCount() === this.size
      return 'placed'
    }
    // Wrong guess: never shown as a crown. It settles into a manual cross.
    this.state.mistakes++
    const tx: Transaction = { kind: 'miss', cell, changes: [] }
    this.set(tx, cell, CROSS)
    this.push(tx)
    return 'miss'
  }

  /**
   * Starts a drag from `cell`. The pointer-down tap on the start cell is folded
   * into the drag so the whole gesture undoes as one step. Starting on a cross
   * erases crosses; starting anywhere else paints them.
   */
  beginDrag(cell: number) {
    if (this.locked || this.drag) return
    const tap = this.takeProvisional(cell)
    const tx: Transaction = { kind: 'drag', cell, changes: [] }
    let mode: DragMode = 'cross'
    if (tap) {
      tx.changes.push(...tap.changes)
      mode = tap.changes[0].from === CROSS ? 'erase' : 'cross'
    } else if (this.state.marks[cell] === CROSS) {
      mode = 'erase'
    }
    this.drag = { mode, tx, visited: new Set([cell]) }
  }

  /** Applies the drag to a cell. Returns true if the cell changed. */
  dragOver(cell: number): boolean {
    const drag = this.drag
    if (!drag || drag.visited.has(cell)) return false
    drag.visited.add(cell)
    const mark = this.state.marks[cell]
    const before = drag.tx.changes.length
    if (drag.mode === 'cross' && mark === EMPTY && !this.isAutoCrossed(cell)) this.set(drag.tx, cell, CROSS)
    if (drag.mode === 'erase' && mark === CROSS) this.set(drag.tx, cell, EMPTY)
    return drag.tx.changes.length > before
  }

  endDrag(): Transaction | null {
    const drag = this.drag
    if (!drag) return null
    this.drag = null
    this.push(drag.tx)
    return drag.tx.changes.length ? drag.tx : null
  }

  /** Pops the provisional tap on `cell` off the history, if it is still on top. */
  private takeProvisional(cell: number): Transaction | null {
    // Every other action clears `provisional`, so while it is set the tap is
    // still the newest transaction. (No identity check: history may be proxied.)
    const tap = this.provisional
    this.provisional = null
    if (!tap || tap.cell !== cell) return null
    this.state.history.pop()
    return tap
  }

  canUndo(): boolean {
    return !this.locked && !this.drag && this.state.history.length > 0
  }

  undo(): Transaction | null {
    this.provisional = null
    if (!this.canUndo()) return null
    const tx = this.state.history.pop()!
    this.revert(tx)
    return tx
  }

  /** Applies a hint's crosses and/or crown as one undoable step. */
  applyHint(hint: Hint): boolean {
    this.provisional = null
    if (this.locked || this.drag || hint.kind === 'mistake') return false
    const tx: Transaction = { kind: 'hint', cell: -1, changes: [] }
    if (hint.kind === 'deduction') for (const c of hint.eliminate) this.set(tx, c, CROSS)
    const place = hint.place
    if (place !== undefined) {
      tx.cell = place
      this.set(tx, place, CROWN)
    }
    this.push(tx)
    this.state.complete = this.crownCount() === this.size
    return tx.changes.length > 0
  }

  recordHintUsed() {
    this.state.hintsUsed++
  }

  reset() {
    this.drag = null
    this.provisional = null
    this.state.marks.fill(EMPTY)
    this.state.history.splice(0)
    this.state.mistakes = 0
    this.state.hintsUsed = 0
    this.state.complete = false
  }
}
