<script setup lang="ts">
import AppIcon from './AppIcon.vue'

defineProps<{ canUndo: boolean; disabled: boolean }>()
defineEmits<{ undo: []; hint: []; settings: [] }>()
</script>

<template>
  <nav class="controls" aria-label="Game controls">
    <button class="control" type="button" :disabled="!canUndo || disabled" aria-keyshortcuts="Control+Z" data-sound="none" @click="$emit('undo')">
      <span class="chip"><AppIcon name="undo" /></span>
      <span class="label">Undo</span>
    </button>
    <button class="control" type="button" :disabled="disabled" aria-keyshortcuts="H" data-sound="none" @click="$emit('hint')">
      <span class="chip chip-gold"><AppIcon name="hint" /></span>
      <span class="label">Hint</span>
    </button>
    <button class="control" type="button" data-sound="none" @click="$emit('settings')">
      <span class="chip"><AppIcon name="settings" /></span>
      <span class="label">Settings</span>
    </button>
  </nav>
</template>

<style scoped>
.controls {
  display: flex;
  justify-content: center;
  gap: clamp(24px, 9vw, 48px);
}
.control {
  appearance: none;
  border: 0;
  background: none;
  padding: 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  border-radius: 16px;
  color: var(--ink);
}
.chip {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: var(--surface);
  box-shadow: var(--shadow-sm), inset 0 1px 0 var(--highlight-strong);
  transition:
    transform 0.15s var(--ease-out),
    box-shadow 0.2s,
    opacity 0.2s;
}
.chip-gold {
  background: linear-gradient(180deg, var(--gold-soft-top), var(--gold-soft-bottom));
  color: var(--gold-ink);
}
.control:active .chip {
  transform: scale(0.92);
}
.control:disabled {
  cursor: default;
}
.control:disabled .chip,
.control:disabled .label {
  opacity: 0.4;
}
.label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-soft);
}
@media (hover: hover) {
  .control:not(:disabled):hover .chip {
    box-shadow: var(--shadow-md);
  }
}
</style>
