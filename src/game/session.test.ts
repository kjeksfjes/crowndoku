import { describe, expect, it } from 'vitest'
import { GameSession, CROSS, CROWN, EMPTY, MISS } from './session'
import { generatePuzzle } from '../engine/generator'
import { attackedCells } from '../engine/rules'

const { puzzle } = generatePuzzle({ size: 6, seed: 11, difficulty: 'easy' })
const n = puzzle.size
const answer = puzzle.solution.map((c, r) => r * n + c)
const wrong = [...Array(n * n).keys()].find((c) => !answer.includes(c))!
const make = (autoEliminate = false) => new GameSession(puzzle, { autoEliminate })

describe('GameSession', () => {
  it('tap toggles a manual cross, each tap undoable', () => {
    const s = make()
    expect(s.tap(wrong)).toBe('crossed')
    expect(s.tap(wrong)).toBe('cleared')
    expect(s.state.marks[wrong]).toBe(EMPTY)
    s.undo()
    expect(s.state.marks[wrong]).toBe(CROSS)
  })

  it('double tap rolls back the provisional cross and places a crown', () => {
    const s = make()
    s.tap(answer[0])
    expect(s.doubleTap(answer[0])).toBe('placed')
    expect(s.state.marks[answer[0]]).toBe(CROWN)
    expect(s.state.history).toHaveLength(1)
    s.undo()
    expect(s.state.marks.every((m) => m === EMPTY)).toBe(true)
  })

  it('a wrong double tap on a crossed cell leaves a miss and no history for that cell', () => {
    const s = make()
    s.tap(wrong) // cross
    s.tap(wrong) // first tap of the double: clears it
    expect(s.doubleTap(wrong)).toBe('miss')
    expect(s.state.marks[wrong]).toBe(MISS)
    expect(s.state.mistakes).toBe(1)
    expect(s.state.history).toEqual([])
  })

  it('an ignored first tap never rolls back an older transaction', () => {
    const s = make()
    s.tap(answer[0])
    s.tap(answer[0]) // cleared – this tap transaction is now on top
    s.toggleCrown(answer[0])
    expect(s.tap(answer[0])).toBe('ignored') // tapping a crown does nothing
    expect(s.doubleTap(answer[0])).toBe('removed')
    expect(s.state.history.map((t) => t.kind)).toEqual(['tap', 'tap', 'crown', 'uncrown'])
  })

  it('a crown attempt on an auto-crossed cell is blocked, not a mistake', () => {
    const s = make(true)
    s.toggleCrown(answer[0])
    const ruledOut = attackedCells(puzzle, answer[0])[0]
    expect(s.toggleCrown(ruledOut)).toBe('blocked')
    expect(s.state.mistakes).toBe(0)
    expect(s.state.marks[ruledOut]).toBe(EMPTY)
  })

  it('a wrong crown becomes a permanent miss and counts a mistake', () => {
    const s = make()
    expect(s.toggleCrown(wrong)).toBe('miss')
    expect(s.state.marks[wrong]).toBe(MISS)
    expect(s.state.mistakes).toBe(1)
  })

  it('nothing removes a miss: tap, crown, drag, undo or restart', () => {
    const s = make()
    s.tap(answer[0])
    s.toggleCrown(wrong)
    expect(s.tap(wrong)).toBe('locked')
    expect(s.toggleCrown(wrong)).toBe('locked')
    s.tap(answer[0]) // clear the cross so a drag from here erases nothing but paints
    s.beginDrag(wrong)
    s.dragOver(wrong)
    s.endDrag()
    while (s.undo());
    s.reset()
    expect(s.state.marks[wrong]).toBe(MISS)
    expect(s.state.mistakes).toBe(1)
  })

  it('undo skips over a miss to earlier actions', () => {
    const s = make()
    s.tap(wrong) // a cross on the cell that will be missed
    s.tap(answer[1])
    s.toggleCrown(wrong)
    expect(s.undo()?.cell).toBe(answer[1])
    expect(s.undo()).toBeNull() // the earlier cross on the miss cell was forgotten
    expect(s.state.marks[wrong]).toBe(MISS)
  })

  it('counts misses as ruled-out cells for hints', () => {
    const s = make()
    s.toggleCrown(wrong)
    expect(s.crossCells()).toContain(wrong)
  })

  it('a drag folds the starting tap in and undoes as one step', () => {
    const s = make()
    const row = [0, 1, 2, 3]
    s.tap(row[0])
    s.beginDrag(row[0])
    for (const c of row.slice(1)) s.dragOver(c)
    s.dragOver(row[1]) // revisiting changes nothing
    s.endDrag()
    expect(row.every((c) => s.state.marks[c] === CROSS)).toBe(true)
    expect(s.state.history).toHaveLength(1)
    s.undo()
    expect(s.state.marks.every((m) => m === EMPTY)).toBe(true)
  })

  it('a drag that starts on a cross erases crosses', () => {
    const s = make()
    for (const c of [0, 1, 2]) s.tap(c)
    s.tap(0) // pointer-down on an existing cross clears it…
    s.beginDrag(0) // …and the drag continues erasing
    s.dragOver(1)
    s.dragOver(2)
    s.endDrag()
    expect([0, 1, 2].map((c) => s.state.marks[c])).toEqual([EMPTY, EMPTY, EMPTY])
  })

  it('drags never cover crowns or auto crosses', () => {
    const s = make(true)
    s.toggleCrown(answer[0])
    const auto = attackedCells(puzzle, answer[0])
    s.beginDrag(answer[0])
    for (const c of [...auto, answer[0]]) s.dragOver(c)
    s.endDrag()
    expect(s.state.marks[answer[0]]).toBe(CROWN)
    expect(auto.every((c) => s.state.marks[c] === EMPTY)).toBe(true)
    expect(s.state.history).toHaveLength(1)
  })

  it('auto crosses are derived from crowns and vanish on undo or when disabled', () => {
    const s = make(true)
    s.toggleCrown(answer[0])
    const mask = s.autoCrossMask()
    for (const c of attackedCells(puzzle, answer[0])) expect(mask[c]).toBe(1)
    s.undo()
    expect(s.autoCrossMask().every((v) => v === 0)).toBe(true)
    s.toggleCrown(answer[0])
    s.autoEliminate = false
    expect(s.autoCrossMask().every((v) => v === 0)).toBe(true)
  })

  it('completes only when every crown is placed, then locks', () => {
    const s = make()
    answer.slice(0, -1).forEach((c) => s.toggleCrown(c))
    expect(s.state.complete).toBe(false)
    s.toggleCrown(answer[answer.length - 1])
    expect(s.state.complete).toBe(true)
    expect(s.tap(wrong)).toBe('ignored')
    expect(s.undo()).toBeNull()
  })

  it('applies a hint as one undoable step', () => {
    const s = make()
    s.applyHint({ kind: 'reveal', place: answer[2], focus: [], message: '' })
    expect(s.state.marks[answer[2]]).toBe(CROWN)
    s.undo()
    expect(s.state.marks[answer[2]]).toBe(EMPTY)
  })
})
