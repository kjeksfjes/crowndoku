import { generatePuzzle, GenerationError, type GenerateResult } from '../engine/generator'
import { levelConfig } from '../engine/progression'
import { mixSeed } from '../engine/rng'

/** Extra deterministic seeds tried if a level's own seed yields no valid puzzle. */
const BACKUP_SEEDS = 3

export interface LevelResult extends GenerateResult {
  level: number
}

/**
 * Generates the puzzle for a progression level. If the level's seed cannot
 * produce any valid puzzle (never observed, but generation is bounded), a few
 * derived seeds are tried before giving up. All of this is deterministic.
 */
export function generateLevel(level: number): LevelResult {
  const config = levelConfig(level)
  let lastError: unknown
  for (let k = 0; k <= BACKUP_SEEDS; k++) {
    const seed = k === 0 ? config.seed : mixSeed(config.seed, k)
    try {
      // No time limit: it would make the puzzle depend on device speed. The
      // attempt budget alone bounds the work.
      return { level, ...generatePuzzle({ size: config.size, seed, difficulty: config.difficulty }) }
    } catch (e) {
      if (!(e instanceof GenerationError)) throw e
      lastError = e
    }
  }
  throw lastError
}
