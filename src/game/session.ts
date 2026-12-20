import type { Puzzle } from '../engine/types'
import { attackedCells } from '../engine/rules'
import type { Hint } from '../engine/hints'

/**
 * Framework-free game state for one puzzle: marks, transactions and undo.
 *
 * Only player intent is stored: manual crosses and crowns. Automatic crosses
 * are derived from the crowns whenever auto-elimination is on, so toggling
 * the setting can never leave stale auto crosses behind.
 *
 * Every crown attempt is settled on the spot. A correct crown and a wrong
 * one (a miss) both stay for good: they live outside the undo history, and
 * nothing – tap, drag, hint, undo or restart – changes them again. With
 * auto-elimination on, the cells a crown rules out are settled too: they
 * show as auto crosses even over a manual cross, and no longer change.
 */

export const EMPTY = 0
export const CROSS = 1
export const CROWN = 2
export const MISS = 3
export type Mark = typeof EMPTY | typeof CROSS | typeof CROWN | typeof MISS
/** Marks that undoable transactions move between (crowns and misses never appear in history). */
export type HistoryMark = typeof EMPTY | typeof CROSS

export interface Change {
  cell: number
  from: HistoryMark
  to: HistoryMark
}

export type TxKind = 'tap' | 'drag' | 'hint'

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

/** 'locked': the cell holds a miss (tap) or a crown or miss (crown attempt), which stay for good. */
export type TapResult = 'crossed' | 'cleared' | 'locked' | 'ignored'
export type CrownResult = 'placed' | 'miss' | 'blocked' | 'locked' | 'ignored'
export type DragMode = 'cross' | 'erase'

/** Oldest transactions are dropped beyond this, to bound memory and storage. */
export const HISTORY_LIMIT = 400

export class GameSession {
  readonly state: SessionState
  autoEliminate: boolean
  /** `straight`: the drag keeps to the start cell's row or column (see lockDrag); `at`: the cell it is on. */
  private drag: { mode: DragMode; tx: Transaction; visited: Set<number>; straight: boolean; at: number } | null = null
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

  /** Cells the player has ruled out: their crosses and their misses. */
  crossCells(): number[] {
    const out: number[] = []
    this.state.marks.forEach((m, cell) => (m === CROSS || m === MISS) && out.push(cell))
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

  /** Automatic crosses currently shown: attacked cells, over any manual cross (not over crowns or misses). */
  autoCrossMask(): Uint8Array {
    if (!this.autoEliminate) return new Uint8Array(this.size * this.size)
    const mask = this.attackedMask()
    this.state.marks.forEach((m, cell) => (m === CROWN || m === MISS) && (mask[cell] = 0))
    return mask
  }

  private isAutoCrossed(cell: number): boolean {
    const mark = this.state.marks[cell]
    return this.autoEliminate && (mark === EMPTY || mark === CROSS) && this.attackedMask()[cell] === 1
  }

  private set(tx: Transaction, cell: number, to: HistoryMark) {
    const from = this.state.marks[cell]
    if (from === to || from === MISS || from === CROWN) return
    tx.changes.push({ cell, from, to })
    this.state.marks[cell] = to
  }

  /**
   * Places a correct crown for good. It bypasses the history; earlier history
   * entries for the crown's cell, and with auto-elimination for the cells it
   * rules out, are dropped, so undo never changes a settled cell.
   */
  private placeCrown(cell: number) {
    this.state.marks[cell] = CROWN
    this.forgetCell(cell)
    if (this.autoEliminate) for (const c of attackedCells(this.puzzle, cell)) this.forgetCell(c)
    this.state.complete = this.crownCount() === this.size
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

  /** Single tap: toggle a manual cross. Crowns, misses and auto crosses are left alone. */
  tap(cell: number): TapResult {
    this.provisional = null
    if (this.locked || this.drag) return 'ignored'
    const mark = this.state.marks[cell]
    if (mark === MISS) return 'locked'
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

  /** Crown attempt without gesture bookkeeping (keyboard, programmatic). */
  toggleCrown(cell: number): CrownResult {
    this.provisional = null
    if (this.locked || this.drag) return 'ignored'
    const mark = this.state.marks[cell]
    if (mark === MISS || mark === CROWN) return 'locked'
    // Already shown as ruled out by a crown: not a fresh guess, so no mistake.
    if (this.isAutoCrossed(cell)) return 'blocked'
    if (this.isSolutionCell(cell)) {
      this.placeCrown(cell)
      return 'placed'
    }
    // Wrong guess: a permanent miss. Like a crown, it bypasses the history,
    // and earlier history entries for this cell are dropped.
    this.state.mistakes++
    this.state.marks[cell] = MISS
    this.forgetCell(cell)
    return 'miss'
  }

  private forgetCell(cell: number) {
    const history = this.state.history
    for (let i = history.length - 1; i >= 0; i--) {
      history[i].changes = history[i].changes.filter((c) => c.cell !== cell)
      if (!history[i].changes.length) history.splice(i, 1)
    }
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
    this.drag = { mode, tx, visited: new Set([cell]), straight: false, at: cell }
  }

  /**
   * The drag keeps to the start cell's row or column from now on, so it acts
   * like a band from the start to the pointer: pulling back undoes what it did
   * to the cells it leaves (see dragOver).
   */
  lockDrag() {
    if (this.drag) this.drag.straight = true
  }

  /**
   * Applies the drag to a cell: 'marked' if the cell changed. On a straight
   * drag, the marks it made beyond the cell, seen from the start, are undone
   * first: 'unmarked'. The start cell and marks from before the drag stay.
   */
  dragOver(cell: number): 'marked' | 'unmarked' | null {
    const drag = this.drag
    if (!drag) return null
    drag.at = cell
    const pulledBack = drag.straight && this.pullBack(drag, cell)
    if (drag.visited.has(cell)) return pulledBack ? 'unmarked' : null
    drag.visited.add(cell)
    const mark = this.state.marks[cell]
    const before = drag.tx.changes.length
    if (drag.mode === 'cross' && mark === EMPTY && !this.isAutoCrossed(cell)) this.set(drag.tx, cell, CROSS)
    if (drag.mode === 'erase' && mark === CROSS && !this.isAutoCrossed(cell)) this.set(drag.tx, cell, EMPTY)
    return pulledBack ? 'unmarked' : drag.tx.changes.length > before ? 'marked' : null
  }

  /** Undoes the drag's changes outside the span from its start cell to `cell`. True if any were undone. */
  private pullBack(drag: NonNullable<GameSession['drag']>, cell: number): boolean {
    const n = this.size
    const [r0, c0, r1, c1] = [Math.floor(drag.tx.cell / n), drag.tx.cell % n, Math.floor(cell / n), cell % n]
    // On a row or column, the box the two cells span is the stretch between them.
    const within = (x: number) => {
      const [r, c] = [Math.floor(x / n), x % n]
      return r >= Math.min(r0, r1) && r <= Math.max(r0, r1) && c >= Math.min(c0, c1) && c <= Math.max(c0, c1)
    }
    const left = drag.tx.changes.filter((ch) => !within(ch.cell))
    for (const ch of left) this.state.marks[ch.cell] = ch.from
    drag.tx.changes = drag.tx.changes.filter((ch) => within(ch.cell))
    for (const v of [...drag.visited]) if (!within(v)) drag.visited.delete(v)
    return left.length > 0
  }

  /**
   * A straight drag that ends back on its start cell (having pulled back
   * everything else) takes back the start cell's mark too, so nothing is left.
   * Call before endDrag. True if that changed the start cell.
   */
  withdrawDrag(): boolean {
    const drag = this.drag
    if (!drag?.straight || drag.at !== drag.tx.cell || !drag.tx.changes.length) return false
    this.revert(drag.tx)
    drag.tx.changes = []
    return true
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

  /** Applies a hint: its crosses as one undoable step, and its crown (if any) for good. */
  applyHint(hint: Hint): boolean {
    this.provisional = null
    if (this.locked || this.drag || hint.kind === 'mistake') return false
    const tx: Transaction = { kind: 'hint', cell: -1, changes: [] }
    if (hint.kind === 'deduction') for (const c of hint.eliminate) this.set(tx, c, CROSS)
    this.push(tx)
    const place = hint.place
    if (place !== undefined && this.state.marks[place] !== CROWN) {
      this.placeCrown(place)
      return true
    }
    return tx.changes.length > 0
  }

  recordHintUsed() {
    this.state.hintsUsed++
  }

  /** Clears crosses and undo history. Crowns, misses and the mistake and hint counts stay. */
  reset() {
    this.drag = null
    this.provisional = null
    this.state.marks.forEach((m, cell) => m === CROSS && (this.state.marks[cell] = EMPTY))
    this.state.history.splice(0)
  }
}
