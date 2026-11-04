/** Words for the player's pointer: taps on a touch screen, clicks with a mouse or trackpad. */
export interface InputWords {
  tap: string
  doubleTap: string
}

export const TOUCH_WORDS: InputWords = { tap: 'tap', doubleTap: 'double-tap' }
export const POINTER_WORDS: InputWords = { tap: 'click', doubleTap: 'double-click' }

/**
 * The device's main pointer decides, so a touch laptop with a trackpad gets
 * clicks. Read through globalThis because the walkthrough, which takes these
 * words, is also loaded by the e2e specs, whose types have no DOM.
 */
const host = globalThis as { matchMedia?: (query: string) => { matches: boolean } }
export const inputWords: InputWords = host.matchMedia?.('(pointer: coarse)').matches ? TOUCH_WORDS : POINTER_WORDS

export const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1)
