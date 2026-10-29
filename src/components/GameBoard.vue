<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import BoardCell, { type CellMark, type HintRole } from './BoardCell.vue'
import { useGame } from '../game/store'
import { GestureRecognizer } from '../game/gestures'
import { CROSS, CROWN } from '../game/session'
import { assignRegionColors, PALETTE } from '../ui/palette'

const game = useGame()
const { actions } = game
const gridEl = ref<HTMLElement | null>(null)
const focusedCell = ref(0)

const puzzle = computed(() => game.puzzle.value!)
const size = computed(() => puzzle.value.size)
const colors = computed(() => assignRegionColors(puzzle.value))

watch(puzzle, () => (focusedCell.value = 0))

/** Region boundaries as one SVG path, in cell units (gap centres sit on integers). */
const outlinePath = computed(() => {
  const { size: n, regions } = puzzle.value
  let d = ''
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const id = regions[r * n + c]
      if (c < n - 1 && regions[r * n + c + 1] !== id) d += `M${c + 1} ${r}V${r + 1}`
      if (r < n - 1 && regions[(r + 1) * n + c] !== id) d += `M${c} ${r + 1}H${c + 1}`
    }
  }
  return d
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
  const focus = new Set([...h.focus, ...roles.keys()])
  return { roles, focus }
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
  const state = { empty: 'empty', cross: 'crossed out', auto: 'ruled out', crown: 'crown' }[mark]
  return `Row ${Math.floor(cell / n) + 1}, column ${(cell % n) + 1}, ${region} region, ${state}`
}

const cells = computed(() => {
  const s = game.session.value!
  const marks = s.state.marks
  const auto = game.autoCross.value
  const hv = hintView.value
  return marks.map((m, cell) => {
    const mark: CellMark = m === CROWN ? 'crown' : m === CROSS ? 'cross' : auto?.[cell] ? 'auto' : 'empty'
    return {
      cell,
      mark,
      color: PALETTE[colors.value[puzzle.value.regions[cell]]].hex,
      errorKey: game.errorFlash.get(cell) ?? 0,
      focus: (hv ? (hv.focus.has(cell) ? 'in' : 'out') : 'none') as 'in' | 'out' | 'none',
      hintRole: hv?.roles.get(cell) ?? null,
      label: cellLabel(cell, mark),
      wave: crownOrder.value.get(cell) ?? 0,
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

function local(e: PointerEvent) {
  return { pointerId: e.pointerId, x: e.clientX - rect!.left, y: e.clientY - rect!.top, time: e.timeStamp }
}

function onPointerDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  // Stops text selection, focus jumps and emulated mouse events.
  e.preventDefault()
  if (game.status.value !== 'playing') return
  rect = gridEl.value!.getBoundingClientRect()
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
  <div class="board" :class="{ 'is-complete': game.status.value === 'complete', 'has-hint': !!hintView }" :style="{ '--n': size }">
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
        />
      </div>
      <svg class="outlines" :viewBox="`0 0 ${size} ${size}`" preserveAspectRatio="none" aria-hidden="true">
        <path :d="outlinePath" />
      </svg>
    </div>
    <p id="board-help" class="sr-only">
      Arrow keys move. Space or X marks a cross. Enter or C places or removes a crown. Backspace clears a cross.
    </p>
  </div>
</template>

<style scoped>
.board {
  --gap: clamp(2px, calc(var(--board-size) / var(--n) * 0.06), 4px);
  --pad: clamp(6px, calc(var(--board-size) * 0.022), 12px);
  --cell-radius: clamp(4px, calc(var(--board-size) / var(--n) * 0.16), 10px);
  width: var(--board-size);
  height: var(--board-size);
  padding: var(--pad);
  border-radius: calc(var(--cell-radius) + var(--pad));
  background: var(--board-bg);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.6),
    var(--shadow-md);
}
.grid {
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(var(--n), 1fr);
  grid-template-rows: repeat(var(--n), 1fr);
  gap: var(--gap);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.row {
  display: contents;
}
.outlines {
  position: absolute;
  inset: calc(var(--gap) / -2);
  width: calc(100% + var(--gap));
  height: calc(100% + var(--gap));
  pointer-events: none;
  /* Edge segments stop flush with the outer cells. */
  clip-path: inset(calc(var(--gap) / 2));
  transition: opacity 0.25s;
}
.outlines path {
  fill: none;
  stroke: var(--boundary);
  stroke-width: clamp(2px, calc(var(--gap) * 0.95), 3.2px);
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}
.has-hint .outlines {
  opacity: 0.5;
}
</style>
