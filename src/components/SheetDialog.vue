<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { sound } from '../game/audio'

/**
 * Native <dialog>: a bottom sheet on phones, a centred card on wider screens.
 * The title row, and anything in the `pinned` slot, stays at the top while the
 * rest scrolls under it. With `back` (the button's label), a back button
 * before the title emits `back`, for a sheet opened from another.
 */
const props = defineProps<{ open: boolean; title: string; back?: string }>()
const emit = defineEmits<{ close: []; back: [] }>()
const el = ref<HTMLDialogElement | null>(null)
/** Content has scrolled under the pinned top, which then shows a divider. */
const scrolled = ref(false)
const onScroll = (e: Event) => (scrolled.value = (e.target as HTMLElement).scrollTop > 0)
/** The pinned top's height, as --pinned-h for content with sticky headers of its own to stop below it. */
const top = ref<HTMLElement | null>(null)
const pinnedHeight = ref(0)
const resize = new ResizeObserver(([entry]) => (pinnedHeight.value = entry.borderBoxSize[0].blockSize))
onMounted(() => top.value && resize.observe(top.value))
onBeforeUnmount(() => resize.disconnect())

function sync() {
  const d = el.value
  if (!d) return
  if (props.open && !d.open) {
    d.showModal()
    sound.play('open')
  }
  if (!props.open && d.open) d.close()
}

/** However the sheet closed (button, backdrop, Escape, or the parent). */
function onClose() {
  sound.play('close')
  emit('close')
}
onMounted(sync)
watch(() => props.open, sync)

function onBackdrop(e: MouseEvent) {
  if (e.target === el.value) emit('close')
}
</script>

<template>
  <dialog ref="el" class="sheet" :aria-label="title" @close="onClose" @click="onBackdrop">
    <div class="sheet-body" :style="{ '--pinned-h': `${pinnedHeight}px` }" @scroll.passive="onScroll">
      <div ref="top" class="sheet-top" :class="{ scrolled }">
        <header class="sheet-head">
          <button v-if="back" type="button" class="round back" :aria-label="back" data-sound="none" @click="emit('back')">
            <AppIcon name="back" />
          </button>
          <h2 tabindex="-1" autofocus>{{ title }}</h2>
          <button type="button" class="round close" aria-label="Close" data-sound="none" @click="emit('close')">
            <AppIcon name="close" />
          </button>
        </header>
        <slot name="pinned" />
      </div>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
.sheet {
  border: 0;
  padding: 0;
  margin: auto auto 0;
  width: 100%;
  max-width: 460px;
  max-height: min(88dvh, 720px);
  background: var(--surface);
  color: var(--ink);
  border-radius: 28px 28px 0 0;
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}
.sheet[open] {
  animation: sheet-up 0.32s var(--ease-out);
}
.sheet::backdrop {
  background: var(--backdrop);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
}
.sheet[open]::backdrop {
  animation: fade 0.25s ease-out;
}
/* The body scrolls inside the sheet's rounded shape, with a slim scrollbar. */
.sheet-body {
  max-height: inherit;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 22px calc(22px + env(safe-area-inset-bottom));
}
/* Spans the body's side padding too, so nothing scrolling under it shows at the edges. */
.sheet-top {
  position: sticky;
  top: 0;
  /* Above content's own sticky headers. */
  z-index: 2;
  margin: 0 -22px;
  padding: 20px 22px 0;
  background: var(--surface);
  border-bottom: 1px solid transparent;
  transition: border-color 0.2s;
}
.sheet-top.scrolled {
  border-bottom-color: var(--line);
}
/* Chrome and Safari: a thin pill on a clear track, inset from the edge and kept
   clear of the rounded corners, like macOS. */
.sheet-body::-webkit-scrollbar {
  width: 14px;
}
.sheet-body::-webkit-scrollbar-track {
  background: transparent;
  margin-block: 24px;
}
.sheet-body::-webkit-scrollbar-thumb {
  background: var(--scroll-thumb) padding-box;
  border: 4px solid transparent;
  border-radius: 999px;
}
.sheet-body::-webkit-scrollbar-thumb:hover {
  background-color: var(--scroll-thumb-hover);
}
/* Firefox has no scrollbar pseudo-elements; the standard properties come closest.
   (Chrome would let these override the pseudo-elements above, hence the guard.) */
@supports not selector(::-webkit-scrollbar) {
  .sheet-body {
    scrollbar-width: thin;
    scrollbar-color: var(--scroll-thumb) transparent;
  }
}
.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
h2 {
  outline: none;
  flex: 1;
  margin: 0;
  font-size: 1.3rem;
  font-weight: 800;
  letter-spacing: -0.01em;
}
.round {
  appearance: none;
  border: 0;
  background: var(--surface-2);
  border-radius: 50%;
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  cursor: pointer;
  color: var(--ink-soft);
}
.round .app-icon {
  width: 18px;
  height: 18px;
}
.back {
  margin-right: 12px;
}
@media (min-width: 640px) {
  .sheet {
    margin: auto;
    border-radius: 28px;
  }
  .sheet[open] {
    animation: pop-in 0.28s var(--ease-out);
  }
  .sheet-body {
    padding-bottom: 24px;
  }
}
@keyframes sheet-up {
  from {
    transform: translateY(40px);
    opacity: 0;
  }
}
@keyframes pop-in {
  from {
    transform: scale(0.96) translateY(8px);
    opacity: 0;
  }
}
@keyframes fade {
  from {
    opacity: 0;
  }
}
</style>
