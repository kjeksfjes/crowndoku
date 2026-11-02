<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import SheetDialog from './SheetDialog.vue'
import CrownIcon from './CrownIcon.vue'
import { useGame } from '../game/store'
import { ratingFor } from '../game/rating'
import { shortDate } from '../game/daily'
import { levelConfig } from '../engine/progression'
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../engine/types'
import type { EndlessTier } from '../game/endless'
import { formatTime } from '../ui/format'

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
const playing = computed(() => (game.sandbox.value || game.daily.value || game.endless.value ? null : game.level.value))

const daily = computed(() => game.todayDaily.value)
const dailyCrowns = computed(() => (daily.value.record ? ratingFor(daily.value.record.mistakes, daily.value.record.hints) : 0))
const dailyTime = computed(() => formatTime(daily.value.record?.timeMs ?? 0))

function playDaily() {
  emit('close')
  game.actions.playDaily()
}

const tab = ref<'levels' | 'endless'>('levels')
const tiers = computed(() => game.endlessTiers.value.map((t) => ({ ...t, rank: DIFFICULTIES.indexOf(t.tier) + 1 })))
const endlessHasNew = computed(() => tiers.value.some((t) => t.unlocked && !t.seen))
/** Tiers new on this visit to the tab: tagged and glinting until the sheet closes, though already marked seen. */
const newTiers = ref(new Set<EndlessTier>())
const sizesOf = (sizes: number[]) => sizes.map((s) => `${s}×${s}`).join(' · ')

function playTier(tier: EndlessTier) {
  emit('close')
  game.actions.playEndless(tier)
}

// Open on the tab of the board being played, and the levels tab on the most recent levels.
watch(
  () => props.open,
  (open) => {
    if (open) tab.value = game.endless.value && game.endlessUnlocked.value ? 'endless' : 'levels'
    else newTiers.value = new Set()
  },
)
watch(
  [() => props.open, tab],
  async ([open, t]) => {
    if (!open) return
    if (t === 'endless') {
      for (const x of tiers.value) if (x.unlocked && !x.seen) newTiers.value.add(x.tier)
      game.actions.markEndlessSeen()
      return
    }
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
      <div v-if="game.endlessUnlocked.value" class="tabs" role="tablist" aria-label="Levels or Endless">
        <button
          v-for="t in (['levels', 'endless'] as const)"
          :id="`tab-${t}`"
          :key="t"
          type="button"
          role="tab"
          class="tab"
          :aria-selected="tab === t"
          :aria-controls="`panel-${t}`"
          data-sound="none"
          @click="tab = t"
        >
          {{ t === 'levels' ? 'Levels' : 'Endless' }}
          <span v-if="t === 'endless' && endlessHasNew" class="new-tag">New</span>
        </button>
      </div>
    </template>

    <div v-if="tab === 'endless'" id="panel-endless" role="tabpanel" aria-labelledby="tab-endless">
      <p class="summary">Fresh puzzles, as many as you like. They show your crowns but don't move your level.</p>
      <ul class="tiers">
        <li
          v-for="t in tiers"
          :key="t.tier"
          class="tier"
          :class="{ locked: !t.unlocked, 'is-new': newTiers.has(t.tier), 'is-playing': t.playing }"
          :data-tier="t.tier"
        >
          <span class="dots" aria-hidden="true"><span v-for="i in DIFFICULTIES.length" :key="i" class="dot" :class="{ on: i <= t.rank }" /></span>
          <span class="tier-text">
            <span class="tier-name">
              {{ DIFFICULTY_LABELS[t.tier] }}
              <span v-if="newTiers.has(t.tier)" class="new-tag">New</span>
            </span>
            <span class="tier-sub">{{ t.unlocked ? sizesOf(t.sizes) : `Solve level ${t.unlockLevel}` }}</span>
            <span v-if="t.solved" class="tier-stats" data-testid="tier-stats">
              {{ t.solved }} solved<template v-if="t.bestMs !== null"> · best {{ formatTime(t.bestMs) }}</template>
            </span>
          </span>
          <button
            v-if="t.unlocked"
            type="button"
            class="tier-play"
            :aria-label="`${t.playing ? 'Playing' : t.started ? 'Continue' : 'Play'} Endless ${DIFFICULTY_LABELS[t.tier]}`"
            data-sound="none"
            @click="playTier(t.tier)"
          >
            {{ t.playing ? 'Playing' : t.started ? 'Continue' : 'Play' }}
          </button>
        </li>
      </ul>
    </div>

    <div
      v-else
      id="panel-levels"
      :role="game.endlessUnlocked.value ? 'tabpanel' : undefined"
      :aria-labelledby="game.endlessUnlocked.value ? 'tab-levels' : undefined"
    >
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
.tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin: 0 0 4px;
  padding: 4px;
  border-radius: 14px;
  background: var(--bg);
}
.tab {
  appearance: none;
  border: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px;
  border-radius: 10px;
  background: none;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink-soft);
  cursor: pointer;
}
.tab[aria-selected='true'] {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--shadow-sm);
}
.new-tag {
  padding: 2px 6px;
  border-radius: 999px;
  background: var(--gold);
  color: var(--on-gold);
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.tiers {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.tier {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 18px;
  background: var(--bg);
}
.tier.is-playing {
  box-shadow: inset 0 0 0 2.5px var(--gold);
}
.tier.locked {
  color: var(--ink-faint);
}
.tier.locked .dot.on {
  background: var(--ink-faint);
}
/* A new tier glints once as the tab opens. */
.tier.is-new::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(105deg, transparent 30%, color-mix(in srgb, var(--gold) 35%, transparent) 50%, transparent 70%);
  transform: translateX(-100%);
  animation: glint 1.1s var(--ease-out) 0.35s both;
  pointer-events: none;
}
.tier-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.tier-name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 800;
}
.tier-sub {
  font-size: 0.82rem;
  color: var(--ink-faint);
}
.tier-stats {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-soft);
}
.tier-play {
  flex: none;
  appearance: none;
  border: 0;
  padding: 0.45rem 1rem;
  border-radius: 999px;
  background: linear-gradient(180deg, #f2c25f 0%, var(--gold) 100%);
  color: var(--on-gold);
  font: inherit;
  font-weight: 700;
  font-size: 0.88rem;
  cursor: pointer;
}
.tier.is-playing .tier-play {
  background: var(--surface);
  color: var(--ink-soft);
}
@keyframes glint {
  to {
    transform: translateX(100%);
  }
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
