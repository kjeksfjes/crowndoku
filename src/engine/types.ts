/** Difficulty labels, ordered from easiest to hardest. */
export const DIFFICULTIES = ['intro', 'easy', 'medium', 'hard', 'expert', 'master'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

/** Display names for the labels. */
export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  intro: 'Intro',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
  master: 'Master',
}

export function difficultyRank(d: Difficulty): number {
  return DIFFICULTIES.indexOf(d)
}

/**
 * A board is an N×N grid stored row-major. `regions[cell]` is the region id
 * (0..N-1) of that cell, `solution[row]` is the column of the crown in that row.
 */
export interface Board {
  size: number
  regions: number[]
}

export interface Puzzle extends Board {
  solution: number[]
  seed: number
  generatorVersion: number
  /** Difficulty the caller asked for. */
  requestedDifficulty: Difficulty
  /** Difficulty measured by the logical rater. Always honest. */
  difficulty: Difficulty
  rating: DifficultyRating
}

export type Technique = 'single' | 'confinement' | 'neighborhood' | 'hallSet' | 'forcing'

export interface DifficultyRating {
  /** Hardest technique the logical solver needed. */
  hardest: Technique
  /** How many times each technique was applied. */
  counts: Record<Technique, number>
  /** Most units locked together by a single hall set (0 if none was needed). */
  largestHallSet: number
  /** Neighborhood steps too spread out to spot at a glance. */
  hiddenNeighborhood: number
  /** Most deductions a single forcing step had to follow to its contradiction. */
  longestChain: number
  /** Weighted sum, useful for ranking puzzles within the same label. */
  score: number
}
