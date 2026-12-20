<script setup lang="ts">
import { computed } from 'vue'
import CrownIcon from './CrownIcon.vue'

export type CellMark = 'empty' | 'cross' | 'auto' | 'crown' | 'miss'
/** 'chain' marks a crown a forcing hint's chain would place. */
export type HintRole = 'eliminate' | 'place' | 'probe' | 'chain' | null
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
  /** For 'chain': the crown's place in the chain, from 1. */
  hintStep: number
  tabbable: boolean
  label: string
  /** When this cell's crown hops in the win sequence (ms). */
  waveAt: number
  /** When this cell's region starts to merge in the win sequence (ms); its crosses fade just before. */
  mergeAt: number
  /** Sides on a region border (or the board edge): 1 top, 2 right, 4 bottom, 8 left. */
  edges: number
  /** Corners where the region turns inward: 1 top-left, 2 top-right, 4 bottom-right, 8 bottom-left. */
  innerCorners: number
  /** Ends of a top edge that run into a neighbour's inward corner (1 left, 2 right): the highlight stops where the curve starts. */
  topTrims: number
  /** Non-zero while a region sheen passes; changes per sheen. */
  sheenKey: number
  /** When the sheen starts (ms). */
  sheenDelay: number
  /** A faded cross: a locked drag is heading for this empty cell. */
  ghost: boolean
  /** This cell's offset within its region's bounding box, and the box's size, in cells. */
  regionBox: { x: number; y: number; w: number; h: number }
}>()

/**
 * On a solved board, where a region turns inward its corner is rounded with
 * radius --fillet-r, tangent to both edges. The radius grows in with the merge
 * and ends at the cell radius plus the whole gap, which makes the curve
 * concentric with the facing region's outer corner, so the gap keeps its width
 * round the bend. A fillet piece fills the corner, and the tile, which reaches
 * into the corner, has the circle cut out of it (GameBoard applies both only
 * when solved).
 */
const fillets = computed(() =>
  [1, 2, 4, 8].filter((bit) => props.innerCorners & bit).map((bit) => ({ bit, right: bit === 2 || bit === 4, bottom: bit === 4 || bit === 8 })),
)

function filletCut({ right, bottom }: { right: boolean; bottom: boolean }) {
  // The circle's centre, from the tile's edge: the region's edge (border gap
  // inside the cell edge, which the tile overlaps by the seam gap), then the radius.
  const past = 'var(--seam-gap) - var(--border-gap) + var(--fillet-r)'
  const at = (far: boolean) => (far ? `calc(100% + ${past})` : `calc(-1 * (${past}))`)
  return `radial-gradient(circle var(--fillet-r) at ${at(right)} ${at(bottom)}, transparent calc(var(--fillet-r) - 0.3px), #000 calc(var(--fillet-r) + 0.3px))`
}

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
  // From the tile's edge to where the neighbour's curve meets the straight top
  // edge, less 2px tucked under the fillet (which paints above tiles), so pixel
  // rounding can't open a gap between the two highlights.
  const trim = (bit: number) => (props.topTrims & bit ? 'calc(var(--fillet-r) - var(--border-gap) - var(--seam-gap) - 2px)' : '0px')
  return {
    '--trim-l': trim(1),
    '--trim-r': trim(2),
    inset: `${side(1)} ${side(2)} ${side(4)} ${side(8)}`,
    borderRadius: `${corner(1, 8, 1)} ${corner(1, 2, 2)} ${corner(4, 2, 4)} ${corner(4, 8, 8)}`,
    '--fillet-mask': fillets.value.length ? fillets.value.map(filletCut).join(', ') : undefined,
  }
})

/** The region band a sheen in this cell shows: its place in the region's box, and its start. */
const sheenBand = computed(() => {
  const { x, y, w, h } = props.regionBox
  return { '--rx': x, '--ry': y, '--rw': w, '--rh': h, animationDelay: `${props.sheenDelay}ms` }
})

/**
 * The sheen box covers the whole cell plus some bleed (the tile clips it), so
 * neighbouring tiles' bands line up. The bleed reaches past the tile's own
 * edge, even where merged tiles overlap, so no anti-aliased seam shows.
 */
const sheenStyle = computed(() => {
  const e = props.edges
  const side = (bit: number) => (e & bit ? 'var(--border-gap)' : 'var(--seam-gap)')
  return {
    ...sheenBand.value,
    top: `calc(-1 * ${side(1)} - var(--sheen-bleed))`,
    left: `calc(-1 * ${side(8)} - var(--sheen-bleed))`,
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
    :class="[`focus-${focus}`, { 'has-crown': mark === 'crown', 'is-crossed': mark === 'cross' || mark === 'auto' || mark === 'miss' }]"
    :style="{ '--cell-color': color, '--wave-at': `${waveAt}ms`, '--merge-at': `${mergeAt}ms` }"
  >
    <span class="tile" :class="{ 'top-edge': edges & 1, trimmed: topTrims }" :style="tileStyle" aria-hidden="true">
      <span v-if="sheenKey" :key="sheenKey" class="sheen" :style="sheenStyle" />
    </span>
    <span v-for="f in fillets" :key="f.bit" class="fillet" :class="[f.right ? 'at-right' : 'at-left', f.bottom ? 'at-bottom' : 'at-top']" aria-hidden="true">
      <span v-if="sheenKey" :key="sheenKey" class="sheen" :style="sheenBand" />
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
        <path class="cross-lines" d="M6 6l12 12M18 6 6 18" />
      </svg>
    </Transition>
    <Transition name="ghost">
      <svg v-if="ghost" class="ghost-cross" viewBox="0 0 24 24" aria-hidden="true">
        <path class="cross-lines" d="M6 6l12 12M18 6 6 18" />
      </svg>
    </Transition>
    <Transition name="crown">
      <CrownIcon v-if="mark === 'crown'" />
    </Transition>
    <span v-if="hintRole" class="hint-mark" :class="`hint-${hintRole}`" aria-hidden="true">
      <CrownIcon v-if="hintRole === 'place' || hintRole === 'chain'" />
      <svg v-else-if="hintRole === 'eliminate'" viewBox="0 0 24 24"><path class="cross-lines" d="M6 6l12 12M18 6 6 18" /></svg>
      <span v-if="hintRole === 'chain'" class="hint-step">{{ hintStep }}</span>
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
.cell > :not(.tile, .fillet) {
  grid-area: 1 / 1;
  position: relative;
}
.tile {
  position: absolute;
  overflow: hidden;
  background-color: var(--cell-color);
  box-shadow:
    inset 0 1px 0 var(--highlight),
    inset 0 -1.5px 0 var(--tile-shade);
  transition: background-color 0.3s ease;
}
/* Crossed-out tiles fade toward the tray, so the cells still open stand out at a glance. */
.is-crossed .tile {
  background-color: color-mix(in oklab, var(--cell-color) var(--crossed-keep), var(--board-bg));
}
.cell:focus-visible {
  z-index: 2;
}

/*
 * A concave corner's fillet: a square from the region's inner corner point
 * towards the diagonal cell, masked to leave out the circle centred at its far
 * corner. It reaches a pixel back over the tiles (--fillet-overlap) so no seam
 * shows where they meet, and paints above them, whichever cell comes first.
 * Top-facing ones carry on the region's top-edge highlight round the curve.
 */
.fillet {
  --fx: 100%;
  --fy: 100%;
  position: absolute;
  z-index: 1;
  display: none;
  overflow: hidden;
  width: calc(var(--fillet-r) + var(--fillet-overlap));
  height: calc(var(--fillet-r) + var(--fillet-overlap));
  pointer-events: none;
  background: var(--cell-color);
  /* The soft edge is centred on the circle, so the curve meets the tiles' straight edges flush. */
  mask-image: radial-gradient(circle var(--fillet-r) at var(--fx) var(--fy), transparent calc(var(--fillet-r) - 0.3px), #000 calc(var(--fillet-r) + 0.3px));
}
.fillet.at-right {
  left: calc(100% - var(--border-gap) - var(--fillet-overlap));
}
.fillet.at-left {
  --fx: 0%;
  right: calc(100% - var(--border-gap) - var(--fillet-overlap));
}
.fillet.at-bottom {
  top: calc(100% - var(--border-gap) - var(--fillet-overlap));
}
.fillet.at-top {
  --fy: 0%;
  bottom: calc(100% - var(--border-gap) - var(--fillet-overlap));
  /* The highlight is what lies inside the circle moved down 1px: a pixel deep
     where the curve meets the top edge, tapering to nothing where it turns
     upright, like a tile's own top highlight round its corners. */
  background:
    radial-gradient(circle var(--fillet-r) at var(--fx) calc(var(--fy) + 1px), var(--highlight) calc(var(--fillet-r) - 0.3px), transparent calc(var(--fillet-r) + 0.3px)),
    var(--cell-color);
}
/* The region's sheen, on the same box as the tile's (the cell plus bleed), with
   bleed enough to reach the part of the fillet outside the cell. */
.fillet > .sheen {
  --sheen-bleed: var(--fillet-r);
}
.fillet.at-right > .sheen {
  left: calc(var(--border-gap) + var(--fillet-overlap) - var(--cell-px) - var(--sheen-bleed));
}
.fillet.at-left > .sheen {
  left: calc(var(--fillet-r) - var(--border-gap) - var(--sheen-bleed));
}
.fillet.at-bottom > .sheen {
  top: calc(var(--border-gap) + var(--fillet-overlap) - var(--cell-px) - var(--sheen-bleed));
}
.fillet.at-top > .sheen {
  top: calc(var(--fillet-r) - var(--border-gap) - var(--sheen-bleed));
}

/*
 * Soft light sweeping across a region when its crown is placed. The gradient
 * is laid out over the region's bounding box (three widths wide, band in the
 * middle) and shifted by the cell's offset in it, so all of a region's tiles
 * show one continuous band moving from its left edge past its right. The
 * bleed terms account for the box reaching past the cell.
 */
.sheen {
  --sheen-bleed: 2px;
  position: absolute;
  width: calc(var(--cell-px) + 2 * var(--sheen-bleed));
  height: calc(var(--cell-px) + 2 * var(--sheen-bleed));
  background: linear-gradient(115deg, transparent 38%, var(--sheen) 50%, transparent 62%) no-repeat;
  background-size: calc(var(--rw) * var(--cell-px) * 3) calc(var(--rh) * var(--cell-px));
  opacity: 0;
  animation: sheen 0.9s ease-in-out both;
}
@keyframes sheen {
  0% {
    opacity: 0;
    background-position: calc((var(--rx) + var(--rw) * 2) * var(--cell-px) * -1 + var(--sheen-bleed)) calc(var(--ry) * var(--cell-px) * -1 + var(--sheen-bleed));
  }
  20%,
  80% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    background-position: calc(var(--rx) * var(--cell-px) * -1 + var(--sheen-bleed)) calc(var(--ry) * var(--cell-px) * -1 + var(--sheen-bleed));
  }
}
.cell:focus-visible .tile {
  outline: 3px solid var(--focus);
  outline-offset: -1px;
}

/* A large cross, nearly filling the cell, drawn here rather than from the
   icon sprite so its stroke stays slim at this size. Hints preview the same shape. */
.cross,
.hint-eliminate svg {
  width: 100%;
  height: 100%;
}
.cross-lines {
  fill: none;
  stroke: currentColor;
  stroke-width: 2.6;
  stroke-linecap: round;
}
.cross {
  color: var(--mark);
  opacity: 0.8;
  transition:
    color 0.5s ease,
    opacity 0.3s;
}
/* Where a locked drag is heading: a faint preview of the cross to come. */
.ghost-cross {
  width: 100%;
  height: 100%;
  color: var(--mark);
  opacity: 0.25;
}
.ghost-enter-active {
  transition: opacity 0.15s var(--ease-out);
}
.ghost-leave-active {
  transition: opacity 0.2s ease;
}
.ghost-enter-from,
.ghost-leave-to {
  opacity: 0;
}
/* Same size as a manual cross; a little lighter, so player marks still stand out. */
.cross.is-auto {
  opacity: 0.68;
}
/* A permanent miss: a muted red cross, set apart from the player's own marks. */
.cross.is-miss {
  color: var(--miss);
  opacity: 0.85;
}
.cross.is-error {
  color: var(--danger);
  opacity: 1;
  animation: shake 0.36s cubic-bezier(0.36, 0.07, 0.19, 0.97);
}

.crown-icon {
  width: 76%;
  height: 76%;
  filter: drop-shadow(0 1.5px 1px var(--crown-shadow));
}
.has-crown .tile {
  box-shadow:
    inset 0 1px 0 var(--highlight),
    inset 0 0 0 2px var(--crown-ring),
    inset 0 -1.5px 0 var(--tile-shade);
}

/* Hints */
.focus-out {
  opacity: 0.45;
  filter: saturate(0.6);
}
.focus-in .tile {
  box-shadow:
    inset 0 0 0 2.5px var(--hint-ring),
    0 0 0 1px var(--line);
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
  color: var(--gold-deep);
}
.hint-place .crown-icon {
  opacity: 0.55;
}
.hint-chain {
  position: relative;
  animation: none;
}
.hint-chain .crown-icon {
  opacity: 0.45;
}
.hint-step {
  position: absolute;
  top: 6%;
  right: 6%;
  min-width: 1.5em;
  padding: 0.1em 0.3em;
  border-radius: 999px;
  background: var(--gold);
  color: var(--on-gold);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  font-size: max(0.6rem, calc(var(--cell) * 0.26));
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
}
.hint-probe {
  width: 82%;
  height: 82%;
  border-radius: var(--cell-radius);
  box-shadow: inset 0 0 0 3px var(--gold-deep);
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
    filter: drop-shadow(0 0 0 transparent);
  }
  55% {
    transform: scale(1.16);
    opacity: 1;
    filter: drop-shadow(0 0 7px var(--glow));
  }
  100% {
    transform: scale(1);
    filter: drop-shadow(0 1.5px 1px var(--crown-shadow));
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
