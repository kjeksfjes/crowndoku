import { describe, expect, it } from 'vitest'
import { dailyPuzzle, dateKey } from './daily'

describe('daily puzzle', () => {
  it('is the same all day for players at the same level, and new each day', () => {
    expect(dailyPuzzle('2026-10-31', 12)).toEqual(dailyPuzzle('2026-10-31', 12))
    expect(dailyPuzzle('2026-11-01', 12).seed).not.toBe(dailyPuzzle('2026-10-31', 12).seed)
  })

  it('follows the local calendar day', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})
