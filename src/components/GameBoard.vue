<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import BoardCell, { type CellMark, type HintFocus, type HintRole } from './BoardCell.vue'
import { useGame } from '../game/store'
import { GestureRecognizer } from '../game/gestures'
import { CROSS, CROWN, MISS } from '../game/session'
import { assignRegionColors, PALETTE, regionColor } from '../ui/palette'
import { settings } from '../game/store'
import { registerHapticSwitch, switchHapticsSupported } from '../game/haptics'
import { FADE_MS, MERGE_MS, finale, finaleTimeline } from '../game/finale'

const game = useGame()
const { actions } = game
const gridEl = ref<HTMLElement | null>(null)
const focusedCell = ref(0)
const hapticSwitch = ref<HTMLInputElement | null>(null)
/** iPhone haptics need the board to be the label of a hidden switch (see haptics.ts). */
const useSwitchHaptics = computed(() => switchHapticsSupported && settings.experimentalHaptics)
watch(hapticSwitch, (input) => registerHapticSwitch(input))

const puzzle = computed(() => game.puzzle.value!)
const size = computed(() => puzzle.value.size)
const colors = computed(() => assignRegionColors(puzzle.value))

watch(puzzle, () => (focusedCell.value = 0))

const complete = computed(() => game.status.value === 'complete')
/** Region shapes show with region spacing, and on a solved board, where the regions merge. */
const regionAware = computed(() => settings.regionSpacing || complete.value)

/**
 * Sides of each cell that face another region or the board edge (1 top,
 * 2 right, 4 bottom, 8 left). Without region shapes every side counts as a
 * border, which gives an even grid.
 */
const edges = computed(() => {
  const { size: n, regions } = puzzle.value
  if (!regionAware.value) return regions.map(() => 15)
  return regions.map((id, cell) => {
    const r = Math.floor(cell / n)
    const c = cell % n
    const differs = (rr: number, cc: number) => rr < 0 || rr >= n || cc < 0 || cc >= n || regions[rr * n + cc] !== id
    return (differs(r - 1, c) ? 1 : 0) | (differs(r, c + 1) ? 2 : 0) | (differs(r + 1, c) ? 4 : 0) | (differs(r, c - 1) ? 8 : 0)
  })
})

/**
 * Corners of each cell where its region turns inward (1 top-left, 2 top-right,
 * 4 bottom-right, 8 bottom-left): both sides at that corner stay in the
 * region, but the diagonal cell doesn't. Only relevant with region shapes.
 */
const innerCorners = computed(() => {
  const { size: n, regions } = puzzle.value
  if (!regionAware.value) return regions.map(() => 0)
  return regions.map((id, cell) => {
    const r = Math.floor(cell / n)
    const c = cell % n
    const same = (rr: number, cc: number) => rr >= 0 && rr < n && cc >= 0 && cc < n && regions[rr * n + cc] === id
    const inner = (dr: number, dc: number) => same(r + dr, c) && same(r, c + dc) && !same(r + dr, c + dc)
    return (inner(-1, -1) ? 1 : 0) | (inner(-1, 1) ? 2 : 0) | (inner(1, 1) ? 4 : 0) | (inner(1, -1) ? 8 : 0)
  })
})

/**
 * Ends of each cell's top edge that run into a neighbour's inward corner
 * (1 left, 2 right): the region carries on up past that end, round the
 * neighbour's curve.
 */
const topTrims = computed(() => {
  const { size: n, regions } = puzzle.value
  if (!regionAware.value) return regions.map(() => 0)
  return regions.map((id, cell) => {
    const r = Math.floor(cell / n)
    const c = cell % n
    const same = (rr: number, cc: number) => rr >= 0 && rr < n && cc >= 0 && cc < n && regions[rr * n + cc] === id
    if (same(r - 1, c)) return 0
    const runsOn = (dc: number) => same(r, c + dc) && same(r - 1, c + dc)
    return (runsOn(-1) ? 1 : 0) | (runsOn(1) ? 2 : 0)
  })
})

const hintView = computed(() => {
  const h = game.hint.value
  if (!h) return guideView.value
  const roles = new Map<number, HintRole>()
  const steps = new Map<number, number>()
  // A nudge only rings where to look.
  if (game.hintStage.value === 'nudge') return { roles, steps, focus: new Set(h.focus) }
  if (h.kind === 'deduction') {
    for (const c of h.eliminate) roles.set(c, h.probes?.includes(c) ? 'probe' : 'eliminate')
    if (h.place !== undefined) roles.set(h.place, 'place')
    h.chain?.forEach((c, i) => {
      roles.set(c, 'chain')
      steps.set(c, i + 1)
    })
  } else if (h.kind === 'reveal') {
    roles.set(h.place, 'place')
  }
  // Only the cells the reasoning is about get the highlight ring. Cells the
  // hint acts on stay undimmed and show their marker, but aren't ringed.
  return { roles, steps, focus: new Set(h.focus) }
})

/** The walkthrough's step, shown like a hint: its cells ringed, the move marked. Its last card marks nothing. */
const guideView = computed(() => {
  const g = game.guide.value
  if (!g || !g.focus.length) return null
  const roles = new Map<number, HintRole>(g.eliminate.map((c) => [c, 'eliminate']))
  if (g.place !== undefined) roles.set(g.place, 'place')
  return { roles, steps: new Map<number, number>(), focus: new Set(g.focus) }
})

/** Sheen key for the win sequence; placement sheens use the store's positive tokens. */
const FINALE_SHEEN = -1

/**
 * Each cell's place in its region's bounding box (in cells), so the region's
 * tiles share one sheen that sweeps across the whole region as a single band.
 */
const regionBoxes = computed(() => {
  const { size: n, regions } = puzzle.value
  const bounds = new Map<number, { r0: number; c0: number; r1: number; c1: number }>()
  regions.forEach((id, cell) => {
    const r = Math.floor(cell / n)
    const c = cell % n
    const b = bounds.get(id)
    if (!b) bounds.set(id, { r0: r, c0: c, r1: r, c1: c })
    else Object.assign(b, { r0: Math.min(b.r0, r), c0: Math.min(b.c0, c), r1: Math.max(b.r1, r), c1: Math.max(b.c1, c) })
  })
  return regions.map((id, cell) => {
    const b = bounds.get(id)!
    return { x: (cell % n) - b.c0, y: Math.floor(cell / n) - b.r0, w: b.c1 - b.c0 + 1, h: b.r1 - b.r0 + 1 }
  })
})

/** Cells of the region whose sheen runs after a crown is placed. */
const sheen = computed(() => {
  const sh = game.shimmer.value
  return sh ? { token: sh.token, cells: new Set(sh.cells) } : null
})

/** A cell's sheen: the win sequence's, else a new crown's, else a pulse's. */
function sheenFor(cell: number) {
  const box = regionBoxes.value[cell]
  const f = finaleView.value
  if (f) return { sheenKey: FINALE_SHEEN, sheenDelay: f.sheenAt.get(cell) ?? 0, regionBox: box }
  if (sheen.value?.cells.has(cell)) return { sheenKey: sheen.value.token, sheenDelay: 0, regionBox: box }
  const p = pulseView.value?.cells.get(cell)
  if (p) return { sheenKey: pulseView.value!.token, sheenDelay: p.delay, regionBox: p.box }
  return { sheenKey: 0, sheenDelay: 0, regionBox: box }
}

/** A column's cells light up one after another, this far apart (ms). */
const COLUMN_STEP_MS = 60

/**
 * The quiet pulse along a just-resolved row, column or region, through the
 * sheen: a row is one band sweeping along it, a column lights up cell by cell
 * from the top, and a region sweeps like a crown's sheen. A crown's square
 * (the cells round it, cut off at the board's edge) sweeps as one box too, and
 * keeps the cells it shares with a row or column pulsing at the same time.
 */
const pulseView = computed(() => {
  const p = game.pulse.value
  if (!p) return null
  const n = size.value
  const skip = new Set(p.skip)
  const cells = new Map<number, { box: { x: number; y: number; w: number; h: number }; delay: number }>()
  for (const u of p.units) {
    for (let i = 0; i < n; i++) {
      if (u < n) cells.set(u * n + i, { box: { x: i, y: 0, w: n, h: 1 }, delay: 0 })
      else if (u < 2 * n) cells.set(i * n + (u - n), { box: { x: 0, y: 0, w: 1, h: 1 }, delay: i * COLUMN_STEP_MS })
    }
    if (u >= 2 * n) puzzle.value.regions.forEach((id, c) => id === u - 2 * n && cells.set(c, { box: regionBoxes.value[c], delay: 0 }))
  }
  for (const crown of p.squares) {
    const [r, c] = [Math.floor(crown / n), crown % n]
    const [top, left] = [Math.max(r - 1, 0), Math.max(c - 1, 0)]
    const [h, w] = [Math.min(r + 1, n - 1) - top + 1, Math.min(c + 1, n - 1) - left + 1]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.set((top + y) * n + left + x, { box: { x, y, w, h }, delay: 0 })
  }
  for (const c of skip) cells.delete(c)
  return { token: p.token, cells }
})

/**
 * Win sequence: regions take their turn in a wave from the top left, nearest
 * centre first (ties by crown row). Each merges, then its crown hops as the
 * sheen sweeps across it (finale.ts).
 */
const finaleView = computed(() => {
  if (!complete.value) return null
  const { size: n, regions, solution } = puzzle.value
  const t = finaleTimeline(n)
  const crowns = solution.map((c, r) => r * n + c)
  const centre = (id: number) => {
    const cells = regions.flatMap((r, cell) => (r === id ? [cell] : []))
    return cells.reduce((sum, cell) => sum + Math.floor(cell / n) + (cell % n), 0) / cells.length
  }
  const order = crowns.map((crown) => ({ crown, id: regions[crown], at: centre(regions[crown]) })).sort((a, b) => a.at - b.at || a.crown - b.crown)
  const crownAt = new Map<number, number>()
  const sheenAt = new Map<number, number>()
  const mergeAt = new Map<number, number>()
  order.forEach(({ crown, id }, k) => {
    crownAt.set(crown, t.regionAt(k))
    regions.forEach((r, cell) => {
      if (r !== id) return
      sheenAt.set(cell, t.regionAt(k))
      mergeAt.set(cell, t.mergeAt(k))
    })
  })
  return { crownAt, sheenAt, mergeAt }
})

function cellLabel(cell: number, mark: CellMark): string {
  const n = size.value
  const region = PALETTE[colors.value[puzzle.value.regions[cell]]].name
  const state = { empty: 'empty', cross: 'crossed out', auto: 'ruled out', crown: 'crown', miss: 'missed guess' }[mark]
  return `Row ${Math.floor(cell / n) + 1}, column ${(cell % n) + 1}, ${region} region, ${state}`
}

const cells = computed(() => {
  const s = game.session.value!
  const marks = s.state.marks
  const auto = game.autoCross.value
  const hv = hintView.value
  return marks.map((m, cell) => {
    // A cell a crown rules out shows the auto cross, even over a manual one.
    const mark: CellMark = m === CROWN ? 'crown' : m === MISS ? 'miss' : auto?.[cell] ? 'auto' : m === CROSS ? 'cross' : 'empty'
    return {
      cell,
      mark,
      color: regionColor(colors.value[puzzle.value.regions[cell]]),
      errorKey: game.errorFlash.get(cell) ?? 0,
      focus: (hv ? (hv.focus.has(cell) ? 'in' : hv.roles.has(cell) ? 'target' : 'out') : 'none') as HintFocus,
      hintRole: hv?.roles.get(cell) ?? null,
      hintStep: hv?.steps.get(cell) ?? 0,
      label: cellLabel(cell, mark),
      waveAt: finaleView.value?.crownAt.get(cell) ?? 0,
      mergeAt: finaleView.value?.mergeAt.get(cell) ?? 0,
      edges: edges.value[cell],
      innerCorners: innerCorners.value[cell],
      topTrims: topTrims.value[cell],
      ...sheenFor(cell),
      ghost: mark === 'empty' && ghostAt(cell),
    }
  })
})

// ---- pointer input ----
let rect: DOMRect | null = null
const cellAt = (x: number, y: number): number | null => {
  if (!rect) return null
  const n = size.value
  const c = Math.floor((x / rect.width) * n)
  const r = Math.floor((y / rect.height) * n)
  return r >= 0 && r < n && c >= 0 && c < n ? r * n + c : null
}

/**
 * The row or column a crossing drag keeps to, from its start cell and which
 * way it heads (+1 or -1). The empty cells ahead show faded crosses until the lift.
 */
const lockedLine = ref<{ line: 'row' | 'column'; from: number; step: number } | null>(null)

function ghostAt(cell: number): boolean {
  const l = lockedLine.value
  if (!l || complete.value) return false
  const n = size.value
  const [line, along] = l.line === 'row' ? [Math.floor(cell / n), cell % n] : [cell % n, Math.floor(cell / n)]
  const [startLine, startAlong] = l.line === 'row' ? [Math.floor(l.from / n), l.from % n] : [l.from % n, Math.floor(l.from / n)]
  return line === startLine && (along - startAlong) * l.step > 0
}

const recognizer = new GestureRecognizer(
  {
    tap: (cell) => {
      focusedCell.value = cell
      actions.tap(cell)
    },
    doubleTap: (cell) => actions.doubleTap(cell),
    dragStart: (cell) => actions.dragStart(cell),
    dragEnter: (cell) => actions.dragEnter(cell),
    dragEnd: () => actions.dragEnd(),
    lock: (line, from, to) => {
      // An erasing drag (one started on a cross) has nothing ahead to preview.
      if (game.session.value?.dragMode === 'cross') lockedLine.value = { line, from, step: to > from ? 1 : -1 }
    },
    press: () => actions.press(),
    release: () => {
      lockedLine.value = null
      actions.release()
    },
  },
  cellAt,
)

// The switch haptic plays on lift, so with it on, taps act on lift too.
watch(useSwitchHaptics, (on) => (recognizer.options.actOnRelease = on), { immediate: true })

function local(e: PointerEvent) {
  return { pointerId: e.pointerId, x: e.clientX - rect!.left, y: e.clientY - rect!.top, time: e.timeStamp }
}

function onPointerDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  // Stops text selection, focus jumps and emulated mouse events.
  e.preventDefault()
  // A board animating out after a level switch has already lost its element.
  if (game.status.value !== 'playing' || !gridEl.value) return
  rect = gridEl.value.getBoundingClientRect()
  if (recognizer.down(local(e))) gridEl.value!.setPointerCapture(e.pointerId)
}

function onPointerMove(e: PointerEvent) {
  if (!recognizer.isActive || !rect) return
  const events = e.getCoalescedEvents?.() ?? []
  for (const ev of events.length ? events : [e]) recognizer.move(local(ev))
}

const onPointerUp = (e: PointerEvent) => recognizer.up(e)
const onPointerCancel = (e: PointerEvent) => recognizer.cancel(e)

onBeforeUnmount(() => {
  if (!recognizer.isActive) return
  actions.dragEnd()
  actions.release()
})

// ---- keyboard ----
function focusCell(cell: number) {
  focusedCell.value = cell
  gridEl.value?.querySelector<HTMLElement>(`[data-cell="${cell}"]`)?.focus()
}

function onKeydown(e: KeyboardEvent) {
  const n = size.value
  const cell = focusedCell.value
  const r = Math.floor(cell / n)
  const c = cell % n
  const move = (dr: number, dc: number) => {
    e.preventDefault()
    focusCell(Math.min(n - 1, Math.max(0, r + dr)) * n + Math.min(n - 1, Math.max(0, c + dc)))
  }
  switch (e.key) {
    case 'ArrowUp':
      return move(-1, 0)
    case 'ArrowDown':
      return move(1, 0)
    case 'ArrowLeft':
      return move(0, -1)
    case 'ArrowRight':
      return move(0, 1)
    case 'Home':
      return move(0, -n)
    case 'End':
      return move(0, n)
    case ' ':
    case 'x':
    case 'X':
      e.preventDefault()
      return actions.tap(cell)
    case 'Enter':
    case 'c':
    case 'C':
      e.preventDefault()
      return actions.toggleCrown(cell)
    case 'Backspace':
    case 'Delete':
      e.preventDefault()
      return actions.clearCross(cell)
  }
}
</script>

<template>
  <div class="board" :class="{ spaced: settings.regionSpacing, 'is-complete': complete, 'finale-skip': complete && finale.skipped, 'has-hint': !!hintView }" :style="{ '--n': size, '--merge-ms': `${MERGE_MS}ms`, '--fade-ms': `${FADE_MS}ms` }">
    <component :is="useSwitchHaptics ? 'label' : 'div'" class="haptic-surface">
      <input v-if="useSwitchHaptics" ref="hapticSwitch" class="haptic-switch" type="checkbox" switch tabindex="-1" aria-hidden="true" />
      <div
        ref="gridEl"
        class="grid"
        role="grid"
        :aria-label="`${size} by ${size} puzzle board`"
        aria-describedby="board-help"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @lostpointercapture="onPointerCancel"
        @contextmenu.prevent
        @keydown="onKeydown"
        @focusin="(e) => (e.target as HTMLElement).dataset.cell && (focusedCell = Number((e.target as HTMLElement).dataset.cell))"
      >
        <div v-for="r in size" :key="r" role="row" class="row">
          <BoardCell
            v-for="item in cells.slice((r - 1) * size, r * size)"
            :key="item.cell"
            :index="item.cell"
            :color="item.color"
            :mark="item.mark"
            :error-key="item.errorKey"
            :focus="item.focus"
            :hint-role="item.hintRole"
            :hint-step="item.hintStep"
            :tabbable="item.cell === focusedCell"
            :label="item.label"
            :wave-at="item.waveAt"
            :merge-at="item.mergeAt"
            :edges="item.edges"
            :inner-corners="item.innerCorners"
            :top-trims="item.topTrims"
            :sheen-key="item.sheenKey"
            :sheen-delay="item.sheenDelay"
            :region-box="item.regionBox"
            :ghost="item.ghost"
          />
        </div>
      </div>
    </component>
    <p id="board-help" class="sr-only">
      Arrow keys move. Space or X marks a cross. Enter or C places a crown. Backspace clears a cross.
    </p>
  </div>
</template>

<style scoped>
/*
 * Registered (typed) so the solved-board merge can transition them. Tile edges,
 * corners and the concave-corner fillets all derive from these, so they move
 * together on every frame of the merge.
 */
@property --seam-gap {
  syntax: '<length>';
  inherits: true;
  initial-value: 0px;
}
@property --border-gap {
  syntax: '<length>';
  inherits: true;
  initial-value: 0px;
}
@property --seam-radius {
  syntax: '<length>';
  inherits: true;
  initial-value: 0px;
}
@property --inner-radius {
  syntax: '<length>';
  inherits: true;
  initial-value: 0px;
}
/* How far a solved board has merged, 0 to 1. */
@property --merge {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}

.board {
  --cell: calc(var(--board-size) / var(--n));
  /* One grid track: the board less its padding, split evenly. */
  --cell-px: calc((var(--board-size) - 2 * var(--pad)) / var(--n));
  /* Half the spacing between two tiles, and the tile corners. The even grid
     treats every side as a border, and its seam values say the same, so a
     solved board can morph from it without a jump. With region spacing,
     tight inside a region and wide across a border. */
  --border-gap: clamp(1px, calc(var(--cell) * 0.03), 2px);
  --seam-gap: var(--border-gap);
  --seam-radius: var(--cell-radius);
  --inner-radius: var(--cell-radius);
  --pad: clamp(4px, calc(var(--board-size) * 0.016), 9px);
  --cell-radius: clamp(5px, calc(var(--cell) * 0.18), 11px);
  /* A solved region's concave corners (BoardCell): growing in with the merge,
     late (squared) so they only show once the tiles have nearly met, to end
     concentric with the facing corner across the gap. */
  --fillet-r-exact: calc((var(--cell-radius) + 2 * var(--border-gap)) * var(--merge) * var(--merge));
  --fillet-r: var(--fillet-r-exact);
  --fillet-overlap: calc(var(--merge) * 1px);
  width: var(--board-size);
  height: var(--board-size);
  padding: var(--pad);
  border-radius: calc(var(--cell-radius) + var(--pad));
  background: var(--board-bg);
  box-shadow:
    inset 0 1px 0 var(--highlight),
    var(--shadow-md);
}
/* Whole pixels where supported, so the curve's ends snap like the straight
   tile edges they meet instead of leaving a sub-pixel step. */
@supports (width: round(1.5px, 1px)) {
  .board {
    --fillet-r: round(var(--fillet-r-exact), 1px);
  }
}
.board.spaced {
  --border-gap: clamp(2.5px, calc(var(--cell) * 0.065), 4.5px);
  --seam-gap: clamp(0.5px, calc(var(--cell) * 0.012), 1px);
  --seam-radius: clamp(2px, calc(var(--cell) * 0.06), 4px);
  --inner-radius: calc(var(--cell-radius) * 0.7);
}
/* Solved: each region merges into one solid shape, keeping the gaps between
   regions as they were. Tiles overlap by a pixel so no seam of board shows
   through between them. Each cell merges on its region's turn (--merge-at,
   finale.ts), so the values are set per cell, and the fillet radius, derived
   from --merge, is worked out again there. */
.board.is-complete :deep(.cell) {
  --seam-gap: -1px;
  --seam-radius: 0px;
  --inner-radius: 0px;
  --merge: 1;
  --fillet-r-exact: calc((var(--cell-radius) + 2 * var(--border-gap)) * var(--merge) * var(--merge));
  --fillet-r: var(--fillet-r-exact);
  --fillet-overlap: calc(var(--merge) * 1px);
  transition:
    --seam-gap var(--merge-ms) var(--ease-in-out) var(--merge-at),
    --seam-radius var(--merge-ms) var(--ease-in-out) var(--merge-at),
    --inner-radius var(--merge-ms) var(--ease-in-out) var(--merge-at),
    --merge var(--merge-ms) var(--ease-in-out) var(--merge-at);
}
@supports (width: round(1.5px, 1px)) {
  .board.is-complete :deep(.cell) {
    --fillet-r: round(var(--fillet-r-exact), 1px);
  }
}
.grid {
  position: relative;
  /* Keeps the fillets' z-index (BoardCell) inside the board. */
  isolation: isolate;
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(var(--n), 1fr);
  grid-template-rows: repeat(var(--n), 1fr);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.row {
  display: contents;
}
.haptic-surface {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
}
.haptic-switch {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

/* Win sequence: on each region's turn its marks clear, it merges, and its crown hops. */
.board.is-complete :deep(.cross) {
  opacity: 0;
  scale: 0.6;
  transition:
    opacity 0.2s ease-in calc(var(--merge-at) - var(--fade-ms)),
    scale 0.2s ease-in calc(var(--merge-at) - var(--fade-ms));
}
/* Crossed tiles regain their full colour as their region merges. */
.board.is-complete :deep(.is-crossed .tile) {
  background-color: var(--cell-color);
  transition: background-color var(--merge-ms) var(--ease-in-out) var(--merge-at);
}
/* Concave corners round off as the regions merge: the tile corner is cut back and the fillet fills in. */
.board.is-complete :deep(.tile) {
  mask-image: var(--fillet-mask, none);
  mask-composite: intersect;
}
.board.is-complete :deep(.fillet) {
  display: block;
}
/* A merged region reads as one piece: only its top edge keeps the highlight. */
.board.is-complete :deep(.tile) {
  box-shadow: none;
}
.board.is-complete :deep(.tile.top-edge) {
  box-shadow: inset 0 1px 0 var(--highlight);
}
/* A top edge that runs into a neighbour's curve: the highlight stops where the
   curve starts, and the fillet carries it on round the bend. */
.board.is-complete :deep(.tile.top-edge.trimmed) {
  box-shadow: none;
  background-image: linear-gradient(var(--highlight), var(--highlight));
  background-repeat: no-repeat;
  background-position: var(--trim-l) 0;
  background-size: calc(100% - var(--trim-l) - var(--trim-r)) 1px;
}
.board.is-complete :deep(.crown-icon) {
  animation: crown-wave 0.7s var(--ease-spring) var(--wave-at) both;
}
.board.finale-skip :deep(.crown-icon),
.board.finale-skip :deep(.sheen) {
  animation: none;
}
.board.finale-skip :deep(.sheen) {
  display: none;
}
.board.finale-skip,
.board.finale-skip :deep(.cell),
.board.finale-skip :deep(.cross),
.board.finale-skip :deep(.tile),
.board.finale-skip :deep(.is-crossed .tile) {
  transition: none;
}
@keyframes crown-wave {
  0%,
  100% {
    transform: none;
  }
  40% {
    transform: translateY(-14%) scale(1.12);
    filter: drop-shadow(0 0 8px var(--glow));
  }
}
</style>
