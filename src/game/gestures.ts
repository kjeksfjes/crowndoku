/**
 * Board gesture recognizer: tap, double tap and drag from raw pointer input.
 *
 * - A tap fires on pointer-down, so a cross appears with no delay. With
 *   `actOnRelease`, taps and double taps fire on pointer-up instead (iOS
 *   convention, and needed to line up with iPhone switch haptics); a press
 *   that turns into a drag fires its tap as the drag starts.
 * - A second down on the same cell within `doubleTapMs` fires `doubleTap`;
 *   the consumer rolls back the provisional cross from the first tap.
 * - Moving into another cell (past a small slop distance) turns the gesture
 *   into a drag. Fast moves are sampled along the segment so no cell is skipped.
 * - A drag whose second cell shares the start cell's row or column keeps to
 *   that line: the pointer is projected onto it, so a finger drifting off
 *   the line (or off the board) still marks the line's cells.
 * - Only one pointer is tracked at a time; extra fingers are ignored.
 * - `press` and `release` bracket every gesture: before its first action, and
 *   after its last one on lift (or cancel).
 *
 * It knows nothing about the DOM: positions are board-local pixels and
 * `cellAt` maps them to a cell index (or null outside the grid).
 */

export interface GestureHandlers {
  tap(cell: number): void
  doubleTap(cell: number): void
  /** The pointer left the start cell: the tap on `cell` becomes a drag. */
  dragStart(cell: number): void
  dragEnter(cell: number): void
  dragEnd(): void
  /**
   * The drag keeps to the start cell's row or column from here on, heading
   * from `from` toward `to` (the second cell). Not fired for a free drag.
   */
  lock?(line: 'row' | 'column', from: number, to: number): void
  /** A gesture begins, before its tap or double tap fires. */
  press?(): void
  /** The gesture is over: the pointer lifted, after any action it fired. */
  release?(): void
}

export interface GestureOptions {
  /** Max time between the two pointer-downs of a double tap. */
  doubleTapMs: number
  /** Movement (px) below which a press never becomes a drag. */
  dragSlopPx: number
  /** A second tap this close (px) to the first counts as the same cell. */
  doubleTapRadiusPx: number
  /** Fire taps and double taps on release instead of press. */
  actOnRelease: boolean
}

export const DEFAULT_GESTURE_OPTIONS: GestureOptions = {
  doubleTapMs: 320,
  dragSlopPx: 8,
  doubleTapRadiusPx: 8,
  actOnRelease: false,
}

export interface PointerSample {
  pointerId: number
  x: number
  y: number
  time: number
}

interface Active {
  pointerId: number
  startCell: number
  lastCell: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  dragging: boolean
  /** Second press of a double tap: it may not start a drag. */
  secondTap: boolean
  /** With actOnRelease: the press's tap/double tap, not yet fired. */
  pending: 'tap' | 'double' | null
  /** The line a drag keeps to, set as it enters its second cell ('free' when that was diagonal). */
  lock: 'row' | 'column' | 'free' | null
}

export class GestureRecognizer {
  private active: Active | null = null
  private lastTap: { cell: number; x: number; y: number; time: number } | null = null
  readonly options: GestureOptions

  constructor(
    private handlers: GestureHandlers,
    private cellAt: (x: number, y: number) => number | null,
    options: Partial<GestureOptions> = {},
  ) {
    this.options = { ...DEFAULT_GESTURE_OPTIONS, ...options }
  }

  get isActive() {
    return this.active !== null
  }

  down(p: PointerSample): boolean {
    if (this.active) return false
    const hit = this.cellAt(p.x, p.y)
    if (hit === null) return false
    const last = this.lastTap
    const isDouble =
      last !== null &&
      p.time - last.time <= this.options.doubleTapMs &&
      (hit === last.cell || Math.hypot(p.x - last.x, p.y - last.y) <= this.options.doubleTapRadiusPx)
    const cell = isDouble ? last!.cell : hit
    this.active = {
      pointerId: p.pointerId,
      startCell: cell,
      lastCell: cell,
      startX: p.x,
      startY: p.y,
      lastX: p.x,
      lastY: p.y,
      dragging: false,
      secondTap: isDouble,
      pending: null,
      lock: null,
    }
    // Double-tap timing always runs press to press, whenever the action fires.
    this.lastTap = isDouble ? null : { cell, x: p.x, y: p.y, time: p.time }
    this.handlers.press?.()
    if (this.options.actOnRelease) this.active.pending = isDouble ? 'double' : 'tap'
    else this.fire(isDouble ? 'double' : 'tap', cell)
    return true
  }

  private fire(kind: 'tap' | 'double', cell: number) {
    if (kind === 'double') this.handlers.doubleTap(cell)
    else this.handlers.tap(cell)
  }

  move(p: PointerSample) {
    const a = this.active
    if (!a || a.pointerId !== p.pointerId || a.secondTap) return
    if (!a.dragging && Math.hypot(p.x - a.startX, p.y - a.startY) < this.options.dragSlopPx) return
    // Sample the segment so quick swipes still visit every cell they cross.
    const dist = Math.hypot(p.x - a.lastX, p.y - a.lastY)
    const steps = Math.max(1, Math.ceil(dist / 4))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const x = a.lastX + (p.x - a.lastX) * t
      const y = a.lastY + (p.y - a.lastY) * t
      // On a locked line, only the position along it counts. The press point
      // lies in the start cell, so its x or y stays within that line.
      const cell = a.lock === 'row' ? this.cellAt(x, a.startY) : a.lock === 'column' ? this.cellAt(a.startX, y) : this.cellAt(x, y)
      if (cell === null || cell === a.lastCell) continue
      if (!a.dragging) {
        a.dragging = true
        this.lastTap = null
        // A deferred tap still marks the start cell, now that it's a drag.
        if (a.pending) this.fire(a.pending, a.startCell)
        a.pending = null
        this.handlers.dragStart(a.startCell)
        // The second cell decides the line: it is in the start cell's row if
        // the point moved back to the start's height lands on it, and so on.
        a.lock = this.cellAt(x, a.startY) === cell ? 'row' : this.cellAt(a.startX, y) === cell ? 'column' : 'free'
        if (a.lock !== 'free') this.handlers.lock?.(a.lock, a.startCell, cell)
      }
      a.lastCell = cell
      this.handlers.dragEnter(cell)
    }
    a.lastX = p.x
    a.lastY = p.y
  }

  up(p: Pick<PointerSample, 'pointerId'>) {
    const a = this.active
    if (!a || a.pointerId !== p.pointerId) return
    this.active = null
    if (a.pending) this.fire(a.pending, a.startCell)
    if (a.dragging) this.handlers.dragEnd()
    this.handlers.release?.()
  }

  /**
   * Interrupted gesture: keep what was drawn, forget any pending double tap,
   * and drop a tap that hadn't fired yet.
   */
  cancel(p: Pick<PointerSample, 'pointerId'>) {
    const a = this.active
    if (!a || a.pointerId !== p.pointerId) return
    this.lastTap = null
    a.pending = null
    this.up(p)
  }
}
