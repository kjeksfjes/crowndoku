import { reactive } from 'vue'
import { sound } from './audio'

/**
 * The win sequence, shared by the board (the resolve), the completion card
 * (the award) and the top bar (crowns leaving for the card).
 *
 * 0. A short hold, so the winning crown lands before anything moves.
 * 1. Crosses fade, then regions merge into solid shapes (GameBoard).
 * 2. Region by region, in crown order from the top row, a sheen spreads from
 *    the crown with a bell note; a chord follows the last one.
 * 3. The card rises and the crowns still at stake fly from the top bar into it.
 *
 * Any tap or key skips to the end; reduced motion starts there. All times
 * are ms from the winning crown.
 */

/** The hold before the board starts to resolve; GameBoard delays its transitions by it too. */
export const FINALE_HOLD_MS = 100
/** Once the merge (GameBoard: the hold plus 0.25 s, then 0.8 s) has mostly settled. */
const REGIONS_AT_MS = FINALE_HOLD_MS + 900
const REGION_STEP_MS = 110
const CHORD_GAP_MS = 120
const CARD_GAP_MS = 250
/** The card's rise (CompletionCard `rise`) has settled by then. */
const CARD_SETTLE_MS = 560
const AWARD_STEP_MS = 320
export const FLIGHT_MS = 520
/** The card takes taps once it has risen. */
const READY_AFTER_MS = 300

export function finaleTimeline(regions: number) {
  const regionAt = (k: number) => REGIONS_AT_MS + k * REGION_STEP_MS
  const chordAt = regionAt(regions - 1) + CHORD_GAP_MS
  const cardAt = chordAt + CARD_GAP_MS
  /** When the i-th crown leaves the top bar; it lands FLIGHT_MS later. */
  const awardAt = (i: number) => cardAt + CARD_SETTLE_MS + i * AWARD_STEP_MS
  return { regionAt, chordAt, cardAt, readyAt: cardAt + READY_AFTER_MS, awardAt }
}

export const finale = reactive({
  /** The player tapped through the sequence, or prefers reduced motion. */
  skipped: false,
  /** Crowns that have left the top bar for the card. */
  departed: 0,
})

let timers: ReturnType<typeof setTimeout>[] = []
let startedAt = 0
let chordPlayed = false
let running = false

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function playChord() {
  if (chordPlayed) return
  chordPlayed = true
  sound.play('complete')
}

export function startFinale(regions: number) {
  stopFinale()
  running = true
  startedAt = performance.now()
  chordPlayed = false
  finale.skipped = false
  finale.departed = 0
  if (reducedMotion()) return skipFinale()
  const t = finaleTimeline(regions)
  for (let k = 0; k < regions; k++) timers.push(setTimeout(() => sound.play('region'), t.regionAt(k)))
  timers.push(setTimeout(playChord, t.chordAt))
}

export function skipFinale() {
  if (!running || finale.skipped) return
  timers.forEach(clearTimeout)
  timers = []
  finale.skipped = true
  playChord()
}

export function stopFinale() {
  timers.forEach(clearTimeout)
  timers = []
  running = false
  finale.skipped = false
  finale.departed = 0
}

// Skipping: input that started after the winning crown. The winning tap's
// own events carry an earlier timestamp, even when they bubble here later.
function onInput(e: Event) {
  if (running && e.timeStamp > startedAt) skipFinale()
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', onInput, true)
  window.addEventListener('keydown', onInput, true)
}
