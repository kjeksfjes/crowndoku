import { ref, watch } from 'vue'
import { TWO_CROWN_SLIPS } from './rating'

/**
 * Test mode: tools for testers in any build (a level stepper, instant solves,
 * resetting one-time things, a bug report). Turned on from a switch that
 * tapping the Settings title five times reveals. Kept apart from the save, so
 * it survives Reset everything, which testers use often.
 */
const KEY = 'crowndoku:test'

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export const testMode = ref(load())

watch(testMode, (on) => {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch (e) {
    console.warn('Could not save test mode.', e)
  }
})

/** Crowns to earn → mistakes to make before an instant solve (rating.ts). */
export const SLIPS_FOR_CROWNS: Record<1 | 2 | 3, number> = { 3: 0, 2: 1, 1: TWO_CROWN_SLIPS + 1 }

/** The app's version and the commit it was built from (set in vite.config.ts). */
export const appBuild = () => `${__APP_VERSION__} · ${__APP_COMMIT__}`
