<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import BoardCell, { type CellMark, type HintFocus, type HintRole } from './BoardCell.vue'
import { useGame } from '../game/store'
import { GestureRecognizer } from '../game/gestures'
import { CROSS, CROWN, MISS } from '../game/session'
import { assignRegionColors, PALETTE } from '../ui/palette'
import { settings } from '../game/store'
import { registerHapticSwitch, switchHapticsSupported } from '../game/haptics'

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

/**
 * Sides of each cell that face another region or the board edge (1 top,
 * 2 right, 4 bottom, 8 left). Without region spacing every side counts as a
 * border, which gives an even grid.
 */
const edges = computed(() => {
  const { size: n, regions } = puzzle.value
  if (!settings.regionSpacing) return regions.map(() => 15)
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
 * region, but the diagonal cell doesn't. Only relevant with region spacing.
 */
const innerCorners = computed(() => {
  const { size: n, regions } = puzzle.value
  if (!settings.regionSpacing) return regions.map(() => 0)
  return regions.map((id, cell) => {
    const r = Math.floor(cell / n)
    const c = cell % n
    const same = (rr: number, cc: number) => rr >= 0 && rr < n && cc >= 0 && cc < n && regions[rr * n + cc] === id
    const inner = (dr: number, dc: number) => same(r + dr, c) && same(r, c + dc) && !same(r + dr, c + dc)
    return (inner(-1, -1) ? 1 : 0) | (inner(-1, 1) ? 2 : 0) | (inner(1, 1) ? 4 : 0) | (inner(1, -1) ? 8 : 0)
  })
})

const hintView = computed(() => {
  const h = game.hint.value
  if (!h) return null
  const roles = new Map<number, HintRole>()
  if (h.kind === 'deduction') {
    for (const c of h.eliminate) roles.set(c, h.probe === c ? 'probe' : 'eliminate')
    if (h.place !== undefined) roles.set(h.place, 'place')
  } else if (h.kind === 'reveal') {
    roles.set(h.place, 'place')
  }
  // Only the cells the reasoning is about get the highlight ring. Cells the
  // hint acts on stay undimmed and show their marker, but aren't ringed.
  return { roles, focus: new Set(h.focus) }
})

/** Region sheen: steps (Manhattan distance) from the crown for each cell it covers. */
const sheen = computed(() => {
  const sh = game.shimmer.value
  if (!sh) return null
  const n = size.value
  const dist = (c: number) => Math.abs(Math.floor(c / n) - Math.floor(sh.origin / n)) + Math.abs((c % n) - (sh.origin % n))
  return { token: sh.token, cells: new Map(sh.cells.map((c) => [c, dist(c)])) }
})

const crownOrder = computed(() => {
  // Completion wave runs row by row.
  const order = new Map<number, number>()
  puzzle.value.solution.forEach((c, r) => order.set(r * size.value + c, r))
  return order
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
    const mark: CellMark = m === CROWN ? 'crown' : m === MISS ? 'miss' : m === CROSS ? 'cross' : auto?.[cell] ? 'auto' : 'empty'
    return {
      cell,
      mark,
      color: PALETTE[colors.value[puzzle.value.regions[cell]]].hex,
      errorKey: game.errorFlash.get(cell) ?? 0,
      focus: (hv ? (hv.focus.has(cell) ? 'in' : hv.roles.has(cell) ? 'target' : 'out') : 'none') as HintFocus,
      hintRole: hv?.roles.get(cell) ?? null,
      label: cellLabel(cell, mark),
      wave: crownOrder.value.get(cell) ?? 0,
      edges: edges.value[cell],
      innerCorners: innerCorners.value[cell],
      sheenKey: sheen.value?.cells.has(cell) ? sheen.value.token : 0,
      sheenStep: sheen.value?.cells.get(cell) ?? 0,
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

onBeforeUnmount(() => recognizer.isActive && actions.dragEnd())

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
  <div class="board" :class="{ spaced: settings.regionSpacing, 'is-complete': game.status.value === 'complete', 'has-hint': !!hintView }" :style="{ '--n': size }">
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
            :tabbable="item.cell === focusedCell"
            :label="item.label"
            :wave="item.wave"
            :edges="item.edges"
            :inner-corners="item.innerCorners"
            :sheen-key="item.sheenKey"
            :sheen-step="item.sheenStep"
          />
        </div>
      </div>
    </component>
    <p id="board-help" class="sr-only">
      Arrow keys move. Space or X marks a cross. Enter or C places or removes a crown. Backspace clears a cross.
    </p>
  </div>
</template>

<style scoped>
.board {
  --cell: calc(var(--board-size) / var(--n));
  /* Half the spacing between two tiles. Even by default; with region spacing,
     tight inside a region and wide across a border. */
  --seam-gap: clamp(0.5px, calc(var(--cell) * 0.012), 1px);
  --border-gap: clamp(1px, calc(var(--cell) * 0.03), 2px);
  --seam-radius: clamp(2px, calc(var(--cell) * 0.06), 4px);
  --inner-radius: calc(var(--cell-radius) * 0.7);
  --pad: clamp(4px, calc(var(--board-size) * 0.016), 9px);
  --cell-radius: clamp(5px, calc(var(--cell) * 0.18), 11px);
  width: var(--board-size);
  height: var(--board-size);
  padding: var(--pad);
  border-radius: calc(var(--cell-radius) + var(--pad));
  background: var(--board-bg);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.6),
    var(--shadow-md);
}
.board.spaced {
  --border-gap: clamp(2.5px, calc(var(--cell) * 0.065), 4.5px);
}
.grid {
  position: relative;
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
</style>
