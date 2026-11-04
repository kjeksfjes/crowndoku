import { describe, expect, it } from 'vitest'
import { findHint } from './hints'
import { generatePuzzle } from './generator'
import { createRng } from './rng'
import { solve } from './solver'
import { generateLevel } from '../game/levels'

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
    expect(hint.kind === 'deduction' && hint.probes).toContain(5 * n + 4)
  })

  it('marks every cell that wipes out a unit the same way, such as both cells touching a pair', () => {
    // Level 27 at its first two-cell step: row 4 has two open cells left, and
    // the cells above them (r3c5, r3c6) each touch both.
    const { puzzle } = generateLevel(27)
    const crowns: number[] = []
    const crosses: number[] = []
    let hint = findHint(puzzle, crowns, crosses)
    while (hint.kind === 'deduction' && hint.pattern !== 'touchPair') {
      crosses.push(...hint.eliminate)
      if (hint.place !== undefined) crowns.push(hint.place)
      hint = findHint(puzzle, crowns, crosses)
    }
    if (hint.kind !== 'deduction') throw new Error(`expected a deduction, got ${hint.kind}`)
    const n = puzzle.size
    expect(hint.eliminate).toEqual([2 * n + 4, 2 * n + 5])
    expect(hint.message).toMatch(/^A crown on either marked cell/)
  })

  it('picks the forcing step with the shortest chain and explains it', () => {
    // A 9×9 board where the first forcing cell in reading order (r2c6) needs
    // three forced crowns, while r5c5 needs one.
    const n = 9
    const regions = '001111222011131222011333232013333333000353334660555344666555574667775774866777744'.split('').map(Number)
    const base = generatePuzzle({ size: n, seed: 1, difficulty: 'easy' }).puzzle
    const puzzle = { ...base, size: n, regions, solution: solve({ size: n, regions }, { limit: 1 }).solutions[0] }
    const open = new Set([12, 14, 24, 26, 30, 31, 32, 33, 35, 40, 44, 49, 50, 52, 53, 67, 69, 70])
    const crowns = [1, 56, 72]
    const crosses = [...Array(n * n).keys()].filter((c) => !open.has(c) && !crowns.includes(c))
    const hint = findHint(puzzle, crowns, crosses)
    if (hint.kind !== 'deduction') throw new Error(`expected a deduction, got ${hint.kind}`)
    expect(hint.deduction.technique).toBe('forcing')
    expect(hint.probes).toEqual([4 * n + 4])
    expect(hint.chain).toEqual([n + 3])
    expect(hint.message).toMatch(/column 6 with no room/)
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
