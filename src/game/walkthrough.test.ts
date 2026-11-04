import { describe, expect, it } from 'vitest'
import { verifyPuzzle } from '../engine/generator'
import { generateLevel } from './levels'
import { walkthroughStep } from './walkthrough'

describe('walkthrough', () => {
  const { puzzle } = generateLevel(1)

  it('runs on a hand-picked level 1 that is a valid intro puzzle', () => {
    expect(verifyPuzzle(puzzle)).toEqual([])
    expect(puzzle.difficulty).toBe('intro')
  })

  it('has a move for every step of level 1, then hands over', () => {
    const crowns: number[] = []
    const crosses: number[] = []
    const seen: string[] = []
    for (let guard = 0; guard < 20; guard++) {
      const step = walkthroughStep(puzzle, crowns, crosses)
      seen.push(step.id)
      if (step.id === 'finish') break
      if (step.place !== undefined) crowns.push(step.place)
      crosses.push(...step.eliminate)
    }
    expect(seen).toEqual(['crown', 'row', 'column', 'touch', 'next', 'finish'])
  })

  it('welcomes an untouched board until the player starts', () => {
    expect(walkthroughStep(puzzle, [], [], false).id).toBe('welcome')
    expect(walkthroughStep(puzzle, [], [], true).id).toBe('crown')
  })

  it('steps back when a move is undone', () => {
    const first = walkthroughStep(puzzle, [], [])
    const row = walkthroughStep(puzzle, [first.place!], [])
    expect(row.id).toBe('row')
    expect(walkthroughStep(puzzle, [], row.eliminate).id).toBe('crown')
  })
})
