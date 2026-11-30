<script setup lang="ts">
import { ref } from 'vue'
import { actions, HAND_CROSSES_FOR_TIP, useGame } from '../game/store'
import { copyText } from '../ui/clipboard'
import { AUTO_CROSS_LEVEL } from '../game/autoCross'
import { PATTERN_FIRST_LEVEL, PATTERN_NAMES, PATTERN_TIPS, TIP_PATTERNS } from '../game/tips'

/** Test mode's tools in Settings; the level stepper and instant solves sit on the board (TestBar). */
const emit = defineEmits<{ close: [] }>()
const game = useGame()

/** Every tip, in the order the progression first needs them. */
const TIPS = TIP_PATTERNS.map((p) => ({ pattern: p, name: PATTERN_NAMES[p]!, text: PATTERN_TIPS[p]!, level: PATTERN_FIRST_LEVEL[p]! })).sort(
  (a, b) => a.level - b.level,
)

function goToLevel(level: number) {
  void actions.jumpToLevel(level)
  emit('close')
}

function setUpStep(t: (typeof TIPS)[number]) {
  void actions.jumpToTipStep(t.level, t.pattern)
  emit('close')
}

const copied = ref(false)
/** The report, shown to copy by hand where the clipboard can't be written. */
const manual = ref<string | null>(null)

async function copyReport() {
  const text = actions.bugReport()
  if (await copyText(text)) {
    copied.value = true
    manual.value = null
    setTimeout(() => (copied.value = false), 2000)
  } else manual.value = text
}

function resetOneTime() {
  actions.resetOneTimeThings()
  emit('close')
}

const selectAll = (e: Event) => (e.target as HTMLTextAreaElement).select()
</script>

<template>
  <section class="test" aria-label="Test tools" data-testid="test-panel">
    <h3>Test tools</h3>
    <button type="button" class="btn btn-quiet small wide" data-testid="copy-report" @click="copyReport">
      {{ copied ? 'Copied' : 'Copy bug report' }}
    </button>
    <p class="note">Version, board, settings and device, ready to paste into a message.</p>
    <textarea v-if="manual" class="manual" readonly rows="8" :value="manual" aria-label="Bug report" @focus="selectAll" />
    <h4>Tips</h4>
    <ul class="tips" data-testid="tip-overview">
      <li v-for="t in TIPS" :key="t.pattern">
        <details>
          <summary>
            <span class="tip-name">{{ t.name }}</span>
            <span class="tip-level">L{{ t.level }}</span>
            <span class="tip-state" :class="{ seen: game.tips.patterns.includes(t.pattern) }">{{ game.tips.patterns.includes(t.pattern) ? 'Seen' : 'Not yet' }}</span>
          </summary>
          <p class="tip-text">{{ t.text }}</p>
          <span class="tip-actions">
            <button v-if="game.tips.patterns.includes(t.pattern)" type="button" class="btn btn-quiet small" @click="actions.resetTips(t.pattern)">Show again</button>
            <button type="button" class="btn btn-quiet small" @click="goToLevel(t.level)">Go to level {{ t.level }}</button>
            <button type="button" class="btn btn-quiet small" :data-testid="`tip-step-${t.pattern}`" @click="setUpStep(t)">Set up the board for this tip</button>
          </span>
          <p class="tip-text step-note">Setting up plays level {{ t.level }} for you up to the step that needs this pattern, without counting hints, so the tip shows.</p>
        </details>
      </li>
      <li>
        <details>
          <summary>
            <span class="tip-name">Auto-cross</span>
            <span class="tip-level">{{ AUTO_CROSS_LEVEL }}</span>
            <span class="tip-state" :class="{ seen: game.tips.autoCross }">{{ game.tips.autoCross ? 'Seen' : 'Not yet' }}</span>
          </summary>
          <p class="tip-text">
            Unlocks when level {{ AUTO_CROSS_LEVEL }} is solved (jumping to a level at or below it locks it again). Then offered on the next board, or
            after {{ HAND_CROSSES_FOR_TIP }} hand crosses on cells a crown rules out, while auto-cross is off.
          </p>
          <span v-if="game.tips.autoCross" class="tip-actions">
            <button type="button" class="btn btn-quiet small" @click="actions.resetTips('autoCross')">Show again</button>
          </span>
        </details>
      </li>
    </ul>
    <p class="note">Level: the first one whose solution needs the pattern, somewhere along the way. A tip shows when its pattern is the next step and the board has been still a moment, and counts as seen once one of its buttons is pressed.</p>
    <button type="button" class="btn btn-quiet small wide" data-testid="reset-tips" @click="actions.resetTips()">Reset all tips</button>
    <p class="note">Every tip shows again the next time it's due.</p>
    <button type="button" class="btn btn-quiet small wide" @click="resetOneTime">Reset all one-time things</button>
    <p class="note">Tips, the walkthrough (it runs on level 1) and Endless's New marker. Keeps your progress.</p>
  </section>
</template>

<style scoped>
.test {
  margin: 14px 0;
  padding: 14px 16px;
  border-radius: 18px;
  border: 1.5px dashed var(--line);
  display: grid;
  gap: 6px;
}
h3 {
  margin: 0 0 4px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.small {
  padding: 0.5rem 0.9rem;
  font-size: 0.85rem;
}
.wide {
  width: 100%;
}
.note {
  margin: 0 0 8px;
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--ink-soft);
}
h4 {
  margin: 8px 0 0;
  font-size: 0.8rem;
  color: var(--ink-soft);
}
.tips {
  list-style: none;
  margin: 0;
  padding: 0;
  border-radius: 12px;
  background: var(--bg);
  overflow: hidden;
}
.tips li + li {
  border-top: 1px solid var(--line);
}
summary {
  display: grid;
  grid-template-columns: 1fr auto 4.5em;
  gap: 8px;
  align-items: center;
  padding: 8px 10px;
  font-size: 0.82rem;
  cursor: pointer;
  list-style: none;
}
summary::-webkit-details-marker {
  display: none;
}
.tip-name {
  font-weight: 700;
}
.tip-level {
  color: var(--ink-soft);
  font-variant-numeric: tabular-nums;
}
.tip-state {
  text-align: right;
  color: var(--ink-faint);
}
.tip-state.seen {
  color: var(--ink);
  font-weight: 700;
}
details[open] {
  padding-bottom: 10px;
}
details .tip-text {
  margin: 0 10px 8px;
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--ink-soft);
}
.tip-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 10px;
}
details .step-note {
  margin-top: 6px;
  margin-bottom: 0;
  font-size: 0.75rem;
}
.manual {
  width: 100%;
  font: 0.72rem/1.4 ui-monospace, 'SF Mono', Menlo, monospace;
  color: var(--ink);
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 8px;
  margin-bottom: 8px;
}
</style>
