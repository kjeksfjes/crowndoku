import type { Puzzle } from './types'
import { createContext, createState, nextDeduction, placeCrown, unitIndex, unitKind, type Deduction, type LogicContext, type LogicState } from './logic'
import { solutionCells } from './rules'

/**
 * The pattern behind a step, finer than its technique: which way a
 * confinement or hall set runs, and how a neighborhood probe reaches the
 * cells it wipes out (touching just two, touching more, or by row, column or
 * region). Tips introduce each one (game/tips.ts).
 */
export type Pattern = 'single' | 'regionInLine' | 'lineInRegion' | 'touchPair' | 'touchMany' | 'reach' | 'hallRegions' | 'hallLines' | 'forcing'

export type Hint =
  | {
      kind: 'mistake'
      /** Cells of the row containing a wrong cross (the cross itself is not revealed). */
      focus: number[]
      message: string
    }
  | {
      kind: 'deduction'
      deduction: Deduction
      pattern: Pattern
      /** Cells of the units the reasoning is about. */
      focus: number[]
      /** Cells the hint crosses out. */
      eliminate: number[]
      place?: number
      probe?: number
      /** Crowns a forcing step's chain would place, in order (numbered on the board). */
      chain?: number[]
      message: string
      /** Where to look, without giving the step away: the first stage of a hint. */
      nudge: string
    }
  | {
      kind: 'reveal'
      place: number
      focus: number[]
      message: string
    }

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

function unitName(ctx: LogicContext, unit: number): string {
  const kind = unitKind(ctx, unit)
  if (kind === 'region') return 'the highlighted region'
  return `${kind} ${unitIndex(ctx, unit) + 1}`
}

function listUnits(ctx: LogicContext, units: number[]): string {
  const kind = unitKind(ctx, units[0])
  const nums = units.map((u) => unitIndex(ctx, u) + 1).sort((a, b) => a - b)
  const joined = nums.length === 1 ? `${nums[0]}` : `${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]}`
  return `${kind === 'row' ? plural(nums.length, 'row', 'rows') : plural(nums.length, 'column', 'columns')} ${joined}`
}

/** Points at the units a step is about and asks the question that finds it. */
function nudgeFor(ctx: LogicContext, d: Deduction): string {
  const [u] = d.units
  const regions = unitKind(ctx, u) === 'region'
  const where = d.units.length > 1 ? (regions ? 'the highlighted regions' : listUnits(ctx, d.units)) : unitName(ctx, u)
  switch (d.technique) {
    case 'single':
      return `Look at ${where}. How many open cells does it have left?`
    case 'confinement':
      return regions ? `Look at ${where}. Which row or column are all its open cells in?` : `Look at ${where}. Which region are all its open cells in?`
    case 'neighborhood':
      return `Look at ${where}. Is there a cell outside it whose crown would rule out all of its open cells?`
    case 'hallSet':
      return `Look at ${where} together. Which ${regions ? 'rows or columns' : 'regions'} do their open cells fit in?`
    case 'forcing':
      return `Look at ${where}. Imagine a crown on an open cell elsewhere and follow the rules: one such crown leaves it no room.`
  }
}

function explain(ctx: LogicContext, d: Deduction): string {
  switch (d.technique) {
    case 'single': {
      const u = d.units[0]
      const where = unitKind(ctx, u) === 'region' ? 'This region' : capitalize(unitName(ctx, u))
      return `${where} has only one open cell left, so its crown must go there.`
    }
    case 'confinement': {
      const [from] = d.units
      const [to] = d.targetUnits!
      if (unitKind(ctx, from) === 'region') {
        const line = unitName(ctx, to)
        return `Every open cell of the highlighted region lies in ${line}. Its crown will claim ${line}, so the marked cells can be crossed out.`
      }
      const line = unitName(ctx, from)
      return `Every open cell in ${line} (highlighted) belongs to the same region. That region's crown has to be in ${line}, so its marked cells elsewhere can be crossed out.`
    }
    case 'neighborhood': {
      const unit = unitName(ctx, d.units[0])
      const why =
        d.reach === 'touch'
          ? `would touch every open cell in ${unit}`
          : d.reach === 'line'
            ? `would touch, or share a row or column with, every open cell in ${unit}`
            : `would rule out every open cell in ${unit}: some by touching or lining up with them, the rest because they share its region`
      return `A crown on the marked cell ${why}. That leaves ${unit} no room for its crown, so the marked cell can be crossed out.`
    }
    case 'hallSet': {
      const k = d.units.length
      if (unitKind(ctx, d.units[0]) === 'region') {
        const lines = listUnits(ctx, d.targetUnits!)
        const word = unitKind(ctx, d.targetUnits![0]) === 'row' ? 'rows' : 'columns'
        return `These ${k} highlighted regions only have open cells in ${lines}. Their crowns will take all of those ${word}, so the marked cells can be crossed out.`
      }
      const lines = listUnits(ctx, d.units)
      return `The open cells in ${lines} (highlighted) all sit inside just ${k} regions. Those regions' crowns are used up there, so their marked cells elsewhere can be crossed out.`
    }
    case 'forcing':
      return explainForcing(ctx, d)
  }
}

/** Crowns forced along the chain are numbered on the board; the text walks through them. */
function explainForcing(ctx: LogicContext, d: Deduction): string {
  const stuck = unitName(ctx, d.units[0])
  const end = `That leaves ${stuck} with no room for its crown, so the marked cell can be crossed out.`
  const forced = d.chain!.filter((s) => s.place !== undefined)
  if (!forced.length) return `Imagine a crown on the marked cell: following the rules from there, ${stuck} runs out of open cells. ${end}`
  const lead = forced.length < d.chain!.length ? 'Then, crossing out as you go,' : 'Then'
  const where = (s: Deduction) => (unitKind(ctx, s.units[0]) === 'region' ? 'its region' : unitName(ctx, s.units[0]))
  let steps: string
  if (forced.length === 1) steps = `1 would be the only cell left in ${where(forced[0])}, so it gets a crown.`
  else if (forced.length <= 4) {
    const parts = forced.map((s, i) => (i === 0 ? `1 would be the only cell left in ${where(s)}` : `${i + 1} in ${where(s)}`))
    steps = `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}, so they all get crowns.`
  } else steps = `1 to ${forced.length} would each, in turn, be the only cell left in a row, column or region, so they all get crowns.`
  return `Imagine a crown on the marked cell. ${lead} ${steps} ${end}`
}

function patternOf(ctx: LogicContext, state: LogicState, d: Deduction): Pattern {
  const fromRegion = unitKind(ctx, d.units[0]) === 'region'
  switch (d.technique) {
    case 'single':
    case 'forcing':
      return d.technique
    case 'confinement':
      return fromRegion ? 'regionInLine' : 'lineInRegion'
    case 'hallSet':
      return fromRegion ? 'hallRegions' : 'hallLines'
    case 'neighborhood': {
      if (d.reach !== 'touch') return 'reach'
      const open = ctx.unitCells[d.units[0]].filter((c) => state.cand[c]).length
      return open === 2 ? 'touchPair' : 'touchMany'
    }
  }
}

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1)

/**
 * The next helpful step for the player, based on what is on the board.
 *
 * Correct crowns and the player's crosses define the candidate grid. A cross
 * on a solution cell would poison every deduction, so that is flagged first
 * (by row, without revealing the cell). Otherwise the logical solver supplies
 * the easiest deduction. Only if it is stuck is a solution cell revealed.
 */
export function findHint(puzzle: Puzzle, crowns: readonly number[], crosses: readonly number[]): Hint {
  const ctx = createContext(puzzle)
  const answer = solutionCells(puzzle.solution, puzzle.size)
  const answerSet = new Set(answer)

  const wrong = crosses.find((c) => answerSet.has(c))
  if (wrong !== undefined) {
    const row = Math.floor(wrong / puzzle.size)
    return {
      kind: 'mistake',
      focus: ctx.unitCells[row],
      message: `One of your crosses in row ${row + 1} is covering the spot where a crown belongs. Take another look at that row.`,
    }
  }

  const state = createState(ctx)
  for (const c of crowns) placeCrown(ctx, state, c)
  for (const c of crosses) state.cand[c] = 0

  const d = nextDeduction(ctx, state)
  if (d) {
    const focus = [...new Set(d.units.flatMap((u) => ctx.unitCells[u]))]
    return {
      kind: 'deduction',
      deduction: d,
      pattern: patternOf(ctx, state, d),
      focus,
      eliminate: d.eliminate,
      place: d.place,
      probe: d.probe,
      chain: d.chain?.flatMap((s) => (s.place === undefined ? [] : [s.place])),
      message: explain(ctx, d),
      nudge: nudgeFor(ctx, d),
    }
  }

  const crownRows = new Set(crowns.map((c) => Math.floor(c / puzzle.size)))
  const place = answer.find((_, row) => !crownRows.has(row))!
  return {
    kind: 'reveal',
    place,
    focus: [place],
    message: 'No simple step stands out from here, so here is a crown to get you moving again.',
  }
}
