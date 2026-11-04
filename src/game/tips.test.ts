import { describe, expect, it } from 'vitest'
import { findHint, hintsOfEachKind, type Pattern } from '../engine/hints'
import { generateLevel } from './levels'
import { PATTERN_FIRST_LEVEL, PATTERN_TECHNIQUE } from './tips'

describe('tip overview', () => {
  it('knows the first level each tip can show on: one needing its technique, with the pattern usable along the way', () => {
    const last = Math.max(...Object.values(PATTERN_FIRST_LEVEL))
    const first: Partial<Record<Pattern, number>> = {}
    for (let level = 1; level <= last; level++) {
      const { puzzle } = generateLevel(level)
      const crowns: number[] = []
      const crosses: number[] = []
      while (crowns.length < puzzle.size) {
        for (const h of hintsOfEachKind(puzzle, crowns, crosses)) if (puzzle.rating.counts[PATTERN_TECHNIQUE[h.pattern]] > 0) first[h.pattern] ??= level
        const h = findHint(puzzle, crowns, crosses)
        if (h.kind !== 'deduction') break
        crosses.push(...h.eliminate)
        if (h.place !== undefined) crowns.push(h.place)
      }
    }
    delete first.single
    expect(first).toEqual(PATTERN_FIRST_LEVEL)
  })

  it('is due where its pattern first shows, even when the solver would take another step first', () => {
    // Level 27 after its first crown (bottom left): the red region is down to
    // a pair in column 2, and the purple cells beside it touch both. The
    // solver would first read the pair as a confinement.
    const { puzzle } = generateLevel(27)
    const crown = (puzzle.size - 1) * puzzle.size
    const next = findHint(puzzle, [crown], [])
    expect(next.kind === 'deduction' && next.pattern).toBe('regionInLine')
    expect(hintsOfEachKind(puzzle, [crown], []).map((h) => h.pattern)).toContain('touchPair')
  })
})
