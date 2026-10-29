import { describe, expect, it } from 'vitest'
import { generatePuzzle, GenerationError, verifyPuzzle, GENERATOR_VERSION } from './generator'
import { isConnected, regionCells, isValidSolution } from './rules'
import { solve } from './solver'
import { DIFFICULTIES, type Difficulty, type Puzzle } from './types'
import { levelConfig } from './progression'

function expectValidPuzzle(p: Puzzle) {
  const { size, regions, solution } = p
  // Every cell belongs to exactly one of N regions, each connected.
  expect(regions).toHaveLength(size * size)
  expect(new Set(regions).size).toBe(size)
  const cells = regionCells(p)
  for (const group of cells) expect(isConnected(group, size)).toBe(true)
  // One crown per row/column, none touching.
  expect(new Set(solution).size).toBe(size)
  for (let r = 1; r < size; r++) expect(Math.abs(solution[r] - solution[r - 1])).toBeGreaterThan(1)
  // One solution crown per region.
  const crownRegions = solution.map((c, r) => regions[r * size + c])
  expect(new Set(crownRegions).size).toBe(size)
  expect(isValidSolution(p, solution)).toBe(true)
  // Independent uniqueness check.
  const { count, solutions } = solve(p, { limit: 2 })
  expect(count).toBe(1)
  expect(solutions[0]).toEqual(solution)
  expect(verifyPuzzle(p)).toEqual([])
}

describe('generatePuzzle', () => {
  const cases: [number, Difficulty][] = []
  for (const size of [5, 6, 7, 8, 9, 10]) for (const d of DIFFICULTIES) cases.push([size, d])

  it.each(cases)('produces valid unique %i×%i %s puzzles', (size, difficulty) => {
    for (const seed of [1, 42, 9001]) {
      const { puzzle, fallback } = generatePuzzle({ size, seed, difficulty })
      expectValidPuzzle(puzzle)
      expect(puzzle.generatorVersion).toBe(GENERATOR_VERSION)
      expect(puzzle.requestedDifficulty).toBe(difficulty)
      if (!fallback) expect(puzzle.difficulty).toBe(difficulty)
    }
  })

  it('produces valid puzzles for the first 70 progression levels at their target labels', () => {
    let fallbacks = 0
    for (let level = 1; level <= 70; level++) {
      const { size, seed, difficulty } = levelConfig(level)
      const result = generatePuzzle({ size, seed, difficulty })
      expectValidPuzzle(result.puzzle)
      if (result.fallback) fallbacks++
    }
    expect(fallbacks).toBe(0)
  })

  it('is deterministic for the same seed, size and difficulty', () => {
    const a = generatePuzzle({ size: 8, seed: 123456, difficulty: 'medium' })
    const b = generatePuzzle({ size: 8, seed: 123456, difficulty: 'medium' })
    expect(a).toEqual(b)
  })

  it('varies with the seed', () => {
    const boards = new Set(
      [1, 2, 3, 4, 5].map((seed) => generatePuzzle({ size: 7, seed, difficulty: 'easy' }).puzzle.regions.join()),
    )
    expect(boards.size).toBe(5)
  })

  it('respects the attempt limit and labels fallbacks honestly', () => {
    // 4×4 boards cannot reach expert; the generator must give up honestly.
    let result
    try {
      result = generatePuzzle({ size: 4, seed: 7, difficulty: 'expert', maxAttempts: 5 })
    } catch (e) {
      expect(e).toBeInstanceOf(GenerationError)
      expect((e as GenerationError).attempts).toBeLessThanOrEqual(5)
      return
    }
    expect(result.attempts).toBeLessThanOrEqual(5)
    expect(result.fallback).toBe(true)
    expect(result.puzzle.difficulty).not.toBe('expert')
    expectValidPuzzle(result.puzzle)
  })

  it('throws when no valid puzzle can be produced within the limit', () => {
    expect(() => generatePuzzle({ size: 9, seed: 1, difficulty: 'hard', maxAttempts: 0 })).toThrow(GenerationError)
  })

  it('stops at the time limit', () => {
    let t = 0
    const now = () => (t += 1000)
    expect(() => generatePuzzle({ size: 9, seed: 1, difficulty: 'hard', timeLimitMs: 500, now })).toThrow(GenerationError)
  })

  it('rejects invalid options', () => {
    expect(() => generatePuzzle({ size: 2, seed: 1, difficulty: 'easy' })).toThrow(GenerationError)
    expect(() => generatePuzzle({ size: 6, seed: 1, difficulty: 'impossible' as Difficulty })).toThrow(GenerationError)
  })
})
