<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CompletedLevel } from '../game/persistence'
import type { LevelConfig } from '../engine/progression'
import { DIFFICULTY_LABELS as LABELS } from '../engine/types'
import type { EndlessTier } from '../game/endless'
import { formatTime } from '../ui/format'
import { ratingFor } from '../game/rating'
import { sound } from '../game/audio'
import { FLIGHT_MS, finale, finaleTimeline } from '../game/finale'
import { upNext } from '../game/upnext'

/**
 * `mode`: a progression level moves on to the next one; an endless puzzle
 * offers another in its `tier`, or the way back; a replay, the daily puzzle or
 * a dev sandbox puzzle returns to the player's level (`next`). `regions` sets
 * the length of the board's part of the win sequence, which the card waits
 * for. `unlock` names an Endless tier this solve opened; `endlessStats` are
 * the tier's totals after an endless solve. `unlocked`: the Endless tiers
 * open so far, so the next level can say when solving it opens one.
 * `autoCross`: still locked, just unlocked by this solve, or open.
 */
const props = defineProps<{
  record: CompletedLevel
  next: LevelConfig
  mode: 'progression' | 'replay' | 'daily' | 'endless' | 'custom'
  regions: number
  unlock: { tier: EndlessTier; first: boolean } | null
  tier: EndlessTier | null
  endlessStats: { solved: number; bestMs: number | null; best: 'first' | 'faster' | null } | null
  unlocked: EndlessTier[]
  autoCross: 'locked' | 'new' | 'open'
}>()
const ahead = computed(() => upNext(props.next.level, props.unlocked, props.autoCross === 'locked'))
const emit = defineEmits<{ next: []; back: [] }>()
const overlay = ref<HTMLElement | null>(null)
const card = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const slotEls: (SVGSVGElement | null)[] = []
const flyerEls: (SVGSVGElement | null)[] = []

const time = computed(() => formatTime(props.record.timeMs))
const rating = computed(() => ratingFor(props.record.mistakes, props.record.hints))
const TAGLINES = {
  3: 'Flawless. Not a single slip.',
  2: 'Nicely done. One more crown for a clean solve.',
  1: 'Solved! Fewer slips earn more crowns.',
}
const heading = computed(() => {
  if (props.mode === 'custom') return 'Puzzle complete'
  if (props.mode === 'daily') return 'Daily puzzle complete'
  if (props.mode === 'endless' && props.tier) return `${LABELS[props.tier]} puzzle complete`
  return `Level ${props.record.level} complete`
})

/**
 * The three crown slots: the middle one upright, the outer two smaller and
 * tilted. `x` places the slot's left edge from the card's centre (px). Slots
 * are placed by position, not translate, so scaling a crown keeps it in place.
 */
const SLOTS = [
  { x: -77, top: 14, rotate: -14, scale: 0.72 },
  { x: -32, top: 0, rotate: 0, scale: 1 },
  { x: 13, top: 14, rotate: 14, scale: 0.72 },
]
const CROWN_PX = 64
/** A skipped sequence still lets the card land before it takes taps. */
const SKIP_ENTRANCE_MS = 300

const timeline = finaleTimeline(props.regions)
const mountedAt = performance.now()
/** Inert until the entrance finishes, so the tap that won (or skipped) can't land on "Next level". */
const ready = ref(false)
/**
 * A press that began on the ready card. A tap that started earlier (and was
 * held through the entrance) still ends in a click here, which must not count.
 */
let pressedWhileReady = false

// The overlay only takes pointer events once ready.
function onPress() {
  pressedWhileReady = true
}

function onAction(e: MouseEvent, action: 'next' | 'back') {
  // detail 0: activated from the keyboard.
  if (e.detail !== 0 && !pressedWhileReady) return
  if (action === 'next') emit('next')
  else emit('back')
}
/** Skipped before the card showed: it enters quickly instead of on the sequence's schedule. */
const quickEntrance = ref(false)
/** Earned crowns that have landed (they land in order). */
const landed = ref(0)
/** Landed without a flight, after a skip. */
const settledQuietly = ref(false)

let timers: ReturnType<typeof setTimeout>[] = []
const flights: Animation[] = []

function enter() {
  ready.value = true
  // Focus after the entrance so screen readers land on the action.
  button.value?.focus({ preventScroll: true })
}

function center(r: DOMRect) {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

/** The i-th crown at stake leaves the top bar and arcs into its slot on the card. */
function fly(i: number) {
  finale.departed = i + 1
  const from = document.querySelector(`[data-stake="${i}"]`)
  const slot = slotEls[i]
  const flyer = flyerEls[i]
  if (!from || !slot || !flyer || !overlay.value) return land(i)
  const origin = overlay.value.getBoundingClientRect()
  const fromRect = from.getBoundingClientRect()
  const a = center(fromRect)
  const b = center(slot.getBoundingClientRect())
  const { rotate, scale } = SLOTS[i]
  // Up and out to an apex, fanning to each slot's side, then dropping in.
  const mid = { x: (a.x + b.x) / 2 + (i - 1) * 28, y: (a.y + b.y) / 2 - 60 }
  const at = (p: { x: number; y: number }, s: number, r: number) =>
    `translate(${p.x - origin.left - CROWN_PX / 2}px, ${p.y - origin.top - CROWN_PX / 2}px) rotate(${r}deg) scale(${s})`
  const flight = flyer.animate(
    [
      // Rise slowing into the apex, then fall speeding up into the slot, so it lands with weight.
      { transform: at(a, fromRect.width / CROWN_PX, 0), opacity: 1, easing: 'cubic-bezier(0.25, 0.6, 0.45, 1)' },
      { transform: at(mid, scale * 1.15, rotate / 2), opacity: 1, offset: 0.5, easing: 'cubic-bezier(0.55, 0, 0.85, 0.45)' },
      { transform: at(b, scale, rotate), opacity: 1 },
    ],
    // Held on the last frame until the slot's crown has rendered underneath it.
    { duration: FLIGHT_MS, fill: 'forwards' },
  )
  flights.push(flight)
  flight.onfinish = () => land(i, flight)
}

async function land(i: number, flight?: Animation) {
  landed.value = i + 1
  sound.play('rate', i)
  card.value?.animate([{ translate: '0 0' }, { translate: '0 2px' }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' })
  await nextTick()
  flight?.cancel()
}

/** Skip: everything jumps to its final state, without the remaining chimes. */
function finishNow() {
  timers.forEach(clearTimeout)
  timers = []
  flights.forEach((f) => f.cancel())
  if (landed.value < rating.value) settledQuietly.value = true
  landed.value = rating.value
  finale.departed = rating.value
  if (ready.value) return
  quickEntrance.value = performance.now() - mountedAt < timeline.cardAt
  timers.push(setTimeout(enter, SKIP_ENTRANCE_MS))
}

onMounted(() => {
  if (finale.skipped) return finishNow()
  timers.push(setTimeout(enter, timeline.readyAt))
  for (let i = 0; i < rating.value; i++) timers.push(setTimeout(() => fly(i), timeline.awardAt(i)))
})
watch(
  () => finale.skipped,
  (skipped) => skipped && finishNow(),
)
onBeforeUnmount(() => {
  timers.forEach(clearTimeout)
  flights.forEach((f) => f.cancel())
})
</script>

<template>
  <div
    ref="overlay"
    class="overlay"
    :class="{ ready, quick: quickEntrance }"
    @pointerdown="onPress"
    :style="{ '--card-at': `${timeline.cardAt}ms` }"
    role="dialog"
    aria-modal="true"
    aria-labelledby="complete-title"
  >
    <div ref="card" class="card">
      <div class="crowns" role="img" data-testid="earned-rating" :aria-label="`${rating} of 3 crowns`">
        <svg
          v-for="(slot, i) in SLOTS"
          :key="i"
          :ref="(el) => (slotEls[i] = el as SVGSVGElement | null)"
          class="c"
          :class="i >= rating ? 'unearned' : i < landed ? ['landed', { quiet: settledQuietly }] : 'waiting'"
          :style="{ top: `${slot.top}px`, left: `calc(50% + ${slot.x}px)`, transform: `rotate(${slot.rotate}deg) scale(${slot.scale})` }"
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <use href="#i-crown" />
        </svg>
      </div>
      <h2 id="complete-title">{{ heading }}</h2>
      <p class="tagline">{{ TAGLINES[rating] }}</p>
      <dl class="stats">
        <div>
          <dt>Time</dt>
          <dd>{{ time }}</dd>
        </div>
        <div>
          <dt>Mistakes</dt>
          <dd>{{ record.mistakes }}</dd>
        </div>
        <div>
          <dt>Hints</dt>
          <dd>{{ record.hints }}</dd>
        </div>
      </dl>
      <!-- Space is kept from the start, so the button doesn't move when the row appears. -->
      <div
        v-if="unlock"
        class="unlock"
        :class="{ shown: landed >= rating, first: unlock.first }"
        data-testid="endless-unlock"
        :aria-hidden="landed < rating"
      >
        <template v-if="unlock.first">
          <span class="unlock-mark" aria-hidden="true">∞</span>
          <span class="unlock-text">
            <strong>New: Endless</strong>
            <span>As many {{ LABELS[unlock.tier] }} puzzles as you like. Find it under Levels.</span>
          </span>
        </template>
        <template v-else>
          <span class="unlock-mark" aria-hidden="true">∞</span>
          <strong>Endless {{ LABELS[unlock.tier] }} unlocked</strong>
        </template>
      </div>
      <div
        v-if="autoCross === 'new'"
        class="unlock"
        :class="{ shown: landed >= rating }"
        data-testid="auto-cross-unlock"
        :aria-hidden="landed < rating"
      >
        <svg class="unlock-crown" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#i-cross" /></svg>
        <span class="unlock-text">
          <strong>New: Auto-cross</strong>
          <span>It crosses out every cell a crown rules out. Switch it on in Settings.</span>
        </span>
      </div>
      <div
        v-if="endlessStats?.best"
        class="unlock"
        :class="{ shown: landed >= rating }"
        data-testid="new-best"
        :aria-hidden="landed < rating"
      >
        <svg class="unlock-crown" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><use href="#i-crown" /></svg>
        <strong>{{ endlessStats.best === 'first' ? 'Best time set: your first flawless solve' : 'New best time' }}</strong>
      </div>
      <button ref="button" type="button" class="btn btn-gold next" data-testid="next-level" data-sound="confirm" @click="onAction($event, 'next')">
        {{ mode === 'progression' ? 'Next level' : mode === 'endless' ? 'Next puzzle' : `Back to level ${next.level}` }}
      </button>
      <button v-if="mode === 'endless'" type="button" class="back" data-sound="confirm" @click="onAction($event, 'back')">
        Back to level {{ next.level }}
      </button>
      <p v-if="mode === 'endless' && endlessStats && tier" class="upnext" data-testid="endless-stats">
        {{ endlessStats.solved }} {{ LABELS[tier] }} {{ endlessStats.solved === 1 ? 'puzzle' : 'puzzles' }} solved<template
          v-if="endlessStats.bestMs !== null"
        > · best {{ formatTime(endlessStats.bestMs) }}</template>
      </p>
      <p v-else class="upnext" data-testid="up-next">
        {{ ahead.line }}<template v-if="mode === 'progression' && ahead.note"><br /><span class="upnext-note">{{ ahead.note }}</span></template>
      </p>
    </div>
    <svg
      v-for="i in rating"
      :key="i"
      :ref="(el) => (flyerEls[i - 1] = el as SVGSVGElement | null)"
      class="flyer"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <use href="#i-crown" />
    </svg>
  </div>
</template>

<style scoped>
.overlay {
  /* Absolute, not fixed: covers #app, which in iPhone Safari's full screen is
     the visible part of the page (style.css), where fixed layers take taps off target. */
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 24px max(16px, env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  background: color-mix(in srgb, var(--bg) 55%, transparent);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  animation: fade 0.4s ease-out var(--card-at) both;
  pointer-events: none;
}
.overlay.ready {
  pointer-events: auto;
}
.card {
  width: min(100%, 360px);
  background: var(--surface);
  border-radius: 32px;
  padding: 30px 26px 22px;
  text-align: center;
  box-shadow: var(--shadow-lg);
  animation: rise 0.55s var(--ease-spring) calc(var(--card-at) + 50ms) both;
}
.overlay.quick {
  animation: fade 0.2s ease-out both;
}
.quick .card {
  animation: rise 0.3s var(--ease-out) both;
}
.crowns {
  position: relative;
  height: 70px;
  margin-bottom: 8px;
}
.c,
.flyer {
  width: 64px;
  height: 64px;
  filter: drop-shadow(0 4px 6px var(--crown-shadow));
}
.c {
  position: absolute;
  /* Squash from the base, where the crown lands. */
  transform-origin: 50% 85%;
}
.c.waiting {
  opacity: 0;
}
/* A landed crown squashes on impact and settles (individual scale/translate compose with the slot's transform). */
.c.landed {
  animation:
    stamp 0.4s ease-out both,
    bob 2.4s ease-in-out 0.5s infinite;
}
.c.landed.quiet {
  animation: bob 2.4s ease-in-out infinite;
}
.flyer {
  position: absolute;
  left: 0;
  top: 0;
  opacity: 0;
  pointer-events: none;
}
.c.unearned {
  filter: grayscale(1);
  opacity: 0.22;
}
h2 {
  margin: 0;
  font-size: 1.55rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.tagline {
  margin: 6px 0 18px;
  color: var(--ink-soft);
}
.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 0 0 22px;
  background: var(--bg);
  border-radius: 18px;
  padding: 12px 6px;
}
.stats div + div {
  border-left: 1px solid var(--line);
}
dt {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
dd {
  margin: 4px 0 0;
  font-size: 1.25rem;
  font-weight: 800;
}
.next {
  width: 100%;
  padding: 1rem;
  font-size: 1.08rem;
}
.unlock {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: -8px 0 18px;
  padding: 10px 14px;
  border-radius: 16px;
  background: linear-gradient(180deg, var(--gold-soft-top), var(--gold-soft-bottom));
  color: var(--gold-ink);
  text-align: left;
  font-size: 0.88rem;
  visibility: hidden;
}
.unlock.shown {
  visibility: visible;
  animation: rise 0.45s var(--ease-spring) both;
}
.unlock-mark {
  flex: none;
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1;
}
.unlock-crown {
  flex: none;
  width: 26px;
  height: 26px;
}
.unlock-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.35;
}
.back {
  appearance: none;
  border: 0;
  background: none;
  margin: 8px 0 -6px;
  padding: 8px 12px;
  border-radius: 12px;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink-soft);
  cursor: pointer;
}
.upnext {
  margin: 12px 0 0;
  font-size: 0.8rem;
  line-height: 1.5;
  color: var(--ink-faint);
}
.upnext-note {
  color: var(--ink-soft);
  font-weight: 600;
}
@keyframes fade {
  from {
    opacity: 0;
  }
}
@keyframes rise {
  from {
    transform: translateY(30px) scale(0.94);
    opacity: 0;
  }
}
@keyframes stamp {
  from {
    scale: 1;
  }
  25% {
    scale: 1.1 0.86;
    filter: drop-shadow(0 0 12px var(--glow));
  }
  60% {
    scale: 0.97 1.04;
  }
  to {
    scale: 1;
  }
}
@keyframes bob {
  50% {
    translate: 0 -4px;
  }
}
</style>
