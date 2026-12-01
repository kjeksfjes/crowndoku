<script setup lang="ts">
import SheetDialog from './SheetDialog.vue'
import CrownIcon from './CrownIcon.vue'
import { PALETTE, regionColor } from '../ui/palette'
import { capitalize, inputWords } from '../ui/inputWords'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; back: []; guided: [] }>()

const color = (name: string) => regionColor(PALETTE.findIndex((p) => p.name === name))
/** Demo tiles in region colours, so they match the board in either theme. */
const tile = (name: string) => ({ background: color(name) })
/** A crossed-out tile, faded like on the board. */
const crossedTile = (name: string) => ({ background: `color-mix(in oklab, ${color(name)} var(--crossed-keep), var(--board-bg))` })

/**
 * Each rule as a 3×3 board: a crown in the middle and the cells that rule
 * crosses out. The colour rule uses two regions so the colour is what counts.
 */
const L = 'butter'
const O = 'sky'
const RULES: { text: string; colors: string[]; crossed: number[] }[] = [
  { text: 'One crown in every color', colors: [L, L, O, L, L, O, L, O, O], crossed: [0, 1, 3, 6] },
  { text: 'One crown in every row and column', colors: Array(9).fill('periwinkle'), crossed: [1, 3, 5, 7] },
  { text: 'Crowns never touch, not even diagonally', colors: Array(9).fill('rose'), crossed: [0, 1, 2, 3, 5, 6, 7, 8] },
]
const CROWN = 4

/** The gestures as a strip of three tiles, with the press drawn over them; tap or click to suit the device. */
const Tap = capitalize(inputWords.tap)
const GESTURES: { kind: 'tap' | 'drag' | 'double'; color: string; marks: ('cross' | 'crown' | null)[]; verb: string; text: string }[] = [
  { kind: 'tap', color: 'butter', marks: [null, 'cross', null], verb: Tap, text: `to mark a cell you've ruled out. ${Tap} again to clear it.` },
  { kind: 'drag', color: 'sky', marks: ['cross', 'cross', 'cross'], verb: 'Drag', text: 'across cells to mark several at once.' },
  { kind: 'double', color: 'sage', marks: [null, 'crown', null], verb: capitalize(inputWords.doubleTap), text: 'to place a crown. A wrong guess turns into a red cross.' },
]
</script>

<template>
  <SheetDialog :open="open" title="How to play" back="Back to Settings" @close="emit('close')" @back="emit('back')">
    <p class="lead">Fill the board with crowns. Three rules decide where they go:</p>
    <ul class="rules">
      <li v-for="rule in RULES" :key="rule.text">
        <span class="mini" aria-hidden="true">
          <span v-for="(c, i) in rule.colors" :key="i" class="mini-cell" :style="rule.crossed.includes(i) ? crossedTile(c) : tile(c)">
            <CrownIcon v-if="i === CROWN" />
            <svg v-else-if="rule.crossed.includes(i)" viewBox="0 0 24 24" class="x"><use href="#i-cross" /></svg>
          </span>
        </span>
        <span class="rule-text">{{ rule.text }}</span>
      </li>
    </ul>
    <p class="note">Every puzzle has exactly one solution, and logic alone always gets you there.</p>

    <h3 class="section">Controls</h3>
    <ul class="gestures">
      <li v-for="g in GESTURES" :key="g.kind">
        <span class="strip" aria-hidden="true">
          <span v-for="(m, i) in g.marks" :key="i" class="mini-cell" :style="m === 'cross' ? crossedTile(g.color) : tile(g.color)">
            <CrownIcon v-if="m === 'crown'" />
            <svg v-else-if="m === 'cross'" viewBox="0 0 24 24" class="x"><use href="#i-cross" /></svg>
          </span>
          <svg class="touch" viewBox="0 0 70 26">
            <path v-if="g.kind === 'drag'" d="M13 13H57" class="trail" />
            <circle :cx="g.kind === 'drag' ? 57 : 35" cy="13" r="12" class="ring" />
            <circle v-if="g.kind === 'double'" cx="35" cy="13" r="15.5" class="ring outer" />
          </svg>
        </span>
        <span><strong>{{ g.verb }}</strong> {{ g.text }}</span>
      </li>
    </ul>
    <p class="keys">On a keyboard: arrows move, <kbd>Space</kbd> marks, <kbd>Enter</kbd> places a crown, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes, <kbd>H</kbd> asks for a hint.</p>
    <button type="button" class="btn btn-quiet start" data-sound="none" @click="emit('guided')">Play the guided first level</button>
    <button type="button" class="btn btn-gold start" data-sound="none" @click="emit('close')">Back to the puzzle</button>
  </SheetDialog>
</template>

<style scoped>
.lead {
  margin: 6px 0 12px;
  line-height: 1.45;
}
.rules {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 8px;
}
.rules li {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 12px;
  border-radius: 16px;
  background: var(--bg);
}
.mini {
  flex: none;
  display: grid;
  grid-template-columns: repeat(3, 20px);
  grid-template-rows: repeat(3, 20px);
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: var(--board-bg);
}
.mini-cell {
  display: grid;
  place-items: center;
  border-radius: 4px;
}
.mini-cell .x {
  width: 12px;
  height: 12px;
  color: var(--mark);
}
.mini-cell .crown-icon {
  width: 17px;
  height: 17px;
}
.rule-text {
  font-weight: 700;
  line-height: 1.3;
}
.note {
  margin: 12px 0 0;
  font-size: 0.9rem;
  line-height: 1.45;
  color: var(--ink-soft);
}
.section {
  margin: 22px 0 0;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-soft);
}
.gestures {
  list-style: none;
  padding: 0;
  margin: 14px 0 18px;
  display: grid;
  gap: 16px;
}
.gestures li {
  display: flex;
  align-items: center;
  gap: 14px;
  line-height: 1.35;
  font-size: 0.95rem;
}
.strip {
  position: relative;
  flex: none;
  display: grid;
  grid-template-columns: repeat(3, 20px);
  grid-template-rows: 20px;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: var(--board-bg);
}
/* The touch: rings for taps, a trail ending in a fingertip for a drag. */
.touch {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.ring {
  fill: none;
  stroke: var(--ink);
  stroke-width: 1.5;
  opacity: 0.5;
}
.ring.outer {
  stroke-width: 1.25;
  opacity: 0.25;
}
.trail {
  stroke: var(--ink);
  stroke-width: 3;
  stroke-linecap: round;
  opacity: 0.2;
}
.keys {
  font-size: 0.82rem;
  color: var(--ink-soft);
  line-height: 1.6;
}
kbd {
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.start {
  width: 100%;
  margin-top: 8px;
}
</style>
