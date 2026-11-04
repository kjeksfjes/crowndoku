import type { Board, DifficultyRating, Technique } from './types'
import { neighbors8, regionCells } from './rules'

/**
 * Human-style logical solver.
 *
 * It works on a candidate grid and applies one deduction at a time, always
 * choosing the easiest technique that makes progress. The hardest technique it
 * needed is the puzzle's difficulty; the same deductions power the hint system.
 *
 * Techniques, easiest first:
 *  1. single        – a row, column or region has exactly one open cell left.
 *  2. confinement   – a region's open cells all lie in one row/column (so the
 *                     rest of that row/column is out), or a row's/column's open
 *                     cells all lie in one region (so the rest of that region is out).
 *  3. neighborhood  – a crown on a cell would wipe out every open cell of some
 *                     other row, column or region, so that cell is out. The
 *                     most visible one is chosen (see `Reach`); a hidden one
 *                     is only used once no two-unit hall set is left.
 *  4. hallSet       – k regions whose open cells fit inside k rows (or columns)
 *                     own those rows; everything else in them is out. Also the
 *                     mirror: k rows confined to k regions.
 *  5. forcing       – assuming a crown on a cell and propagating techniques 1–4
 *                     leads to a contradiction, so that cell is out. The
 *                     shortest chain is chosen, and kept for the hint.
 *
 * Units are numbered: rows 0..N-1, columns N..2N-1, regions 2N..3N-1.
 */

export const TECHNIQUES: Technique[] = ['single', 'confinement', 'neighborhood', 'hallSet', 'forcing']
const TECHNIQUE_WEIGHT: Record<Technique, number> = {
  single: 1,
  confinement: 3,
  neighborhood: 6,
  hallSet: 12,
  forcing: 30,
}

export type UnitKind = 'row' | 'column' | 'region'

/**
 * How a neighborhood probe reaches the cells it wipes out, easiest to see first:
 * it touches all of them; some share its row or column instead; or some are
 * only out because they belong to its region.
 */
export type Reach = 'touch' | 'line' | 'region'
const REACHES: Reach[] = ['touch', 'line', 'region']
/** Most cells a touch-or-line wipe-out may span and still count as visible. */
const VISIBLE_LINE_CELLS = 3

export interface Deduction {
  technique: Technique
  /** Cell that must hold a crown. */
  place?: number
  /** Cells that cannot hold a crown. */
  eliminate: number[]
  /** Units the reasoning is about (shown highlighted in hints). */
  units: number[]
  /** Units that lose cells as a consequence (for hallSet/confinement). */
  targetUnits?: number[]
  /** For neighborhood/forcing: the cell being tested. */
  probe?: number
  /** For neighborhood: how the probe reaches the wiped-out cells. */
  reach?: Reach
  /** For neighborhood: too spread out to spot at a glance. */
  hidden?: boolean
  /** For forcing: the deductions that follow the assumed crown, ending in the contradiction. */
  chain?: Deduction[]
}

export interface LogicContext {
  size: number
  regions: readonly number[]
  unitCells: number[][]
  /** Units of each cell: [row, column, region]. */
  cellUnits: [number, number, number][]
}

export interface LogicState {
  cand: Uint8Array
  crown: Uint8Array
  done: Uint8Array
}

export function createContext(board: Board): LogicContext {
  const { size, regions } = board
  const unitCells: number[][] = []
  for (let r = 0; r < size; r++) unitCells.push(Array.from({ length: size }, (_, c) => r * size + c))
  for (let c = 0; c < size; c++) unitCells.push(Array.from({ length: size }, (_, r) => r * size + c))
  unitCells.push(...regionCells(board))
  const cellUnits = regions.map(
    (id, cell) => [Math.floor(cell / size), size + (cell % size), 2 * size + id] as [number, number, number],
  )
  return { size, regions, unitCells, cellUnits }
}

export function unitKind(ctx: LogicContext, unit: number): UnitKind {
  return unit < ctx.size ? 'row' : unit < 2 * ctx.size ? 'column' : 'region'
}

/** Index of the unit within its kind (row number, column number, region id). */
export const unitIndex = (ctx: LogicContext, unit: number) => unit % ctx.size

export function createState(ctx: LogicContext): LogicState {
  const n = ctx.size * ctx.size
  return { cand: new Uint8Array(n).fill(1), crown: new Uint8Array(n), done: new Uint8Array(3 * ctx.size) }
}

export const cloneState = (s: LogicState): LogicState => ({
  cand: s.cand.slice(),
  crown: s.crown.slice(),
  done: s.done.slice(),
})

/** Cells a crown on `cell` rules out, restricted to current candidates. */
function crownEliminations(ctx: LogicContext, state: LogicState, cell: number): number[] {
  const out = new Set<number>()
  for (const u of ctx.cellUnits[cell]) for (const c of ctx.unitCells[u]) if (state.cand[c]) out.add(c)
  for (const c of neighbors8(cell, ctx.size)) if (state.cand[c]) out.add(c)
  out.delete(cell)
  return [...out]
}

export function placeCrown(ctx: LogicContext, state: LogicState, cell: number) {
  for (const c of crownEliminations(ctx, state, cell)) state.cand[c] = 0
  state.cand[cell] = 0
  state.crown[cell] = 1
  for (const u of ctx.cellUnits[cell]) state.done[u] = 1
}

export function applyDeduction(ctx: LogicContext, state: LogicState, d: Deduction) {
  for (const c of d.eliminate) state.cand[c] = 0
  if (d.place !== undefined) placeCrown(ctx, state, d.place)
}

export const isSolved = (_ctx: LogicContext, state: LogicState) => state.done.every(Boolean)

/** A unit that still needs a crown but has no open cells left. */
export function hasContradiction(ctx: LogicContext, state: LogicState): boolean {
  for (let u = 0; u < ctx.unitCells.length; u++) {
    if (state.done[u]) continue
    if (!ctx.unitCells[u].some((c) => state.cand[c])) return true
  }
  return false
}

function openCells(ctx: LogicContext, state: LogicState, unit: number): number[] {
  return ctx.unitCells[unit].filter((c) => state.cand[c])
}

/** Bitmask of the units of `kind` (0 row, 1 column, 2 region) that `cells` touch. */
function unitMask(ctx: LogicContext, cells: readonly number[], kind: 0 | 1 | 2): number {
  let mask = 0
  for (const c of cells) mask |= 1 << unitIndex(ctx, ctx.cellUnits[c][kind])
  return mask
}

const popcount = (x: number) => {
  let n = 0
  while (x) {
    x &= x - 1
    n++
  }
  return n
}

const bitIndices = (mask: number) => {
  const out: number[] = []
  for (let i = 0; mask; i++, mask >>>= 1) if (mask & 1) out.push(i)
  return out
}

function findSingle(ctx: LogicContext, state: LogicState): Deduction | null {
  // Regions first: "this region has one cell left" reads most naturally.
  const order = [...ctx.unitCells.keys()].sort((a, b) => Number(b >= 2 * ctx.size) - Number(a >= 2 * ctx.size))
  for (const u of order) {
    if (state.done[u]) continue
    const open = openCells(ctx, state, u)
    if (open.length === 1) return { technique: 'single', place: open[0], eliminate: [], units: [u] }
  }
  return null
}

function findConfinement(ctx: LogicContext, state: LogicState): Deduction | null {
  const n = ctx.size
  // A region whose open cells share one row/column claims that row/column.
  for (let id = 0; id < n; id++) {
    const u = 2 * n + id
    if (state.done[u]) continue
    const open = openCells(ctx, state, u)
    for (const kind of [0, 1] as const) {
      const mask = unitMask(ctx, open, kind)
      if (popcount(mask) !== 1) continue
      const line = bitIndices(mask)[0] + kind * n
      const eliminate = openCells(ctx, state, line).filter((c) => ctx.regions[c] !== id)
      if (eliminate.length) return { technique: 'confinement', eliminate, units: [u], targetUnits: [line] }
    }
  }
  // A row/column whose open cells sit in one region owns that region.
  for (let line = 0; line < 2 * n; line++) {
    if (state.done[line]) continue
    const open = openCells(ctx, state, line)
    const mask = unitMask(ctx, open, 2)
    if (popcount(mask) !== 1) continue
    const region = 2 * n + bitIndices(mask)[0]
    const lineSet = new Set(ctx.unitCells[line])
    const eliminate = openCells(ctx, state, region).filter((c) => !lineSet.has(c))
    if (eliminate.length) return { technique: 'confinement', eliminate, units: [line], targetUnits: [region] }
  }
  return null
}

/**
 * The most visible neighborhood deduction: closest reach first, then the
 * fewest wiped-out cells. With `visibleOnly`, hidden ones are skipped.
 */
function findNeighborhood(ctx: LogicContext, state: LogicState, visibleOnly: boolean): Deduction | null {
  const n = ctx.size
  const open: number[][] = ctx.unitCells.map((_, u) => (state.done[u] ? [] : openCells(ctx, state, u)))
  let best: { cell: number; unit: number; reach: number; size: number } | null = null
  for (let cell = 0; cell < n * n; cell++) {
    if (!state.cand[cell]) continue
    const touch = new Set(neighbors8(cell, n))
    const own = ctx.cellUnits[cell]
    for (let u = 0; u < ctx.unitCells.length; u++) {
      if (!open[u].length || own.includes(u)) continue
      const reach = reachOver(ctx, own, touch, open[u])
      if (reach < 0) continue
      const size = open[u].length
      if (visibleOnly && isHidden(reach, size)) continue
      if (!best || reach < best.reach || (reach === best.reach && size < best.size)) best = { cell, unit: u, reach, size }
    }
  }
  if (!best) return null
  return {
    technique: 'neighborhood',
    eliminate: [best.cell],
    units: [best.unit],
    probe: best.cell,
    reach: REACHES[best.reach],
    hidden: isHidden(best.reach, best.size),
  }
}

/**
 * How a crown reaches every one of `open` (an index into REACHES): only by
 * touching, also by sharing a row or column, or also by sharing a region.
 * -1 if some cell is out of its reach. `own`: the crown cell's units;
 * `touch`: the cells around it.
 */
function reachOver(ctx: LogicContext, own: readonly number[], touch: ReadonlySet<number>, open: readonly number[]): number {
  let reach = 0
  for (const c of open) {
    const units = ctx.cellUnits[c]
    const r = touch.has(c) ? 0 : units[0] === own[0] || units[1] === own[1] ? 1 : units[2] === own[2] ? 2 : -1
    if (r < 0) return -1
    reach = Math.max(reach, r)
  }
  return reach
}

/**
 * Every open cell outside `unit` whose crown would rule out all of the unit's
 * open cells within `reach`: the cells a neighborhood step rules out together.
 * The solver takes one at a time; a hint shows them all.
 */
export function wipeOutProbes(ctx: LogicContext, state: LogicState, unit: number, reach: Reach): number[] {
  const open = openCells(ctx, state, unit)
  const max = REACHES.indexOf(reach)
  const out: number[] = []
  for (let cell = 0; cell < ctx.size * ctx.size; cell++) {
    const own = ctx.cellUnits[cell]
    if (!state.cand[cell] || own.includes(unit)) continue
    const r = reachOver(ctx, own, new Set(neighbors8(cell, ctx.size)), open)
    if (r >= 0 && r <= max) out.push(cell)
  }
  return out
}

const isHidden = (reach: number, size: number) => reach === 2 || (reach === 1 && size > VISIBLE_LINE_CELLS)

function* combinations(items: readonly number[], k: number, start = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield acc.slice()
    return
  }
  for (let i = start; i <= items.length - (k - acc.length); i++) {
    acc.push(items[i])
    yield* combinations(items, k, i + 1, acc)
    acc.pop()
  }
}

/** Hall sets of `minK` to `maxK` units (capped at half the open units). */
function findHallSet(ctx: LogicContext, state: LogicState, minK: number, maxK: number): Deduction | null {
  const n = ctx.size
  // Groups: k units of kind A whose open cells span exactly k units of kind B.
  // Then those k B-units belong to the A-group; other A cells inside them are out.
  // Checking k up to half the open units suffices: a group of size k in one
  // direction is equivalent to the complementary group in the mirror direction.
  const pairs: [0 | 1 | 2, 0 | 1 | 2][] = [
    [2, 0],
    [2, 1],
    [0, 2],
    [1, 2],
  ]
  for (const [a, b] of pairs) {
    const aUnits = Array.from({ length: n }, (_, i) => a * n + i).filter((u) => !state.done[u])
    const masks = new Map(aUnits.map((u) => [u, unitMask(ctx, openCells(ctx, state, u), b)]))
    const kMax = Math.min(maxK, Math.floor(aUnits.length / 2))
    for (let k = minK; k <= kMax; k++) {
      for (const group of combinations(aUnits, k)) {
        let mask = 0
        for (const u of group) mask |= masks.get(u)!
        if (popcount(mask) !== k) continue
        const groupSet = new Set(group)
        const targets = bitIndices(mask).map((i) => b * n + i)
        const eliminate: number[] = []
        for (const t of targets) {
          for (const c of openCells(ctx, state, t)) if (!groupSet.has(ctx.cellUnits[c][a])) eliminate.push(c)
        }
        if (eliminate.length) return { technique: 'hallSet', eliminate, units: group, targetUnits: targets }
      }
    }
  }
  return null
}

type Finder = (ctx: LogicContext, state: LogicState) => Deduction | null
/**
 * Techniques 1–4, easiest first. Hidden neighborhood steps rank between
 * two-unit hall sets and larger ones, which are harder to spot than either.
 */
const BASIC_FINDERS: Finder[] = [
  findSingle,
  findConfinement,
  (ctx, state) => findNeighborhood(ctx, state, true),
  (ctx, state) => findHallSet(ctx, state, 2, 2),
  (ctx, state) => findNeighborhood(ctx, state, false),
  (ctx, state) => findHallSet(ctx, state, 3, Infinity),
]

/**
 * Applies techniques 1–4 for at most `maxSteps` deductions. Returns the steps
 * taken if they end in a contradiction, or null if they don't (in time).
 */
function chainToContradiction(ctx: LogicContext, state: LogicState, maxSteps: number): Deduction[] | null {
  const steps: Deduction[] = []
  for (;;) {
    if (hasContradiction(ctx, state)) return steps
    if (steps.length >= maxSteps || isSolved(ctx, state)) return null
    let d: Deduction | null = null
    for (const f of BASIC_FINDERS) if ((d = f(ctx, state))) break
    if (!d) return null
    steps.push(d)
    applyDeduction(ctx, state, d)
  }
}

/**
 * The forcing step with the shortest chain, then the easiest techniques along
 * it. Once a chain is found, later trials stop at its length, which keeps the
 * search about as cheap as taking the first one.
 */
function findForcing(ctx: LogicContext, state: LogicState): Deduction | null {
  let best: { cell: number; chain: Deduction[]; effort: number; trial: LogicState } | null = null
  for (let cell = 0; cell < ctx.size * ctx.size; cell++) {
    if (!state.cand[cell]) continue
    const trial = cloneState(state)
    placeCrown(ctx, trial, cell)
    const chain = chainToContradiction(ctx, trial, best ? best.chain.length : Infinity)
    if (!chain) continue
    const effort = chain.reduce((sum, d) => sum + TECHNIQUE_WEIGHT[d.technique], 0)
    if (!best || chain.length < best.chain.length || effort < best.effort) best = { cell, chain, effort, trial }
  }
  if (!best) return null
  const { trial } = best
  const stuck = ctx.unitCells.findIndex((cells, u) => !trial.done[u] && !cells.some((c) => trial.cand[c]))
  return { technique: 'forcing', eliminate: [best.cell], units: [stuck], probe: best.cell, chain: best.chain }
}

const FINDERS: Finder[] = [...BASIC_FINDERS, findForcing]

/**
 * The easiest deduction each finder sees, in the solver's order, with forcing
 * only once nothing else is left (it's slow). The solver takes the first; tips
 * look further, to introduce a pattern wherever it first turns up.
 */
export function deductionsOfEachKind(ctx: LogicContext, state: LogicState): Deduction[] {
  const found = BASIC_FINDERS.map((f) => f(ctx, state)).filter((d): d is Deduction => d !== null)
  if (found.length) return found
  const forcing = findForcing(ctx, state)
  return forcing ? [forcing] : []
}

/** The easiest deduction available, or null if the solver is stuck. */
export function nextDeduction(ctx: LogicContext, state: LogicState): Deduction | null {
  for (const f of FINDERS) {
    const d = f(ctx, state)
    if (d) return d
  }
  return null
}

export interface LogicalSolveResult {
  solved: boolean
  rating: DifficultyRating
  /** Crown cells in the logical solution (when solved). */
  crowns: number[]
}

/** Solves from scratch using only logic. `solved: false` means guessing is required. */
export function solveLogically(board: Board): LogicalSolveResult {
  const ctx = createContext(board)
  const state = createState(ctx)
  const counts: Record<Technique, number> = { single: 0, confinement: 0, neighborhood: 0, hallSet: 0, forcing: 0 }
  let hardest = 0
  let largestHallSet = 0
  let hiddenNeighborhood = 0
  let longestChain = 0
  let solved = false
  for (;;) {
    if (isSolved(ctx, state)) {
      solved = true
      break
    }
    if (hasContradiction(ctx, state)) break
    const d = nextDeduction(ctx, state)
    if (!d) break
    counts[d.technique]++
    hardest = Math.max(hardest, TECHNIQUES.indexOf(d.technique))
    if (d.technique === 'hallSet') largestHallSet = Math.max(largestHallSet, d.units.length)
    if (d.hidden) hiddenNeighborhood++
    if (d.chain) longestChain = Math.max(longestChain, d.chain.length)
    applyDeduction(ctx, state, d)
  }
  const score = TECHNIQUES.reduce((sum, t) => sum + counts[t] * TECHNIQUE_WEIGHT[t], 0)
  const crowns = [...state.crown.keys()].filter((c) => state.crown[c])
  return { solved, rating: { hardest: TECHNIQUES[hardest], counts, largestHallSet, hiddenNeighborhood, longestChain, score }, crowns }
}
