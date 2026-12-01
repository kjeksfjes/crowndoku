<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import IconSprite from './components/IconSprite.vue'
import TopBar from './components/TopBar.vue'
import GameBoard from './components/GameBoard.vue'
import ControlBar from './components/ControlBar.vue'
import HintCard from './components/HintCard.vue'
import SettingsSheet from './components/SettingsSheet.vue'
import CompletionCard from './components/CompletionCard.vue'
import HowToPlay from './components/HowToPlay.vue'
import GuideCard from './components/GuideCard.vue'
import LevelList from './components/LevelList.vue'
import TestBar from './components/TestBar.vue'
import FullScreenSwipe from './components/FullScreenSwipe.vue'
import { testMode } from './game/testMode'
import { useGame } from './game/store'
import { levelConfig } from './engine/progression'
import { finale } from './game/finale'
import { shortDate } from './game/daily'
import { useTheme } from './ui/theme'

const game = useGame()
const { actions, settings } = game
const status = game.status
const puzzle = game.puzzle
useTheme(() => settings.theme)
const settingsOpen = ref(false)
const levelsOpen = ref(false)
/** What the current board is: the progression, a replay, the daily puzzle, an endless puzzle, or a dev sandbox puzzle. */
const mode = computed(() =>
  game.sandbox.value
    ? 'custom'
    : game.daily.value
      ? 'daily'
      : game.endless.value
        ? 'endless'
        : game.replay.value !== null
          ? 'replay'
          : 'progression',
)
const EYEBROWS = { progression: 'Level', replay: 'Replay', daily: 'Daily', endless: 'Endless', custom: 'Custom' }
const title = computed(() => {
  if ((game.sandbox.value || game.endless.value) && puzzle.value) return `${puzzle.value.size}×${puzzle.value.size}`
  if (game.daily.value) return shortDate(game.daily.value)
  return String(game.level.value)
})
/** Something waits in the levels sheet: today's unsolved puzzle, or Endless before its tab was first opened. */
const waiting = computed(() =>
  [
    !game.todayDaily.value.record && !game.todayDaily.value.playing && "Today's puzzle is waiting",
    game.endlessUnvisited.value && 'Endless is unlocked',
  ]
    .filter(Boolean)
    .join('. '),
)
const howToOpen = ref(false)

const puzzleId = computed(() => (puzzle.value ? `v${puzzle.value.generatorVersion}-${puzzle.value.size}-${puzzle.value.seed.toString(36)}` : null))
const solved = game.solvedCount

function closeHowTo() {
  howToOpen.value = false
}

function backToSettings() {
  howToOpen.value = false
  settingsOpen.value = true
}

function playGuided() {
  howToOpen.value = false
  actions.playGuided()
}

function openHowTo() {
  settingsOpen.value = false
  howToOpen.value = true
}

function onKeydown(e: KeyboardEvent) {
  if (settingsOpen.value || howToOpen.value || levelsOpen.value) return
  const target = e.target as HTMLElement
  if (target.closest('input, textarea, select, dialog')) return
  const mod = e.ctrlKey || e.metaKey
  if ((mod && e.key.toLowerCase() === 'z') || (!mod && (e.key === 'u' || e.key === 'U'))) {
    e.preventDefault()
    actions.undo()
  } else if (!mod && (e.key === 'h' || e.key === 'H')) {
    e.preventDefault()
    actions.showHint()
  } else if (e.key === 'Escape' && game.hint.value) {
    actions.dismissHint()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <IconSprite />
  <div class="app" :class="[`status-${status}`, { testing: testMode }]">
    <TopBar
      class="app-top"
      :eyebrow="EYEBROWS[mode]"
      :title="title"
      :waiting="waiting"
      :difficulty="puzzle?.difficulty ?? null"
      :crowns="game.crownCount.value"
      :size="puzzle?.size ?? null"
      :rating="game.rating.value"
      :departed="status === 'complete' ? finale.departed : 0"
      @levels="levelsOpen = true"
    />
    <TestBar v-if="testMode" />

    <main class="stage">
      <Transition name="board" mode="out-in">
        <GameBoard v-if="puzzle && status !== 'loading' && status !== 'error'" :key="puzzleId ?? ''" />
        <div v-else-if="status === 'error'" class="placeholder" role="alert">
          <p>Couldn't build this level.</p>
          <p class="small">{{ game.loadError.value }}</p>
          <button type="button" class="btn btn-gold" @click="actions.retryLoad()">Try again</button>
        </div>
        <div v-else class="placeholder" aria-busy="true">
          <span class="spinner" aria-hidden="true" />
          <p class="small">Arranging the regions…</p>
        </div>
      </Transition>
    </main>

    <footer class="app-bottom">
      <Transition name="swap" mode="out-in">
        <HintCard
          v-if="game.hint.value"
          :key="game.hint.value.message"
          :hint="game.hint.value"
          :stage="game.hintStage.value"
          @apply="actions.applyHint()"
          @reveal="actions.revealHint()"
          @dismiss="actions.dismissHint()"
        />
        <GuideCard v-else-if="game.card.value" :key="game.card.value.id" :message="game.card.value.message" :actions="game.card.value.actions" />
        <ControlBar
          v-else
          :can-undo="game.canUndo.value"
          :disabled="status !== 'playing'"
          @undo="actions.undo()"
          @hint="actions.showHint()"
          @settings="settingsOpen = true"
        />
      </Transition>
    </footer>
  </div>

  <SettingsSheet
    :open="settingsOpen"
    :puzzle-id="puzzleId"
    :solved="solved"
    @close="settingsOpen = false"
    @reset="actions.resetLevel()"
    @how-to="openHowTo"
  />
  <LevelList :open="levelsOpen" @close="levelsOpen = false" />
  <FullScreenSwipe />
  <HowToPlay :open="howToOpen" @close="closeHowTo" @back="backToSettings" @guided="playGuided" />
  <CompletionCard
    v-if="status === 'complete' && game.lastCompletion.value"
    :record="game.lastCompletion.value"
    :next="levelConfig(game.progressLevel.value)"
    :mode="mode"
    :regions="puzzle?.size ?? 0"
    :unlock="mode === 'progression' ? game.lastUnlock.value : null"
    :tier="game.endless.value"
    :endless-stats="mode === 'endless' ? game.lastEndless.value : null"
    :unlocked="game.unlockedTiers.value"
    :auto-cross="game.lastAutoCrossUnlock.value ? 'new' : game.autoCrossUnlocked.value ? 'open' : 'locked'"
    @next="mode === 'endless' ? actions.nextEndless() : actions.nextLevel()"
    @back="actions.nextLevel()"
  />
  <div class="sr-only" aria-live="polite" aria-atomic="true" data-testid="announcer">{{ game.announcement.value }}</div>
</template>

<style scoped>
.app {
  /* Board fits the narrower of: width minus gutters, height minus chrome. */
  --chrome: 236px;
  --board-size: min(
    calc(100vw - 32px - env(safe-area-inset-left) - env(safe-area-inset-right)),
    calc(var(--app-h, 100dvh) - var(--chrome) - env(safe-area-inset-top) - env(safe-area-inset-bottom)),
    600px
  );
  height: 100%;
  display: grid;
  grid-template-rows: auto 1fr auto;
  padding: calc(14px + env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) calc(14px + env(safe-area-inset-bottom))
    max(16px, env(safe-area-inset-left));
  gap: 12px;
}
/* Test mode's bar takes a row of its own above the board. */
.app.testing {
  --chrome: 290px;
  grid-template-rows: auto auto 1fr auto;
}
.app-top {
  padding-top: 6px;
}
.stage {
  display: grid;
  place-items: center;
  min-height: 0;
}
.app-bottom {
  min-height: 112px;
  display: grid;
  align-items: center;
}
/* Full screen on iPhone (ui/fullScreen.ts): the board keeps its bars-out size
   (--board-size above) and place, as this row takes all the space the bars
   freed. Controls sit at its foot and help cards have room to grow upward. */
html.swipe-full-screen .app-bottom {
  min-height: calc(112px + max(0px, 100dvh - var(--app-h)));
  align-items: end;
}
.placeholder {
  width: var(--board-size);
  height: var(--board-size);
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 10px;
  text-align: center;
  border-radius: 24px;
  background: color-mix(in srgb, var(--board-bg) 45%, transparent);
}
.placeholder p {
  margin: 0;
}
.small {
  font-size: 0.85rem;
  color: var(--ink-soft);
}
.spinner {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 3px solid var(--line);
  border-top-color: var(--gold);
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.board-enter-active {
  transition:
    transform 0.42s var(--ease-out),
    opacity 0.3s ease-out;
}
.board-leave-active {
  transition:
    transform 0.22s ease-in,
    opacity 0.2s ease-in;
}
.board-enter-from {
  transform: scale(0.94) translateY(10px);
  opacity: 0;
}
.board-leave-to {
  transform: scale(0.97);
  opacity: 0;
}
/* A solved board was under the completion card: it goes with the card, at once,
   rather than fading out after it. */
.board-leave-active.is-complete {
  transition: none;
  opacity: 0;
}
.swap-enter-active,
.swap-leave-active {
  transition:
    transform 0.2s var(--ease-out),
    opacity 0.18s;
}
.swap-enter-from,
.swap-leave-to {
  transform: translateY(8px);
  opacity: 0;
}

@media (min-height: 820px) {
  .app {
    --chrome: 280px;
    gap: 20px;
  }
}

/* Short landscape screens (phones on their side): info and controls beside the board. */
@media (orientation: landscape) and (max-height: 600px) {
  .app {
    --board-size: min(
      calc(var(--app-h, 100dvh) - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom)),
      calc(100vw - 300px - env(safe-area-inset-left) - env(safe-area-inset-right)),
      600px
    );
    grid-template-columns: minmax(220px, 1fr) auto minmax(0, 0.25fr);
    grid-template-rows: 1fr auto;
    grid-template-areas:
      'top stage .'
      'bottom stage .';
    padding-block: calc(12px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-bottom));
    column-gap: 28px;
  }
  .app-top {
    grid-area: top;
    align-self: center;
    --board-size: 280px;
  }
  .stage {
    grid-area: stage;
  }
  .app-bottom {
    grid-area: bottom;
    min-height: 0;
    padding-bottom: 8px;
  }
}
</style>
