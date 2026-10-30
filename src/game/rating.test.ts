import { describe, expect, it } from 'vitest'
import { ratingFor } from './rating'

describe('ratingFor', () => {
  it('treats mistakes and hints alike as slips', () => {
    expect(ratingFor(0, 0)).toBe(3)
    expect([ratingFor(1, 0), ratingFor(0, 1), ratingFor(1, 1)]).toEqual([2, 2, 2])
    expect([ratingFor(3, 0), ratingFor(2, 1), ratingFor(0, 5)]).toEqual([1, 1, 1])
  })
})
