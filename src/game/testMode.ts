import { ref, watch } from 'vue'
import { TWO_CROWN_SLIPS } from './rating'
import { hasSaveAsideForTest } from './persistence'

/**
 * Dev tools, in any build: Settings shows the Test mode switch and the dev
 * panel. Opened by visiting with ?dev in the address and closed with ?dev=0;
 * remembered on the device in between, apart from the save, so it survives
 * reloads and Reset everything.
 */
const DEV_KEY = 'crowndoku:dev'

function loadDevTools(): boolean {
  const param = new URLSearchParams(location.search).get('dev')
  try {
    if (param === '0') localStorage.removeItem(DEV_KEY)
    else if (param !== null) localStorage.setItem(DEV_KEY, '1')
    return localStorage.getItem(DEV_KEY) === '1'
  } catch (e) {
    console.warn('Could not remember the dev tools.', e)
    return param !== null && param !== '0'
  }
}

export const devTools = loadDevTools()

/**
 * Test mode, with the dev tools: tools for testers (a level stepper, instant
 * solves, resetting one-time things, a bug report). Kept like the dev tools.
 * The save is set aside while it's on (the store does that as it switches
 * on); switching it off reloads, and the reload puts the save back.
 */
const KEY = 'crowndoku:test'

function load(): boolean {
  try {
    return devTools && localStorage.getItem(KEY) === '1'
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
  if (!on && hasSaveAsideForTest()) location.reload()
})

/** Crowns to earn → mistakes to make before an instant solve (rating.ts). */
export const SLIPS_FOR_CROWNS: Record<1 | 2 | 3, number> = { 3: 0, 2: 1, 1: TWO_CROWN_SLIPS + 1 }

/** The app's version and the commit it was built from (set in vite.config.ts). */
export const appBuild = () => `${__APP_VERSION__} · ${__APP_COMMIT__}`
