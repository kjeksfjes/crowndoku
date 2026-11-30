import { levelConfig } from '../engine/progression'
import { DIFFICULTY_LABELS, type Difficulty } from '../engine/types'
import { isEndlessTier, type EndlessTier } from './endless'
import { AUTO_CROSS_LEVEL } from './autoCross'

/** How far to look for a size's or difficulty's first level; every one appears well before this. */
const SEARCH_LIMIT = 1000
/** A new difficulty this many levels away (or fewer) is announced ahead. */
const SOON_LEVELS = 4

function firstLevel(matches: (size: number, difficulty: Difficulty) => boolean): number | null {
  for (let level = 1; level <= SEARCH_LIMIT; level++) {
    const { size, difficulty } = levelConfig(level)
    if (matches(size, difficulty)) return level
  }
  return null
}

/**
 * The completion card's line about the next level: its size and difficulty,
 * calling out a first of either, and a second line when solving it opens an
 * Endless tier or auto-cross (while `autoCrossLocked`), or a new difficulty
 * starts within a few levels.
 */
export function upNext(level: number, unlocked: readonly EndlessTier[], autoCrossLocked: boolean): { line: string; note: string | null } {
  const { size, difficulty } = levelConfig(level)
  const label = DIFFICULTY_LABELS[difficulty]
  const newSize = level > 1 && firstLevel((s) => s === size) === level
  const newDifficulty = difficulty !== 'intro' && firstLevel((_, d) => d === difficulty) === level
  const line = `Level ${level} · ${newSize ? 'first ' : ''}${size}×${size} · ${newDifficulty ? `first ${label}` : label}`
  if (newDifficulty && isEndlessTier(difficulty) && !unlocked.includes(difficulty)) {
    return { line, note: `Solve it to open Endless ${label}` }
  }
  if (level === AUTO_CROSS_LEVEL && autoCrossLocked) return { line, note: 'Solve it to unlock Auto-cross' }
  for (let ahead = level + 1; ahead <= level + SOON_LEVELS; ahead++) {
    const d = levelConfig(ahead).difficulty
    if (d !== difficulty && firstLevel((_, x) => x === d) === ahead) return { line, note: `${DIFFICULTY_LABELS[d]} starts at level ${ahead}` }
  }
  return { line, note: null }
}
