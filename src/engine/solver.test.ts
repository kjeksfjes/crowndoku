import { describe, expect, it } from 'vitest'
import { solve, countSolutions } from './solver'
import { isValidSolution } from './rules'
import { verifyPuzzle } from './generator'
import { createRng } from './rng'
import type { Board } from './types'

const board = (rows: string[]): Board => ({
  size: rows.length,
  regions: rows.flatMap((r) => r.split('').map(Number)),
})

/** Reference: try every permutation, keep the ones that pass all rules. */
function bruteForce(b: Board): number[][] {
  const out: number[][] = []
  const perm = (prefix: number[], rest: number[]) => {
    if (!rest.length) {
      if (isValidSolution(b, prefix)) out.push(prefix)
      return
    }
    rest.forEach((c, i) => perm([...prefix, c], [...rest.slice(0, i), ...rest.slice(i + 1)]))
  }
  perm([], [...Array(b.size).keys()])
  return out
}

/** Random connected partition (not necessarily solvable) for cross-checking. */
function randomBoard(size: number, seed: number): Board {
  const rng = createRng(seed)
  const regions = new Array(size * size).fill(-1)
  const seeds = rng.shuffle([...Array(size * size).keys()]).slice(0, size)
  seeds.forEach((cell, id) => (regions[cell] = id))
  let left = size * size - size
  while (left) {
    const cell = rng.int(size * size)
    if (regions[cell] !== -1) continue
    const r = Math.floor(cell / size)
    const c = cell % size
    const ns = [r > 0 && cell - size, r < size - 1 && cell + size, c > 0 && cell - 1, c < size - 1 && cell + 1]
      .filter((n): n is number => n !== false && regions[n] !== -1)
    if (!ns.length) continue
    regions[cell] = regions[rng.pick(ns)]
    left--
  }
  return { size, regions }
}

describe('solve', () => {
  it('solves a known unique board', () => {
    const b = board(['330000', '333411', '332441', '355444', '555444', '555544'])
    const result = solve(b, { limit: 5 })
    expect(result.count).toBe(1)
    expect(result.solutions[0]).toEqual([3, 5, 2, 0, 4, 1])
    expect(bruteForce(b)).toEqual(result.solutions)
  })

  it('reports zero solutions when the touch rule rules everything out', () => {
    // Single-cell regions 0 and 1 touch diagonally.
    expect(countSolutions(board(['0222', '3122', '3333', '3333']))).toBe(0)
  })

  it('has no solutions on boards too small for non-touching crowns', () => {
    expect(countSolutions(board(['012', '012', '012']))).toBe(0)
  })

  it('finds multiple solutions and stops at the limit', () => {
    // Row stripes reduce to "non-touching permutations": exactly two for 4×4.
    const stripes = board(['0000', '1111', '2222', '3333'])
    expect(solve(stripes, { limit: 10 }).solutions).toEqual([
      [1, 3, 0, 2],
      [2, 0, 3, 1],
    ])
    expect(solve(stripes, { limit: 1 }).count).toBe(1)
  })

  it('applies the touch rule (24 permutations, only 2 non-touching)', () => {
    const stripes = board(['0000', '1111', '2222', '3333'])
    expect(countSolutions(stripes, 100)).toBe(2)
  })

  it('respects forbidden cells', () => {
    const stripes = board(['0000', '1111', '2222', '3333'])
    const forbidden = new Array(16).fill(false)
    forbidden[1] = true // (0,1) kills [1,3,0,2]
    expect(solve(stripes, { limit: 10, forbidden }).solutions).toEqual([[2, 0, 3, 1]])
  })

  it('agrees with brute force on random boards', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const size = 4 + (seed % 4)
      const b = randomBoard(size, seed)
      const expected = bruteForce(b)
      const actual = solve(b, { limit: 10_000 })
      expect(actual.count).toBe(expected.length)
      expect(actual.solutions).toEqual(expected)
    }
  })
})

describe('verifyPuzzle', () => {
  it('does not accept a valid intended solution as proof of uniqueness', () => {
    const stripes = board(['0000', '1111', '2222', '3333'])
    const errors = verifyPuzzle({ ...stripes, solution: [1, 3, 0, 2] })
    expect(errors.join()).toMatch(/exactly 1 solution/)
  })

  it('rejects disconnected regions', () => {
    const errors = verifyPuzzle({ ...board(['0102', '1112', '2222', '3333']), solution: [1, 3, 0, 2] })
    expect(errors.join()).toMatch(/region 0 is not connected/)
  })
})
