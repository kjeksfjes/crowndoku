import type { Difficulty, DifficultyRating } from './types'

/**
 * Maps a logical rating to a label.
 *
 * The hardest required technique sets the band; within a band, how often the
 * player has to fall back on it decides the step. Thresholds were tuned
 * against generator surveys (`npm run bench`) so that every label used by the
 * progression has a healthy supply at its board sizes.
 *
 *  intro  – singles and confinement only (at most one neighborhood step), ≤ 6×6
 *  easy   – a few neighborhood steps, no group reasoning
 *  medium – many neighborhood steps, or one hall set on a small board
 *  hard   – hall sets (groups of regions locked into rows/columns)
 *  expert – needs a forcing argument (assume, propagate, find a contradiction)
 */
export function labelFor(size: number, rating: DifficultyRating): Difficulty {
  const { counts } = rating
  if (counts.forcing > 0) return 'expert'
  if (counts.hallSet > 0) return counts.hallSet >= 2 || size >= 8 ? 'hard' : 'medium'
  const neighborhoodBudget = size <= 6 ? 2 : 3
  if (size <= 6 && counts.neighborhood <= 1) return 'intro'
  return counts.neighborhood <= neighborhoodBudget ? 'easy' : 'medium'
}
