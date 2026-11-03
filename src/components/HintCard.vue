<script setup lang="ts">
import type { Hint } from '../engine/hints'

/** 'nudge': only where to look, with Show me for the rest. */
const props = defineProps<{ hint: Hint; stage: 'nudge' | 'full' }>()
defineEmits<{ apply: []; reveal: []; dismiss: [] }>()

const applyLabel = () => {
  const h = props.hint
  if (h.kind === 'mistake') return null
  if (h.kind === 'reveal' || h.place !== undefined) return 'Place crown'
  return h.eliminate.length === 1 ? 'Cross it out' : `Cross out ${h.eliminate.length}`
}
</script>

<template>
  <section class="hint-card" role="status" aria-live="polite" data-testid="hint">
    <p class="hint-text">{{ stage === 'nudge' && hint.kind === 'deduction' ? hint.nudge : hint.message }}</p>
    <div class="hint-actions">
      <button type="button" class="btn btn-quiet" @click="$emit('dismiss')">Got it</button>
      <button v-if="stage === 'nudge'" type="button" class="btn btn-gold" @click="$emit('reveal')">Show me</button>
      <button v-else-if="applyLabel()" type="button" class="btn btn-gold" data-sound="none" @click="$emit('apply')">{{ applyLabel() }}</button>
    </div>
  </section>
</template>

<style scoped>
.hint-card {
  width: min(100%, var(--board-size));
  margin-inline: auto;
  background: var(--surface);
  border-radius: 20px;
  padding: 12px 14px 12px 16px;
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.hint-text {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.38;
  color: var(--ink);
}
.hint-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.hint-actions .btn {
  padding: 0.55rem 1.1rem;
  font-size: 0.88rem;
}
</style>
