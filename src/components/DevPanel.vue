<!-- Dev-only tools (npm run dev). Excluded from production builds via import.meta.env.DEV. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useGame } from '../game/store'
import { DIFFICULTIES, type Difficulty, type Technique } from '../engine/types'
import { MAX_SIZE, MIN_SIZE } from '../engine/generator'
import { sound, type DragSoundStyle } from '../game/audio'
import { finaleTimeline } from '../game/finale'

const emit = defineEmits<{ close: [] }>()
const game = useGame()
const puzzle = game.puzzle

const level = ref(1)
const size = ref(9)
const difficulty = ref<Difficulty>('hard')
const seed = ref(1)
// The panel mounts with the settings dialog, before any puzzle exists, so
// the fields follow the current puzzle instead of reading it once.
watch(game.progressLevel, (n) => (level.value = n), { immediate: true })
watch(
  puzzle,
  (p) => {
    if (!p) return
    size.value = p.size
    difficulty.value = p.requestedDifficulty
    seed.value = p.seed
  },
  { immediate: true },
)
const sizes = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i)

const TECHNIQUE_NAMES: Record<Technique, string> = {
  single: 'single',
  confinement: 'confinement',
  neighborhood: 'neighborhood',
  hallSet: 'hall set',
  forcing: 'forcing',
}

const info = computed(() => {
  const p = puzzle.value
  const g = game.generation.value
  if (!p || !g) return null
  const counts = (Object.keys(TECHNIQUE_NAMES) as Technique[])
    .filter((t) => p.rating.counts[t] > 0)
    .map((t) => `${TECHNIQUE_NAMES[t]} ×${p.rating.counts[t]}${t === 'hallSet' ? ` (largest ${p.rating.largestHallSet})` : t === 'neighborhood' && p.rating.hiddenNeighborhood ? ` (${p.rating.hiddenNeighborhood} hidden)` : ''}`)
    .join(', ')
  return {
    head: `${p.size}×${p.size} · seed ${p.seed} · ${g.attempts} ${g.attempts === 1 ? 'attempt' : 'attempts'}`,
    labels: `asked ${p.requestedDifficulty} → measured ${p.difficulty}${g.fallback ? ' (fallback)' : ''}`,
    rating: `hardest ${TECHNIQUE_NAMES[p.rating.hardest]}${p.rating.longestChain ? ` · chain ${p.rating.longestChain}` : ''} · score ${p.rating.score}`,
    counts,
  }
})

function jump() {
  if (!Number.isInteger(level.value) || level.value < 1) return
  game.actions.jumpToLevel(level.value)
  emit('close')
}

function generate() {
  game.actions.playCustom({ size: size.value, difficulty: difficulty.value, seed: seed.value >>> 0 })
  emit('close')
}

function resetEverything() {
  if (confirm('Reset everything? Settings, progress and saved games are cleared, and the app starts over as for a new player.')) {
    game.actions.resetEverything()
  }
}

const audio = ref(sound.debugInfo())
let audioTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => (audioTimer = setInterval(() => (audio.value = sound.debugInfo()), 500)))
onBeforeUnmount(() => clearInterval(audioTimer))

/** Each sound on its own, and the win and award runs at their real timing (a 6-region board). */
const win = finaleTimeline(6)
const after = (ms: number, play: () => void) => setTimeout(play, ms)
const AUDITION: { label: string; play: () => void }[] = [
  { label: 'Cross', play: () => sound.play('cross') },
  { label: 'Erase', play: () => sound.play('erase') },
  { label: 'Crown', play: () => sound.play('crown') },
  { label: 'Miss', play: () => sound.play('miss') },
  { label: 'Undo', play: () => sound.play('undo') },
  { label: 'Hint', play: () => sound.play('hint') },
  {
    label: 'Win',
    play: () => {
      for (let k = 0; k < 6; k++) after(win.regionAt(k) - win.regionAt(0), () => sound.play('region'))
      after(win.chordAt - win.regionAt(0), () => sound.play('complete'))
    },
  },
  { label: 'Award', play: () => [0, 1, 2].forEach((i) => after(win.awardAt(i) - win.awardAt(0), () => sound.play('rate', i))) },
  { label: 'Locked', play: () => sound.play('locked') },
  { label: 'Tap', play: () => sound.play('tap') },
  {
    label: 'Toggle',
    play: () => {
      sound.play('toggleOn')
      after(500, () => sound.play('toggleOff'))
    },
  },
  {
    label: 'Sheet',
    play: () => {
      sound.play('open')
      after(600, () => sound.play('close'))
    },
  },
  { label: 'Confirm', play: () => sound.play('confirm') },
]

function audition(play: () => void) {
  sound.unlock()
  play()
  audio.value = sound.debugInfo()
}

const dragStyle = ref<DragSoundStyle>(sound.dragStyle)
watch(dragStyle, (v) => (sound.dragStyle = v))

const reroll = () => (seed.value = Math.floor(Math.random() * 2 ** 31))
</script>

<template>
  <section class="dev" aria-label="Developer tools">
    <h3>Dev tools</h3>

    <p v-if="info" class="info" data-testid="dev-info">
      <strong>{{ game.sandbox.value ? 'Custom puzzle' : `Level ${game.level.value}` }}</strong> · {{ info.head }}<br />
      {{ info.labels }}<br />
      {{ info.rating }}<br />
      <span class="muted">{{ info.counts }}</span>
    </p>

    <div class="line audio">
      <span class="info" data-testid="audio-info">
        audio {{ audio.state }} · contexts {{ audio.contexts }}<span v-if="audio.lastRebuild"> · last: {{ audio.lastRebuild }}</span>
      </span>
    </div>

    <div class="line auditions">
      <button v-for="a in AUDITION" :key="a.label" type="button" class="btn btn-quiet small" data-sound="none" @click="audition(a.play)">{{ a.label }}</button>
    </div>

    <fieldset class="line sound">
      <legend>Drag sound</legend>
      <label><input v-model="dragStyle" type="radio" value="random" /> Random</label>
      <label><input v-model="dragStyle" type="radio" value="scale" /> Rising scale</label>
    </fieldset>

    <form class="line" @submit.prevent="jump">
      <label>Level <input v-model.number="level" type="number" min="1" inputmode="numeric" /></label>
      <button type="submit" class="btn btn-quiet small">Jump</button>
    </form>

    <form class="custom" @submit.prevent="generate">
      <label>
        Size
        <select v-model.number="size">
          <option v-for="s in sizes" :key="s" :value="s">{{ s }}×{{ s }}</option>
        </select>
      </label>
      <label>
        Difficulty
        <select v-model="difficulty">
          <option v-for="d in DIFFICULTIES" :key="d" :value="d">{{ d }}</option>
        </select>
      </label>
      <label class="seed">
        Seed
        <span class="seed-row">
          <input v-model.number="seed" type="number" min="0" inputmode="numeric" />
          <button type="button" class="btn btn-quiet small" aria-label="Random seed" @click="reroll">🎲</button>
        </span>
      </label>
      <button type="submit" class="btn btn-gold small wide">Play custom puzzle</button>
      <p class="muted note">Custom puzzles don't affect your progress. Finishing one returns you to your level.</p>
    </form>

    <div class="reset">
      <button type="button" class="btn btn-quiet small wide" @click="game.actions.resetDaily()">Reset today's daily</button>
      <button type="button" class="btn btn-danger small wide" @click="resetEverything">Reset everything</button>
      <p class="muted note">Clears settings, progress, daily results and saved games, then reloads as a first-time player.</p>
    </div>
  </section>
</template>

<style scoped>
.dev {
  margin-top: 18px;
  padding: 14px 16px;
  border-radius: 18px;
  border: 1.5px dashed var(--line);
  font-size: 0.88rem;
}
h3 {
  margin: 0 0 8px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.info {
  margin: 0 0 12px;
  line-height: 1.5;
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.76rem;
}
.muted {
  color: var(--ink-soft);
}
.line,
.custom {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 10px;
  margin-bottom: 12px;
}
label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-weight: 700;
  color: var(--ink-soft);
  font-size: 0.78rem;
}
.line label {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}
input:not([type='radio']),
select {
  font: inherit;
  font-size: 0.9rem;
  padding: 7px 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  min-width: 0;
}
.line input:not([type='radio']) {
  width: 6rem;
}
.seed {
  flex: 1;
}
.audio {
  align-items: center;
  justify-content: space-between;
}
.audio .info {
  margin: 0;
}
.sound {
  border: 0;
  padding: 0;
  margin: 0 0 12px;
  align-items: center;
}
.sound legend {
  float: left;
  margin-right: 12px;
  font-weight: 700;
  font-size: 0.78rem;
  color: var(--ink-soft);
}
.sound label {
  flex-direction: row;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: var(--ink);
}
.sound input {
  margin: 0;
  accent-color: var(--gold);
}
.auditions {
  gap: 6px;
}
.seed-row {
  display: flex;
  gap: 6px;
}
.seed-row input {
  flex: 1;
}
.small {
  padding: 0.5rem 0.9rem;
  font-size: 0.85rem;
}
.wide {
  width: 100%;
}
.reset {
  display: grid;
  gap: 8px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.note {
  margin: 0;
  font-size: 0.76rem;
}
</style>
