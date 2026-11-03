import { describe, expect, it } from 'vitest'
import { labelFor } from './difficulty'
import { solveLogically } from './logic'

describe('labelFor', () => {
  it('makes a puzzle that needs a neighborhood step medium, however small', () => {
    // The old level 14 (6×6 easy): two "a crown here would touch every open
    // cell of that row" steps, which felt beyond easy.
    const board = {
      size: 6,
      regions: [0, 0, 2, 2, 1, 1, 4, 0, 2, 1, 1, 1, 4, 2, 2, 1, 1, 1, 4, 2, 2, 5, 3, 1, 4, 2, 5, 5, 5, 1, 4, 4, 5, 5, 1, 1],
    }
    const { rating } = solveLogically(board)
    expect(rating.counts.neighborhood).toBe(2)
    expect(labelFor(board.size, rating)).toBe('medium')
  })
})
