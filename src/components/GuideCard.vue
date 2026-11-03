<script setup lang="ts">
import type { Card } from '../game/store'

/** A card in the hint card's place: the walkthrough's next move, or a one-off tip. */
defineProps<{ message: string; actions: Card['actions'] }>()
</script>

<template>
  <section class="guide-card" role="status" aria-live="polite" data-testid="guide">
    <p class="guide-text">{{ message }}</p>
    <div class="guide-actions">
      <button v-for="a in actions" :key="a.label" type="button" class="btn" :class="a.primary ? 'btn-gold' : 'btn-quiet'" @click="a.run()">{{ a.label }}</button>
    </div>
  </section>
</template>

<style scoped>
.guide-card {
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
.guide-text {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.38;
  color: var(--ink);
}
.guide-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.guide-actions .btn {
  padding: 0.55rem 1.1rem;
  font-size: 0.88rem;
}
</style>
