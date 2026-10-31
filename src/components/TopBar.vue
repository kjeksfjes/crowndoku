<script setup lang="ts">
import { computed } from 'vue'
import CrownIcon from './CrownIcon.vue'
import { DIFFICULTIES, type Difficulty } from '../engine/types'

const props = defineProps<{
  eyebrow: string
  title: string
  difficulty: Difficulty | null
  crowns: number
  size: number | null
  /** Crowns still at stake for this level (null while loading). */
  rating: number | null
  /** Crowns that have flown off to the completion card. */
  departed: number
}>()
defineEmits<{ levels: [] }>()

const LABELS: Record<Difficulty, string> = {
  intro: 'Intro',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
}
const rank = computed(() => (props.difficulty ? DIFFICULTIES.indexOf(props.difficulty) + 1 : 0))
</script>

<template>
  <header class="topbar">
    <button type="button" class="level" :aria-label="`Levels. ${eyebrow} ${title}`" data-sound="none" @click="$emit('levels')">
      <span class="eyebrow">{{ eyebrow }}</span>
      <span class="level-row">
        <span class="level-num" data-testid="level">{{ title }}</span>
        <span
          v-if="rating !== null"
          class="rating"
          role="img"
          data-testid="rating"
          :aria-label="`${rating} of 3 crowns at stake`"
        >
          <CrownIcon v-for="i in 3" :key="i" class="mini" :data-stake="i - 1" :class="{ lost: i > rating, departed: i <= departed }" />
        </span>
      </span>
    </button>
    <div v-if="difficulty" class="difficulty" :aria-label="`Difficulty: ${LABELS[difficulty]}`">
      <span class="dots" aria-hidden="true">
        <span v-for="i in 5" :key="i" class="dot" :class="{ on: i <= rank }" />
      </span>
      <span class="difficulty-label">{{ LABELS[difficulty] }}</span>
    </div>
    <div v-if="size" class="crowns" data-testid="crown-count" :aria-label="`${crowns} of ${size} crowns placed`">
      <CrownIcon />
      <span><strong>{{ crowns }}</strong><span class="of">/{{ size }}</span></span>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
  width: min(100%, var(--board-size));
  margin-inline: auto;
}
.level {
  appearance: none;
  border: 0;
  background: none;
  padding: 4px 6px;
  margin: -4px -6px;
  border-radius: 12px;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  line-height: 1;
  justify-self: start;
}
.level-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.rating {
  display: flex;
  gap: 1px;
  margin-top: 4px;
}
.mini {
  width: 17px;
  height: 17px;
  transition:
    filter 0.4s ease,
    opacity 0.4s ease,
    transform 0.4s var(--ease-spring);
}
.mini.lost {
  filter: grayscale(1);
  opacity: 0.28;
  transform: scale(0.82) translateY(2px);
}
.mini.departed {
  opacity: 0;
  transform: scale(0.5);
  transition-duration: 0.15s;
}
.eyebrow {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.level-num {
  font-size: 1.9rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  margin-top: 2px;
}
.difficulty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-radius: 999px;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-soft);
}
.dots {
  display: flex;
  gap: 3px;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--line);
}
.dot.on {
  background: var(--gold);
}
.crowns {
  justify-self: end;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 1.15rem;
  font-weight: 700;
}
.crowns .crown-icon {
  width: 26px;
  height: 26px;
}
.of {
  color: var(--ink-faint);
  font-weight: 600;
}
</style>
