import { describe, expect, it } from 'vitest'
import { parseSave } from './persistence'
import { progressCode, saveFromCode } from './transfer'

describe('progress codes', () => {
  it('carry a save and reject anything else', () => {
    const save = parseSave(JSON.stringify({ v: 1, level: 12, completed: [{ level: 1, timeMs: 61000, mistakes: 1, hints: 0 }], settings: { theme: 'dark' } }))
    const code = progressCode(save)
    expect(code).toMatch(/^CROWNDOKU1:[A-Za-z0-9_-]+$/)
    expect(saveFromCode(`  ${code}\n`)).toEqual(save)
    expect(saveFromCode('hello')).toBeNull()
    expect(saveFromCode('CROWNDOKU1:!!!')).toBeNull()
  })
})
