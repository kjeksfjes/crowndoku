<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import SheetDialog from './SheetDialog.vue'
import CrownIcon from './CrownIcon.vue'
import { useGame } from '../game/store'
import { ratingFor } from '../game/rating'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const game = useGame()
const grid = ref<HTMLElement | null>(null)

const levels = computed(() => {
  const current = game.progressLevel.value
  return Array.from({ length: current }, (_, i) => {
    const n = i + 1
    const record = game.completedByLevel.value.get(n)
    return { n, crowns: record ? ratingFor(record.mistakes, record.hints) : 0, current: n === current }
  })
})
const solved = computed(() => levels.value.filter((l) => l.crowns > 0))
const perfect = computed(() => solved.value.filter((l) => l.crowns === 3).length)
/** The level on the board right now (a replay, or the progression level). */
const playing = computed(() => (game.sandbox.value ? null : game.level.value))

// Open on the most recent levels.
watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    grid.value?.querySelector('.is-current')?.scrollIntoView({ block: 'center' })
  },
)

function choose(n: number) {
  emit('close')
  if (n === playing.value) return
  game.actions.replayLevel(n)
}
</script>

<template>
  <SheetDialog :open="open" title="Levels" @close="emit('close')">
    <p class="summary">
      {{ solved.length }} solved · {{ perfect }} with all three crowns. Replay any level to earn more crowns.
    </p>
    <ol ref="grid" class="grid">
      <li v-for="l in levels" :key="l.n">
        <button
          type="button"
          class="level"
          :class="{ 'is-current': l.current, 'is-playing': l.n === playing }"
          :aria-label="l.current ? `Level ${l.n}, current level` : `Level ${l.n}, ${l.crowns} of 3 crowns, replay`"
          :data-level="l.n"
          data-sound="none"
          @click="choose(l.n)"
        >
          <span class="num">{{ l.n }}</span>
          <span v-if="l.current" class="now">Now</span>
          <span v-else class="crowns" aria-hidden="true">
            <CrownIcon v-for="i in 3" :key="i" class="mini" :class="{ lost: i > l.crowns }" />
          </span>
        </button>
      </li>
    </ol>
  </SheetDialog>
</template>

<style scoped>
.summary {
  margin: 0 0 14px;
  font-size: 0.88rem;
  color: var(--ink-soft);
  line-height: 1.4;
}
.grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(68px, 1fr));
  gap: 8px;
}
.level {
  appearance: none;
  border: 0;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 16px;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition: transform 0.15s var(--ease-out);
}
.level:active {
  transform: scale(0.95);
}
.level.is-current {
  background: linear-gradient(180deg, var(--gold-soft-top), var(--gold-soft-bottom));
  color: var(--gold-ink);
}
.level.is-playing {
  box-shadow: inset 0 0 0 2.5px var(--gold);
}
.num {
  font-size: 1.15rem;
  font-weight: 800;
}
.now {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.crowns {
  display: flex;
  gap: 1px;
}
.mini {
  width: 14px;
  height: 14px;
}
.mini.lost {
  filter: grayscale(1);
  opacity: 0.25;
}
</style>
