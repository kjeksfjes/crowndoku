import { levelConfig } from '../engine/progression'
import type { Difficulty } from '../engine/types'
import type { CustomPuzzle } from './levels'

/**
 * Endless: fresh random puzzles in one tier per difficulty. A tier unlocks the
 * first time the player solves a progression level of that difficulty. The
 * store also keeps each unlocked tier, so it stays open if the progression
 * later moves that difficulty further out.
 */

export const ENDLESS_TIERS = ['easy', 'medium', 'hard', 'expert', 'master'] as const satisfies readonly Difficulty[]
export type EndlessTier = (typeof ENDLESS_TIERS)[number]

export const isEndlessTier = (d: unknown): d is EndlessTier => ENDLESS_TIERS.includes(d as EndlessTier)

/** Board sizes per tier: the ones the progression mostly uses for that difficulty. */
export const ENDLESS_SIZES: Record<EndlessTier, number[]> = {
  easy: [6, 7],
  medium: [7, 8],
  hard: [8, 9],
  expert: [9, 10],
  master: [10],
}

/** How far to look for a difficulty's first level; every tier appears well before this. */
const SEARCH_LIMIT = 1000

/** The first progression level of a tier's difficulty: solving it unlocks the tier. */
export function unlockLevel(tier: EndlessTier): number {
  for (let level = 1; level <= SEARCH_LIMIT; level++) if (levelConfig(level).difficulty === tier) return level
  throw new Error(`no ${tier} level in the first ${SEARCH_LIMIT} levels`)
}

/** Tiers unlocked by these solved progression levels, easiest first. */
export function unlockedTiers(solvedLevels: Iterable<number>): EndlessTier[] {
  const met = new Set<Difficulty>()
  for (const level of solvedLevels) met.add(levelConfig(level).difficulty)
  return ENDLESS_TIERS.filter((t) => met.has(t))
}

/** A fresh random seed: endless puzzles are meant to differ for everyone. */
export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}

/** The puzzle for a tier and seed; the seed also picks the board size. */
export function endlessPuzzle(tier: EndlessTier, seed: number): CustomPuzzle {
  const sizes = ENDLESS_SIZES[tier]
  return { size: sizes[seed % sizes.length], difficulty: tier, seed }
}
