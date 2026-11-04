import { describe, expect, it } from 'vitest'
import { encodeHistory, encodeMarks, parseSave, restoreSession, DEFAULT_SETTINGS, type ActiveSave } from './persistence'
import { GameSession, CROSS, CROWN, MISS } from './session'
import { generatePuzzle } from '../engine/generator'

const { puzzle } = generatePuzzle({ size: 6, seed: 3, difficulty: 'easy' })
const n = puzzle.size
const answer = puzzle.solution.map((c, r) => r * n + c)
const wrong = [...Array(n * n).keys()].find((c) => !answer.includes(c))!
const wrong2 = [...Array(n * n).keys()].find((c) => !answer.includes(c) && c !== wrong)!

function saveOf(s: GameSession): ActiveSave {
  return {
    level: 1,
    difficulty: puzzle.requestedDifficulty,
    seed: puzzle.seed,
    size: n,
    generatorVersion: puzzle.generatorVersion,
    marks: encodeMarks(s.state.marks),
    history: encodeHistory(s.state.history),
    mistakes: s.state.mistakes,
    hintsUsed: s.state.hintsUsed,
    elapsedMs: 1234,
  }
}

describe('persistence', () => {
  it('round-trips a session, including a working undo history', () => {
    const s = new GameSession(puzzle, { autoEliminate: false })
    s.toggleCrown(answer[1])
    s.tap(wrong)
    s.toggleCrown(wrong2)
    const restored = new GameSession(puzzle, { autoEliminate: false, state: restoreSession(saveOf(s), puzzle)! })
    expect(restored.state.marks).toEqual(s.state.marks)
    expect(restored.state.mistakes).toBe(s.state.mistakes)
    while (restored.undo());
    // Undo clears the cross; the crown and the miss stay for good.
    expect(restored.state.marks.filter((m) => m !== 0).sort()).toEqual([CROWN, MISS])
  })

  it('rejects a save with a crown outside the solution', () => {
    const s = new GameSession(puzzle, { autoEliminate: false })
    const save = saveOf(s)
    save.marks = save.marks.slice(0, wrong) + String(CROWN) + save.marks.slice(wrong + 1)
    expect(restoreSession(save, puzzle)).toBeNull()
  })

  it('rejects a save with a miss on a solution cell', () => {
    const s = new GameSession(puzzle, { autoEliminate: false })
    const save = saveOf(s)
    save.marks = save.marks.slice(0, answer[0]) + String(MISS) + save.marks.slice(answer[0] + 1)
    expect(restoreSession(save, puzzle)).toBeNull()
  })

  it('rejects a save made for a different puzzle', () => {
    const s = new GameSession(puzzle, { autoEliminate: false })
    expect(restoreSession({ ...saveOf(s), seed: puzzle.seed + 1 }, puzzle)).toBeNull()
    // Same seed and size, but the level's stage now asks for another difficulty.
    expect(restoreSession({ ...saveOf(s), difficulty: 'medium' }, puzzle)).toBeNull()
  })

  it('keeps the board but drops an inconsistent undo history', () => {
    const s = new GameSession(puzzle, { autoEliminate: false })
    s.tap(wrong)
    const save = saveOf(s)
    save.history = [[0, wrong + 1, wrong, 0, CROSS], [0, wrong + 1, wrong, 0, CROSS]]
    const restored = restoreSession(save, puzzle)!
    expect(restored.marks![wrong]).toBe(CROSS)
    expect(restored.history).toEqual([])
  })

  it('drops a history that would let undo change a crown', () => {
    const s = new GameSession(puzzle, { autoEliminate: false })
    s.toggleCrown(answer[0])
    const save = saveOf(s)
    save.history = [[2, answer[0] + 1, answer[0], 0, CROWN]]
    expect(restoreSession(save, puzzle)!.history).toEqual([])
  })

  it('rejects a finished board saved as an active game', () => {
    const s = new GameSession(puzzle, { autoEliminate: false })
    answer.forEach((c) => s.toggleCrown(c))
    expect(restoreSession(saveOf(s), puzzle)).toBeNull()
  })

  it('falls back to defaults for missing or malformed data', () => {
    expect(parseSave(null).settings).toEqual(DEFAULT_SETTINGS)
    expect(parseSave('{not json').level).toBe(1)
    const data = parseSave(JSON.stringify({ v: 1, level: 7, settings: { volume: 9, sound: false }, active: { marks: 'zz' } }))
    expect(data.level).toBe(7)
    expect(data.settings.sound).toBe(false)
    expect(data.settings.volume).toBe(DEFAULT_SETTINGS.volume)
    expect(data.active).toBeNull()
  })

  it('keeps valid daily results and the day in progress, dropping malformed ones', () => {
    const board = { ...saveOf(new GameSession(puzzle, { autoEliminate: false })), level: undefined }
    const daily = {
      completed: [{ date: '2026-10-30', timeMs: 90000, mistakes: 1, hints: 0 }, { date: 'yesterday', timeMs: 1, mistakes: 0, hints: 0 }],
      active: { ...board, date: '2026-10-31', difficulty: 'easy' },
    }
    const data = parseSave(JSON.stringify({ v: 1, daily }))
    expect(data.daily.completed.map((r) => r.date)).toEqual(['2026-10-30'])
    expect(data.daily.active?.date).toBe('2026-10-31')
    expect(parseSave(JSON.stringify({ v: 1, daily: { active: { ...daily.active, difficulty: 'impossible' } } })).daily.active).toBeNull()
  })

  it('keeps one endless game and valid totals per known tier', () => {
    const board = { ...saveOf(new GameSession(puzzle, { autoEliminate: false })), level: undefined }
    const endless = {
      active: [{ ...board, tier: 'hard' }, { ...board, tier: 'hard', seed: 1 }, { ...board, tier: 'intro' }, { ...board, tier: 'easy', marks: 'x' }],
      unlocked: ['hard', 'nope'],
      seen: ['easy', 'easy', 'intro', 'master'],
      stats: { easy: { solved: 4, bestMs: 61000 }, hard: { solved: 2, bestMs: -1 }, intro: { solved: 1 }, master: { solved: 0 } },
    }
    const data = parseSave(JSON.stringify({ v: 1, endless }))
    expect(data.endless.active.map((a) => [a.tier, a.seed])).toEqual([['hard', board.seed]])
    expect(data.endless.seen).toEqual(['easy', 'master'])
    expect(data.endless.unlocked).toEqual(['hard', 'easy', 'master'])
    expect(data.endless.stats).toEqual({ easy: { solved: 4, bestMs: 61000 }, hard: { solved: 2, bestMs: null } })
  })

  it('tells a save from before tips apart, and keeps only known patterns', () => {
    expect(parseSave(JSON.stringify({ v: 1, level: 40 })).tips).toBeNull()
    const tips = { patterns: ['touchPair', 'magic', 'touchPair'], autoCross: 'yes', install: true }
    expect(parseSave(JSON.stringify({ v: 1, tips })).tips).toEqual({ patterns: ['touchPair'], autoCross: false, install: true, transfer: false })
  })

  it('reads tips kept by technique as the patterns those cards covered', () => {
    const tips = { techniques: ['confinement', 'neighborhood', 'magic'], autoCross: true }
    expect(parseSave(JSON.stringify({ v: 1, tips })).tips).toEqual({ patterns: ['regionInLine', 'lineInRegion', 'reach'], autoCross: true, install: false, transfer: false })
  })
})
