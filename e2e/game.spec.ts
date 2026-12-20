import { expect, test } from '@playwright/test'
import { AUTO_CROSS_LEVEL } from '../src/game/autoCross'
import { autoCrossIn, cell, crossIn, crownIn, doubleTap, drag, hold, levelPuzzle, openGame, STORAGE_KEY, tap } from './helpers'
import { generatePuzzle } from '../src/engine/generator'
import { endlessPuzzle, unlockLevel } from '../src/game/endless'
import { dailyPuzzle, dateKey } from '../src/game/daily'
import { walkthroughStep } from '../src/game/walkthrough'
import { findHint } from '../src/engine/hints'
import { neighbors8 } from '../src/engine/rules'

const L1 = levelPuzzle(1)
const row = (r: number) => Array.from({ length: L1.n }, (_, c) => r * L1.n + c)

test.describe('gestures', () => {
  test('single tap places a cross, second tap removes it', async ({ page }) => {
    await openGame(page)
    await tap(page, L1.wrongCell)
    await expect(crossIn(page, L1.wrongCell)).toHaveCount(1)
    // Wait out the double-tap window so the next tap is a fresh single tap.
    await page.waitForTimeout(400)
    await tap(page, L1.wrongCell)
    await expect(crossIn(page, L1.wrongCell)).toHaveCount(0)
  })

  test('double tap places a crown without leaving a cross', async ({ page }) => {
    await openGame(page, { autoEliminate: false })
    const target = L1.solutionCells[0]
    await doubleTap(page, target)
    await expect(crownIn(page, target)).toHaveCount(1)
    await expect(crossIn(page, target)).toHaveCount(0)
    await expect(page.getByTestId('crown-count')).toContainText(`1/${L1.n}`)
  })

  test('a placed crown stays: double tap and undo leave it', async ({ page }) => {
    await openGame(page)
    const target = L1.solutionCells[0]
    await doubleTap(page, target)
    await expect(crownIn(page, target)).toHaveCount(1)
    await page.waitForTimeout(400)
    await doubleTap(page, target)
    await expect(crownIn(page, target)).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  test('a wrong crown flashes red, then stays as a permanent miss', async ({ page }) => {
    await openGame(page)
    const target = cell(page, L1.wrongCell)
    await doubleTap(page, L1.wrongCell)
    await expect(crownIn(page, L1.wrongCell)).toHaveCount(0)
    await expect(target.locator('svg.cross.is-error')).toHaveCount(1)
    await expect(target.locator('svg.cross.is-error')).toHaveCount(0, { timeout: 2000 })
    await expect(target.locator('svg.cross.is-miss')).toHaveCount(1)
    await expect(page.getByTestId('crown-count')).toContainText(`0/${L1.n}`)
    // Neither a tap nor undo removes it.
    await page.waitForTimeout(400)
    await tap(page, L1.wrongCell)
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(target.locator('svg.cross.is-miss')).toHaveCount(1)
  })

  test('dragging crosses every visited cell, places no crowns, and undoes as one step', async ({ page }) => {
    await openGame(page)
    const cells = row(1)
    await drag(page, cells)
    for (const c of cells) await expect(crossIn(page, c)).toHaveCount(1)
    await expect(page.locator('.crown-icon', { has: page.locator('xpath=ancestor::*[@data-cell]') })).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).click()
    for (const c of cells) await expect(crossIn(page, c)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  test('dragging back along a row undoes its crosses, the start one too if the drag ends there', async ({ page }) => {
    await openGame(page)
    const [a, b, c] = row(2)
    await drag(page, [a, b, c, b])
    for (const x of [a, b]) await expect(crossIn(page, x)).toHaveCount(1)
    await expect(crossIn(page, c)).toHaveCount(0)
    const [d, e, f] = row(3)
    await drag(page, [d, e, f, e, d])
    for (const x of [d, e, f]) await expect(crossIn(page, x)).toHaveCount(0)
  })
})

test.describe('rules and progress', () => {
  test('auto-elimination crosses ruled-out cells, over manual crosses too', async ({ page }) => {
    const L = levelPuzzle(AUTO_CROSS_LEVEL + 1)
    await openGame(page, { autoEliminate: true, level: AUTO_CROSS_LEVEL + 1 })
    const target = L.solutionCells[0]
    const sameRow = Array.from({ length: L.n }, (_, c) => c).filter((c) => c !== target)
    await tap(page, sameRow[0])
    await expect(crossIn(page, sameRow[0])).toHaveCount(1)
    await page.waitForTimeout(400)
    await doubleTap(page, target)
    await expect(crownIn(page, target)).toHaveCount(1)
    for (const c of sameRow) await expect(autoCrossIn(page, c)).toHaveCount(1)
  })

  test('completion triggers only once every crown is placed', async ({ page }) => {
    await openGame(page)
    const last = L1.solutionCells.length - 1
    for (const [i, c] of L1.solutionCells.entries()) {
      await doubleTap(page, c)
      await expect(crownIn(page, c)).toHaveCount(1)
      if (i < last) await expect(page.getByRole('dialog', { name: /complete/ })).toHaveCount(0)
      await page.waitForTimeout(350)
    }
    await expect(page.getByRole('heading', { name: 'Level 1 complete' })).toBeVisible()
    await page.getByTestId('next-level').click()
    await expect(page.getByTestId('level')).toHaveText('2')
    await expect(page.locator('.cell')).toHaveCount(levelPuzzle(2).n ** 2)
  })

  test('board state and undo history survive a reload', async ({ page }) => {
    await openGame(page, { autoEliminate: false })
    const crown = L1.solutionCells[2]
    await doubleTap(page, crown)
    await page.waitForTimeout(400)
    await tap(page, L1.wrongCell)
    await expect(crossIn(page, L1.wrongCell)).toHaveCount(1)
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(crownIn(page, crown)).toHaveCount(1)
    await expect(crossIn(page, L1.wrongCell)).toHaveCount(1)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(crossIn(page, L1.wrongCell)).toHaveCount(0)
    await expect(crownIn(page, crown)).toHaveCount(1)
  })

  test('progress to the next level survives a reload', async ({ page }) => {
    await openGame(page)
    for (const c of L1.solutionCells) {
      await doubleTap(page, c)
      await page.waitForTimeout(350)
    }
    await expect(page.getByRole('heading', { name: 'Level 1 complete' })).toBeVisible()
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('2')
  })

  test('finishing a row by hand gives it a quiet pulse', async ({ page }) => {
    await openGame(page, { autoEliminate: false })
    const n = L1.n
    const crown = L1.solutionCells[0]
    await doubleTap(page, crown)
    await page.waitForTimeout(1600)
    const row = [...Array(n).keys()].map((c) => Math.floor(crown / n) * n + c).filter((c) => c !== crown)
    await expect(cell(page, row[0]).locator('.sheen')).toHaveCount(0)
    await drag(page, row)
    for (const c of row) await expect(cell(page, c).locator('.sheen')).toHaveCount(1)
  })

  test("crossing out a crown's square by hand sweeps it", async ({ page }) => {
    await openGame(page, { autoEliminate: false })
    const crown = L1.solutionCells[0]
    await doubleTap(page, crown)
    await page.waitForTimeout(1600)
    const square = neighbors8(crown, L1.n)
    for (const c of square.slice(0, -1)) await tap(page, c)
    await expect(crossIn(page, square.at(-2)!)).toHaveCount(1)
    // The last cross lands on the press; the sweep waits for the lift.
    const lift = await hold(page, square.at(-1)!)
    await expect(crossIn(page, square.at(-1)!)).toHaveCount(1)
    await expect(cell(page, crown).locator('.sheen')).toHaveCount(0)
    await lift()
    for (const c of [crown, ...square]) await expect(cell(page, c).locator('.sheen')).toHaveCount(1)
  })

  test('hints explain a step and can be applied', async ({ page }) => {
    await openGame(page)
    await page.getByRole('button', { name: 'Hint' }).click()
    const hint = page.getByTestId('hint')
    await expect(hint).toBeVisible()
    // First only where to look; Show me gives the step itself.
    await expect(hint).toContainText('Look at')
    await hint.getByRole('button', { name: 'Show me' }).click()
    await expect(hint).not.toContainText('Look at')
    // Whether the step crosses out or places a crown, applying it fills cells.
    const empty = page.getByRole('gridcell', { name: /, empty$/ })
    const before = await empty.count()
    const apply = hint.getByRole('button').last()
    await apply.click()
    await expect(hint).toHaveCount(0)
    expect(await empty.count()).toBeLessThan(before)
  })

  test('How to play goes back to Settings', async ({ page }) => {
    await openGame(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'How to play' }).click()
    await expect(page.getByRole('dialog', { name: 'How to play' })).toBeVisible()
    await page.getByRole('button', { name: 'Back to Settings' }).click()
    await expect(page.getByRole('dialog', { name: 'How to play' })).toBeHidden()
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  })

  test('region spacing is off by default and can be switched on', async ({ page }) => {
    await openGame(page)
    await expect(page.locator('.board.spaced')).toHaveCount(0)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('switch', { name: /Region spacing/ }).check()
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.locator('.board.spaced')).toBeVisible()
  })

  test('clearing crosses after confirmation keeps the crowns', async ({ page }) => {
    await openGame(page, { autoEliminate: false })
    const crown = L1.solutionCells[0]
    await doubleTap(page, crown)
    await page.waitForTimeout(400)
    await tap(page, L1.wrongCell)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Clear' }).click()
    await page.getByTestId('confirm-reset').click()
    await expect(crossIn(page, L1.wrongCell)).toHaveCount(0)
    await expect(crownIn(page, crown)).toHaveCount(1)
  })
})

test.describe('walkthrough', () => {
  test('a first-time player is guided through level 1 by doing, and can skip', async ({ page }) => {
    // A new player, but muted: starting audio in headless Chrome can stall the
    // first touch past the double-tap window, which a real finger never hits.
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      localStorage.setItem(key, JSON.stringify({ v: 1, settings: { sound: false } }))
    }, STORAGE_KEY)
    await page.goto('/')
    await page.locator('.cell').first().waitFor()
    const guide = page.getByTestId('guide')
    const doubleWord = test.info().project.use.hasTouch ? 'Double-tap' : 'Double-click'
    await expect(guide).toContainText('Welcome')
    await guide.getByRole('button', { name: "Let's start" }).click()
    await expect(guide).toContainText(doubleWord)
    const first = walkthroughStep(L1.puzzle, [], [])
    await doubleTap(page, first.place!)
    await expect(crownIn(page, first.place!)).toHaveCount(1)
    // Auto-cross is held off: the row waits for the player's drag.
    const row = walkthroughStep(L1.puzzle, [first.place!], [])
    await expect(guide).toContainText('row')
    await drag(page, row.eliminate)
    for (const c of row.eliminate) await expect(crossIn(page, c)).toHaveCount(1)
    await expect(guide).toContainText('column')
    await guide.getByRole('button', { name: 'Skip' }).click()
    await expect(guide).toContainText('How to play')
    await guide.getByRole('button', { name: 'OK' }).click()
    await expect(guide).toHaveCount(0)
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(guide).toHaveCount(0)
    // Regretted: How to play brings it back on a fresh board.
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'How to play' }).click()
    await page.getByRole('button', { name: 'Play the guided first level' }).click()
    await expect(guide).toContainText(doubleWord)
    await expect(crownIn(page, first.place!)).toHaveCount(0)
  })
})

test.describe('tips', () => {
  test('a pattern is introduced once, when the board first needs it, and showing it is free', async ({ page }) => {
    // Level 2 opens with a confinement step; this player hasn't met one yet.
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      const completed = [{ level: 1, timeMs: 60000, mistakes: 0, hints: 0 }]
      localStorage.setItem(key, JSON.stringify({ v: 1, level: 2, completed, settings: { seenIntro: true, sound: false }, tips: { patterns: [], autoCross: true, install: true } }))
    }, STORAGE_KEY)
    await page.goto('/')
    const card = page.getByTestId('guide')
    await expect(card).toContainText('Tip: when all of')
    // Playing on doesn't dismiss it; only its buttons do.
    await tap(page, levelPuzzle(2).wrongCell)
    await expect(card).toContainText('Tip: when all of')
    await card.getByRole('button', { name: 'Show me' }).click()
    await expect(page.getByTestId('hint').getByRole('button', { name: /Cross out/ })).toBeVisible()
    await expect(page.getByTestId('rating')).toHaveAttribute('aria-label', '3 of 3 crowns at stake')
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await page.waitForTimeout(1600)
    await expect(card).toHaveCount(0)
  })

  test('a tip left open comes back; only its buttons count it as given', async ({ page }) => {
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      const completed = [{ level: 1, timeMs: 60000, mistakes: 0, hints: 0 }]
      localStorage.setItem(key, JSON.stringify({ v: 1, level: 2, completed, settings: { seenIntro: true, sound: false }, tips: { patterns: [], autoCross: true, install: true } }))
    }, STORAGE_KEY)
    await page.goto('/')
    const card = page.getByTestId('guide')
    await expect(card).toContainText('Tip:')
    await page.reload()
    await expect(card).toContainText('Tip:')
    await card.getByRole('button', { name: "I'll find it" }).click()
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await page.waitForTimeout(1600)
    await expect(card).toHaveCount(0)
  })

  test('level 2 introduces both confinement directions in turn', async ({ page }) => {
    // Level 2 needs a region confined to a line, then a line confined to a region, right after.
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      const completed = [{ level: 1, timeMs: 60000, mistakes: 0, hints: 0 }]
      localStorage.setItem(key, JSON.stringify({ v: 1, level: 2, completed, settings: { seenIntro: true, sound: false }, tips: { patterns: [], autoCross: true, install: true } }))
    }, STORAGE_KEY)
    await page.goto('/')
    const card = page.getByTestId('guide')
    await expect(card).toContainText("all of a color region's open cells")
    await card.getByRole('button', { name: "I'll find it" }).click()
    const first = findHint(levelPuzzle(2).puzzle, [], [])
    for (const c of first.kind === 'deduction' ? first.eliminate : []) await tap(page, c)
    await expect(card).toContainText("all of a row's open cells")
  })
})

test.describe('auto-cross unlock', () => {
  test('stays locked until its level is solved, then is offered on the next board', async ({ page }) => {
    const L = levelPuzzle(AUTO_CROSS_LEVEL)
    await page.addInitScript(
      ([key, lvl]) => {
        if (sessionStorage.getItem('planted')) return
        sessionStorage.setItem('planted', '1')
        const completed = Array.from({ length: lvl - 1 }, (_, i) => ({ level: i + 1, timeMs: 60000, mistakes: 0, hints: 0 }))
        const patterns = ['regionInLine', 'lineInRegion', 'touchPair', 'touchMany', 'reach', 'hallRegions', 'hallLines', 'forcing']
        const tips = { patterns, autoCross: false, install: true, transfer: true }
        localStorage.setItem(key, JSON.stringify({ v: 1, level: lvl, completed, settings: { seenIntro: true, sound: false }, tips }))
      },
      [STORAGE_KEY, AUTO_CROSS_LEVEL] as const,
    )
    await page.goto('/')
    await page.locator('.cell').first().waitFor()
    const autoCross = page.getByRole('switch', { name: /Auto-cross/ })
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(autoCross).toBeDisabled()
    await expect(page.getByTestId('auto-cross-locked')).toBeVisible()
    await page.getByRole('button', { name: 'Close' }).click()

    await page.waitForTimeout(500)
    for (const c of L.solutionCells) {
      await doubleTap(page, c)
      await page.waitForTimeout(350)
    }
    await expect(page.getByTestId('auto-cross-unlock')).toContainText('New: Auto-cross')
    await page.getByTestId('next-level').click()
    await page.getByTestId('guide').getByRole('button', { name: 'Turn it on' }).click()
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(autoCross).toBeEnabled()
    await expect(autoCross).toBeChecked()
  })
})

test.describe('appearance', () => {
  test('follows the device until a theme is chosen, which then sticks', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await openGame(page)
    const html = page.locator('html')
    const lightBg = 'rgb(247, 241, 232)'
    await expect(html).not.toHaveCSS('background-color', lightBg)
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('radio', { name: 'Auto' })).toBeChecked()
    await page.locator('.segment', { hasText: 'Light' }).click()
    await expect(html).toHaveCSS('background-color', lightBg)
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(html).toHaveCSS('background-color', lightBg)
  })
})

test.describe('keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'keyboard play is a desktop feature')

  test('arrow keys move, Space crosses, Enter places a crown, Ctrl+Z undoes', async ({ page }) => {
    await openGame(page, { autoEliminate: false })
    const target = L1.solutionCells[0] // row 0
    await cell(page, 0).focus()
    for (let i = 0; i < target; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect(crownIn(page, target)).toHaveCount(1)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    await expect(crossIn(page, target + L1.n)).toHaveCount(1)
    await page.keyboard.press('Control+z')
    await expect(crossIn(page, target + L1.n)).toHaveCount(0)
    await expect(page.getByTestId('announcer')).not.toBeEmpty()
  })
})

test.describe('daily puzzle', () => {
  test("today's puzzle plays apart from the levels, resumes after a reload, and stays solved", async ({ page }) => {
    const { puzzle } = generatePuzzle(dailyPuzzle(dateKey(), 1))
    const crowns = puzzle.solution.map((c, r) => r * puzzle.size + c)
    const openDaily = async () => {
      await page.getByRole('button', { name: /^Levels/ }).click()
      await page.getByTestId('daily-card').click()
      await expect(page.locator('.cell')).toHaveCount(puzzle.size ** 2)
    }
    // With the dev tools, for resetting the daily at the end.
    await page.addInitScript(() => localStorage.setItem('crowndoku:dev', '1'))
    await openGame(page)
    await expect(page.getByTestId('levels-dot')).toBeVisible()
    await openDaily()
    await expect(page.getByRole('button', { name: /^Levels\. Daily/ })).toBeVisible()
    await doubleTap(page, crowns[0])
    await expect(crownIn(page, crowns[0])).toHaveCount(1)

    // A reload returns to the level; the daily waits with its crown.
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('1')
    await page.getByRole('button', { name: /^Levels/ }).click()
    await expect(page.getByTestId('daily-card')).toContainText('Continue')
    await page.getByTestId('daily-card').click()
    await expect(crownIn(page, crowns[0])).toHaveCount(1)

    for (const c of crowns.slice(1)) {
      await page.waitForTimeout(350)
      await doubleTap(page, c)
    }
    await expect(page.getByRole('heading', { name: 'Daily puzzle complete' })).toBeVisible()
    await page.getByTestId('next-level').click()
    await expect(page.getByTestId('level')).toHaveText('1')
    await expect(page.getByTestId('levels-dot')).toHaveCount(0)
    await page.getByRole('button', { name: /^Levels/ }).click()
    await expect(page.getByTestId('daily-card')).toHaveClass(/solved/)
    await page.getByRole('button', { name: 'Close' }).click()

    // Dev tools can make it unsolved again.
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('region', { name: 'Developer tools' }).getByRole('button', { name: "Reset today's daily" }).click()
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByTestId('levels-dot')).toBeVisible()
    await page.getByRole('button', { name: /^Levels/ }).click()
    await expect(page.getByTestId('daily-card')).toContainText('Play')
  })
})

test.describe('dev tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('crowndoku:dev', '1'))
  })

  test('reset everything starts over as a new player', async ({ page }) => {
    // A returning player's save, planted once: the reset's reload must find it gone.
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      localStorage.setItem(key, JSON.stringify({ v: 1, level: 5, settings: { seenIntro: true, sound: false } }))
    }, STORAGE_KEY)
    await page.goto('/')
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('5')
    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('region', { name: 'Developer tools' }).getByRole('button', { name: 'Reset everything' }).click()
    await expect(page.getByTestId('guide')).toBeVisible()
    await expect(page.getByTestId('level')).toHaveText('1')
  })

  test('a custom puzzle plays in a sandbox and leaves progress alone', async ({ page }) => {
    await openGame(page)
    await tap(page, L1.wrongCell)
    await page.getByRole('button', { name: 'Settings' }).click()
    const dev = page.getByRole('region', { name: 'Developer tools' })
    await dev.getByLabel('Size').selectOption('7')
    await dev.getByLabel('Difficulty').selectOption('medium')
    await dev.getByRole('button', { name: 'Play custom puzzle' }).click()
    await expect(page.getByTestId('level')).toHaveText('7×7')
    await expect(page.locator('.cell')).toHaveCount(49)
    // The progression game, with its cross, is still what a reload brings back.
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('1')
    await expect(crossIn(page, L1.wrongCell)).toHaveCount(1)
  })
})

test.describe('rating and replay', () => {
  const solveLevel1 = async (page: import('@playwright/test').Page) => {
    // Let a level switch finish animating before playing.
    await expect(page.locator('.board')).toHaveCount(1)
    await page.waitForTimeout(500)
    for (const c of L1.solutionCells) {
      await doubleTap(page, c)
      await page.waitForTimeout(350)
    }
  }

  test('the rating at stake drops with a mistake and is revealed on completion', async ({ page }) => {
    await openGame(page)
    await expect(page.getByTestId('rating')).toHaveAttribute('aria-label', '3 of 3 crowns at stake')
    await doubleTap(page, L1.wrongCell)
    await expect(page.getByTestId('rating')).toHaveAttribute('aria-label', '2 of 3 crowns at stake')
    await page.waitForTimeout(400)
    await solveLevel1(page)
    await expect(page.getByTestId('earned-rating')).toHaveAttribute('aria-label', '2 of 3 crowns')
  })

  test('a tap during the win sequence skips straight to the awarded crowns', async ({ page }) => {
    await openGame(page)
    await solveLevel1(page)
    await tap(page, L1.wrongCell)
    // Played out in full, the last crown lands about 3 s after the win.
    await expect(page.locator('[data-testid="earned-rating"] .landed')).toHaveCount(3, { timeout: 1000 })
    await page.getByTestId('next-level').click()
    await expect(page.getByTestId('level')).toHaveText('2')
  })

  test('a solved level can be replayed for more crowns without moving progression', async ({ page }) => {
    await openGame(page)
    await doubleTap(page, L1.wrongCell)
    await page.waitForTimeout(400)
    await solveLevel1(page)
    await page.getByTestId('next-level').click()
    await expect(page.getByTestId('level')).toHaveText('2')

    await page.getByRole('button', { name: /^Levels/ }).click()
    await page.getByRole('button', { name: /Level 1, Intro, 2 of 3 crowns/ }).click()
    await expect(page.getByTestId('level')).toHaveText('1')
    await expect(page.getByText('Replay', { exact: true })).toBeVisible()
    await solveLevel1(page)
    await expect(page.getByTestId('earned-rating')).toHaveAttribute('aria-label', '3 of 3 crowns')
    await page.getByRole('button', { name: 'Back to level 2' }).click()
    await expect(page.getByTestId('level')).toHaveText('2')

    await page.getByRole('button', { name: /^Levels/ }).click()
    await expect(page.getByRole('button', { name: /Level 1, Intro, 3 of 3 crowns/ })).toBeVisible()
  })
})

test.describe('endless', () => {
  /** A returning player on `level`, with every level before it solved; planted once. */
  const plantProgress = async (page: import('@playwright/test').Page, level: number) => {
    await page.addInitScript(
      ([key, lvl]) => {
        if (sessionStorage.getItem('planted')) return
        sessionStorage.setItem('planted', '1')
        const completed = Array.from({ length: lvl - 1 }, (_, i) => ({ level: i + 1, timeMs: 60000, mistakes: 0, hints: 0 }))
        localStorage.setItem(key, JSON.stringify({ v: 1, level: lvl, completed, settings: { seenIntro: true, sound: false } }))
      },
      [STORAGE_KEY, level] as const,
    )
    await page.goto('/')
    await page.locator('.cell').first().waitFor()
  }

  test('solving the first easy level unlocks Endless', async ({ page }) => {
    const L8 = levelPuzzle(8)
    await plantProgress(page, 8)
    await expect(page.locator('.board')).toHaveCount(1)
    await page.waitForTimeout(500)
    for (const c of L8.solutionCells) {
      await doubleTap(page, c)
      await page.waitForTimeout(350)
    }
    await expect(page.getByTestId('endless-unlock')).toContainText('New: Endless')
    await page.getByTestId('next-level').click()
    await expect(page.getByRole('button', { name: /Endless is unlocked/ })).toBeVisible()
  })

  test('a tier plays apart from the levels and resumes after a reload', async ({ page }) => {
    await plantProgress(page, 9)
    await page.getByRole('button', { name: /^Levels/ }).click()
    await expect(page.getByRole('tab', { name: /Endless/ })).toContainText('New')
    await page.getByRole('tab', { name: /Endless/ }).click()
    await expect(page.locator('[data-tier="easy"]')).toContainText('New')
    await expect(page.locator('[data-tier="medium"]')).toContainText('Solve level 27')
    await page.getByRole('button', { name: 'Play Endless Easy' }).click()
    await expect(page.getByRole('button', { name: /^Levels\. Endless/ })).toBeVisible()
    await page.locator('.cell').first().waitFor()
    await tap(page, 0)
    await expect(crossIn(page, 0)).toHaveCount(1)

    // A reload returns to the level; the tier keeps its board, and nothing is new any more.
    await page.reload()
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('9')
    await expect(page.getByRole('button', { name: /Endless is unlocked/ })).toHaveCount(0)
    await page.getByRole('button', { name: /^Levels/ }).click()
    await page.getByRole('tab', { name: /Endless/ }).click()
    await expect(page.getByRole('tab', { name: /Endless/ })).not.toContainText('New')
    await page.getByRole('button', { name: 'Continue Endless Easy' }).click()
    await expect(crossIn(page, 0)).toHaveCount(1)
  })

  test('a solved endless puzzle counts toward its tier and offers the next', async ({ page }) => {
    await plantProgress(page, 9)
    await page.getByRole('button', { name: /^Levels/ }).click()
    await page.getByRole('tab', { name: /Endless/ }).click()
    await page.getByRole('button', { name: 'Play Endless Easy' }).click()
    await expect(page.getByRole('button', { name: /^Levels\. Endless/ })).toBeVisible()
    await expect(page.locator('.board')).toHaveCount(1)
    // The random seed is in the save; rebuild the same puzzle to solve it.
    const save = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY))!)
    const { puzzle } = generatePuzzle(endlessPuzzle('easy', save.endless.active[0].seed))
    await page.waitForTimeout(500)
    for (const c of puzzle.solution.map((col, r) => r * puzzle.size + col)) {
      await doubleTap(page, c)
      await page.waitForTimeout(350)
    }
    await expect(page.getByRole('heading', { name: 'Easy puzzle complete' })).toBeVisible()
    await expect(page.getByTestId('endless-stats')).toContainText('1 Easy puzzle solved')
    await expect(page.getByTestId('new-best')).toBeVisible()
    await page.getByTestId('next-level').click()
    await expect(page.getByRole('button', { name: /^Levels\. Endless/ })).toBeVisible()
    await page.getByRole('button', { name: /^Levels/ }).click()
    await expect(page.locator('[data-tier="easy"] [data-testid="tier-stats"]')).toContainText(/1 solved · best \d+:\d\d/)
  })
})

test.describe('test mode', () => {
  test('jumps through levels, opening Endless on the way, and solves for a chosen rating', async ({ page }) => {
    await openGame(page)
    // Hidden until the dev tools are opened with ?dev.
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByTestId('test-mode')).toHaveCount(0)
    await page.goto('/?dev')
    await page.locator('.cell').first().waitFor()
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('test-mode').check()
    await expect(page.getByTestId('test-panel')).toBeVisible()
    // This player has been given every tip.
    const overview = page.getByTestId('tip-overview')
    await expect(overview.locator('li')).toHaveCount(9)
    await expect(overview.locator('.tip-state:not(.seen)')).toHaveCount(0)
    await page.getByTestId('reset-tips').click()
    await expect(overview.locator('.tip-state.seen')).toHaveCount(0)
    await page.getByRole('button', { name: 'Close' }).click()
    const bar = page.getByTestId('test-bar')
    await bar.getByRole('button', { name: 'Next level' }).click()
    await expect(page.getByTestId('level')).toHaveText('2')
    await bar.getByTestId('test-level').fill(String(unlockLevel('medium') + 1))
    await bar.getByTestId('test-level').press('Enter')
    await expect(page.getByTestId('level')).toHaveText(String(unlockLevel('medium') + 1))
    await page.getByRole('button', { name: /^Levels/ }).click()
    await page.getByRole('tab', { name: /Endless/ }).click()
    await expect(page.getByRole('button', { name: 'Play Endless Medium' })).toBeVisible()
    await page.getByRole('button', { name: 'Close' }).click()
    // A mistake and a cross, then a restart: an empty board with every crown at stake again.
    const L = levelPuzzle(unlockLevel('medium') + 1)
    const crossed = [...Array(L.n * L.n).keys()].find((c) => c !== L.wrongCell && !L.solutionCells.includes(c))!
    await tap(page, crossed)
    await doubleTap(page, L.wrongCell)
    await expect(page.getByTestId('rating')).toHaveAttribute('aria-label', '2 of 3 crowns at stake')
    await bar.getByRole('button', { name: 'Restart level' }).click()
    await expect(page.getByTestId('rating')).toHaveAttribute('aria-label', '3 of 3 crowns at stake')
    await expect(page.locator('.cell svg.cross, .cell .crown-icon')).toHaveCount(0)
    await bar.getByRole('button', { name: 'Solve for 2 crowns' }).click()
    await expect(page.getByTestId('earned-rating')).toHaveAttribute('aria-label', '2 of 3 crowns')

    // The field follows the board however it changes: Next level, then a replay from the levels sheet.
    const solved = unlockLevel('medium') + 1
    await page.getByTestId('next-level').click()
    await expect(bar.getByTestId('test-level')).toHaveValue(String(solved + 1))
    await page.getByRole('button', { name: /^Levels/ }).click()
    await page.getByRole('button', { name: new RegExp(`^Level ${solved},`) }).click()
    await expect(page.getByTestId('level')).toHaveText(String(solved))
    await expect(bar.getByTestId('test-level')).toHaveValue(String(solved))
  })

  test('a jump plays as a player at that level, and switching off brings the save back', async ({ page }) => {
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      localStorage.setItem('crowndoku:dev', '1')
      const completed = [{ level: 1, timeMs: 60000, mistakes: 1, hints: 0 }]
      localStorage.setItem(key, JSON.stringify({ v: 1, level: 2, completed, settings: { seenIntro: true, sound: false }, tips: { patterns: [], autoCross: true, install: true } }))
    }, STORAGE_KEY)
    await page.goto('/')
    await page.locator('.cell').first().waitFor()
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('test-mode').check()
    await page.getByRole('button', { name: 'Close' }).click()
    const bar = page.getByTestId('test-bar')
    const jump = async (n: number) => {
      await bar.getByTestId('test-level').fill(String(n))
      await bar.getByTestId('test-level').press('Enter')
      await expect(page.getByTestId('level')).toHaveText(String(n))
    }
    const levels = async (check: () => Promise<void>) => {
      await page.getByRole('button', { name: /^Levels/ }).click()
      await check()
      await page.getByRole('button', { name: 'Close' }).click()
    }
    // Past Medium's first level: everything before solved with 3 crowns, Endless Medium open.
    const medium = unlockLevel('medium') + 1
    await jump(medium)
    await levels(async () => {
      await expect(page.getByRole('button', { name: /^Level 1, \w+, 3 of 3 crowns/ })).toBeVisible()
      await expect(page.getByRole('button', { name: new RegExp(`^Level ${medium - 1}, \\w+, 3 of 3 crowns`) })).toBeVisible()
      await page.getByRole('tab', { name: /Endless/ }).click()
      await expect(page.getByRole('button', { name: 'Play Endless Medium' })).toBeVisible()
    })
    // Back again: what came after is gone, and no tier is open yet.
    await jump(3)
    await levels(async () => {
      await expect(page.getByRole('button', { name: /^Level 4, \w+, \d of 3 crowns/ })).toHaveCount(0)
      await expect(page.getByRole('tab', { name: /Endless/ })).toHaveCount(0)
    })
    // Off: the page reloads with the save as it was.
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('test-mode').uncheck()
    await expect(page.getByTestId('level')).toHaveText('2')
    await expect(page.getByTestId('test-bar')).toHaveCount(0)
    await levels(async () => {
      await expect(page.getByRole('button', { name: /^Level 1, \w+, 2 of 3 crowns/ })).toBeVisible()
    })
  })

  test("the tip overview opens a tip's first level at the step that needs it", async ({ page }) => {
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      localStorage.setItem('crowndoku:dev', '1')
      localStorage.setItem('crowndoku:test', '1')
      const tips = { patterns: ['regionInLine', 'lineInRegion'], autoCross: true }
      localStorage.setItem(key, JSON.stringify({ v: 1, level: 3, settings: { seenIntro: true, autoEliminate: true, sound: false }, tips }))
    }, STORAGE_KEY)
    await page.goto('/')
    await page.locator('.cell').first().waitFor()
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('tip-overview').getByText('Two cells left, touching both').click()
    await page.getByTestId('tip-step-touchPair').click()
    await expect(page.getByTestId('level')).toHaveText('27')
    await expect(page.getByTestId('guide')).toContainText('only two open cells left')
  })
})

test.describe('home screen app', () => {
  /** The page's clipboard (the e2e types have no DOM). */
  type Clip = { clipboard: { writeText(text: string): Promise<void>; readText(): Promise<string> } }
  /** A progress code for a player on `level` with the levels before it solved, as the app writes it. */
  const codeFor = (level: number) => {
    const completed = Array.from({ length: level - 1 }, (_, i) => ({ level: i + 1, timeMs: 60000, mistakes: 0, hints: 0 }))
    const json = JSON.stringify({ v: 1, level, completed, settings: { seenIntro: true, sound: false } })
    return 'CROWNDOKU1:' + Buffer.from(json, 'utf8').toString('base64url')
  }
  /** Runs the page as an installed app on an iPhone, with empty storage of its own. */
  const asInstalledIphone = async (page: import('@playwright/test').Page) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true })
      Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' })
    })
  }

  test('progress moves by code: copied in one place, pasted in another', async ({ page, context }) => {
    test.skip(test.info().project.name !== 'desktop-chrome', 'clipboard permissions')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.addInitScript((code) => (navigator as unknown as Clip).clipboard.writeText(code), codeFor(7))
    await openGame(page)
    await expect(page.getByTestId('level')).toHaveText('1')
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('paste-progress').click()
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('7')
    // Copying gives a code for this progress back.
    await page.evaluate(() => (navigator as unknown as Clip).clipboard.writeText(''))
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('copy-progress').click()
    const code = await page.evaluate(() => (navigator as unknown as Clip).clipboard.readText())
    expect(JSON.parse(Buffer.from(code.replace('CROWNDOKU1:', ''), 'base64url').toString('utf8')).level).toBe(7)
  })

  test('iPhone Safari suggests the home screen once, with the progress in the address meanwhile', async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile-chrome', 'a touch screen')
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' })
    })
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('planted')) return
      sessionStorage.setItem('planted', '1')
      const patterns = ['regionInLine', 'lineInRegion', 'touchPair', 'touchMany', 'reach', 'hallRegions', 'hallLines', 'forcing']
      const completed = [{ level: 1, timeMs: 60000, mistakes: 0, hints: 0 }]
      const tips = { patterns, autoCross: true, install: false, transfer: false }
      localStorage.setItem(key, JSON.stringify({ v: 1, level: 2, completed, settings: { seenIntro: true, sound: false }, tips }))
    }, STORAGE_KEY)
    await page.goto('/')
    const card = page.getByTestId('guide')
    await expect(card).toContainText('Add to Home Screen')
    expect(new URL(page.url()).searchParams.get('progress')).toMatch(/^CROWNDOKU1:/)
    await card.getByRole('button', { name: 'Not now' }).click()
    await expect(card).toHaveCount(0)
    expect(new URL(page.url()).search).toBe('')
  })

  test('without a Clipboard API (an http page), copying still works and a code can be pasted into a field', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    await openGame(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('copy-progress').click()
    await expect(page.getByText(/Copied|Select the code below/)).toBeVisible()
    await page.getByTestId('paste-progress').click()
    await page.getByTestId('paste-field').fill(codeFor(5))
    await page.getByRole('button', { name: 'Use code' }).click()
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('5')
  })

  test('an installed app opened from a link carrying progress takes it in', async ({ page }) => {
    await asInstalledIphone(page)
    await page.goto(`/?progress=${codeFor(9)}`)
    await page.locator('.cell').first().waitFor()
    await expect(page.getByTestId('level')).toHaveText('9')
    expect(new URL(page.url()).search).toBe('')
  })

  test('a fresh installed app offers to bring progress over before the walkthrough', async ({ page }) => {
    await asInstalledIphone(page)
    await page.goto('/')
    const card = page.getByTestId('guide')
    await expect(card).toContainText('Played Crowndoku in Safari before?')
    await card.getByRole('button', { name: 'New game' }).click()
    await expect(card).toContainText('Welcome')
  })
})

test.describe('full screen', () => {
  test.beforeEach(() => test.skip(test.info().project.name !== 'mobile-chrome', 'offered on touch screens'))

  test('Android asks the browser for full screen', async ({ page }) => {
    await openGame(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('full-screen').click()
    // The e2e types have no DOM.
    await expect.poll(() => page.evaluate(() => (globalThis as unknown as { document: { fullscreenElement: unknown } }).document.fullscreenElement !== null)).toBe(true)
  })

  /** An iPhone browser: Safari's engine, without the Fullscreen API for pages. */
  const asIphone = (page: import('@playwright/test').Page) =>
    page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' })
      Object.defineProperty((globalThis as unknown as { document: object }).document, 'fullscreenEnabled', { value: false })
    })

  test('iPhone Safari asks for a swipe up, and a tap cancels', async ({ page }) => {
    await asIphone(page)
    await openGame(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('full-screen').click()
    const overlay = page.getByTestId('full-screen-swipe')
    await expect(overlay).toContainText('Swipe up for full screen')
    await expect(page.locator('html')).toHaveClass(/swipe-full-screen/)
    await overlay.click()
    await expect(overlay).toHaveCount(0)
    await expect(page.locator('html')).not.toHaveClass(/swipe-full-screen/)
  })

  test('the swipe overlay goes when the page grows, as in browsers that resize it, or after any swipe', async ({ page }) => {
    await asIphone(page)
    await openGame(page)
    const overlay = page.getByTestId('full-screen-swipe')
    const html = page.locator('html')
    const size = page.viewportSize()!
    // Bars tucked away by resizing the whole page (Vivaldi): tucked, and back to normal when they return.
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('full-screen').click()
    await expect(overlay).toBeVisible()
    const boardBefore = await page.locator('.board').boundingBox()
    const undoBefore = (await page.getByRole('button', { name: 'Undo' }).boundingBox())!
    await page.setViewportSize({ width: size.width, height: size.height + 80 })
    await expect(overlay).toHaveCount(0)
    await expect(html).toHaveClass(/bars-tucked/)
    // The board stays where it was as the bars tuck away; the controls move down into the freed space.
    expect(await page.locator('.board').boundingBox()).toEqual(boardBefore)
    expect((await page.getByRole('button', { name: 'Undo' }).boundingBox())!.y).toBeGreaterThan(undoBefore.y + 40)
    await page.setViewportSize(size)
    await expect(html).not.toHaveClass(/swipe-full-screen/)
    // A browser that says nothing about its bars: the overlay goes once a swipe has scrolled and settled.
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByTestId('full-screen').click()
    await expect(overlay).toBeVisible()
    await page.evaluate(() => {
      const w = globalThis as unknown as { scrollTo(x: number, y: number): void; dispatchEvent(e: unknown): void; Event: new (type: string) => unknown }
      w.scrollTo(0, 120)
      w.dispatchEvent(new w.Event('touchend'))
    })
    await expect(overlay).toHaveCount(0)
    await expect(html).toHaveClass(/swipe-full-screen/)
    await expect(html).not.toHaveClass(/bars-tucked/)
    await page.evaluate(() => (globalThis as unknown as { scrollTo(x: number, y: number): void }).scrollTo(0, 0))
    await expect(html).not.toHaveClass(/swipe-full-screen/)
  })
})
