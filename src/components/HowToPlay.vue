<script setup lang="ts">
import SheetDialog from './SheetDialog.vue'
import CrownIcon from './CrownIcon.vue'
import { PALETTE, regionColor } from '../ui/palette'

defineProps<{ open: boolean; firstTime: boolean }>()
const emit = defineEmits<{ close: [] }>()
/** Demo tiles in region colours, so they match the board in either theme. */
const tile = (name: string) => ({ background: regionColor(PALETTE.findIndex((p) => p.name === name)) })
/** A crossed-out tile, faded like on the board. */
const crossedTile = (name: string) => ({
  background: `color-mix(in oklab, ${regionColor(PALETTE.findIndex((p) => p.name === name))} var(--crossed-keep), var(--board-bg))`,
})
</script>

<template>
  <SheetDialog :open="open" :title="firstTime ? 'Welcome to Crowndoku' : 'How to play'" @close="emit('close')">
    <p class="lead">Place one crown in every <strong>row</strong>, every <strong>column</strong> and every <strong>colored region</strong>.</p>
    <p class="lead">Crowns may never touch – not even diagonally. Every puzzle has exactly one solution, and you can always reach it by logic alone.</p>
    <ul class="gestures">
      <li>
        <span class="demo" :style="crossedTile('butter')"><svg viewBox="0 0 24 24" class="x"><use href="#i-cross" /></svg></span>
        <span><strong>Tap</strong> to mark a cell you've ruled out. Tap again to clear it.</span>
      </li>
      <li>
        <span class="demo drag" :style="crossedTile('sky')"><svg v-for="i in 3" :key="i" viewBox="0 0 24 24" class="x"><use href="#i-cross" /></svg></span>
        <span><strong>Drag</strong> across cells to mark several at once.</span>
      </li>
      <li>
        <span class="demo" :style="tile('butter')"><CrownIcon /></span>
        <span><strong>Double-tap</strong> to place a crown. A wrong guess turns into a red cross.</span>
      </li>
    </ul>
    <p class="keys">On a keyboard: arrows move, <kbd>Space</kbd> marks, <kbd>Enter</kbd> places a crown, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes, <kbd>H</kbd> asks for a hint.</p>
    <button type="button" class="btn btn-gold start" data-sound="none" @click="emit('close')">{{ firstTime ? "Let's play" : 'Back to the puzzle' }}</button>
  </SheetDialog>
</template>

<style scoped>
.lead {
  margin: 6px 0 10px;
  line-height: 1.45;
}
.gestures {
  list-style: none;
  padding: 0;
  margin: 18px 0;
  display: grid;
  gap: 12px;
}
.gestures li {
  display: flex;
  align-items: center;
  gap: 14px;
  line-height: 1.35;
  font-size: 0.95rem;
}
.demo {
  flex: none;
  width: 58px;
  height: 44px;
  border-radius: 12px;
  display: grid;
  place-items: center;
}
.demo.drag {
  display: flex;
  justify-content: center;
  gap: 0;
}
.demo .x {
  width: 22px;
  height: 22px;
  color: var(--mark);
}
.demo.drag .x {
  width: 17px;
}
.demo .crown-icon {
  width: 32px;
  height: 32px;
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
  margin-top: 6px;
}
</style>
