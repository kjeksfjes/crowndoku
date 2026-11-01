<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import SheetDialog from './SheetDialog.vue'
import CrownIcon from './CrownIcon.vue'
import { useGame } from '../game/store'
import { ratingFor } from '../game/rating'
import { shortDate } from '../game/daily'
import { levelConfig } from '../engine/progression'
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../engine/types'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const game = useGame()
const list = ref<HTMLElement | null>(null)

const levels = computed(() => {
  const current = game.progressLevel.value
  return Array.from({ length: current }, (_, i) => {
    const n = i + 1
    const record = game.completedByLevel.value.get(n)
    const { size, difficulty } = levelConfig(n)
    return { n, size, difficulty, rank: DIFFICULTIES.indexOf(difficulty) + 1, crowns: record ? ratingFor(record.mistakes, record.hints) : 0, current: n === current }
  })
})
const BLOCK = 10
/** Reached levels in order, in blocks of ten. Each tile shows its own difficulty, since the progression mixes them. */
const blocks = computed(() =>
  Array.from({ length: Math.ceil(levels.value.length / BLOCK) }, (_, b) => {
    const ls = levels.value.slice(b * BLOCK, (b + 1) * BLOCK)
    const solvedHere = ls.filter((l) => l.crowns > 0)
    return {
      first: b * BLOCK + 1,
      last: (b + 1) * BLOCK,
      sizes: [...new Set(ls.map((l) => l.size))].sort((a, b) => a - b).map((s) => `${s}×${s}`).join(' · '),
      crowns: solvedHere.reduce((sum, l) => sum + l.crowns, 0),
      possible: solvedHere.length * 3,
      levels: ls,
    }
  }),
)
const solved = computed(() => levels.value.filter((l) => l.crowns > 0))
const perfect = computed(() => solved.value.filter((l) => l.crowns === 3).length)
/** The level on the board right now (a replay, or the progression level). */
const playing = computed(() => (game.sandbox.value || game.daily.value ? null : game.level.value))

const daily = computed(() => game.todayDaily.value)
const dailyCrowns = computed(() => (daily.value.record ? ratingFor(daily.value.record.mistakes, daily.value.record.hints) : 0))
const dailyTime = computed(() => {
  const s = Math.round((daily.value.record?.timeMs ?? 0) / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

function playDaily() {
  emit('close')
  game.actions.playDaily()
}

// Open on the most recent levels.
watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    list.value?.querySelector('.is-current')?.scrollIntoView({ block: 'center' })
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
    <template #pinned>
      <component
        :is="daily.record ? 'div' : 'button'"
        class="daily"
        :class="{ solved: daily.record }"
        data-testid="daily-card"
        v-bind="daily.record ? {} : { type: 'button', 'data-sound': 'none', onClick: playDaily }"
      >
        <span class="daily-text">
          <span class="daily-title">Today's puzzle</span>
          <span class="daily-sub">{{ shortDate(daily.date) }} · {{ daily.size }}×{{ daily.size }} · {{ DIFFICULTY_LABELS[daily.difficulty] }}</span>
        </span>
        <span v-if="daily.record" class="daily-result" :aria-label="`Solved in ${dailyTime}, ${dailyCrowns} of 3 crowns`">
          <span class="crowns" aria-hidden="true"><CrownIcon v-for="i in 3" :key="i" class="mini" :class="{ lost: i > dailyCrowns }" /></span>
          <span class="daily-time" aria-hidden="true">{{ dailyTime }}</span>
        </span>
        <span v-else class="daily-action">{{ daily.playing ? 'Playing' : daily.started ? 'Continue' : 'Play' }}</span>
      </component>
    </template>

    <p class="summary">
      {{ solved.length }} solved · {{ perfect }} with all three crowns. Replay any level to earn more crowns.
    </p>
    <div ref="list">
      <section v-for="b in blocks" :key="b.first" class="group" :aria-labelledby="`block-${b.first}`">
        <h3 :id="`block-${b.first}`" class="group-head">
          Levels {{ b.first }}–{{ b.last }}
          <span class="group-sizes">{{ b.sizes }}</span>
          <span v-if="b.possible" class="group-crowns" :aria-label="`${b.crowns} of ${b.possible} crowns`">
            <CrownIcon class="mini" />{{ b.crowns }}/{{ b.possible }}
          </span>
        </h3>
        <ol class="grid">
          <li v-for="l in b.levels" :key="l.n">
            <button
              type="button"
              class="level"
              :class="{ 'is-current': l.current, 'is-playing': l.n === playing }"
              :aria-label="
                l.current
                  ? `Level ${l.n}, ${DIFFICULTY_LABELS[l.difficulty]}, current level`
                  : `Level ${l.n}, ${DIFFICULTY_LABELS[l.difficulty]}, ${l.crowns} of 3 crowns, replay`
              "
              :data-level="l.n"
              data-sound="none"
              @click="choose(l.n)"
            >
              <span class="dots" aria-hidden="true"><span v-for="i in DIFFICULTIES.length" :key="i" class="dot" :class="{ on: i <= l.rank }" /></span>
              <span class="num">{{ l.n }}</span>
              <span v-if="l.current" class="now">Now</span>
              <span v-else class="crowns" aria-hidden="true">
                <CrownIcon v-for="i in 3" :key="i" class="mini" :class="{ lost: i > l.crowns }" />
              </span>
            </button>
          </li>
        </ol>
      </section>
    </div>
  </SheetDialog>
</template>

<style scoped>
.daily {
  appearance: none;
  border: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 4px 0 12px;
  padding: 14px 16px;
  border-radius: 18px;
  background: linear-gradient(180deg, var(--gold-soft-top), var(--gold-soft-bottom));
  color: var(--gold-ink);
  text-align: left;
  cursor: pointer;
  transition: transform 0.15s var(--ease-out);
}
button.daily:active {
  transform: scale(0.98);
}
.daily.solved {
  background: var(--bg);
  color: var(--ink);
  cursor: default;
}
.daily-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.daily-title {
  font-weight: 800;
}
.daily-sub {
  font-size: 0.82rem;
  opacity: 0.8;
}
.daily-action {
  flex: none;
  padding: 0.45rem 1rem;
  border-radius: 999px;
  background: linear-gradient(180deg, #f2c25f 0%, var(--gold) 100%);
  color: var(--on-gold);
  font-weight: 700;
  font-size: 0.88rem;
}
.daily-result {
  display: flex;
  align-items: center;
  gap: 10px;
}
.daily-time {
  font-weight: 700;
  color: var(--ink-soft);
}
.summary {
  margin: 12px 0 14px;
  font-size: 0.88rem;
  color: var(--ink-soft);
  line-height: 1.4;
}
/* Sticks just below the sheet's pinned top while its group scrolls past; the next group's head pushes it up. */
.group-head {
  position: sticky;
  top: var(--pinned-h, 0);
  /* Above the tiles (dimmed crowns form their own layers), below the sheet's top. */
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 -22px;
  padding: 10px 22px 8px;
  background: var(--surface);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-soft);
}
.group + .group {
  margin-top: 10px;
}
.group-sizes {
  letter-spacing: 0.04em;
  text-transform: none;
  font-weight: 600;
  color: var(--ink-faint);
}
.group-crowns {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4px;
  letter-spacing: 0.04em;
  font-weight: 700;
}
.dots {
  display: flex;
  gap: 2px;
}
.dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--line);
}
.dot.on {
  background: var(--gold);
}
.is-current .dot {
  background: color-mix(in srgb, var(--gold-ink) 20%, transparent);
}
.is-current .dot.on {
  background: var(--gold-ink);
}
.grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  /* Five across, so a block of ten is two full rows. */
  grid-template-columns: repeat(5, 1fr);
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
  gap: 4px;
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
