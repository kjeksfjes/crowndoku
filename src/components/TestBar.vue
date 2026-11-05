<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CrownIcon from './CrownIcon.vue'
import { actions, useGame } from '../game/store'

/**
 * Test mode's bar above the board: step or jump through the progression
 * (Endless opens for levels passed), restart the board, and solve it at once
 * for 3, 2 or 1 crowns.
 */
const game = useGame()
/** The level on the board (a replay's too); the progression's while on a daily, endless or custom puzzle. */
const shown = computed(() => (game.daily.value || game.endless.value || game.sandbox.value ? game.progressLevel.value : game.level.value))
const level = ref(shown.value)
watch(shown, (n) => (level.value = n))

function go(n: number) {
  if (!Number.isInteger(n) || n < 1) {
    level.value = shown.value
    return
  }
  void actions.jumpToLevel(n)
}

const CROWNS = [3, 2, 1] as const
</script>

<template>
  <div class="test-bar" role="toolbar" aria-label="Test tools" data-testid="test-bar">
    <span class="group">
      <button type="button" class="step" aria-label="Previous level" :disabled="shown <= 1" @click="go(shown - 1)">‹</button>
      <form @submit.prevent="go(level)">
        <input v-model.number="level" type="number" min="1" inputmode="numeric" aria-label="Level" data-testid="test-level" @change="go(level)" />
      </form>
      <button type="button" class="step" aria-label="Next level" @click="go(shown + 1)">›</button>
      <button type="button" class="step restart" aria-label="Restart level" :disabled="game.status.value !== 'playing'" @click="actions.restartLevel()">↺</button>
    </span>
    <span class="group">
      <span class="label">Solve</span>
      <button
        v-for="c in CROWNS"
        :key="c"
        type="button"
        class="solve"
        :aria-label="`Solve for ${c} ${c === 1 ? 'crown' : 'crowns'}`"
        :disabled="game.status.value !== 'playing'"
        @click="actions.testSolve(c)"
      >
        {{ c }}<CrownIcon />
      </button>
    </span>
  </div>
</template>

<style scoped>
.test-bar {
  width: min(100%, var(--board-size));
  margin-inline: auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 4px 5px;
  border: 1.5px dashed var(--line);
  border-radius: 14px;
  font-size: 0.85rem;
}
.group {
  display: flex;
  align-items: center;
  gap: 4px;
}
.label {
  margin-right: 2px;
  font-weight: 700;
  color: var(--ink-soft);
}
/* The narrowest phones: the crown buttons speak for themselves. */
@media (max-width: 409px) {
  .label {
    display: none;
  }
}
button {
  appearance: none;
  border: 0;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink);
  font: inherit;
  font-weight: 700;
  height: 30px;
  min-width: 30px;
  cursor: pointer;
}
button:disabled {
  opacity: 0.4;
  cursor: default;
}
.step {
  font-size: 1.2rem;
  line-height: 1;
}
.restart {
  font-size: 1.05rem;
}
.solve {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  padding: 0 6px;
}
.solve .crown-icon {
  width: 16px;
  height: 16px;
}
input {
  width: 3.6em;
  height: 30px;
  padding: 0 2px;
  font: inherit;
  font-weight: 700;
  text-align: center;
  color: var(--ink);
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 8px;
  -moz-appearance: textfield;
}
input::-webkit-inner-spin-button,
input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
</style>
