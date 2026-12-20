import { computed, reactive, readonly, ref, shallowRef, watch } from 'vue'
import { findHint, hintsOfEachKind, type Hint, type Pattern } from '../engine/hints'
import { GENERATOR_VERSION } from '../engine/generator'
import { levelConfig } from '../engine/progression'
import { DIFFICULTY_LABELS, type Puzzle, type Technique } from '../engine/types'
import { GameSession, CROSS, CROWN, EMPTY, MISS } from './session'
import {
  encodeHistory,
  encodeMarks,
  isFreshSave,
  loadSave,
  restoreSession,
  writeSave,
  requestImport,
  requestReset,
  setSaveAsideForTest,
  type ActiveSave,
  type CompletedLevel,
  type DailyActive,
  type DailyRecord,
  type EndlessActive,
  type SaveData,
  type Settings,
  type Tips,
} from './persistence'
import { sound, type SoundName } from './audio'
import { armSwitchTap, hapticsSupported, switchHapticsSupported, vibrate } from './haptics'
import { loadCustom, loadLevel, prefetchCustom, prefetchLevel } from '../worker/client'
import type { GenerateResult } from '../engine/generator'
import type { CustomPuzzle } from './levels'
import { ratingFor } from './rating'
import { appBuild, SLIPS_FOR_CROWNS, testMode } from './testMode'
import { formatTime } from '../ui/format'
import { startFinale, stopFinale } from './finale'
import { neighbors8, regionCells } from '../engine/rules'
import { dailyPuzzle, dateKey } from './daily'
import { ENDLESS_SIZES, ENDLESS_TIERS, endlessPuzzle, randomSeed, unlockLevel, unlockedTiers, type EndlessTier } from './endless'
import { walkthroughStep } from './walkthrough'
import { inputWords } from '../ui/inputWords'
import { copyText, readText } from '../ui/clipboard'
import { adoptProgressFromUrl, progressCode, saveFromCode, setProgressInUrl } from './transfer'
import { canPromptInstall, installable, installed, isIos, promptInstall } from './install'
import { PATTERN_FIRST_LEVEL, PATTERN_TECHNIQUE, PATTERN_TIPS, patternsFromTechniques, TIP_PATTERNS } from './tips'
import { AUTO_CROSS_LEVEL } from './autoCross'

/**
 * App-wide game store: wraps a GameSession with Vue reactivity and adds the
 * side effects – sound, haptics, announcements, timer, hints, persistence.
 */

export type Status = 'loading' | 'playing' | 'complete' | 'error'

/** How long a wrong crown shows as a red X before settling into a normal cross. */
const ERROR_FLASH_MS = 900

// An installed app opened from a link carrying progress takes it in first.
adoptProgressFromUrl(installed)
const saved = loadSave(testMode.value)

export const settings = reactive<Settings>({ ...saved.settings })
const progress = reactive({ level: saved.level, completed: saved.completed })
const status = ref<Status>('loading')
const loadError = ref<string | null>(null)
const session = shallowRef<GameSession | null>(null)
const level = ref(saved.level)
const hint = shallowRef<Hint | null>(null)
/** A step's hint first only points where to look ('nudge'), then explains it in full. */
const hintStage = ref<'nudge' | 'full'>('full')
const errorFlash = reactive(new Map<number, number>())
const announcement = ref('')
const lastCompletion = ref<CompletedLevel | null>(null)
/** Generator bookkeeping for the current puzzle (attempts, fallback); shown in the dev panel. */
const generation = shallowRef<Pick<GenerateResult, 'attempts' | 'fallback'> | null>(null)
/**
 * Dev sandbox: a custom puzzle outside the progression. While it is set,
 * nothing about it is saved or recorded, and the progression's active game
 * is held in `sandboxStash` until the player returns.
 */
const sandbox = shallowRef<CustomPuzzle | null>(null)
/** Replaying an already reached level for a better rating. Same stash rules as the sandbox. */
const replay = ref<number | null>(null)
/** Playing the daily puzzle (its date). Away from the progression like a replay, but its game is saved. */
const daily = ref<string | null>(null)
const dailyProgress = reactive<SaveData['daily']>({ completed: saved.daily.completed, active: saved.daily.active })
/** The player's calendar date, refreshed when the app comes back into view. */
const today = ref(dateKey())
/** Playing an endless puzzle (its tier). Away from the progression; each tier's game is saved. */
const endless = ref<EndlessTier | null>(null)
const endlessProgress = reactive<SaveData['endless']>({ ...saved.endless })
/** The difficulty each technique beyond singles first turns up at. */
const TECHNIQUE_TIERS: [Technique, EndlessTier][] = [
  ['confinement', 'easy'],
  ['neighborhood', 'medium'],
  ['hallSet', 'medium'],
  ['forcing', 'master'],
]
/**
 * One-time tips already given. A save from before tips belongs to an existing
 * player: they count as introduced to the patterns of levels they've passed,
 * and as having chosen their auto-cross setting.
 */
const tips = reactive<Tips>(
  saved.tips ??
    (saved.level === 1 && saved.completed.length === 0
      ? { patterns: [], autoCross: false, install: false, transfer: false }
      : {
          patterns: patternsFromTechniques(TECHNIQUE_TIERS.filter(([, d]) => saved.level > unlockLevel(d)).map(([t]) => t)),
          autoCross: true,
          install: false,
          transfer: false,
        }),
)
/** The next puzzle per tier, picked ahead so it can be generated in the background. */
const nextEndless = new Map<EndlessTier, CustomPuzzle>()
/** The tier's totals after the last endless solve; `best` when that solve set the tier's first or a faster best time. */
const lastEndless = shallowRef<{ solved: number; bestMs: number | null; best: 'first' | 'faster' | null } | null>(null)
/** A tier the last completion unlocked; `first` when it opened Endless itself. */
const lastUnlock = ref<{ tier: EndlessTier; first: boolean } | null>(null)
/** Auto-cross can be used: its level is solved, so the progression has moved past it. */
const autoCrossUnlocked = computed(() => progress.level > AUTO_CROSS_LEVEL)
/** The last completion unlocked auto-cross. */
const lastAutoCrossUnlock = ref(false)
let sandboxStash: ActiveSave | null = null
const awayFromProgression = () => sandbox.value !== null || replay.value !== null || daily.value !== null || endless.value !== null
/** Set while wiping everything, so nothing writes the save back before the reload. */
let resetting = false
/** Sheen across a region whose crown was just placed. */
const shimmer = shallowRef<{ cells: number[]; token: number } | null>(null)
let shimmerToken = 0
const SHIMMER_MS = 1400
/**
 * Rows, columns and regions just resolved (units: rows, then columns, then
 * regions), for a quiet pulse. `skip`: cells a crown's sheen has, which sit
 * the pulse out, or their sheen would play again when the crown's ends.
 * `squares`: crowns whose square was just crossed out, which sweeps.
 */
const pulse = shallowRef<{ units: number[]; token: number; skip: number[]; squares: number[] } | null>(null)
/** The units resolved as of the last change, so a pulse goes only to those just finished. */
let resolved = new Set<number>()
/** The crowns with their square crossed out as of the last change, likewise. */
let squared = new Set<number>()
/** A press held at least this long (ms) gets the release note when it lifts. */
const RELEASE_HOLD_MS = 200
/**
 * A press on the board, from pointer-down to lift. Its pulse waits for the
 * lift (`pulse`: the move's `except`, once it finished something), and the
 * lift sounds when the press marked cells (`marked`) and was held or dragged.
 */
let press: { at: number; marked: boolean; dragged: boolean; pulse: { except: number | null } | null } | null = null
/** Bumps on every board change; used to count a hint once per board state. */
let boardVersion = 0
let hintCountedAt = -1
let loadToken = 0
let flashToken = 0
/** Cell whose tap just played a tick; a drag starting there continues from that sound. */
let tickedCell: number | null = null

// ---- clock (only runs while playing and visible) ----
let elapsedBase = 0
let segmentStart: number | null = null
const elapsed = () => elapsedBase + (segmentStart !== null ? performance.now() - segmentStart : 0)
function resumeClock() {
  if (status.value === 'playing' && segmentStart === null && document.visibilityState === 'visible') {
    segmentStart = performance.now()
  }
}
function pauseClock() {
  if (segmentStart !== null) {
    elapsedBase += performance.now() - segmentStart
    segmentStart = null
  }
}

// ---- persistence ----
/**
 * A saved game waiting to be restored. While its level is loading (or failed
 * to load), saves keep writing it back instead of dropping it.
 */
let pendingRestore: ActiveSave | null =
  saved.active && saved.active.level === saved.level && saved.active.generatorVersion === GENERATOR_VERSION
    ? saved.active
    : null

function activeSave(): ActiveSave | null {
  if (awayFromProgression()) return sandboxStash
  if (status.value === 'loading' || status.value === 'error') return pendingRestore
  const s = session.value
  if (!s || status.value !== 'playing') return null
  return {
    level: level.value,
    difficulty: s.puzzle.requestedDifficulty,
    seed: s.puzzle.seed,
    size: s.size,
    generatorVersion: s.puzzle.generatorVersion,
    marks: encodeMarks(s.state.marks),
    history: encodeHistory(s.state.history),
    mistakes: s.state.mistakes,
    hintsUsed: s.state.hintsUsed,
    elapsedMs: Math.round(elapsed()),
  }
}

/** The daily on the board, as it stands. */
function dailySave(date: string, s: GameSession): DailyActive {
  return {
    date,
    difficulty: s.puzzle.difficulty,
    seed: s.puzzle.seed,
    size: s.size,
    generatorVersion: s.puzzle.generatorVersion,
    marks: encodeMarks(s.state.marks),
    history: encodeHistory(s.state.history),
    mistakes: s.state.mistakes,
    hintsUsed: s.state.hintsUsed,
    elapsedMs: Math.round(elapsed()),
  }
}

/** An endless game on the board, as it stands. */
function endlessSave(tier: EndlessTier, s: GameSession): EndlessActive {
  return {
    tier,
    seed: s.puzzle.seed,
    size: s.size,
    generatorVersion: s.puzzle.generatorVersion,
    marks: encodeMarks(s.state.marks),
    history: encodeHistory(s.state.history),
    mistakes: s.state.mistakes,
    hintsUsed: s.state.hintsUsed,
    elapsedMs: Math.round(elapsed()),
  }
}

function persist() {
  // Mid-drag the marks include crosses whose transaction isn't in the history
  // yet; saving now would store a board the history can't explain. The drag's
  // end saves.
  if (resetting || session.value?.dragging) return
  if (daily.value && status.value === 'playing' && session.value) dailyProgress.active = dailySave(daily.value, session.value)
  const tier = endless.value
  if (tier && status.value === 'playing' && session.value) {
    endlessProgress.active = [...endlessProgress.active.filter((a) => a.tier !== tier), endlessSave(tier, session.value)]
  }
  writeSave(saveData())
}

/** Everything the save holds, as it stands. */
function saveData(): SaveData {
  return {
    v: 1,
    settings: { ...settings },
    level: progress.level,
    completed: progress.completed,
    active: activeSave(),
    daily: { completed: dailyProgress.completed, active: dailyProgress.active },
    endless: { active: endlessProgress.active, unlocked: endlessProgress.unlocked, seen: endlessProgress.seen, stats: endlessProgress.stats },
    tips: { patterns: tips.patterns, autoCross: tips.autoCross, install: tips.install, transfer: tips.transfer },
  }
}

watch(settings, () => {
  sound.enabled = settings.sound
  sound.preset = settings.soundPreset
  sound.setVolume(settings.volume)
  persist()
}, { immediate: true })

/** Level 1 replayed with the walkthrough, asked for from How to play. */
const guidedReplay = ref(false)
/** The walkthrough's welcome card has been passed (this page load; an untouched board shows it again). */
const guideStarted = ref(false)
/**
 * Level 1 played guided (walkthrough.ts): by a first-time player instead of
 * reading How to play, or as a replay asked for later.
 */
const introActive = computed(
  () =>
    status.value === 'playing' &&
    level.value === 1 &&
    ((!settings.seenIntro && !awayFromProgression()) || (guidedReplay.value && replay.value === 1)),
)
/** A card in the hint card's place: its text and buttons. */
export interface Card {
  id: string
  message: string
  actions: { label: string; primary?: boolean; run: () => void }[]
}
/** A one-off card, such as a tip; it stays until one of its buttons is pressed, and only that counts it as given. */
const tip = shallowRef<Card | null>(null)
/** Closing a tip lets the next one due follow, once the board has been still a moment. */
const dismissTip = () => {
  tip.value = null
  scheduleTips()
}
/** The walkthrough has the player cross out cells by hand, so it holds auto-cross off. */
const autoCrossOn = computed(() => settings.autoEliminate && autoCrossUnlocked.value && !introActive.value)

watch(
  autoCrossOn,
  (on) => {
    if (session.value) session.value.autoEliminate = on
  },
  { flush: 'sync' },
)

// ---- feedback helpers ----
function play(name: SoundName, step = 0) {
  sound.play(name, step)
}

/**
 * Units resolved on the board: holding a crown, with every other cell crossed
 * out, missed, or ruled out by auto-cross.
 */
function resolvedUnits(s: GameSession): Set<number> {
  const n = s.size
  const marks = s.state.marks
  const auto = autoCrossOn.value ? s.attackedMask() : null
  const out = new Set<number>()
  const units = [
    ...[...Array(n).keys()].map((r) => [...Array(n).keys()].map((c) => r * n + c)),
    ...[...Array(n).keys()].map((c) => [...Array(n).keys()].map((r) => r * n + c)),
    ...regionCells(s.puzzle),
  ]
  units.forEach((cells, u) => {
    const crowns = cells.filter((c) => marks[c] === CROWN).length
    if (crowns === 1 && cells.every((c) => marks[c] === CROWN || marks[c] === CROSS || marks[c] === MISS || auto?.[c])) out.add(u)
  })
  return out
}

/**
 * Crowns whose square is crossed out by hand: every cell touching the crown
 * is crossed out or missed. Only with auto-cross off, where the player does
 * that crossing.
 */
function squaredCrowns(s: GameSession): Set<number> {
  if (autoCrossOn.value) return new Set()
  const marks = s.state.marks
  return new Set(s.crownCells().filter((crown) => neighbors8(crown, s.size).every((c) => marks[c] === CROSS || marks[c] === MISS)))
}

/** Takes the board as it stands as the baseline, so only what's finished after this pulses. */
function rebaseResolved(s: GameSession | null) {
  resolved = s ? resolvedUnits(s) : new Set()
  squared = s ? squaredCrowns(s) : new Set()
}

/**
 * Pulses the units resolved and the crowns' squares crossed out since the last
 * change, apart from `except` (a new crown's region, which has its own sheen,
 * as does its square).
 */
function pulseResolved(s: GameSession, except: number | null) {
  const n = s.size
  const now = resolvedUnits(s)
  const fresh = [...now].filter((u) => !resolved.has(u) && u !== except)
  const nowSquared = squaredCrowns(s)
  const squares = [...nowSquared].filter((c) => !squared.has(c) && 2 * n + s.puzzle.regions[c] !== except)
  resolved = now
  squared = nowSquared
  // The winning move gets the win sequence instead.
  if ((!fresh.length && !squares.length) || s.state.complete) return
  const token = ++shimmerToken
  pulse.value = { units: fresh, token, skip: shimmer.value?.cells ?? [], squares }
  setTimeout(() => {
    if (pulse.value?.token === token) pulse.value = null
  }, SHIMMER_MS + 60 * s.size)
}

function startShimmer(s: GameSession, crown: number) {
  const token = ++shimmerToken
  const cells = regionCells(s.puzzle)[s.puzzle.regions[crown]]
  shimmer.value = { cells, token }
  // A pulse still running gives these cells up for good, the same way.
  if (pulse.value) pulse.value = { ...pulse.value, skip: [...pulse.value.skip, ...cells] }
  setTimeout(() => {
    if (shimmer.value?.token === token) shimmer.value = null
  }, SHIMMER_MS)
}

/** Fresh board: reset per-level feedback state. */
function resetLevelFeedback() {
  shimmer.value = null
  pulse.value = null
  press = null
  tip.value = null
  stopFinale()
}

/** iPhone experimental haptics also tap for crosses; Android vibration stays for crowns and mistakes. */
function tapHaptic() {
  if (switchHapticsSupported && settings.experimentalHaptics) armSwitchTap()
}

function haptic(pattern: number | number[]) {
  if (hapticsSupported && settings.haptics) vibrate(pattern)
  // iOS can only give one system tap, so patterns collapse to a single tap.
  else if (switchHapticsSupported && settings.experimentalHaptics) armSwitchTap()
}

function announce(text: string) {
  // Re-announce identical messages by clearing first.
  announcement.value = ''
  queueMicrotask(() => (announcement.value = text))
}

function flashError(cell: number) {
  const token = ++flashToken
  errorFlash.set(cell, token)
  setTimeout(() => {
    if (errorFlash.get(cell) === token) errorFlash.delete(cell)
  }, ERROR_FLASH_MS)
}

/** An attempt to change a settled cell: a dull knock, with a nudge on a miss. */
function lockedFeedback(s: GameSession, cell: number) {
  play('locked')
  if (s.state.marks[cell] === MISS) {
    flashError(cell)
    announce("A miss can't be removed.")
  } else {
    announce('A crown stays once placed.')
  }
}

/**
 * After every board change. `finished`: the move was the player's own
 * crossing or crown, so units it resolved get a pulse (all but `except`),
 * on the lift when it came from a press.
 */
function changed(finished?: { except: number | null }) {
  boardVersion++
  hint.value = null
  const s = session.value
  if (s && finished && press) press.pulse = { except: press.pulse?.except ?? finished.except }
  else if (s && finished) pulseResolved(s, finished.except)
  else if (s) rebaseResolved(s)
  noteHandCrossing()
  scheduleTips()
  persist()
}

/** A crown's region, as a unit number. */
const regionUnit = (s: GameSession, cell: number) => 2 * s.size + s.puzzle.regions[cell]

const crownStatus = (s: GameSession) => `${s.crownCount()} of ${s.size} crowns.`

// ---- level lifecycle ----
/** Leaves the current board for a new one about to load; returns the load's token. */
function beginLoad(): number {
  // Keep the board being left (a daily in progress, say) up to the last move.
  if (status.value === 'playing') persist()
  resetLevelFeedback()
  status.value = 'loading'
  loadError.value = null
  hint.value = null
  errorFlash.clear()
  pauseClock()
  return ++loadToken
}

function loadFailed(token: number, e: unknown) {
  if (token !== loadToken) return
  console.error(e)
  status.value = 'error'
  loadError.value = e instanceof Error ? e.message : String(e)
}

async function startLevel(n: number, restore: ActiveSave | null = null) {
  const token = beginLoad()
  sandbox.value = null
  replay.value = null
  daily.value = null
  endless.value = null
  pendingRestore = restore
  try {
    const result = await loadLevel(n)
    const { puzzle } = result
    if (token !== loadToken) return
    generation.value = result
    const restored = restore ? restoreSession(restore, puzzle) : null
    pendingRestore = null
    const s = new GameSession(puzzle, { autoEliminate: autoCrossOn.value, state: restored ?? undefined, wrap: (x) => reactive(x) as typeof x })
    session.value = s
    level.value = n
    progress.level = n
    boardVersion++
    elapsedBase = restored && restore ? restore.elapsedMs : 0
    segmentStart = null
    status.value = 'playing'
    resumeClock()
    persist()
    announce(`Level ${n}. ${puzzle.size} by ${puzzle.size} board, ${puzzle.difficulty}.`)
    prefetchLevel(n + 1)
  } catch (e) {
    loadFailed(token, e)
  }
}

/** Leaving the progression: keep its active game to come back to. */
function stashProgression() {
  if (!awayFromProgression()) sandboxStash = activeSave() ?? pendingRestore
}

async function startReplay(n: number) {
  stashProgression()
  const token = beginLoad()
  sandbox.value = null
  replay.value = n
  daily.value = null
  endless.value = null
  try {
    const result = await loadLevel(n)
    if (token !== loadToken) return
    generation.value = result
    session.value = new GameSession(result.puzzle, { autoEliminate: autoCrossOn.value, wrap: (x) => reactive(x) as typeof x })
    level.value = n
    boardVersion++
    elapsedBase = 0
    segmentStart = null
    status.value = 'playing'
    resumeClock()
    persist()
    announce(`Replaying level ${n}.`)
  } catch (e) {
    loadFailed(token, e)
  }
}

async function startCustom(custom: CustomPuzzle) {
  stashProgression()
  const token = beginLoad()
  sandbox.value = custom
  replay.value = null
  daily.value = null
  endless.value = null
  try {
    const result = await loadCustom(custom)
    if (token !== loadToken) return
    generation.value = result
    session.value = new GameSession(result.puzzle, { autoEliminate: autoCrossOn.value, wrap: (x) => reactive(x) as typeof x })
    boardVersion++
    elapsedBase = 0
    segmentStart = null
    status.value = 'playing'
    resumeClock()
    announce(`Custom ${custom.size} by ${custom.size} puzzle, ${result.puzzle.difficulty}.`)
  } catch (e) {
    loadFailed(token, e)
  }
}

/** Today's puzzle: resumes the day's game in progress, or starts it fresh. */
async function startDaily() {
  stashProgression()
  const token = beginLoad()
  const date = (today.value = dateKey())
  const resume = dailyProgress.active?.date === date ? dailyProgress.active : null
  sandbox.value = null
  replay.value = null
  daily.value = date
  endless.value = null
  try {
    const params = resume ? { size: resume.size, difficulty: resume.difficulty, seed: resume.seed } : dailyPuzzle(date, progress.level)
    const result = await loadCustom(params)
    if (token !== loadToken) return
    generation.value = result
    const { puzzle } = result
    const restored = resume ? restoreSession(resume, puzzle) : null
    session.value = new GameSession(puzzle, { autoEliminate: autoCrossOn.value, state: restored ?? undefined, wrap: (x) => reactive(x) as typeof x })
    boardVersion++
    elapsedBase = restored && resume ? resume.elapsedMs : 0
    segmentStart = null
    status.value = 'playing'
    resumeClock()
    persist()
    announce(`Daily puzzle. ${puzzle.size} by ${puzzle.size} board, ${puzzle.difficulty}.`)
  } catch (e) {
    loadFailed(token, e)
  }
}

/** A tier's game in progress, or its next fresh puzzle. */
async function startEndless(tier: EndlessTier) {
  stashProgression()
  const token = beginLoad()
  const resume = endlessProgress.active.find((a) => a.tier === tier) ?? null
  sandbox.value = null
  replay.value = null
  daily.value = null
  endless.value = tier
  try {
    const params = resume ? { size: resume.size, difficulty: tier, seed: resume.seed } : (nextEndless.get(tier) ?? endlessPuzzle(tier, randomSeed()))
    nextEndless.delete(tier)
    const result = await loadCustom(params)
    if (token !== loadToken) return
    generation.value = result
    const { puzzle } = result
    const restored = resume ? restoreSession(resume, puzzle) : null
    session.value = new GameSession(puzzle, { autoEliminate: autoCrossOn.value, state: restored ?? undefined, wrap: (x) => reactive(x) as typeof x })
    boardVersion++
    elapsedBase = restored && resume ? resume.elapsedMs : 0
    segmentStart = null
    status.value = 'playing'
    resumeClock()
    persist()
    announce(`Endless ${DIFFICULTY_LABELS[tier]}. ${puzzle.size} by ${puzzle.size} board.`)
    const next = endlessPuzzle(tier, randomSeed())
    nextEndless.set(tier, next)
    prefetchCustom(next)
  } catch (e) {
    loadFailed(token, e)
  }
}

function complete(s: GameSession) {
  pauseClock()
  lastUnlock.value = null
  lastAutoCrossUnlock.value = false
  pauseClock()
  if (sandbox.value) {
    // Sandbox wins are not progress: show the overlay, record nothing.
    lastCompletion.value = { level: 0, timeMs: Math.round(elapsed()), mistakes: s.state.mistakes, hints: s.state.hintsUsed }
    status.value = 'complete'
    hint.value = null
    startFinale(s.puzzle.size)
    announce('Puzzle complete!')
    return
  }
  if (endless.value) {
    const tier = endless.value
    const timeMs = Math.round(elapsed())
    lastCompletion.value = { level: 0, timeMs, mistakes: s.state.mistakes, hints: s.state.hintsUsed }
    endlessProgress.active = endlessProgress.active.filter((a) => a.tier !== tier)
    const before = endlessProgress.stats[tier] ?? { solved: 0, bestMs: null }
    const flawless = ratingFor(s.state.mistakes, s.state.hintsUsed) === 3
    const newBest = flawless && (before.bestMs === null || timeMs < before.bestMs)
    const after = { solved: before.solved + 1, bestMs: newBest ? timeMs : before.bestMs }
    endlessProgress.stats = { ...endlessProgress.stats, [tier]: after }
    lastEndless.value = { ...after, best: newBest ? (before.bestMs === null ? 'first' : 'faster') : null }
    status.value = 'complete'
    hint.value = null
    persist()
    startFinale(s.puzzle.size)
    haptic([18, 70, 28])
    announce(`Puzzle complete! ${ratingFor(s.state.mistakes, s.state.hintsUsed)} of 3 crowns.${newBest ? ' New best time.' : ''}`)
    return
  }
  if (daily.value) {
    const record: DailyRecord = { date: daily.value, timeMs: Math.round(elapsed()), mistakes: s.state.mistakes, hints: s.state.hintsUsed }
    // The card shows a level-shaped record; level 0 marks it as no level.
    lastCompletion.value = { level: 0, timeMs: record.timeMs, mistakes: record.mistakes, hints: record.hints }
    dailyProgress.completed = [...dailyProgress.completed.filter((r) => r.date !== record.date), record]
    dailyProgress.active = null
    status.value = 'complete'
    hint.value = null
    persist()
    startFinale(s.puzzle.size)
    haptic([18, 70, 28])
    announce(`Daily puzzle complete! ${ratingFor(record.mistakes, record.hints)} of 3 crowns.`)
    return
  }
  const record: CompletedLevel = {
    level: level.value,
    timeMs: Math.round(elapsed()),
    mistakes: s.state.mistakes,
    hints: s.state.hintsUsed,
  }
  lastCompletion.value = record
  // Keep the best attempt per level: more crowns, or as many crowns but faster.
  const previous = progress.completed.find((c) => c.level === record.level)
  const unlockedBefore = unlocked.value
  const autoCrossBefore = autoCrossUnlocked.value
  if (!previous || isBetter(record, previous)) {
    progress.completed = [...progress.completed.filter((c) => c.level !== record.level), record]
  }
  const opened = unlocked.value.find((t) => !unlockedBefore.includes(t))
  if (opened) lastUnlock.value = { tier: opened, first: unlockedBefore.length === 0 }
  if (replay.value === null) progress.level = level.value + 1
  if (!autoCrossBefore && autoCrossUnlocked.value) {
    lastAutoCrossUnlock.value = true
    // Offered on the next board (autoCrossTip).
    if (!settings.autoEliminate) autoCrossDueOn = s
  }
  endWalkthrough()
  status.value = 'complete'
  hint.value = null
  persist()
  startFinale(s.puzzle.size)
  haptic([18, 70, 28])
  const unlockNote = (opened ? ` Endless ${DIFFICULTY_LABELS[opened]} unlocked.` : '') + (lastAutoCrossUnlock.value ? ' Auto-cross unlocked.' : '')
  announce(`Level ${level.value} complete! ${ratingFor(record.mistakes, record.hints)} of 3 crowns.${unlockNote}`)
  prefetchLevel(progress.level)
}

function isBetter(a: CompletedLevel, b: CompletedLevel) {
  const ra = ratingFor(a.mistakes, a.hints)
  const rb = ratingFor(b.mistakes, b.hints)
  return ra > rb || (ra === rb && a.timeMs < b.timeMs)
}

// ---- player actions ----
function playable(): GameSession | null {
  return status.value === 'playing' ? session.value : null
}

function crownFeedback(s: GameSession, cell: number, result: ReturnType<GameSession['toggleCrown']>) {
  if (result === 'placed') {
    play('crown')
    startShimmer(s, cell)
    haptic(12)
    announce(`Crown placed. ${crownStatus(s)}`)
    changed({ except: regionUnit(s, cell) })
    if (s.state.complete) complete(s)
  } else if (result === 'blocked') {
    flashError(cell)
    play('miss')
    announce('A crown already rules that cell out.')
  } else if (result === 'miss') {
    flashError(cell)
    play('miss')
    haptic([16, 40, 16])
    announce('Not a crown there. That miss stays on the board.')
    changed()
  } else if (result === 'locked') {
    lockedFeedback(s, cell)
  }
}

export const actions = {
  tap(cell: number) {
    const s = playable()
    if (!s) return
    const result = s.tap(cell)
    tickedCell = result === 'ignored' || result === 'locked' ? null : cell
    if (result === 'locked') return lockedFeedback(s, cell)
    if (result === 'ignored') return
    tapHaptic()
    play(result === 'crossed' ? 'cross' : 'erase')
    if (press) press.marked = true
    changed({ except: null })
  },

  doubleTap(cell: number) {
    const s = playable()
    if (!s) return
    crownFeedback(s, cell, s.doubleTap(cell))
  },

  toggleCrown(cell: number) {
    const s = playable()
    if (!s) return
    crownFeedback(s, cell, s.toggleCrown(cell))
  },

  clearCross(cell: number) {
    const s = playable()
    if (s && s.state.marks[cell] === 1) actions.tap(cell)
  },

  dragStart(cell: number) {
    const s = playable()
    if (!s) return
    s.beginDrag(cell)
    sound.startDrag(tickedCell === cell)
    if (press) press.dragged = true
  },

  /** The drag keeps to its row or column: pulling back now undoes its marks. */
  dragLock() {
    session.value?.lockDrag()
  },

  dragEnter(cell: number) {
    const s = session.value
    if (!s?.dragging) return
    const result = s.dragOver(cell)
    if (!result) return
    // Pulling back undoes: a crossing drag's undo sounds like erasing, an erasing drag's like crossing.
    const erases = s.dragMode === 'erase' ? result === 'marked' : result === 'unmarked'
    play(erases ? 'dragErase' : 'drag')
  },

  dragEnd() {
    const s = session.value
    if (!s) return
    // Back on its start cell, a straight drag takes that cell's mark back too,
    // sounding like the other undos. Nothing is left marked, so no lift sound.
    if (s.withdrawDrag()) {
      play(s.dragMode === 'erase' ? 'drag' : 'dragErase')
      if (press) press.marked = false
    }
    if (!s.endDrag()) return
    if (press) press.marked = true
    changed({ except: null })
  },

  /** A press on the board begins (before its tap). */
  press() {
    press = { at: performance.now(), marked: false, dragged: false, pulse: null }
  },

  /** The press lifted: a held or dragged one that marked cells sounds, then what it finished pulses. */
  release() {
    const p = press
    press = null
    const s = session.value
    // The winning move gets the win sequence instead.
    if (!p || !s || s.state.complete) return
    if (p.marked && (p.dragged || performance.now() - p.at >= RELEASE_HOLD_MS)) play('release')
    if (p.pulse) pulseResolved(s, p.pulse.except)
  },

  undo() {
    const s = playable()
    const tx = s?.undo()
    if (!tx) return
    play('undo')
    errorFlash.delete(tx.cell)
    announce('Undone.')
    changed()
  },

  /** First press: where to look. Second press (or Show me): the full step. Third: away. */
  showHint() {
    const s = playable()
    if (!s) return
    if (hint.value) {
      if (hintStage.value === 'nudge') return actions.revealHint()
      hint.value = null
      return
    }
    const h = findHint(s.puzzle, s.crownCells(), s.crossCells())
    // One slip per board state, charged at the first stage: the pointer is help too.
    if (hintCountedAt !== boardVersion) {
      hintCountedAt = boardVersion
      s.recordHintUsed()
      persist()
    }
    tip.value = null
    hint.value = h
    hintStage.value = h.kind === 'deduction' ? 'nudge' : 'full'
    play('hint')
    announce(h.kind === 'deduction' ? h.nudge : h.message)
  },

  revealHint() {
    const h = hint.value
    if (!h || hintStage.value === 'full') return
    hintStage.value = 'full'
    announce(h.message)
  },

  applyHint() {
    const s = playable()
    const h = hint.value
    if (!s || !h || !s.applyHint(h)) return
    const placed = h.kind !== 'mistake' && h.place !== undefined
    play(placed ? 'crown' : 'cross')
    if (placed) startShimmer(s, h.place!)
    announce(placed ? `Crown placed. ${crownStatus(s)}` : 'Cells crossed out.')
    changed({ except: placed ? regionUnit(s, h.place!) : null })
    if (s.state.complete) complete(s)
  },

  dismissHint() {
    hint.value = null
  },

  /** Continue the progression; from a replay or the sandbox, back to the stashed game. */
  nextLevel() {
    void startLevel(progress.level, awayFromProgression() ? sandboxStash : null)
  },

  retryLoad() {
    if (sandbox.value) void startCustom(sandbox.value)
    else if (endless.value) void startEndless(endless.value)
    else if (replay.value !== null) void startReplay(replay.value)
    else if (daily.value) void startDaily()
    else void startLevel(progress.level, pendingRestore)
  },

  /** Today's puzzle, unless it's already solved or on the board. */
  playDaily() {
    if (todayDaily.value.record || (daily.value === today.value && status.value !== 'error')) return
    void startDaily()
  },

  /** A tier's game in progress, or a fresh puzzle; nothing if it's locked or already on the board. */
  playEndless(tier: EndlessTier) {
    if (!unlocked.value.includes(tier) || (endless.value === tier && status.value === 'playing')) return
    void startEndless(tier)
  },

  /** After an endless solve: a fresh puzzle in the same tier. */
  nextEndless() {
    if (endless.value) void startEndless(endless.value)
  },

  /** The Endless tab was shown: every unlocked tier counts as seen. */
  markEndlessSeen() {
    const unseen = unlocked.value.filter((t) => !endlessProgress.seen.includes(t))
    if (!unseen.length) return
    endlessProgress.seen = [...endlessProgress.seen, ...unseen]
    persist()
  },

  /** Replay a reached level for a better rating; progression stays where it is. */
  replayLevel(n: number) {
    guidedReplay.value = false
    if (n >= progress.level) return actions.nextLevel()
    void startReplay(n)
  },

  /** Dev: play a puzzle outside the progression. */
  playCustom(custom: CustomPuzzle) {
    void startCustom(custom)
  },

  /** Dev: move the progression to any level. */
  /**
   * Dev and test mode: move the progression to level n. Endless tiers whose
   * first level lies behind it open, as if those levels had been solved;
   * auto-cross opens or locks with the level.
   */
  jumpToLevel(n: number) {
    // Back before auto-cross opens: off, as for a player who hasn't got there.
    if (n <= AUTO_CROSS_LEVEL) settings.autoEliminate = false
    if (testMode.value) becomePlayerAt(n)
    else {
      const passed = ENDLESS_TIERS.filter((t) => unlockLevel(t) < n)
      endlessProgress.unlocked = ENDLESS_TIERS.filter((t) => passed.includes(t) || endlessProgress.unlocked.includes(t))
    }
    sandboxStash = null
    return startLevel(n)
  },

  /**
   * Test mode: open level n played along the solver's path up to the first
   * board where `pattern` can be used, so that pattern's tip shows after the
   * usual pause.
   */
  async jumpToTipStep(n: number, pattern: Pattern) {
    await actions.jumpToLevel(n)
    const s = playable()
    if (!s || level.value !== n) return
    while (!s.state.complete) {
      const crowns = s.crownCells()
      const crosses = s.crossCells()
      if (hintsOfEachKind(s.puzzle, crowns, crosses).some((h) => h.pattern === pattern)) break
      const h = findHint(s.puzzle, crowns, crosses)
      if (h.kind !== 'deduction') break
      s.applyHint(h)
    }
    changed()
  },

  /** Test mode: start the board over from empty, with no mistakes, hints or time. */
  restartLevel() {
    const s = playable()
    if (!s) return
    errorFlash.clear()
    resetLevelFeedback()
    hint.value = null
    session.value = new GameSession(s.puzzle, { autoEliminate: autoCrossOn.value, wrap: (x) => reactive(x) as typeof x })
    boardVersion++
    elapsedBase = 0
    segmentStart = null
    resumeClock()
    play('undo')
    announce('Level restarted.')
    changed()
  },

  /** Test mode: solve the board at once, after the mistakes that leave it `crowns` crowns. */
  testSolve(crowns: 1 | 2 | 3) {
    const s = playable()
    if (!s) return
    const solution = s.puzzle.solution.map((col, row) => row * s.size + col)
    let slips = SLIPS_FOR_CROWNS[crowns] - s.state.mistakes - s.state.hintsUsed
    for (let c = 0; c < s.size * s.size && slips > 0; c++) if (!solution.includes(c) && s.toggleCrown(c) === 'miss') slips--
    for (const c of solution) s.toggleCrown(c)
    changed()
    if (s.state.complete) complete(s)
  },

  /** Test mode: tips, the walkthrough, the auto-cross suggestion and Endless's new-marker come again. */
  resetOneTimeThings() {
    actions.resetTips()
    settings.seenIntro = false
    guideStarted.value = false
    endlessProgress.seen = []
    persist()
    announce('Tips and the walkthrough will show again.')
  },

  /**
   * Test mode: a tip shows again when next due; every tip, the auto-cross
   * suggestion included, when no pattern is given.
   */
  resetTips(pattern?: Pattern | 'autoCross') {
    if (pattern === undefined || pattern === 'autoCross') {
      tips.autoCross = false
      autoCrossDueOn = null
    }
    if (pattern !== 'autoCross') tips.patterns = pattern ? tips.patterns.filter((p) => p !== pattern) : []
    if (tip.value && (pattern === undefined || tip.value.id === pattern)) tip.value = null
    persist()
    scheduleTips()
  },

  /**
   * The player's progress as a code, for Paste progress elsewhere, and
   * whether it made it onto the clipboard (if not, it's shown to copy by hand).
   */
  async copyProgress(): Promise<{ code: string; copied: boolean }> {
    persist()
    const code = progressCode(saveData())
    return { code, copied: await copyText(code) }
  },

  /**
   * Replaces the progress here with a code, pasted into a field or read from
   * the clipboard, and reloads. Asks first when there is progress here to lose.
   */
  async pasteProgress(pasted?: string): Promise<'pasted' | 'not a code' | 'kept' | 'no clipboard'> {
    const text = pasted ?? (await readText())
    if (text === null) {
      transferProblem.value = "This page can't read the clipboard. Open Settings, and under Move progress paste the code into the field."
      return 'no clipboard'
    }
    const data = saveFromCode(text)
    if (!data) {
      transferProblem.value = "That isn't a progress code. In Safari, tap Copy progress in Settings again, then try once more."
      return 'not a code'
    }
    if (!isFreshSave(saveData()) && !confirm('Replace your progress here with the pasted progress?')) return 'kept'
    resetting = true
    requestImport({ ...data, tips: data.tips && { ...data.tips, transfer: true } })
    location.reload()
    return 'pasted'
  },

  /** Test mode: what a bug report needs, as plain text. */
  bugReport(): string {
    return bugReport()
  },

  resetLevel() {
    const s = playable()
    if (!s) return
    s.reset()
    errorFlash.clear()
    resetLevelFeedback()
    elapsedBase = 0
    segmentStart = null
    resumeClock()
    play('undo')
    announce('Level reset.')
    changed()
  },

  /** The walkthrough's last card: off you go. */
  finishWalkthrough() {
    endWalkthrough()
  },

  /** Skipping the walkthrough says where it can be found again. */
  skipWalkthrough() {
    endWalkthrough()
    tip.value = {
      id: 'skipped',
      message: 'No problem. How to play in Settings has the rules, and can run this walkthrough again.',
      actions: [{ label: 'OK', run: dismissTip }],
    }
  },

  /** How to play's guided first level: a fresh level 1 if that's where the player is, else a replay of it. */
  playGuided() {
    // Asked for from a button, so the welcome card would only be in the way.
    guideStarted.value = true
    if (progress.level === 1) {
      settings.seenIntro = false
      sandboxStash = null
      void startLevel(1)
    } else {
      guidedReplay.value = true
      void startReplay(1)
    }
  },

  /** Dev: forget today's daily, solved or started, so it waits fresh again. */
  resetDaily() {
    // Leave it first; leaving saves its board, which is then forgotten below.
    if (daily.value) actions.nextLevel()
    const date = today.value
    dailyProgress.completed = dailyProgress.completed.filter((r) => r.date !== date)
    if (dailyProgress.active?.date === date) dailyProgress.active = null
    persist()
  },

  /** Dev: forget everything and start over as a first-time player. */
  resetEverything() {
    resetting = true
    requestReset()
    location.reload()
  },
}

// ---- bug report (test mode) ----
/** Marks in a report's board grid, after each cell's region letter. */
const REPORT_MARKS: Record<number, string> = { [EMPTY]: '·', [CROSS]: 'x', [CROWN]: 'C', [MISS]: '!' }

function bugReport(): string {
  const s = session.value
  const p = s?.puzzle
  const where = sandbox.value
    ? 'custom puzzle'
    : daily.value
      ? `daily ${daily.value}`
      : endless.value
        ? `endless ${endless.value}`
        : replay.value !== null
          ? `replay of level ${replay.value}`
          : `level ${level.value}`
  const lines = [
    `Crowndoku ${appBuild()}`,
    `Reported ${new Date().toLocaleString('nb-NO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })}`,
    `Board: ${where}, ${status.value}${s ? ` · ${formatTime(elapsed())} · ${s.state.mistakes} mistakes · ${s.state.hintsUsed} hints` : ''}`,
  ]
  if (s && p) {
    lines.push(`Puzzle: v${p.generatorVersion}-${p.size}-${p.seed.toString(36)} · ${p.size}×${p.size} ${p.difficulty} (asked ${p.requestedDifficulty}) · seed ${p.seed}`)
    const auto = autoCross.value
    lines.push('Regions a–l; marks: C crown, x cross, - auto-cross, ! miss, · open')
    for (let r = 0; r < p.size; r++) {
      const row = [...Array(p.size).keys()].map((c) => {
        const cell = r * p.size + c
        const mark = s.state.marks[cell]
        return String.fromCharCode(97 + p.regions[cell]) + (mark === EMPTY && auto?.[cell] ? '-' : REPORT_MARKS[mark])
      })
      lines.push('  ' + row.join(' '))
    }
  }
  lines.push(
    `Progress: level ${progress.level}, ${progress.completed.length} solved · Endless ${unlocked.value.join(', ') || 'locked'}`,
    `Settings: auto-cross ${settings.autoEliminate ? 'on' : 'off'}${autoCrossUnlocked.value ? '' : ' (locked)'} · theme ${settings.theme} · sound ${settings.sound ? 'on' : 'off'} · region spacing ${settings.regionSpacing ? 'on' : 'off'}`,
    `Device: ${innerWidth}×${innerHeight} @${devicePixelRatio}x · ${matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'} · ${matchMedia('(display-mode: standalone)').matches ? 'home screen app' : 'browser'} · ${navigator.language}`,
    navigator.userAgent,
  )
  const audio = sound.debugInfo()
  lines.push(`Audio: ${audio.state} · ${audio.contexts} contexts${audio.lastRebuild ? ` · last built: ${audio.lastRebuild}` : ''}`, ...sound.debugLog().map((l) => '  ' + l))
  return lines.join('\n')
}

// ---- derived view state ----
const puzzle = computed<Puzzle | null>(() => session.value?.puzzle ?? null)
const autoCross = computed(() => {
  const s = session.value
  if (!s || !autoCrossOn.value) return null
  return s.autoCrossMask()
})
const guide = computed(() => {
  const s = session.value
  return s && introActive.value ? walkthroughStep(s.puzzle, s.crownCells(), s.crossCells(), guideStarted.value, inputWords) : null
})
// The last card goes away with the player's next move.
watch(guide, (now, before) => {
  if (now?.id === 'finish' && before?.id === 'finish') endWalkthrough()
})

function endWalkthrough() {
  settings.seenIntro = true
  guidedReplay.value = false
}

/** A failed paste, shown on the transfer card until the next try. */
const transferProblem = ref<string | null>(null)

/**
 * A freshly installed app on an iPhone starts with storage of its own, so it
 * offers to bring the browser's progress over before anything else.
 */
const transferCard = computed<Card | null>(() => {
  if (!installed || !isIos || tips.transfer) return null
  if (progress.level !== 1 || progress.completed.length || dailyProgress.completed.length || Object.keys(endlessProgress.stats).length) return null
  return {
    id: 'transfer',
    message:
      transferProblem.value ??
      'Played Crowndoku in Safari before? Open it there, go to Settings and tap Copy progress, then come back here and tap Paste progress.',
    actions: [
      { label: 'New game', run: () => ((tips.transfer = true), persist()) },
      { label: 'Paste progress', primary: true, run: () => void actions.pasteProgress() },
    ],
  }
})

const guideCard = computed<Card | null>(() => {
  const g = guide.value
  if (!g) return null
  const skip = { label: 'Skip', run: () => actions.skipWalkthrough() }
  const buttons: Record<string, Card['actions']> = {
    welcome: [skip, { label: "Let's start", primary: true, run: () => (guideStarted.value = true) }],
    finish: [{ label: "Let's go", primary: true, run: () => actions.finishWalkthrough() }],
  }
  return { id: g.id, message: g.message, actions: buttons[g.id] ?? [skip] }
})

// ---- test mode ----
/** A test-mode jump's time for a level the tester never solved: 100:00, plainly made up. */
const STAND_IN_TIME_MS = 100 * 60_000

/**
 * Test mode: the state of a player who has just reached level n. Every level
 * before it solved with 3 crowns (in the time it took, if the tester solved
 * it, else STAND_IN_TIME_MS), none from n on; the Endless tiers those levels
 * open, and only those; and the tips such a player has had: each pattern's
 * whose first level is behind them, and auto-cross's once it has opened.
 * The save is set aside while test mode is on, so this is undone after.
 */
function becomePlayerAt(n: number) {
  const times = new Map(progress.completed.map((c) => [c.level, c.timeMs]))
  progress.completed = Array.from({ length: n - 1 }, (_, i) => ({ level: i + 1, timeMs: times.get(i + 1) ?? STAND_IN_TIME_MS, mistakes: 0, hints: 0 }))
  const tiers = unlockedTiers(progress.completed.map((c) => c.level))
  endlessProgress.unlocked = tiers
  endlessProgress.seen = endlessProgress.seen.filter((t) => tiers.includes(t))
  endlessProgress.active = endlessProgress.active.filter((a) => tiers.includes(a.tier))
  endlessProgress.stats = Object.fromEntries(Object.entries(endlessProgress.stats).filter(([t]) => tiers.includes(t as EndlessTier)))
  tips.patterns = TIP_PATTERNS.filter((p) => PATTERN_FIRST_LEVEL[p]! < n)
  tips.autoCross = n > AUTO_CROSS_LEVEL
  autoCrossDueOn = null
  tip.value = null
}

// Switched on: the save as it stands is set aside, to be put back once it's off.
watch(testMode, (on) => {
  if (!on) return
  persist()
  setSaveAsideForTest()
})

// ---- one-time tips ----
/** Crosses placed by hand on cells a crown already rules out, before auto-cross is suggested. */
export const HAND_CROSSES_FOR_TIP = 10
/** How long the board must sit still before a tip shows, so a card never lands mid-move. */
const TIP_DELAY_MS = 1200
let tipTimer: ReturnType<typeof setTimeout> | undefined
/** The board on which the player crossed out plenty by hand; auto-cross is suggested on their next one. */
let autoCrossDueOn: GameSession | null = null

function noteHandCrossing() {
  const s = session.value
  if (!s || !autoCrossUnlocked.value || settings.autoEliminate || tips.autoCross || introActive.value) return
  const ruledOut = s.attackedMask()
  if (!autoCrossDueOn && s.crossCells().filter((c) => ruledOut[c]).length >= HAND_CROSSES_FOR_TIP) autoCrossDueOn = s
}

function scheduleTips() {
  clearTimeout(tipTimer)
  tipTimer = setTimeout(showDueTip, TIP_DELAY_MS)
}

/**
 * Shows the tip due now, if any. A pattern the board needs next comes first,
 * since the player needs it to get on; auto-cross is only a convenience.
 */
function showDueTip() {
  const s = playable()
  if (!s || hint.value || guide.value || tip.value) return
  tip.value = patternTip(s) ?? installTip(s) ?? autoCrossTip(s)
}

/**
 * Adding the game to the home screen, suggested once in a phone browser, on
 * an untouched board after the first solve. On an iPhone it takes the Share
 * menu; while the card is open the address carries the player's progress, so
 * the app added from it can take it in (it has storage of its own).
 */
function installTip(s: GameSession): Card | null {
  if (tips.install || !installable.value || !progress.completed.length) return null
  if (s.state.history.length || s.crownCount() || s.state.mistakes) return null
  const answered = () => {
    tips.install = true
    persist()
  }
  if (canPromptInstall.value) {
    return {
      id: 'install',
      message: 'Tip: install Crowndoku to play it full screen, straight from your home screen.',
      actions: [
        { label: 'Not now', run: () => (answered(), dismissTip()) },
        { label: 'Install', primary: true, run: () => (answered(), dismissTip(), void promptInstall()) },
      ],
    }
  }
  return {
    id: 'install',
    message: "Tip: play full screen by adding Crowndoku to your Home Screen. In Safari's menu, tap Share, then Add to Home Screen.",
    actions: [
      { label: 'Not now', run: () => (answered(), dismissTip()) },
      { label: 'Done', primary: true, run: () => (answered(), dismissTip()) },
    ],
  }
}

// The install card's address carries the progress, for the app added from it.
watch(tip, (now, before) => {
  if (now?.id === 'install' && isIos) setProgressInUrl(progressCode(saveData()))
  else if (before?.id === 'install') setProgressInUrl(null)
})

/** The tip for the pattern of the board's next step, the first time it comes up. */
function patternTip(s: GameSession): Card | null {
  const unseen = TIP_PATTERNS.filter((p) => !tips.patterns.includes(p) && s.puzzle.rating.counts[PATTERN_TECHNIQUE[p]] > 0)
  if (!unseen.length) return null
  // Any step on the board will do, not only the one the solver would take
  // first, so a pattern is introduced where it first turns up.
  const pattern = hintsOfEachKind(s.puzzle, s.crownCells(), s.crossCells()).find((h) => unseen.includes(h.pattern))?.pattern
  if (!pattern) return null
  const seen = () => {
    tips.patterns = [...tips.patterns, pattern]
    persist()
  }
  return {
    id: pattern,
    message: PATTERN_TIPS[pattern]!,
    actions: [
      { label: "I'll find it", run: () => (seen(), dismissTip()) },
      // Being shown a pattern for the first time costs no crown. The board may have moved on since.
      { label: 'Show me', primary: true, run: () => (seen(), showFreeHint(pattern)) },
    ],
  }
}

/** Auto-cross suggested on the board after one where the player crossed out plenty by hand. */
function autoCrossTip(s: GameSession): Card | null {
  if (!autoCrossDueOn || autoCrossDueOn === s || settings.autoEliminate || tips.autoCross) return null
  const answered = () => {
    autoCrossDueOn = null
    tips.autoCross = true
    persist()
  }
  return {
    id: 'autoCross',
    message: 'Tip: Auto-cross can cross out everything a crown rules out for you. You can switch it in Settings any time.',
    actions: [
      { label: 'No thanks', run: () => (answered(), dismissTip()) },
      { label: 'Turn it on', primary: true, run: () => ((settings.autoEliminate = true), answered(), dismissTip()) },
    ],
  }
}

/** A step using `pattern` as a full hint, without counting it; the next step if the board has moved on. */
function showFreeHint(pattern: Pattern) {
  const s = playable()
  tip.value = null
  if (!s) return
  const crowns = s.crownCells()
  const crosses = s.crossCells()
  const h = hintsOfEachKind(s.puzzle, crowns, crosses).find((x) => x.pattern === pattern) ?? findHint(s.puzzle, crowns, crosses)
  hint.value = h
  hintStage.value = 'full'
  play('hint')
  announce(h.message)
}

// A new board: tips come once it has settled, and only what's finished from here on pulses.
watch(session, (s) => {
  rebaseResolved(s)
  scheduleTips()
})
// Switching auto-cross changes what counts as crossed out, without anything being finished.
watch(autoCrossOn, () => session.value && rebaseResolved(session.value))
const crownCount = computed(() => session.value?.state.marks.filter((m) => m === CROWN).length ?? 0)
const canUndo = computed(() => status.value === 'playing' && (session.value?.state.history.length ?? 0) > 0)
/** Crowns still at stake on the current board. */
const rating = computed(() => {
  const s = session.value
  return s && status.value !== 'loading' && status.value !== 'error' ? ratingFor(s.state.mistakes, s.state.hintsUsed) : null
})
/** Endless tiers opened by the solved progression levels, or kept open from before. */
const unlocked = computed(() => {
  const derived = unlockedTiers(progress.completed.map((c) => c.level))
  return ENDLESS_TIERS.filter((t) => derived.includes(t) || endlessProgress.unlocked.includes(t))
})
// Remember every tier as it opens, so a later change to the progression can't close it.
watch(
  unlocked,
  (tiers) => {
    if (tiers.length === endlessProgress.unlocked.length) return
    endlessProgress.unlocked = tiers
    persist()
  },
  { immediate: true },
)
/** The Endless tab as the levels sheet shows it. */
const endlessTiers = computed(() =>
  ENDLESS_TIERS.map((tier) => ({
    tier,
    sizes: ENDLESS_SIZES[tier],
    unlockLevel: unlockLevel(tier),
    unlocked: unlocked.value.includes(tier),
    seen: endlessProgress.seen.includes(tier),
    started: endlessProgress.active.some((a) => a.tier === tier),
    solved: endlessProgress.stats[tier]?.solved ?? 0,
    bestMs: endlessProgress.stats[tier]?.bestMs ?? null,
    playing: endless.value === tier,
  })),
)
const completedByLevel = computed(() => new Map(progress.completed.map((c) => [c.level, c])))
/** Today's puzzle as the levels sheet shows it: its result once solved, else what it will be. */
const todayDaily = computed(() => {
  const date = today.value
  const record = dailyProgress.completed.find((r) => r.date === date) ?? null
  const active = dailyProgress.active?.date === date ? dailyProgress.active : null
  const { size, difficulty } = active ?? dailyPuzzle(date, progress.level)
  return { date, size, difficulty, record, started: active !== null, playing: daily.value === date }
})

export function useGame() {
  return {
    settings,
    status,
    loadError,
    session,
    puzzle,
    level,
    hint,
    errorFlash,
    announcement,
    lastCompletion,
    autoCross,
    guide,
    hintStage,
    card: computed<Card | null>(() => transferCard.value ?? guideCard.value ?? tip.value),
    crownCount,
    canUndo,
    generation,
    sandbox,
    replay,
    daily,
    todayDaily,
    endless,
    endlessTiers,
    /** Endless tiers open so far. */
    unlockedTiers: unlocked,
    endlessUnlocked: computed(() => unlocked.value.length > 0),
    /** Endless has opened but its tab has never been looked at. */
    endlessUnvisited: computed(() => unlocked.value.length > 0 && endlessProgress.seen.length === 0),
    lastUnlock,
    autoCrossUnlocked,
    lastAutoCrossUnlock,
    lastEndless,
    rating,
    shimmer,
    pulse,
    /** One-time tips given so far (test mode's overview). */
    tips: readonly(tips),
    completedByLevel,
    progressLevel: computed(() => progress.level),
    solvedCount: computed(() => progress.completed.length),
    config: computed(() => levelConfig(level.value)),
    elapsed,
    actions,
  }
}

// ---- boot ----
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    actions.dragEnd()
    pauseClock()
    persist()
  } else {
    today.value = dateKey()
    resumeClock()
  }
})
window.addEventListener('pagehide', () => {
  actions.dragEnd()
  persist()
})
// Audio may only start from an activation-triggering input event (HTML): a
// key other than Escape, a mouse press, or a touch or pen lift.
function canStartAudio(e: Event): boolean {
  if (e instanceof PointerEvent) return e.pointerType === 'mouse' ? e.type === 'pointerdown' : e.type === 'pointerup'
  if (e instanceof KeyboardEvent) return e.key !== 'Escape'
  return e.type === 'touchend'
}
for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
  window.addEventListener(type, (e) => sound.unlock(canStartAudio(e)), { capture: true, passive: true })
}

void startLevel(saved.level, pendingRestore)
