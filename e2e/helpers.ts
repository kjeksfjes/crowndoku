import { test, type Locator, type Page } from '@playwright/test'
import { generateLevel } from '../src/game/levels'

export const STORAGE_KEY = 'crowndoku:save'

/** The same deterministic puzzle the app generates for a level. */
export function levelPuzzle(level: number) {
  const { puzzle } = generateLevel(level)
  const n = puzzle.size
  const solutionCells = puzzle.solution.map((c, r) => r * n + c)
  const wrongCell = [...Array(n * n).keys()].find((c) => !solutionCells.includes(c))!
  return { puzzle, n, solutionCells, wrongCell }
}

/**
 * Fresh game with the intro already dismissed, on `level` (default 1; auto-cross
 * only works past AUTO_CROSS_LEVEL). Keeps existing saves on reload.
 */
export async function openGame(page: Page, opts: { autoEliminate?: boolean; level?: number } = {}) {
  await page.addInitScript(
    ([key, auto, level]) => {
      if (!localStorage.getItem(key)) {
        // Tips already given, so no tip card covers the controls mid-test.
        const patterns = ['regionInLine', 'lineInRegion', 'touchPair', 'touchMany', 'reach', 'hallRegions', 'hallLines', 'forcing']
        const tips = { patterns, autoCross: true, install: true }
        localStorage.setItem(key, JSON.stringify({ v: 1, level, settings: { seenIntro: true, autoEliminate: auto, sound: false }, tips }))
      }
    },
    [STORAGE_KEY, opts.autoEliminate ?? false, opts.level ?? 1] as const,
  )
  await page.goto('/')
  await page.locator('.cell').first().waitFor()
}

export const cell = (page: Page, index: number): Locator => page.locator(`[data-cell="${index}"]`)

const isTouch = (_page: Page) => test.info().project.use.hasTouch === true

export async function tap(page: Page, index: number) {
  const target = cell(page, index)
  if (isTouch(page)) await target.tap()
  else await target.click()
}

/** Two quick presses on the same cell, through real input events. */
export async function doubleTap(page: Page, index: number) {
  const target = cell(page, index)
  if (isTouch(page)) {
    // Raw touch events: locator.tap() re-runs actionability checks per tap,
    // which under load can stretch the gap past the double-tap window.
    const box = (await target.boundingBox())!
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }
    const cdp = await page.context().newCDPSession(page)
    for (let i = 0; i < 2; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await cdp.detach()
  } else {
    await target.dblclick()
  }
}

/** Presses a cell and keeps it held; the returned function lifts. Touch uses real CDP touch events. */
export async function hold(page: Page, index: number): Promise<() => Promise<void>> {
  const box = (await cell(page, index).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  if (isTouch(page)) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
    return async () => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await cdp.detach()
    }
  }
  await page.mouse.move(x, y)
  await page.mouse.down()
  return () => page.mouse.up()
}

/** Drags across cells by their centres. Touch uses real CDP touch events. */
export async function drag(page: Page, cells: number[]) {
  const points = []
  for (const c of cells) {
    const box = (await cell(page, c).boundingBox())!
    points.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
  }
  if (isTouch(page)) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] })
    await send('touchStart', points[0])
    for (let k = 1; k < points.length; k++) {
      // Intermediate steps, like a real finger.
      const [a, b] = [points[k - 1], points[k]]
      for (let i = 1; i <= 4; i++) await send('touchMove', { x: a.x + ((b.x - a.x) * i) / 4, y: a.y + ((b.y - a.y) * i) / 4 })
    }
    await send('touchEnd')
    await cdp.detach()
  } else {
    await page.mouse.move(points[0].x, points[0].y)
    await page.mouse.down()
    for (const p of points.slice(1)) await page.mouse.move(p.x, p.y, { steps: 4 })
    await page.mouse.up()
  }
}

export const crossIn = (page: Page, index: number) => cell(page, index).locator('svg.cross:not(.is-auto)')
export const autoCrossIn = (page: Page, index: number) => cell(page, index).locator('svg.cross.is-auto')
/** A placed crown, not a hint's faint preview of one. */
export const crownIn = (page: Page, index: number) => cell(page, index).locator(':scope > .crown-icon')
