<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CrownIcon from './CrownIcon.vue'
import type { CompletedLevel } from '../game/persistence'
import type { LevelConfig } from '../engine/progression'
import { ratingFor } from '../game/rating'
import { sound } from '../game/audio'

/**
 * `mode`: a progression level moves on to the next one; a replay or a dev
 * sandbox puzzle returns to the player's level (`next`).
 */
const props = defineProps<{ record: CompletedLevel; next: LevelConfig; mode: 'progression' | 'replay' | 'custom' }>()
defineEmits<{ next: [] }>()
const button = ref<HTMLButtonElement | null>(null)
/** Inert until the entrance finishes, so the tap that completed the board can't click "Next level". */
const ready = ref(false)

const time = computed(() => {
  const s = Math.round(props.record.timeMs / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const rating = computed(() => ratingFor(props.record.mistakes, props.record.hints))
const TAGLINES = {
  3: 'Flawless. Not a single slip.',
  2: 'Nicely done. One more crown for a clean solve.',
  1: 'Solved! Fewer slips earn more crowns.',
}
const ENTRANCE_MS = 1100
/** Earned crowns pop in one by one after the card lands, each with a chime. */
const REVEAL_START_MS = 1250
const REVEAL_STEP_MS = 320
const LABELS = { intro: 'Intro', easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' }

// Focus after the entrance animation so screen readers land on the action.
onMounted(() => {
  setTimeout(() => {
    ready.value = true
    button.value?.focus({ preventScroll: true })
  }, ENTRANCE_MS)
  for (let i = 0; i < rating.value; i++) setTimeout(() => sound.play('rate', i), REVEAL_START_MS + i * REVEAL_STEP_MS)
})
</script>

<template>
  <div class="overlay" :class="{ ready }" role="dialog" aria-modal="true" aria-labelledby="complete-title">
    <div class="card">
      <div class="crowns" role="img" data-testid="earned-rating" :aria-label="`${rating} of 3 crowns`">
        <CrownIcon
          v-for="i in 3"
          :key="i"
          class="c"
          :class="[`c${i}`, i <= rating ? 'earned' : 'unearned']"
          :style="{ '--delay': `${REVEAL_START_MS + (i - 1) * REVEAL_STEP_MS}ms` }"
        />
      </div>
      <h2 id="complete-title">{{ mode === 'custom' ? 'Puzzle complete' : `Level ${record.level} complete` }}</h2>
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
      <button ref="button" type="button" class="btn btn-gold next" data-testid="next-level" @click="$emit('next')">
        {{ mode === 'progression' ? 'Next level' : `Back to level ${next.level}` }}
      </button>
      <p class="upnext">Level {{ next.level }} · {{ next.size }}×{{ next.size }} · {{ LABELS[next.difficulty] }}</p>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 24px max(16px, env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  background: rgba(247, 241, 232, 0.55);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  animation: fade 0.4s ease-out 0.85s both;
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
  animation: rise 0.55s var(--ease-spring) 0.9s both;
}
.crowns {
  position: relative;
  height: 70px;
  margin-bottom: 8px;
}
.c {
  position: absolute;
  left: 50%;
  width: 64px;
  height: 64px;
  filter: drop-shadow(0 4px 6px rgba(150, 100, 20, 0.3));
}
.c1 {
  transform: translateX(-120%) rotate(-14deg) scale(0.72);
  top: 14px;
}
.c2 {
  transform: translateX(-50%);
  top: 0;
}
.c3 {
  transform: translateX(20%) rotate(14deg) scale(0.72);
  top: 14px;
}
/* Earned crowns pop in (individual scale/translate compose with the transform above). */
.c.earned {
  animation:
    earn 0.55s var(--ease-spring) var(--delay) both,
    bob 2.4s ease-in-out calc(var(--delay) + 0.6s) infinite;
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
.upnext {
  margin: 12px 0 0;
  font-size: 0.8rem;
  color: var(--ink-faint);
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
@keyframes earn {
  from {
    scale: 0.3;
    opacity: 0.2;
    filter: grayscale(1);
  }
  60% {
    scale: 1.18;
    opacity: 1;
    filter: grayscale(0) drop-shadow(0 0 10px rgba(255, 214, 120, 0.9));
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
