<script setup lang="ts">
import { computed } from 'vue'
import CrownIcon from './CrownIcon.vue'

export type CellMark = 'empty' | 'cross' | 'auto' | 'crown' | 'miss'
export type HintRole = 'eliminate' | 'place' | 'probe' | null
/** 'in' the reasoning (ringed), 'target' acted on by the hint, 'out' dimmed, 'none' no hint. */
export type HintFocus = 'in' | 'target' | 'out' | 'none'

const props = defineProps<{
  index: number
  color: string
  mark: CellMark
  /** Non-zero while the cell shows a wrong-crown flash; changes per flash. */
  errorKey: number
  focus: HintFocus
  hintRole: HintRole
  tabbable: boolean
  label: string
  /** Position in the completion wave. */
  wave: number
  /** Sides on a region border (or the board edge): 1 top, 2 right, 4 bottom, 8 left. */
  edges: number
  /** Corners where the region turns inward: 1 top-left, 2 top-right, 4 bottom-right, 8 bottom-left. */
  innerCorners: number
  /** Non-zero while a region sheen passes; changes per sheen. */
  sheenKey: number
  /** Steps from the crown, so the sheen travels outward. */
  sheenStep: number
}>()

/**
 * Regions read as groups through spacing: the tile sits a hair from
 * same-region neighbours and further back from region borders, and only
 * corners where two borders meet get the full rounding.
 */
const tileStyle = computed(() => {
  const e = props.edges
  const side = (bit: number) => (e & bit ? 'var(--border-gap)' : 'var(--seam-gap)')
  // Outer corners get the full rounding. The tile corner at a region's inward
  // turn would otherwise jut out as a sharp little step, so it gets a softer
  // rounding of its own.
  const corner = (a: number, b: number, inner: number) =>
    e & a && e & b ? 'var(--cell-radius)' : props.innerCorners & inner ? 'var(--inner-radius)' : 'var(--seam-radius)'
  return {
    inset: `${side(1)} ${side(2)} ${side(4)} ${side(8)}`,
    borderRadius: `${corner(1, 8, 1)} ${corner(1, 2, 2)} ${corner(4, 2, 4)} ${corner(4, 8, 8)}`,
  }
})
</script>

<template>
  <div
    class="cell"
    role="gridcell"
    :data-cell="index"
    :tabindex="tabbable ? 0 : -1"
    :aria-label="label"
    :class="[`focus-${focus}`, { 'has-crown': mark === 'crown' }]"
    :style="{ '--cell-color': color, '--i': wave }"
  >
    <span class="tile" :style="tileStyle" aria-hidden="true">
      <span v-if="sheenKey" :key="sheenKey" class="sheen" :style="{ '--step': sheenStep }" />
    </span>
    <Transition name="mark">
      <svg
        v-if="mark === 'cross' || mark === 'auto' || mark === 'miss'"
        :key="`${mark}-${errorKey}`"
        class="cross"
        :class="{ 'is-auto': mark === 'auto', 'is-miss': mark === 'miss', 'is-error': errorKey > 0 }"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <use href="#i-cross" />
      </svg>
    </Transition>
    <Transition name="crown">
      <CrownIcon v-if="mark === 'crown'" />
    </Transition>
    <span v-if="hintRole" class="hint-mark" :class="`hint-${hintRole}`" aria-hidden="true">
      <CrownIcon v-if="hintRole === 'place'" />
      <svg v-else-if="hintRole === 'eliminate'" viewBox="0 0 24 24"><use href="#i-cross" /></svg>
    </span>
  </div>
</template>

<style scoped>
.cell {
  position: relative;
  display: grid;
  place-items: center;
  transition:
    opacity 0.25s var(--ease-out),
    filter 0.25s var(--ease-out);
  outline: none;
  cursor: pointer;
}
.cell > :not(.tile) {
  grid-area: 1 / 1;
  position: relative;
}
.tile {
  position: absolute;
  overflow: hidden;
  background: var(--cell-color);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.45),
    inset 0 -1.5px 0 rgba(84, 60, 38, 0.07);
}
.cell:focus-visible {
  z-index: 2;
}

/* Soft light sweeping across a region when its crown is placed. */
.sheen {
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 20%, rgba(255, 252, 240, 0.85) 50%, transparent 80%);
  background-size: 250% 100%;
  opacity: 0;
  animation: sheen 0.7s ease-out calc(var(--step) * 55ms) both;
}
@keyframes sheen {
  0% {
    opacity: 0;
    background-position: 100% 0;
  }
  35% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    background-position: 0 0;
  }
}
.cell:focus-visible .tile {
  outline: 3px solid var(--focus);
  outline-offset: -1px;
}

.cross {
  width: 52%;
  height: 52%;
  color: var(--ink-soft);
  opacity: 0.8;
  transition:
    color 0.5s ease,
    opacity 0.3s;
}
/* Same size as a manual cross; lighter, so player marks still stand out. */
.cross.is-auto {
  opacity: 0.55;
}
/* A permanent miss: a muted red cross, set apart from the player's own marks. */
.cross.is-miss {
  color: var(--miss);
  opacity: 0.85;
}
.cross.is-error {
  color: var(--danger);
  opacity: 1;
  width: 60%;
  height: 60%;
  animation: shake 0.36s cubic-bezier(0.36, 0.07, 0.19, 0.97);
}

.crown-icon {
  width: 76%;
  height: 76%;
  filter: drop-shadow(0 1.5px 1px rgba(110, 70, 10, 0.3));
}
.has-crown .tile {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.5),
    inset 0 0 0 2px rgba(255, 244, 214, 0.75),
    inset 0 -1.5px 0 rgba(84, 60, 38, 0.07);
}

/* Hints */
.focus-out {
  opacity: 0.45;
  filter: saturate(0.6);
}
.focus-in .tile {
  box-shadow:
    inset 0 0 0 2.5px rgba(255, 255, 255, 0.95),
    0 0 0 1px rgba(84, 60, 38, 0.08);
}
.hint-mark {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  pointer-events: none;
  animation: hint-pulse 1.4s ease-in-out infinite;
}
.hint-eliminate svg {
  width: 50%;
  height: 50%;
  color: var(--gold-deep);
}
.hint-place .crown-icon {
  opacity: 0.55;
}
.hint-probe {
  width: 82%;
  height: 82%;
  border-radius: var(--cell-radius);
  box-shadow: inset 0 0 0 3px var(--gold-deep);
}

/* Completion wave */
:global(.board.is-complete) .crown-icon {
  animation: crown-wave 0.7s var(--ease-spring) calc(var(--i) * 75ms + 120ms) both;
}

/* Transitions */
.mark-enter-active {
  transition:
    transform 0.14s var(--ease-out),
    opacity 0.1s;
}
.mark-enter-from {
  transform: scale(0.55);
  opacity: 0;
}
.mark-leave-active {
  transition:
    transform 0.12s ease-in,
    opacity 0.12s;
}
.mark-leave-to {
  transform: scale(0.7);
  opacity: 0;
}
.crown-enter-active {
  animation: crown-in 0.46s var(--ease-spring);
}
.crown-leave-active {
  transition:
    transform 0.16s ease-in,
    opacity 0.16s;
}
.crown-leave-to {
  transform: scale(0.6);
  opacity: 0;
}

@keyframes crown-in {
  0% {
    transform: scale(0.3) translateY(10%);
    opacity: 0;
    filter: drop-shadow(0 0 0 rgba(255, 210, 110, 0));
  }
  55% {
    transform: scale(1.16);
    opacity: 1;
    filter: drop-shadow(0 0 7px rgba(255, 210, 110, 0.95));
  }
  100% {
    transform: scale(1);
    filter: drop-shadow(0 1.5px 1px rgba(110, 70, 10, 0.3));
  }
}
@keyframes crown-wave {
  0%,
  100% {
    transform: none;
  }
  40% {
    transform: translateY(-14%) scale(1.12);
    filter: drop-shadow(0 0 8px rgba(255, 214, 120, 0.95));
  }
}
@keyframes shake {
  10%,
  90% {
    transform: translateX(-4%) rotate(-3deg);
  }
  20%,
  80% {
    transform: translateX(7%) rotate(4deg);
  }
  30%,
  50%,
  70% {
    transform: translateX(-9%) rotate(-5deg);
  }
  40%,
  60% {
    transform: translateX(9%) rotate(5deg);
  }
}
@keyframes hint-pulse {
  0%,
  100% {
    opacity: 0.55;
    transform: scale(0.92);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
