import { TECHNIQUES } from '../engine/logic'
import { DIFFICULTIES, type Difficulty, type Puzzle } from '../engine/types'
import { isEndlessTier, type EndlessTier } from './endless'
import { SOUND_PRESETS, type SoundPreset } from './audio'
import { patternsFromTechniques, TIP_PATTERNS } from './tips'
import type { Pattern } from '../engine/hints'
import { CROSS, CROWN, HISTORY_LIMIT, MISS, type HistoryMark, type Mark, type SessionState, type Transaction, type TxKind } from './session'

/**
 * Local persistence. One versioned JSON document in localStorage.
 *
 * Only what can't be derived is stored: the active puzzle is identified by
 * level + seed + generator version and regenerated on load; automatic crosses
 * are recomputed from crowns. Everything read back is validated, and anything
 * that doesn't fit falls back to a safe default instead of being trusted.
 */

const STORAGE_KEY = 'crowndoku:save'
/** Session flag: clear the save on the next load (see requestReset). */
const RESET_KEY = 'crowndoku:reset'
/** A save brought from elsewhere (Paste progress), taken in as the next page starts. */
const IMPORT_KEY = 'crowndoku:import'
/** The save as it was when test mode was switched on, put back once it's off. */
const PRE_TEST_KEY = 'crowndoku:pre-test'
const SAVE_VERSION = 1

/** Follow the device's light or dark appearance, or pin one. */
export type ThemePref = 'system' | 'light' | 'dark'
export const THEME_PREFS: readonly ThemePref[] = ['system', 'light', 'dark']

export interface Settings {
  theme: ThemePref
  sound: boolean
  /** Which sound set plays (audio.ts). */
  soundPreset: SoundPreset
  /** 0..1 */
  volume: number
  autoEliminate: boolean
  haptics: boolean
  /** iPhone only: borrow the native switch's system tap (see haptics.ts). */
  experimentalHaptics: boolean
  /** Accessibility: group each region's tiles, with wider gaps at region borders. */
  regionSpacing: boolean
  seenIntro: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  sound: true,
  soundPreset: 'bubble',
  volume: 0.7,
  autoEliminate: false,
  haptics: true,
  experimentalHaptics: false,
  regionSpacing: false,
  seenIntro: false,
}

export interface CompletedLevel {
  level: number
  timeMs: number
  mistakes: number
  hints: number
}

/** A game in progress on a puzzle that can be regenerated from its seed. */
export interface BoardSave {
  seed: number
  size: number
  generatorVersion: number
  /** One digit per cell: 0 empty, 1 cross, 2 crown, 3 miss. */
  marks: string
  /** Compact transactions: [kind, cell, cell0, from0, to0, cell1, from1, to1, …]. */
  history: number[][]
  mistakes: number
  hintsUsed: number
  elapsedMs: number
}

/** A progression level in progress. The difficulty is kept so a level whose stage changed doesn't restore onto its new puzzle. */
export interface ActiveSave extends BoardSave {
  level: number
  difficulty: Difficulty
}

export interface DailyRecord {
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  timeMs: number
  mistakes: number
  hints: number
}

/** The day's puzzle in progress. It carries its own size and difficulty, which are fixed once it's opened. */
export interface DailyActive extends BoardSave {
  date: string
  difficulty: Difficulty
}

/** An endless puzzle in progress; each tier keeps its own. */
export interface EndlessActive extends BoardSave {
  tier: EndlessTier
}

/**
 * Running totals per tier. Endless solves are unlimited, so they are summed
 * as they happen rather than kept one by one. `bestMs` counts flawless
 * solves only (no mistakes, no hints), so a hinted rush can't set it.
 */
export interface EndlessStats {
  solved: number
  bestMs: number | null
}

export interface SaveData {
  v: typeof SAVE_VERSION
  settings: Settings
  /** Level the player is on (the next unsolved one). */
  level: number
  completed: CompletedLevel[]
  active: ActiveSave | null
  daily: { completed: DailyRecord[]; active: DailyActive | null }
  /**
   * `unlocked`: tiers opened so far, kept so a later change to the progression
   * never closes one. `seen`: tiers the player has seen in the Endless tab, so
   * new ones can be marked.
   */
  endless: { active: EndlessActive[]; unlocked: EndlessTier[]; seen: EndlessTier[]; stats: Partial<Record<EndlessTier, EndlessStats>> }
  /**
   * One-time tips already given: the patterns introduced so far, whether
   * auto-cross has been suggested, whether adding the game to the home screen
   * has been suggested, and whether an installed app has offered to bring
   * progress over. Null in a save from before tips, so the store can tell an
   * existing player from a new one.
   */
  tips: Tips | null
}

export interface Tips {
  patterns: Pattern[]
  autoCross: boolean
  install: boolean
  transfer: boolean
}

/** Kinds are stored by index, so retired slots stay reserved (null). */
const TX_KINDS: (TxKind | null)[] = ['tap', 'drag', null, null, null, 'hint']

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNat = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0
const isPos = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1

function parseSettings(raw: unknown): Settings {
  const s = isObj(raw) ? raw : {}
  const bool = (k: keyof Settings) => (typeof s[k] === 'boolean' ? (s[k] as boolean) : (DEFAULT_SETTINGS[k] as boolean))
  const volume = typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1 ? s.volume : DEFAULT_SETTINGS.volume
  const theme = THEME_PREFS.find((t) => t === s.theme) ?? DEFAULT_SETTINGS.theme
  const soundPreset = SOUND_PRESETS.find((p) => p === s.soundPreset) ?? DEFAULT_SETTINGS.soundPreset
  return {
    theme,
    sound: bool('sound'),
    soundPreset,
    volume,
    autoEliminate: bool('autoEliminate'),
    haptics: bool('haptics'),
    experimentalHaptics: bool('experimentalHaptics'),
    regionSpacing: bool('regionSpacing'),
    seenIntro: bool('seenIntro'),
  }
}

function parseCompleted(raw: unknown): CompletedLevel[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (c): c is CompletedLevel => isObj(c) && isPos(c.level) && isNat(c.timeMs) && isNat(c.mistakes) && isNat(c.hints),
  )
}

function parseBoard(raw: Record<string, unknown>): BoardSave | null {
  const { seed, size, generatorVersion, marks, history, mistakes, hintsUsed, elapsedMs } = raw
  if (!isNat(seed) || !isPos(size) || !isPos(generatorVersion)) return null
  if (typeof marks !== 'string' || !/^[0-3]*$/.test(marks) || marks.length !== (size as number) ** 2) return null
  if (!isNat(mistakes) || !isNat(hintsUsed) || !isNat(elapsedMs)) return null
  const hist = Array.isArray(history) ? history.filter((h) => Array.isArray(h) && h.every(isNat)) : []
  return { seed, size, generatorVersion, marks, history: hist as number[][], mistakes, hintsUsed, elapsedMs }
}

function parseActive(raw: unknown): ActiveSave | null {
  if (!isObj(raw) || !isPos(raw.level) || !DIFFICULTIES.includes(raw.difficulty as Difficulty)) return null
  const board = parseBoard(raw)
  return board && { ...board, level: raw.level, difficulty: raw.difficulty as Difficulty }
}

const isDate = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)

function parseDaily(raw: unknown): SaveData['daily'] {
  const d = isObj(raw) ? raw : {}
  const completed = Array.isArray(d.completed)
    ? d.completed.filter((c): c is DailyRecord => isObj(c) && isDate(c.date) && isNat(c.timeMs) && isNat(c.mistakes) && isNat(c.hints))
    : []
  const a = d.active
  const board = isObj(a) && isDate(a.date) && DIFFICULTIES.includes(a.difficulty as Difficulty) ? parseBoard(a) : null
  const active = board && isObj(a) ? { ...board, date: a.date as string, difficulty: a.difficulty as Difficulty } : null
  return { completed, active }
}

function parseEndless(raw: unknown): SaveData['endless'] {
  const e = isObj(raw) ? raw : {}
  const active: EndlessActive[] = []
  for (const a of Array.isArray(e.active) ? e.active : []) {
    if (!isObj(a) || !isEndlessTier(a.tier) || active.some((x) => x.tier === a.tier)) continue
    const board = parseBoard(a)
    if (board) active.push({ ...board, tier: a.tier })
  }
  const seen = Array.isArray(e.seen) ? [...new Set(e.seen.filter(isEndlessTier))] : []
  // A tier that was seen was unlocked, so it stays open too.
  const unlocked = [...new Set([...(Array.isArray(e.unlocked) ? e.unlocked.filter(isEndlessTier) : []), ...seen])]
  const stats: SaveData['endless']['stats'] = {}
  for (const [tier, s] of Object.entries(isObj(e.stats) ? e.stats : {})) {
    if (!isEndlessTier(tier) || !isObj(s) || !isPos(s.solved)) continue
    stats[tier] = { solved: s.solved, bestMs: isPos(s.bestMs) ? s.bestMs : null }
  }
  return { active, unlocked, seen, stats }
}

/** Tips are kept by pattern; a save that kept them by technique gives the patterns those cards covered. */
function parseTips(raw: unknown): Tips | null {
  if (!isObj(raw)) return null
  const known = <T extends string>(list: unknown, valid: readonly T[]): T[] =>
    Array.isArray(list) ? [...new Set(list.filter((x): x is T => valid.includes(x as T)))] : []
  const patterns = Array.isArray(raw.patterns) ? known(raw.patterns, TIP_PATTERNS) : patternsFromTechniques(known(raw.techniques, TECHNIQUES))
  return { patterns, autoCross: raw.autoCross === true, install: raw.install === true, transfer: raw.transfer === true }
}

export function parseSave(json: string | null): SaveData {
  let raw: unknown = null
  if (json) {
    try {
      raw = JSON.parse(json)
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e
      console.warn('Ignoring unreadable save data.')
    }
  }
  const data = isObj(raw) && raw.v === SAVE_VERSION ? raw : {}
  return {
    v: SAVE_VERSION,
    settings: parseSettings(data.settings),
    level: isPos(data.level) ? data.level : 1,
    completed: parseCompleted(data.completed),
    active: parseActive(data.active),
    daily: parseDaily(data.daily),
    endless: parseEndless(data.endless),
    tips: parseTips(data.tips),
  }
}

/**
 * localStorage can throw (private mode, quota, disabled storage). The game must
 * still run. Out of test mode (`inTest` false), a save set aside when it was
 * switched on is put back first.
 */
export function loadSave(inTest: boolean): SaveData {
  let json: string | null = null
  try {
    if (sessionStorage.getItem(RESET_KEY)) {
      sessionStorage.removeItem(RESET_KEY)
      localStorage.removeItem(STORAGE_KEY)
    }
    const incoming = sessionStorage.getItem(IMPORT_KEY)
    if (incoming) {
      sessionStorage.removeItem(IMPORT_KEY)
      localStorage.setItem(STORAGE_KEY, incoming)
    }
    const beforeTest = localStorage.getItem(PRE_TEST_KEY)
    if (beforeTest !== null && !inTest) {
      localStorage.setItem(STORAGE_KEY, beforeTest)
      localStorage.removeItem(PRE_TEST_KEY)
    }
    json = localStorage.getItem(STORAGE_KEY)
  } catch (e) {
    console.warn('Local storage unavailable; progress will not be kept.', e)
  }
  return parseSave(json)
}

/**
 * Forgets everything (settings, progress, games in progress) on the next
 * load, so reload right after. The save is cleared as the new page starts
 * rather than now: anything still running in this page, such as its save on
 * unload, could otherwise write it straight back.
 */
export function requestReset() {
  try {
    sessionStorage.setItem(RESET_KEY, '1')
  } catch (e) {
    console.warn('Could not reset saved progress.', e)
  }
}

/**
 * Replaces the save with `data` on the next load, so reload right after; the
 * same way as requestReset, so this page's save on unload can't undo it.
 */
export function requestImport(data: SaveData) {
  sessionStorage.setItem(IMPORT_KEY, JSON.stringify(data))
}

/** Test mode is switched on: the stored save is set aside until it's off again (loadSave). */
export function setSaveAsideForTest() {
  try {
    const json = localStorage.getItem(STORAGE_KEY)
    if (json !== null) localStorage.setItem(PRE_TEST_KEY, json)
  } catch (e) {
    console.warn('Could not set the save aside for test mode.', e)
  }
}

/** A save is set aside for test mode, to be put back when it's switched off. */
export function hasSaveAsideForTest(): boolean {
  try {
    return localStorage.getItem(PRE_TEST_KEY) !== null
  } catch {
    return false
  }
}

/** The stored save as it stands, unparsed (null when there is none or storage is unavailable). */
export function storedSaveJson(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/** A save with nothing played in it yet: a new player's, or a freshly installed app's. */
export const isFreshSave = (data: SaveData) =>
  data.level === 1 && !data.completed.length && !data.daily.completed.length && !Object.keys(data.endless.stats).length

export function writeSave(data: SaveData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch (e) {
    console.warn('Could not save progress.', e)
  }
}

export function encodeMarks(marks: readonly Mark[]): string {
  return marks.join('')
}

export function encodeHistory(history: readonly Transaction[]): number[][] {
  return history.map((tx) => [
    TX_KINDS.indexOf(tx.kind),
    tx.cell + 1, // -1 (no cell) stored as 0 to stay non-negative
    ...tx.changes.flatMap((c) => [c.cell, c.from, c.to]),
  ])
}

/**
 * Rebuilds session state from a save, against the regenerated puzzle.
 * Returns null if the save doesn't belong to this puzzle (size, seed,
 * generator version and, when the save names one, requested difficulty) or
 * contains a crown that isn't part of the solution. A broken undo history is
 * dropped on its own rather than discarding the player's board.
 */
export function restoreSession(active: BoardSave & { difficulty?: Difficulty }, puzzle: Puzzle): Partial<SessionState> | null {
  const { size, solution } = puzzle
  if (active.size !== size || active.seed !== puzzle.seed || active.generatorVersion !== puzzle.generatorVersion) return null
  if (active.difficulty !== undefined && active.difficulty !== puzzle.requestedDifficulty) return null
  const marks = [...active.marks].map(Number) as Mark[]
  // Crowns must be solution cells, misses must not.
  for (let cell = 0; cell < marks.length; cell++) {
    const isAnswer = solution[Math.floor(cell / size)] === cell % size
    if ((marks[cell] === CROWN && !isAnswer) || (marks[cell] === MISS && isAnswer)) return null
  }
  // A finished board is never saved as an active game.
  if (marks.filter((m) => m === CROWN).length === size) return null
  return {
    marks,
    history: decodeHistory(active.history, marks),
    mistakes: active.mistakes,
    hintsUsed: active.hintsUsed,
  }
}

/** Decodes history and checks it replays backwards onto a board without crosses. */
function decodeHistory(raw: number[][], marks: readonly Mark[]): Transaction[] {
  const n = marks.length
  const history: Transaction[] = []
  for (const entry of raw.slice(-HISTORY_LIMIT)) {
    const [kindIdx, cellPlus1, ...flat] = entry
    const kind = TX_KINDS[kindIdx]
    if (!kind || flat.length === 0 || flat.length % 3 !== 0 || cellPlus1 > n) return []
    const changes = []
    for (let i = 0; i < flat.length; i += 3) {
      const [cell, from, to] = flat.slice(i, i + 3)
      // Crowns and misses are settled outside the history; an entry touching one is invalid.
      if (cell >= n || from > CROSS || to > CROSS) return []
      changes.push({ cell, from: from as HistoryMark, to: to as HistoryMark })
    }
    history.push({ kind, cell: cellPlus1 - 1, changes })
  }
  // Undoing every transaction from the current board must be consistent.
  const board = marks.slice()
  for (let t = history.length - 1; t >= 0; t--) {
    const changes = history[t].changes
    for (let i = changes.length - 1; i >= 0; i--) {
      if (board[changes[i].cell] !== changes[i].to) return []
      board[changes[i].cell] = changes[i].from
    }
  }
  // An untrimmed history starts from a board without crosses; a trimmed one may not.
  if (raw.length < HISTORY_LIMIT && board.includes(CROSS)) return []
  return history
}
