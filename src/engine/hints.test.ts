import { describe, expect, it } from 'vitest'
import { findHint } from './hints'
import { generatePuzzle } from './generator'
import { createRng } from './rng'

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
