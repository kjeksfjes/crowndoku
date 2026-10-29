<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CrownIcon from './CrownIcon.vue'
import type { CompletedLevel } from '../game/persistence'
import type { LevelConfig } from '../engine/progression'

/** `custom`: a dev sandbox puzzle; the button returns to the player's level. */
const props = defineProps<{ record: CompletedLevel; next: LevelConfig; custom: boolean }>()
defineEmits<{ next: [] }>()
const button = ref<HTMLButtonElement | null>(null)
/** Inert until the entrance finishes, so the tap that completed the board can't click "Next level". */
const ready = ref(false)

const time = computed(() => {
  const s = Math.round(props.record.timeMs / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const flawless = computed(() => props.record.mistakes === 0 && props.record.hints === 0)
const ENTRANCE_MS = 1100
const LABELS = { intro: 'Intro', easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' }

// Focus after the entrance animation so screen readers land on the action.
onMounted(() =>
  setTimeout(() => {
    ready.value = true
    button.value?.focus({ preventScroll: true })
  }, ENTRANCE_MS),
)
</script>

<template>
  <div class="overlay" :class="{ ready }" role="dialog" aria-modal="true" aria-labelledby="complete-title">
    <div class="card">
      <div class="crowns" aria-hidden="true">
        <CrownIcon class="c c1" />
        <CrownIcon class="c c2" />
        <CrownIcon class="c c3" />
      </div>
      <h2 id="complete-title">{{ custom ? 'Puzzle complete' : `Level ${record.level} complete` }}</h2>
      <p class="tagline">{{ flawless ? 'Flawless. Not a single slip.' : 'Every crown in its place.' }}</p>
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
        {{ custom ? `Back to level ${next.level}` : 'Next level' }}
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
  animation: bob 2.4s ease-in-out 1.4s infinite;
}
.c2 {
  transform: translateX(-50%);
  top: 0;
  animation: bob 2.4s ease-in-out 1.2s infinite;
}
.c3 {
  transform: translateX(20%) rotate(14deg) scale(0.72);
  top: 14px;
  animation: bob 2.4s ease-in-out 1.6s infinite;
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
@keyframes bob {
  50% {
    translate: 0 -4px;
  }
}
</style>
