import { describe, expect, it } from 'vitest'
import { findHint, hintsOfEachKind } from '../engine/hints'
import { generateLevel } from './levels'

describe('tips', () => {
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
