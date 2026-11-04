import { isFreshSave, parseSave, storedSaveJson, writeSave, type SaveData } from './persistence'

/**
 * Moving progress between the browser and the installed app, which on iPhone
 * keep separate storage. The save travels as a code: on the clipboard (Copy
 * and Paste progress in Settings) or in the page URL while the
 * add-to-home-screen card is open, which an installed app opened from that
 * URL takes in.
 */
const PREFIX = 'CROWNDOKU1:'
/** The URL parameter that carries a progress code. */
export const PROGRESS_PARAM = 'progress'

export function progressCode(data: SaveData): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return PREFIX + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The save in a progress code, or null if the text isn't one. */
export function saveFromCode(text: string): SaveData | null {
  const code = text.trim()
  if (!code.startsWith(PREFIX)) return null
  try {
    const binary = atob(code.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/'))
    const json = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))
    JSON.parse(json)
    return parseSave(json)
  } catch (e) {
    console.warn('Not a readable progress code.', e)
    return null
  }
}

/**
 * Run before the save is loaded. An installed app opened from a URL carrying
 * progress takes it in when nothing has been played in it yet; the parameter
 * is dropped from the address either way.
 */
export function adoptProgressFromUrl(installed: boolean) {
  const url = new URL(location.href)
  const code = url.searchParams.get(PROGRESS_PARAM)
  if (code === null) return
  url.searchParams.delete(PROGRESS_PARAM)
  history.replaceState(history.state, '', url)
  if (!installed || !isFreshSave(parseSave(storedSaveJson()))) return
  const data = saveFromCode(code)
  if (data && !isFreshSave(data)) writeSave(data)
}

/** Puts a progress code in the address, or takes it out (null), without reloading. */
export function setProgressInUrl(code: string | null) {
  const url = new URL(location.href)
  if (code === null) url.searchParams.delete(PROGRESS_PARAM)
  else url.searchParams.set(PROGRESS_PARAM, code)
  history.replaceState(history.state, '', url)
}
