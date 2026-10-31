import { levelConfig } from '../engine/progression'
import { mixSeed } from '../engine/rng'
import type { CustomPuzzle } from './levels'

/**
 * The daily puzzle: one per calendar day, a little harder than the player's
 * level. It takes the size and difficulty of the level DAILY_LEAD ahead and a
 * seed from the date, so players at the same stage get the same puzzle. Its
 * puzzle is fixed the first time it is opened that day (store), so moving on
 * a few levels during the day doesn't swap it.
 */

/** How many levels ahead the daily's size and difficulty come from. */
export const DAILY_LEAD = 5
/** Salt for daily seeds. Changing it changes every day's puzzle, so don't. */
const DAILY_SALT = 0xda11e5

/** A local calendar date as YYYY-MM-DD: the player's day, not UTC's. */
export function dateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function dailyPuzzle(date: string, level: number): CustomPuzzle {
  const { size, difficulty } = levelConfig(level + DAILY_LEAD)
  const [y, m, d] = date.split('-').map(Number)
  return { size, difficulty, seed: mixSeed(DAILY_SALT, y, m, d) }
}

/** A date key in the player's own short format, e.g. "31 Oct". */
export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d))
}
