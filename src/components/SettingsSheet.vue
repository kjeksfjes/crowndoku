<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'
import SheetDialog from './SheetDialog.vue'
import { settings, useGame } from '../game/store'
import { AUTO_CROSS_LEVEL } from '../game/autoCross'
import { THEME_PREFS } from '../game/persistence'
import { hapticsSupported, switchHapticsSupported } from '../game/haptics'
import { SOUND_PRESETS, sound } from '../game/audio'
import { testMode } from '../game/testMode'
import { actions } from '../game/store'
import { canPromptInstall, installable, promptInstall } from '../game/install'
import { enterFullScreen, exitFullScreen, fullScreenActive, fullScreenOffered, fullScreenWay } from '../ui/fullScreen'
import TestPanel from './TestPanel.vue'

const props = defineProps<{ open: boolean; puzzleId: string | null; solved: number }>()
const autoCrossUnlocked = useGame().autoCrossUnlocked
const emit = defineEmits<{ close: []; reset: []; howTo: [] }>()
const confirmReset = ref(false)
const THEME_LABELS = { system: 'Auto', light: 'Light', dark: 'Dark' }
const SOUND_LABELS = { bubble: 'Bubble', felt: 'Felt' }
const SOUND_DESCRIPTIONS = { bubble: 'Crisp checks and bubble pops.', felt: 'Soft wooden tocks and mallet notes.' }
// A taste of the chosen set: a cross, lifting it, a crown. After the store has switched the engine.
let previewTimers: ReturnType<typeof setTimeout>[] = []
watch(
  () => settings.soundPreset,
  () => {
    previewTimers.forEach(clearTimeout)
    previewTimers = (['cross', 'erase', 'crown'] as const).map((name, i) => setTimeout(() => sound.play(name), i * 280))
  },
)
// Vite replaces import.meta.env.DEV with false in production, so the panel isn't bundled.
const DevPanel = import.meta.env.DEV ? defineAsyncComponent(() => import('./DevPanel.vue')) : null

watch(
  () => props.open,
  () => (confirmReset.value = false),
)

/** Tapping the title this many times in a row reveals the test mode switch (always shown in dev). */
const TITLE_TAPS = 5
/** Taps further apart than this start the count over. */
const TAP_GAP_MS = 600
const testSwitchShown = ref(import.meta.env.DEV || testMode.value)
let taps = 0
let lastTap = 0
function onTitleTap() {
  const now = performance.now()
  taps = now - lastTap < TAP_GAP_MS ? taps + 1 : 1
  lastTap = now
  if (taps >= TITLE_TAPS) testSwitchShown.value = true
}

function goFullScreen() {
  // Asked for straight away: the Fullscreen API only answers inside the tap.
  enterFullScreen()
  emit('close')
}

/** Feedback on the progress buttons, cleared after a moment. */
const progressNote = ref<string | null>(null)
let noteTimer: ReturnType<typeof setTimeout> | undefined
function note(text: string) {
  progressNote.value = text
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => (progressNote.value = null), 4000)
}
/** The code to copy by hand, where copying didn't work. */
const manualCode = ref<string | null>(null)
/** A field to paste a code into, where the clipboard can't be read. */
const pasteField = ref(false)
const pasted = ref('')

async function copyProgress() {
  const { code, copied } = await actions.copyProgress()
  manualCode.value = copied ? null : code
  note(copied ? 'Copied. Paste it with Paste in the other place.' : "Couldn't copy here. Select the code below and copy it.")
}
async function pasteProgress(text?: string) {
  const result = await actions.pasteProgress(text)
  if (result === 'no clipboard') {
    pasteField.value = true
    note('Paste the code into the field below.')
  } else if (result === 'not a code') note("That isn't a progress code. Copy it again, then paste.")
}
const selectAll = (e: Event) => (e.target as HTMLTextAreaElement).select()

/** A cross tock at the new volume, a tick after the setting has applied. */
const previewVolume = () => setTimeout(() => sound.play('cross'))

function doReset() {
  confirmReset.value = false
  emit('reset')
  emit('close')
}
</script>

<template>
  <SheetDialog :open="open" title="Settings" @close="emit('close')" @title-tap="onTitleTap">
    <div class="group">
      <button type="button" class="row row-button" data-sound="none" @click="emit('howTo')">
        <span class="row-title">How to play</span>
        <span aria-hidden="true" class="chev">›</span>
      </button>
    </div>

    <div class="group">
      <label class="row">
        <span class="row-text">
          <span class="row-title">Sound</span>
        </span>
        <input v-model="settings.sound" type="checkbox" role="switch" class="switch" />
      </label>
      <div class="row" :class="{ muted: !settings.sound }" role="radiogroup" aria-labelledby="sound-set-title">
        <span class="row-text">
          <span id="sound-set-title" class="row-title">Sound set</span>
          <span class="row-sub">{{ SOUND_DESCRIPTIONS[settings.soundPreset] }}</span>
        </span>
        <span class="segmented">
          <label v-for="p in SOUND_PRESETS" :key="p" class="segment">
            <input v-model="settings.soundPreset" type="radio" name="sound-set" :value="p" :disabled="!settings.sound" />
            <span>{{ SOUND_LABELS[p] }}</span>
          </label>
        </span>
      </div>
      <label class="row" :class="{ muted: !settings.sound }">
        <span class="row-title">Volume</span>
        <input
          v-model.number="settings.volume"
          type="range"
          min="0"
          max="1"
          step="0.05"
          class="slider"
          :disabled="!settings.sound"
          :style="{ '--fill': `${settings.volume * 100}%` }"
          @change="previewVolume"
        />
      </label>
      <label class="row">
        <span class="row-text">
          <span class="row-title">Auto-cross</span>
          <span class="row-sub">After a correct crown, cross out every cell it rules out.</span>
          <span v-if="!autoCrossUnlocked" class="row-sub" data-testid="auto-cross-locked">Unlocks when you solve level {{ AUTO_CROSS_LEVEL }}.</span>
        </span>
        <input v-model="settings.autoEliminate" type="checkbox" role="switch" class="switch" :disabled="!autoCrossUnlocked" />
      </label>
      <label v-if="hapticsSupported" class="row">
        <span class="row-title">Vibration</span>
        <input v-model="settings.haptics" type="checkbox" role="switch" class="switch" />
      </label>
      <label v-if="switchHapticsSupported" class="row">
        <span class="row-text">
          <span class="row-title">Vibration (experimental)</span>
          <span class="row-sub">A light tap whenever you mark a cell, using an iPhone system haptic. May not work on every iOS version.</span>
        </span>
        <input v-model="settings.experimentalHaptics" type="checkbox" role="switch" class="switch" />
      </label>
    </div>

    <h3 class="group-title">Appearance</h3>
    <div class="group">
      <div class="row" role="radiogroup" aria-labelledby="theme-title">
        <span class="row-text">
          <span id="theme-title" class="row-title">Theme</span>
          <span class="row-sub">Auto follows your device.</span>
        </span>
        <span class="segmented">
          <label v-for="t in THEME_PREFS" :key="t" class="segment">
            <input v-model="settings.theme" type="radio" name="theme" :value="t" />
            <span>{{ THEME_LABELS[t] }}</span>
          </label>
        </span>
      </div>
      <div v-if="fullScreenOffered" class="row">
        <span class="row-text">
          <span class="row-title">Full screen</span>
          <span class="row-sub">{{
            fullScreenActive && fullScreenWay === 'swipe'
              ? "To bring Safari's bars back, tap the address bar."
              : fullScreenWay === 'swipe'
                ? "Hide Safari's bars while you play, with one swipe up."
                : "Hide the browser's bars while you play."
          }}</span>
        </span>
        <button v-if="fullScreenActive && fullScreenWay === 'api'" type="button" class="btn btn-quiet small" @click="exitFullScreen()">Exit</button>
        <button v-else-if="!fullScreenActive" type="button" class="btn btn-quiet small" data-testid="full-screen" @click="goFullScreen">Go</button>
      </div>
    </div>

    <h3 class="group-title">Accessibility</h3>
    <div class="group">
      <label class="row">
        <span class="row-text">
          <span class="row-title">Region spacing</span>
          <span class="row-sub">Group each region's cells, with wider gaps between regions. Helps when colors are hard to tell apart.</span>
        </span>
        <input v-model="settings.regionSpacing" type="checkbox" role="switch" class="switch" />
      </label>
    </div>

    <h3 class="group-title">Progress</h3>
    <div class="group">
      <div v-if="installable" class="row">
        <span class="row-text">
          <span class="row-title">Home screen app</span>
          <span class="row-sub">{{
            canPromptInstall ? 'Install Crowndoku to play from your home screen.' : "Add Crowndoku to your Home Screen: in Safari's menu, tap Share, then Add to Home Screen."
          }}</span>
        </span>
        <button v-if="canPromptInstall" type="button" class="btn btn-quiet small" @click="promptInstall()">Install</button>
      </div>
      <div class="row">
        <span class="row-text">
          <span class="row-title">Move progress</span>
          <span class="row-sub" aria-live="polite">{{ progressNote ?? 'Copy your progress as a code, to paste in the home screen app or on another device.' }}</span>
        </span>
        <span class="confirm-actions">
          <button type="button" class="btn btn-quiet small" data-testid="copy-progress" @click="copyProgress">Copy</button>
          <button type="button" class="btn btn-quiet small" data-testid="paste-progress" @click="pasteProgress()">Paste</button>
        </span>
      </div>
      <div v-if="manualCode" class="row code-row">
        <textarea class="code" readonly rows="3" :value="manualCode" aria-label="Progress code" data-testid="progress-code" @focus="selectAll" />
      </div>
      <form v-if="pasteField" class="row code-row" @submit.prevent="pasteProgress(pasted)">
        <textarea v-model="pasted" class="code" rows="3" placeholder="Paste your progress code here" aria-label="Progress code to paste" data-testid="paste-field" />
        <button type="submit" class="btn btn-quiet small" :disabled="!pasted.trim()">Use code</button>
      </form>
    </div>

    <div class="group">
      <div v-if="!confirmReset" class="row">
        <span class="row-title">Clear crosses</span>
        <button type="button" class="btn btn-quiet small" @click="confirmReset = true">Clear</button>
      </div>
      <div v-else class="row confirm" role="alertdialog" aria-label="Confirm clearing crosses">
        <span class="row-text">
          <span class="row-title">Clear all crosses?</span>
          <span class="row-sub">Your crosses and undo history for this level will be removed. Crowns and misses stay.</span>
        </span>
        <span class="confirm-actions">
          <button type="button" class="btn btn-quiet small" @click="confirmReset = false">Cancel</button>
          <button type="button" class="btn btn-danger small" data-testid="confirm-reset" data-sound="none" @click="doReset">Clear</button>
        </span>
      </div>
    </div>

    <div v-if="testSwitchShown" class="group">
      <label class="row">
        <span class="row-text">
          <span class="row-title">Test mode</span>
          <span class="row-sub">Tools for testing: a level stepper and instant solves on the board, and more below.</span>
        </span>
        <input v-model="testMode" type="checkbox" role="switch" class="switch" data-testid="test-mode" />
      </label>
    </div>
    <TestPanel v-if="testMode" @close="emit('close')" />

    <component :is="DevPanel" v-if="DevPanel" @close="emit('close')" />

    <p class="meta">
      {{ solved }} {{ solved === 1 ? 'level' : 'levels' }} solved<span v-if="puzzleId"> · puzzle {{ puzzleId }}</span>
    </p>
  </SheetDialog>
</template>

<style scoped>
.row.code-row {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}
.row.code-row .btn {
  align-self: flex-end;
}
.code {
  width: 100%;
  font: 0.72rem/1.4 ui-monospace, 'SF Mono', Menlo, monospace;
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 8px;
  resize: none;
  word-break: break-all;
}
.group {
  background: var(--bg);
  border-radius: 18px;
  margin: 14px 0;
  overflow: hidden;
}
.group-title {
  margin: 18px 4px -6px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  min-height: 56px;
  cursor: pointer;
}
.row + .row {
  border-top: 1px solid var(--line);
}
.row.muted {
  opacity: 0.5;
}
.row-button {
  appearance: none;
  border: 0;
  background: none;
  width: 100%;
  text-align: left;
}
.row-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.row-title {
  font-weight: 700;
}
.row-sub {
  font-size: 0.82rem;
  color: var(--ink-soft);
  line-height: 1.35;
}
.chev {
  font-size: 1.4rem;
  color: var(--ink-faint);
}
.confirm {
  flex-wrap: wrap;
  cursor: default;
}
.confirm-actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}
.small {
  padding: 0.5rem 1rem;
  font-size: 0.88rem;
}
.meta {
  margin: 4px 0 0;
  text-align: center;
  font-size: 0.78rem;
  color: var(--ink-faint);
}

.segmented {
  /* The chosen segment is raised: a lighter surface in dark, where a shadow wouldn't show. */
  --segment-on: light-dark(var(--surface), var(--surface-2));
  flex: none;
  display: flex;
  padding: 3px;
  border-radius: 999px;
  background: var(--line);
}
.segment {
  position: relative;
  cursor: pointer;
}
.segment input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.segment span {
  display: block;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--ink-soft);
  transition:
    background-color 0.2s,
    color 0.2s;
}
.segment input:checked + span {
  background: var(--segment-on);
  color: var(--ink);
  box-shadow: var(--shadow-sm);
}
.segment input:focus-visible + span {
  outline: 2.5px solid var(--focus);
  outline-offset: 1px;
}

.switch {
  appearance: none;
  flex: none;
  width: 50px;
  height: 30px;
  border-radius: 999px;
  background: var(--track);
  position: relative;
  cursor: pointer;
  transition: background-color 0.2s;
  margin: 0;
}
.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--knob);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: transform 0.22s var(--ease-spring);
}
.switch:checked {
  background: var(--gold);
}
.switch:checked::after {
  transform: translateX(20px);
}
.switch:disabled {
  opacity: 0.45;
  cursor: default;
}

.slider {
  appearance: none;
  width: min(58%, 220px);
  height: 6px;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--gold) var(--fill), var(--track) var(--fill));
  cursor: pointer;
}
.slider::-webkit-slider-thumb {
  appearance: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--knob);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}
.slider::-moz-range-thumb {
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: var(--knob);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}
</style>
