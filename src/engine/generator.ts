import type { Board, Difficulty, Puzzle } from './types'
import { DIFFICULTIES, difficultyRank } from './types'
import { createRng, mixSeed, type Rng } from './rng'
import { boardErrors, isValidSolution, neighbors4, regionCells } from './rules'
import { solve } from './solver'
import { solveLogically } from './logic'
import { labelFor } from './difficulty'

/**
 * Bump whenever a change alters which puzzle a given (seed, size, difficulty)
 * produces. Saved games carry the version they were generated with.
 */
export const GENERATOR_VERSION = 5

export const MIN_SIZE = 4
export const MAX_SIZE = 12

export interface GenerateOptions {
  size: number
  seed: number
  difficulty: Difficulty
  /** Full attempts (solution + regions + uniqueness + rating). Deterministic. */
  maxAttempts?: number
  /** Wall-clock safety net. Hitting it makes the result device-dependent. */
  timeLimitMs?: number
  now?: () => number
}

export interface GenerateResult {
  puzzle: Puzzle
  attempts: number
  /** True when the requested difficulty wasn't reached and the closest one is returned. */
  fallback: boolean
  timedOut: boolean
}

export class GenerationError extends Error {
  constructor(
    message: string,
    readonly attempts: number,
  ) {
    super(message)
    this.name = 'GenerationError'
  }
}

/** Default attempt budgets: harder labels are rarer, so they get more tries. */
const DEFAULT_ATTEMPTS: Record<Difficulty, number> = {
  intro: 100,
  easy: 200,
  medium: 120,
  hard: 200,
  expert: 1000,
  master: 600,
}

/** Step A: one crown per row and column, none touching. Randomised backtracking. */
export function randomSolution(size: number, rng: Rng): number[] {
  const cols: number[] = []
  const used = new Set<number>()
  const place = (row: number): boolean => {
    if (row === size) return true
    for (const c of rng.shuffle([...Array(size).keys()])) {
      if (used.has(c) || (row > 0 && Math.abs(cols[row - 1] - c) <= 1)) continue
      cols[row] = c
      used.add(c)
      if (place(row + 1)) return true
      used.delete(c)
    }
    return false
  }
  if (!place(0)) throw new GenerationError(`no crown arrangement exists for size ${size}`, 0)
  return cols
}

/**
 * Step B: grow N regions outward from the solution crowns.
 *
 * Each region gets a random growth rate (so sizes vary) and a "snakiness"
 * preference for frontier cells with few same-region neighbours (so shapes get
 * arms and bends instead of blobs). Smaller regions are favoured to keep the
 * partition from becoming lopsided.
 */
export function growRegions(size: number, solution: readonly number[], rng: Rng): number[] {
  const regions = new Array<number>(size * size).fill(-1)
  const sizes = new Array<number>(size).fill(1)
  const rate = Array.from({ length: size }, () => 0.45 + rng.next() * 1.3)
  const snaky = Array.from({ length: size }, () => rng.next())
  solution.forEach((c, r) => (regions[r * size + c] = r))
  let unassigned = size * size - size

  while (unassigned > 0) {
    // Frontier per region.
    const frontier: number[][] = Array.from({ length: size }, () => [])
    for (let cell = 0; cell < regions.length; cell++) {
      if (regions[cell] !== -1) continue
      const seen = new Set<number>()
      for (const n of neighbors4(cell, size)) {
        const id = regions[n]
        if (id !== -1 && !seen.has(id)) {
          seen.add(id)
          frontier[id].push(cell)
        }
      }
    }
    // Weighted region choice: favour small, fast-growing regions.
    const weights = frontier.map((f, id) => (f.length ? rate[id] / Math.pow(sizes[id], 1.15) : 0))
    const total = weights.reduce((a, b) => a + b, 0)
    let pick = rng.next() * total
    let id = 0
    while (id < size - 1 && (pick -= weights[id]) > 0) id++
    while (!frontier[id].length) id = (id + 1) % size

    // Cell choice: snaky regions prefer cells touching few of their own cells.
    const options = frontier[id]
    const scored = options.map((cell) => {
      const own = neighbors4(cell, size).filter((n) => regions[n] === id).length
      const bias = snaky[id] > 0.5 ? 1 / own : own
      return { cell, w: bias * (0.5 + rng.next()) }
    })
    scored.sort((a, b) => b.w - a.w)
    const chosen = scored[0].cell
    regions[chosen] = id
    sizes[id]++
    unassigned--
  }
  return regions
}

/**
 * Step C helper: make the intended solution the only one.
 *
 * While the exact solver finds another solution S', pick a crown of S' that is
 * not an intended crown and hand its cell to a neighbouring region. That region
 * then holds two S' crowns, so S' dies. Intended crowns never move and regions
 * stay connected, so the intended solution always survives. New alternatives
 * may appear; the loop is bounded.
 */
export function enforceUniqueness(size: number, regions: number[], solution: readonly number[], rng: Rng): boolean {
  const board: Board = { size, regions }
  const maxSteps = size * 12
  for (let step = 0; step < maxSteps; step++) {
    const { count, solutions } = solve(board, { limit: 2 })
    if (count === 1) return true
    const alt = solutions.find((s) => s.some((c, r) => c !== solution[r]))
    if (!alt) return false
    const cellsByRegion = regionCells(board)
    const sizes = cellsByRegion.map((c) => c.length)
    const moves: { cells: number[]; to: number; w: number }[] = []
    alt.forEach((c, r) => {
      if (c === solution[r]) return
      const cell = r * size + c
      const from = regions[cell]
      // If the cell is a cut vertex, the pieces cut off from the region's crown
      // travel with it. They all touch `cell`, so the receiving region stays
      // connected, and they hold no crowns of either solution.
      const keep = componentOf(solution[from] + from * size, cellsByRegion[from], cell, size)
      const moving = cellsByRegion[from].filter((x) => !keep.has(x))
      if (moving.length > Math.max(2, size / 2)) return
      for (const n of new Set(neighbors4(cell, size).map((x) => regions[x]))) {
        if (n === from) continue
        // Prefer small transfers from big regions into small ones.
        moves.push({ cells: moving, to: n, w: (sizes[from] + 1) / (sizes[n] + 1) / moving.length })
      }
    })
    if (!moves.length) return false
    const total = moves.reduce((a, m) => a + m.w, 0)
    let pick = rng.next() * total
    const move = moves.find((m) => (pick -= m.w) <= 0) ?? moves[moves.length - 1]
    for (const c of move.cells) regions[c] = move.to
  }
  return false
}

/** Cells of `group` connected to `start` once `removed` is taken out. */
function componentOf(start: number, group: readonly number[], removed: number, size: number): Set<number> {
  const inGroup = new Set(group)
  inGroup.delete(removed)
  const seen = new Set([start])
  const stack = [start]
  while (stack.length) {
    const cur = stack.pop()!
    for (const n of neighbors4(cur, size)) {
      if (inGroup.has(n) && !seen.has(n)) {
        seen.add(n)
        stack.push(n)
      }
    }
  }
  return seen
}

/** Rejects boards that look dull: lopsided sizes, many single cells, straight stripes. */
export function hasAcceptableShapes(size: number, regions: readonly number[]): boolean {
  const cells = regionCells({ size, regions: regions as number[] })
  const sizes = cells.map((c) => c.length)
  const singles = sizes.filter((s) => s === 1).length
  if (singles > Math.max(1, Math.floor(size / 4))) return false
  if (Math.max(...sizes) > Math.ceil(size * 2.4)) return false
  let stripes = 0
  for (const group of cells) {
    if (group.length < size - 1) continue
    const rows = new Set(group.map((c) => Math.floor(c / size)))
    const cols = new Set(group.map((c) => c % size))
    if (rows.size === 1 || cols.size === 1) stripes++
  }
  return stripes === 0
}

/** Seeds per attempt are derived, so attempt k is reproducible on its own. */
const attemptSeed = (seed: number, size: number, difficulty: Difficulty, attempt: number) =>
  mixSeed(seed, size, difficultyRank(difficulty), attempt, GENERATOR_VERSION)

interface Candidate {
  regions: number[]
  solution: number[]
  difficulty: Difficulty
  rating: Puzzle['rating']
}

/** One full attempt. Returns null if the board was rejected at any step. */
export function attemptPuzzle(size: number, rng: Rng): Candidate | null {
  const solution = randomSolution(size, rng)
  const regions = growRegions(size, solution, rng)
  if (!enforceUniqueness(size, regions, solution, rng)) return null
  if (!hasAcceptableShapes(size, regions)) return null
  const logical = solveLogically({ size, regions })
  // Only accept puzzles a person can finish without guessing.
  if (!logical.solved) return null
  return { regions, solution, difficulty: labelFor(size, logical.rating), rating: logical.rating }
}

/**
 * Generates a validated, uniquely solvable puzzle. Same options and
 * GENERATOR_VERSION → same puzzle (unless the time limit is hit).
 *
 * If the requested difficulty isn't found within the attempt budget, returns
 * the closest accepted puzzle with its true label and `fallback: true`. Throws
 * GenerationError if no valid puzzle was produced at all.
 */
export function generatePuzzle(options: GenerateOptions): GenerateResult {
  const { size, seed, difficulty } = options
  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    throw new GenerationError(`size must be an integer in ${MIN_SIZE}..${MAX_SIZE}`, 0)
  }
  if (!DIFFICULTIES.includes(difficulty)) throw new GenerationError(`unknown difficulty ${difficulty}`, 0)
  const maxAttempts = options.maxAttempts ?? DEFAULT_ATTEMPTS[difficulty]
  const now = options.now ?? (() => Date.now())
  const deadline = options.timeLimitMs === undefined ? Infinity : now() + options.timeLimitMs
  const target = difficultyRank(difficulty)

  let best: Candidate | null = null
  let attempts = 0
  let timedOut = false
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (now() > deadline) {
      timedOut = true
      break
    }
    attempts++
    const candidate = attemptPuzzle(size, createRng(attemptSeed(seed, size, difficulty, attempt)))
    if (!candidate) continue
    if (candidate.difficulty === difficulty) {
      return { puzzle: finalize(candidate, options), attempts, fallback: false, timedOut: false }
    }
    const dist = (c: Candidate) => Math.abs(difficultyRank(c.difficulty) - target)
    // Ties go to the easier puzzle: undershooting is kinder than overshooting.
    if (
      !best ||
      dist(candidate) < dist(best) ||
      (dist(candidate) === dist(best) && difficultyRank(candidate.difficulty) < difficultyRank(best.difficulty))
    ) {
      best = candidate
    }
  }
  if (!best) throw new GenerationError(`no valid ${size}×${size} puzzle after ${attempts} attempts`, attempts)
  return { puzzle: finalize(best, options), attempts, fallback: true, timedOut }
}

function finalize(c: Candidate, options: GenerateOptions): Puzzle {
  const puzzle: Puzzle = {
    size: options.size,
    regions: c.regions,
    solution: c.solution,
    seed: options.seed,
    generatorVersion: GENERATOR_VERSION,
    requestedDifficulty: options.difficulty,
    difficulty: c.difficulty,
    rating: c.rating,
  }
  // Final gate: never hand out a puzzle that fails any invariant.
  const errors = verifyPuzzle(puzzle)
  if (errors.length) throw new GenerationError(`generated puzzle failed verification: ${errors.join('; ')}`, 0)
  return puzzle
}

/** Independent check of every puzzle invariant. Empty array = valid. */
export function verifyPuzzle(puzzle: Pick<Puzzle, 'size' | 'regions' | 'solution'>): string[] {
  const errors = boardErrors(puzzle)
  if (errors.length) return errors
  if (!isValidSolution(puzzle, puzzle.solution)) errors.push('solution breaks a rule')
  const { count, solutions } = solve(puzzle, { limit: 2 })
  if (count !== 1) errors.push(`expected exactly 1 solution, found ${count >= 2 ? '2+' : count}`)
  else if (solutions[0].some((c, r) => c !== puzzle.solution[r])) errors.push('unique solution differs from stored one')
  return errors
}
