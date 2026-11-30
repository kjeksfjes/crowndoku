import { describe, expect, it } from 'vitest'
import { unlockLevel } from './endless'
import { upNext } from './upnext'
import { AUTO_CROSS_LEVEL } from './autoCross'

describe('upNext', () => {
  const firstMedium = unlockLevel('medium')

  it('calls out a first difficulty and the Endless tier solving it opens', () => {
    expect(upNext(firstMedium, ['easy'], false)).toEqual({ line: expect.stringContaining('first Medium'), note: 'Solve it to open Endless Medium' })
    expect(upNext(firstMedium, ['easy', 'medium'], false).note).toBeNull()
  })

  it('announces a new difficulty a few levels ahead', () => {
    expect(upNext(firstMedium - 2, ['easy'], false).note).toBe(`Medium starts at level ${firstMedium}`)
    expect(upNext(firstMedium - 10, ['easy'], false).note).toBeNull()
  })

  it('says solving the level unlocks auto-cross, while it is locked', () => {
    expect(upNext(AUTO_CROSS_LEVEL, ['easy'], true).note).toBe('Solve it to unlock Auto-cross')
    expect(upNext(AUTO_CROSS_LEVEL, ['easy'], false).note).not.toBe('Solve it to unlock Auto-cross')
  })
})
