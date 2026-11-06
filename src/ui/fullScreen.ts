import { computed, ref } from 'vue'
import { installed } from '../game/install'

/**
 * Playing full screen in the browser, from the Full screen row in Settings.
 *
 * Where the browser offers the Fullscreen API (Android's Chrome) the game asks
 * for it directly. Safari on iPhone doesn't offer it to pages, but it
 * minimises its bars when the page is swiped up, and a page can't scroll
 * itself to trigger that. So there the button makes the page scrollable
 * (style.css, html.swipe-full-screen) and shows an overlay asking for one
 * swipe up (FullScreenSwipe.vue).
 *
 * Safari's numbers tell when its bars are tucked away: the window
 * (innerHeight) is then taller than the page's viewport (clientHeight), which
 * keeps its bars-out height. From then the page stops taking swipes, so the
 * bars stay away until the player taps the address bar; when they come back
 * the page returns to normal, unscrolling play.
 */

const root = document.documentElement
const isIphone = /iPhone|iPod/.test(navigator.userAgent)
const apiAvailable = typeof root.requestFullscreen === 'function' && document.fullscreenEnabled

/** How this browser goes full screen, or null where the button isn't offered. */
const way: 'api' | 'swipe' | null =
  installed || !matchMedia('(pointer: coarse)').matches ? null : apiAvailable ? 'api' : isIphone ? 'swipe' : null

export const fullScreenOffered = way !== null
export const fullScreenWay = way

const apiActive = ref(false)
if (way === 'api') document.addEventListener('fullscreenchange', () => (apiActive.value = document.fullscreenElement !== null))

/** The swipe on iPhone: waiting for it (overlay shown), or done with the bars tucked away. */
const swipe = ref<'off' | 'waiting' | 'tucked'>('off')
export const awaitingSwipe = computed(() => swipe.value === 'waiting')

/** Full screen now: in the API's full screen, or with Safari's bars tucked away. */
export const fullScreenActive = computed(() => apiActive.value || swipe.value === 'tucked')

function setSwipe(phase: 'off' | 'waiting' | 'tucked') {
  swipe.value = phase
  root.classList.toggle('swipe-full-screen', phase !== 'off')
  root.classList.toggle('bars-tucked', phase === 'tucked')
  if (phase === 'off') scrollTo(0, 0)
}

function onViewportChange() {
  const tucked = innerHeight > root.clientHeight
  if (swipe.value === 'waiting' && tucked) setSwipe('tucked')
  else if (swipe.value === 'tucked' && !tucked) setSwipe('off')
}
if (way === 'swipe') {
  addEventListener('resize', onViewportChange)
  visualViewport?.addEventListener('resize', onViewportChange)
}

/** Call from a tap's handler: the Fullscreen API only answers to one. */
export function enterFullScreen() {
  if (way === 'api') root.requestFullscreen().catch((e) => console.warn('Full screen was refused.', e))
  else if (way === 'swipe') setSwipe('waiting')
}

export function exitFullScreen() {
  if (way === 'api' && document.fullscreenElement) document.exitFullscreen().catch((e) => console.warn('Could not leave full screen.', e))
}

/** The player tapped instead of swiping. */
export function cancelSwipe() {
  if (swipe.value === 'waiting') setSwipe('off')
}
