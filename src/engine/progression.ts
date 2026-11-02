import type { Difficulty } from './types'
import { mixSeed } from './rng'

export interface LevelConfig {
  level: number
  size: number
  difficulty: Difficulty
  seed: number
}

/** Salt for level seeds. Changing it reshuffles every level, so don't. */
const SEED_SALT = 0xc20e1d0c

interface Stage {
  /** First level of the stage. */
  from: number
  /** Board size and target difficulty, cycled through within the stage. */
  pattern: [number, Difficulty][]
}

/**
 * Levels climb through board sizes and logical difficulty, one change at a
 * time: a new difficulty first comes on a board size the player knows, and a
 * new size first comes at a difficulty they know. Within each stage a short
 * pattern repeats so the occasional breather level keeps the pace kind. The
 * last stage repeats forever, so level numbers grow without bound.
 */
const STAGES: Stage[] = [
  { from: 1, pattern: [[5, 'intro']] },
  { from: 4, pattern: [[6, 'intro']] },
  { from: 8, pattern: [[6, 'easy'], [7, 'easy']] },
  { from: 16, pattern: [[7, 'easy']] },
  { from: 26, pattern: [[7, 'easy'], [7, 'medium'], [7, 'easy']] },
  { from: 35, pattern: [[8, 'easy'], [7, 'medium'], [8, 'easy']] },
  { from: 45, pattern: [[8, 'easy'], [8, 'medium'], [8, 'medium']] },
  { from: 55, pattern: [[8, 'medium'], [9, 'easy'], [8, 'medium']] },
  { from: 65, pattern: [[8, 'hard'], [9, 'medium'], [9, 'medium']] },
  { from: 80, pattern: [[9, 'hard'], [9, 'medium']] },
  // Expert needs a hall set of four regions, which is rare below 9×9.
  { from: 100, pattern: [[9, 'hard'], [9, 'hard'], [9, 'expert'], [9, 'medium'], [10, 'hard']] },
  { from: 120, pattern: [[9, 'hard'], [9, 'expert'], [10, 'hard'], [9, 'hard'], [10, 'expert']] },
  // Master is the occasional peak: one level in five, then two in six.
  { from: 150, pattern: [[10, 'expert'], [9, 'expert'], [10, 'master'], [9, 'hard'], [10, 'expert']] },
  // Expert and master from here on, but for one hard breather in six. Boards
  // stop at 10×10: an 11×11 expert puzzle takes about ten times longer to generate.
  { from: 200, pattern: [[10, 'expert'], [10, 'master'], [9, 'expert'], [10, 'expert'], [10, 'master'], [10, 'hard']] },
]

export function levelConfig(level: number): LevelConfig {
  if (!Number.isInteger(level) || level < 1) throw new RangeError(`level must be a positive integer, got ${level}`)
  let stage = STAGES[0]
  for (const s of STAGES) if (level >= s.from) stage = s
  const [size, difficulty] = stage.pattern[(level - stage.from) % stage.pattern.length]
  return { level, size, difficulty, seed: mixSeed(SEED_SALT, level) }
}
