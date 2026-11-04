import { findHint } from '../engine/hints'
import { colOf, neighbors8, rowOf } from '../engine/rules'
import type { Puzzle } from '../engine/types'
import { capitalize, TOUCH_WORDS, type InputWords } from '../ui/inputWords'

/**
 * The first-level walkthrough: a few guided moves that teach the rules and
 * the gestures on the player's own board, then hand over.
 *
 * It opens with a welcome card on the untouched board. Its button is the
 * player's first touch, which lets audio start before the first move (a
 * touch's press can't start it; the lift can).
 *
 * Each step is worked out from the board alone, so the walkthrough resumes
 * after a reload and steps back with undo. It starts from the puzzle's first
 * logical move: on an empty board that is always a region of one cell. After
 * that crown: cross out the rest of its row, its column and the cells touching
 * it, then place the crown those crosses force, then finish alone. Level 1 is
 * picked so each of these steps has something to do (levels.ts).
 */

export type GuideStepId = 'welcome' | 'crown' | 'row' | 'column' | 'touch' | 'next' | 'finish'

export interface GuideStep {
  id: GuideStepId
  message: string
  /** Cells the step is about (ringed on the board). */
  focus: number[]
  /** The cell to put a crown on. */
  place?: number
  /** The cells to cross out. */
  eliminate: number[]
}

const pick = (cells: number[], one: string, many: string) => (cells.length === 1 ? one : many)

const FINISH: GuideStep = {
  id: 'finish',
  message:
    "That's the idea. Finish the board: one crown in every row, column and color region. If you get stuck, Hint shows the next step, and How to play in Settings has the rules.",
  focus: [],
  eliminate: [],
}

const WELCOME: GuideStep = {
  id: 'welcome',
  message: "Welcome to Crowndoku! Every row, column and color region needs exactly one crown. Let's learn by playing this first board.",
  focus: [],
  eliminate: [],
}

/**
 * The step a first-time player is on, from their crowns and their own
 * crosses (misses included), and whether they've started from the welcome
 * card. Once the guided moves are done it is 'finish'.
 */
export function walkthroughStep(
  puzzle: Puzzle,
  crowns: readonly number[],
  crosses: readonly number[],
  started = true,
  words: InputWords = TOUCH_WORDS,
): GuideStep {
  if (!started && !crowns.length && !crosses.length) return WELCOME
  const tap = words.tap
  const Tap = capitalize(tap)
  const doubleTap = words.doubleTap
  const DoubleTap = capitalize(doubleTap)
  const n = puzzle.size
  const crownSet = new Set(crowns)
  const crossSet = new Set(crosses)
  const open = (cells: number[]) => cells.filter((c) => !crownSet.has(c) && !crossSet.has(c))

  const first = findHint(puzzle, [], [])
  if (first.kind !== 'deduction' || first.place === undefined) return FINISH
  const anchor = first.place

  if (!crownSet.has(anchor)) {
    return {
      id: 'crown',
      message: crossSet.has(anchor)
        ? `A single ${tap} marks a cell as ruled out. ${Tap} it again to clear the mark, then ${doubleTap} it quickly to place a crown.`
        : `Every row, column and color region gets exactly one crown. This color region has only one cell, so its crown goes here. ${DoubleTap} it to place the crown.`,
      focus: first.focus,
      place: anchor,
      eliminate: [],
    }
  }

  const row = [...Array(n).keys()].map((c) => rowOf(anchor, n) * n + c)
  const column = [...Array(n).keys()].map((r) => r * n + colOf(anchor, n))
  const touching = neighbors8(anchor, n)
  const steps: [GuideStepId, number[], number[], (left: number[]) => string][] = [
    ['row', row, row, (left) => `A crown rules out the rest of its row. ${pick(left, `${Tap} the marked cell to cross it out.`, 'Drag along the row to cross those cells out.')}`],
    ['column', column, column, (left) => `It rules out the rest of its column too. ${pick(left, `${Tap} the marked cell to cross it out.`, 'Drag down the column to cross them out.')}`],
    ['touch', touching, [anchor, ...touching], (left) => `Crowns never touch, not even diagonally. ${pick(left, `${Tap} the marked cell to cross it out.`, `${Tap} each marked cell to cross it out.`)}`],
  ]
  for (const [id, cells, focus, text] of steps) {
    const left = open(cells)
    if (left.length) return { id, message: text(left), focus, eliminate: left }
  }

  const next = findHint(puzzle, [anchor], [])
  if (next.kind !== 'deduction' || next.place === undefined || crownSet.has(next.place)) return FINISH
  const unit = next.deduction.units[0]
  const message =
    unit >= 2 * n
      ? `Your crosses have left this color region with just one open cell, so its crown goes there. ${DoubleTap} it.`
      : `${next.message} ${DoubleTap} it.`
  return { id: 'next', message, focus: next.focus, place: next.place, eliminate: [] }
}
