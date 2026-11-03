import type { Difficulty, DifficultyRating } from './types'

/** Largest board an intro puzzle may have. */
const INTRO_MAX_SIZE = 6
/** Most confinement steps an intro puzzle may need. Provisional until played. */
const INTRO_CONFINEMENT = 2
/** Most neighborhood steps a medium puzzle may need. */
const MEDIUM_NEIGHBORHOOD = 6
/** Hall sets this large (or larger) are very hard to spot and count as expert. Provisional for five or more, which no one has played yet. */
const EXPERT_HALL_SET = 4

/**
 * Maps a logical rating to a label.
 *
 * The hardest required technique sets the band; within a band, how often the
 * player has to fall back on it decides the step. Thresholds were tuned
 * against generator surveys (`npm run bench`) so that each label is a clear
 * step up from the one before and every label used by the progression has a
 * healthy supply at its board sizes.
 *
 *  intro  – singles and at most two confinement steps, ≤ 6×6
 *  easy   – singles and confinement only: the basic patterns
 *  medium – one to six neighborhood steps and at most one hall set of two
 *  hard   – more neighborhood steps, a hidden one (see `Reach` in logic.ts),
 *           several hall sets, or a hall set of three
 *  expert – a hall set of four or more
 *  master – a forcing argument (assume, propagate, find a contradiction), of
 *           any length
 */
export function labelFor(size: number, rating: DifficultyRating): Difficulty {
  const { counts, largestHallSet, hiddenNeighborhood } = rating
  if (counts.forcing > 0) return 'master'
  if (largestHallSet >= EXPERT_HALL_SET) return 'expert'
  if (hiddenNeighborhood > 0 || counts.hallSet > 1 || largestHallSet > 2 || counts.neighborhood > MEDIUM_NEIGHBORHOOD) return 'hard'
  if (counts.hallSet > 0 || counts.neighborhood > 0) return 'medium'
  return size <= INTRO_MAX_SIZE && counts.confinement <= INTRO_CONFINEMENT ? 'intro' : 'easy'
}
