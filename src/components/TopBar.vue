<script setup lang="ts">
import { computed } from 'vue'
import CrownIcon from './CrownIcon.vue'
import { DIFFICULTIES, type Difficulty } from '../engine/types'

const props = defineProps<{ eyebrow: string; title: string; difficulty: Difficulty | null; crowns: number; size: number | null }>()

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
    <div class="level">
      <span class="eyebrow">{{ eyebrow }}</span>
      <span class="level-num" data-testid="level">{{ title }}</span>
    </div>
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
  display: flex;
  flex-direction: column;
  line-height: 1;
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
