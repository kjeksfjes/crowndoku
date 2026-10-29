import { describe, expect, it } from 'vitest'
import { applyDeduction, createContext, createState, isSolved, nextDeduction, solveLogically } from './logic'
import { generatePuzzle } from './generator'
import { solutionCells } from './rules'
import { DIFFICULTIES } from './types'

describe('logical solver', () => {
  it('only makes sound deductions and reaches the unique solution', () => {
    for (const size of [5, 7, 9]) {
      for (const difficulty of DIFFICULTIES) {
        const { puzzle } = generatePuzzle({ size, seed: size * 31, difficulty })
        const answer = new Set(solutionCells(puzzle.solution, size))
        const ctx = createContext(puzzle)
        const state = createState(ctx)
        for (let guard = 0; !isSolved(ctx, state); guard++) {
          expect(guard).toBeLessThan(size * size * 2)
          const d = nextDeduction(ctx, state)
          expect(d).not.toBeNull()
          for (const c of d!.eliminate) expect(answer.has(c)).toBe(false)
          if (d!.place !== undefined) expect(answer.has(d!.place)).toBe(true)
          applyDeduction(ctx, state, d!)
        }
        expect(new Set(solveLogically(puzzle).crowns)).toEqual(answer)
      }
    }
  })

  it('reports the hardest technique it needed', () => {
    const { puzzle } = generatePuzzle({ size: 9, seed: 5, difficulty: 'hard' })
    expect(['hallSet', 'forcing']).toContain(puzzle.rating.hardest)
    expect(puzzle.rating.counts.hallSet).toBeGreaterThan(0)
  })
})
