import { describe, expect, it } from 'vitest'
import { findHint } from './hints'
import { generatePuzzle } from './generator'
import { createRng } from './rng'
import { solve } from './solver'

describe('findHint', () => {
  it('only suggests sound steps from arbitrary (correct) player states', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { puzzle } = generatePuzzle({ size: 8, seed, difficulty: seed % 2 ? 'medium' : 'hard' })
      const n = puzzle.size
      const answer = puzzle.solution.map((c, r) => r * n + c)
      const rng = createRng(seed)
      const crowns = answer.filter(() => rng.next() < 0.3)
      const crosses = [...Array(n * n).keys()].filter((c) => !answer.includes(c) && rng.next() < 0.25)
      const hint = findHint(puzzle, crowns, crosses)
      expect(hint.kind).not.toBe('mistake')
      if (hint.kind === 'deduction') {
        for (const c of hint.eliminate) expect(answer).not.toContain(c)
        if (hint.place !== undefined) expect(answer).toContain(hint.place)
        expect(hint.eliminate.some((c) => !crosses.includes(c)) || hint.place !== undefined).toBe(true)
      }
      expect(hint.message.length).toBeGreaterThan(20)
    }
  })

  it('picks the most visible neighborhood step, not the first one found', () => {
    // A 7×7 board mid-solve where a crown at r5c7 would wipe column 6 only via
    // its own region, while a crown at r6c5 simply touches all of column 4.
    const n = 7
    const regions = '0001111500013150203315040433544443354646636666633'.split('').map(Number)
    const base = generatePuzzle({ size: n, seed: 1, difficulty: 'easy' }).puzzle
    const puzzle = { ...base, regions, solution: solve({ size: n, regions }, { limit: 1 }).solutions[0] }
    const crosses = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 17, 18, 19, 20, 22, 23, 24, 30, 37, 42, 44]
    const hint = findHint(puzzle, [1, 16], crosses)
    expect(hint.kind === 'deduction' && hint.deduction.reach).toBe('touch')
    expect(hint.kind === 'deduction' && hint.probe).toBe(5 * n + 4)
  })

  it('flags a cross on a crown cell by row, without pointing at the cell', () => {
    const { puzzle } = generatePuzzle({ size: 7, seed: 9, difficulty: 'easy' })
    const n = puzzle.size
    const hidden = 3 * n + puzzle.solution[3]
    const hint = findHint(puzzle, [], [hidden])
    expect(hint.kind).toBe('mistake')
    expect(hint.focus).toHaveLength(n)
    expect(hint.message).toMatch(/row 4/)
  })
})
