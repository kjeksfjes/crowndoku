import { labelFor } from '../engine/difficulty'
import { GENERATOR_VERSION, generatePuzzle, GenerationError, type GenerateResult } from '../engine/generator'
import { solveLogically } from '../engine/logic'
import { levelConfig } from '../engine/progression'
import { mixSeed } from '../engine/rng'
import type { Difficulty, Puzzle } from '../engine/types'

/** Extra deterministic seeds tried if a level's own seed yields no valid puzzle. */
const BACKUP_SEEDS = 3

export interface LevelResult extends GenerateResult {
  level: number
}

/** A puzzle outside the progression (dev sandbox). */
export interface CustomPuzzle {
  size: number
  difficulty: Difficulty
  seed: number
}

export type GenerateJob = { level: number } | { custom: CustomPuzzle }

export function runJob(job: GenerateJob): GenerateResult {
  return 'custom' in job ? generatePuzzle(job.custom) : generateLevel(job.level)
}

/**
 * Level 1 is picked by hand, not generated: the walkthrough (walkthrough.ts)
 * teaches on it, so it must not change with the generator. The top-left corner
 * is a region of one cell, so the first crown is forced there. Crossing out its
 * row and its diagonal neighbour then leaves the region beside it one open
 * cell: the second crown. The rest needs only singles. Its seed is the one it
 * was found with, not the level's, so a save from the generated level 1 can't
 * restore onto it.
 */
const TUTORIAL = {
  size: 5,
  seed: 230,
  // prettier-ignore
  regions: [
    0, 1, 1, 1, 2,
    3, 1, 1, 2, 2,
    3, 3, 3, 4, 2,
    3, 3, 3, 4, 2,
    3, 3, 3, 4, 4,
  ],
  solution: [0, 2, 4, 1, 3],
}

function tutorialLevel(): LevelResult {
  const { size, seed, regions, solution } = TUTORIAL
  const { rating } = solveLogically({ size, regions })
  const puzzle: Puzzle = {
    size,
    regions,
    solution,
    seed,
    generatorVersion: GENERATOR_VERSION,
    requestedDifficulty: levelConfig(1).difficulty,
    difficulty: labelFor(size, rating),
    rating,
  }
  return { level: 1, puzzle, attempts: 0, fallback: false, timedOut: false }
}

/**
 * Generates the puzzle for a progression level (level 1 is fixed, above). If the level's seed cannot
 * produce any valid puzzle (never observed, but generation is bounded), a few
 * derived seeds are tried before giving up. All of this is deterministic.
 */
export function generateLevel(level: number): LevelResult {
  if (level === 1) return tutorialLevel()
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
