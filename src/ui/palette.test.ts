import { describe, expect, it } from 'vitest'
import { generatePuzzle } from '../engine/generator'
import { neighbors4 } from '../engine/rules'
import { assignRegionColors, colorDistance, TOO_CLOSE } from './palette'

describe('region colours', () => {
  it('never puts two look-alike colours on a board when the palette allows, and never side by side', () => {
    for (let size = 5; size <= 10; size++) {
      for (let seed = 1; seed <= 4; seed++) {
        const { puzzle } = generatePuzzle({ size, seed, difficulty: 'easy' })
        const colors = assignRegionColors(puzzle)
        expect(new Set(colors).size).toBe(size)
        const close = (a: number, b: number) => colorDistance(colors[a], colors[b]) < TOO_CLOSE
        // Up to 7 colours there are sets with no look-alikes at all.
        if (size <= 7) for (let a = 0; a < size; a++) for (let b = a + 1; b < size; b++) expect(close(a, b)).toBe(false)
        puzzle.regions.forEach((r, cell) => {
          for (const n of neighbors4(cell, size)) if (puzzle.regions[n] !== r) expect(close(r, puzzle.regions[n])).toBe(false)
        })
      }
    }
  })
})
