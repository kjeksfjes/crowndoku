import { reactive } from 'vue'
import { sound } from './audio'

/**
 * The win sequence, shared by the board (the resolve), the completion card
 * (the award) and the top bar (crowns leaving for the card).
 *
 * 0. A short hold, so the winning crown lands before anything moves.
 * 1. Region by region, in a wave from the top left (GameBoard orders them):
 *    its crosses fade, it merges into one solid shape, and as it settles a
 *    sheen spreads from its crown with a bell note. A chord follows the last.
 * 2. The card rises and the crowns still at stake fly from the top bar into it.
 *
 * Any tap or key skips to the end; reduced motion starts there. All times
 * are ms from the winning crown.
 */

/** The hold before the board starts to resolve. */
const FINALE_HOLD_MS = 100
/** Between one region's turn and the next's. */
const REGION_STEP_MS = 120
/** A region's crosses fade just before it merges (GameBoard). */
export const FADE_MS = 150
/** How long a region takes to merge (GameBoard's transitions). */
export const MERGE_MS = 450
/** A region's sheen and note come as its merge settles. */
const SHEEN_AFTER_MERGE_MS = 320
const CHORD_GAP_MS = 120
const CARD_GAP_MS = 250
/** The card's rise (CompletionCard `rise`) has settled by then. */
const CARD_SETTLE_MS = 560
const AWARD_STEP_MS = 320
export const FLIGHT_MS = 520
/** The card takes taps once it has risen. */
const READY_AFTER_MS = 300

export function finaleTimeline(regions: number) {
  /** When the k-th region's crosses start to fade. */
  const fadeAt = (k: number) => FINALE_HOLD_MS + k * REGION_STEP_MS
  /** When the k-th region starts to merge. */
  const mergeAt = (k: number) => fadeAt(k) + FADE_MS
  /** When the k-th region's sheen and note come (and its crown hops). */
  const regionAt = (k: number) => mergeAt(k) + SHEEN_AFTER_MERGE_MS
  const chordAt = regionAt(regions - 1) + CHORD_GAP_MS
  const cardAt = chordAt + CARD_GAP_MS
  /** When the i-th crown leaves the top bar; it lands FLIGHT_MS later. */
  const awardAt = (i: number) => cardAt + CARD_SETTLE_MS + i * AWARD_STEP_MS
  return { fadeAt, mergeAt, regionAt, chordAt, cardAt, readyAt: cardAt + READY_AFTER_MS, awardAt }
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
