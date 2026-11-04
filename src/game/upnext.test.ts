import { describe, expect, it } from 'vitest'
import { unlockLevel } from './endless'
import { upNext } from './upnext'

describe('upNext', () => {
  const firstMedium = unlockLevel('medium')

  it('calls out a first difficulty and the Endless tier solving it opens', () => {
    expect(upNext(firstMedium, ['easy'])).toEqual({ line: expect.stringContaining('first Medium'), note: 'Solve it to open Endless Medium' })
    expect(upNext(firstMedium, ['easy', 'medium']).note).toBeNull()
  })

  it('announces a new difficulty a few levels ahead', () => {
    expect(upNext(firstMedium - 2, ['easy']).note).toBe(`Medium starts at level ${firstMedium}`)
    expect(upNext(firstMedium - 10, ['easy']).note).toBeNull()
  })
})
