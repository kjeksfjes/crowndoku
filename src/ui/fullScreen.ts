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
 * The same goes for other iPhone browsers, which all run on Safari's engine,
 * though they report the bars differently. The bars count as tucked away when
 * either:
 * - the window (innerHeight) is taller than the page's viewport
 *   (clientHeight), which keeps its bars-out height (Safari), or
 * - the window has grown since the overlay opened (browsers that resize the
 *   whole page, such as Vivaldi).
 * From then the page stops taking swipes, so the bars stay away until the
 * player taps the address bar; when they come back the page returns to
 * normal, unscrolling play.
 *
 * A browser that shows neither still gets rid of the overlay: once a swipe
 * has scrolled the page and settled without the bars counting as tucked, the
 * overlay goes and the page stays scrollable ('free') until it is back at
 * the top.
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

/**
 * The swipe on iPhone: waiting for it (overlay shown), done with the bars
 * tucked away, or done in a browser that didn't say whether they are (free).
 */
type SwipePhase = 'off' | 'waiting' | 'tucked' | 'free'
const swipe = ref<SwipePhase>('off')
export const awaitingSwipe = computed(() => swipe.value === 'waiting')

/** Full screen now: in the API's full screen, or with the browser's bars tucked away. */
export const fullScreenActive = computed(() => apiActive.value || swipe.value === 'tucked')

/** The window's size when the overlay opened, with the bars out. */
let barsOutHeight = 0
let barsOutWidth = 0
/** The window grows by at least this much (px) when bars tuck away; well under any toolbar, well over rounding. */
const GROWTH_PX = 30
/** How long after a swipe ends the bars get to finish tucking away before the overlay goes anyway (ms). */
const SETTLE_MS = 700

const barsTucked = () => innerHeight > root.clientHeight || innerHeight >= barsOutHeight + GROWTH_PX

function setSwipe(phase: SwipePhase) {
  swipe.value = phase
  // The board keeps its bars-out size and place throughout (App.vue), so it doesn't move.
  if (phase === 'off') root.style.removeProperty('--app-h')
  else root.style.setProperty('--app-h', `${barsOutHeight}px`)
  root.classList.toggle('swipe-full-screen', phase !== 'off')
  root.classList.toggle('bars-tucked', phase === 'tucked')
  if (phase === 'off') scrollTo(0, 0)
}

function onViewportChange() {
  // Turned on its side: the bars-out layout no longer fits, so back to normal play.
  if (swipe.value !== 'off' && innerWidth !== barsOutWidth) return setSwipe('off')
  const tucked = barsTucked()
  if ((swipe.value === 'waiting' || swipe.value === 'free') && tucked) setSwipe('tucked')
  else if (swipe.value === 'tucked' && !tucked) setSwipe('off')
}

let settleTimer: ReturnType<typeof setTimeout> | undefined
function onTouchEnd() {
  if (swipe.value !== 'waiting') return
  clearTimeout(settleTimer)
  settleTimer = setTimeout(() => {
    if (swipe.value !== 'waiting' || scrollY <= 0) return
    setSwipe(barsTucked() ? 'tucked' : 'free')
  }, SETTLE_MS)
}

function onScroll() {
  if (swipe.value === 'free' && scrollY <= 0) setSwipe('off')
}

if (way === 'swipe') {
  addEventListener('resize', onViewportChange)
  visualViewport?.addEventListener('resize', onViewportChange)
  addEventListener('touchend', onTouchEnd, { passive: true })
  addEventListener('scroll', onScroll, { passive: true })
}

/** Call from a tap's handler: the Fullscreen API only answers to one. */
export function enterFullScreen() {
  if (way === 'api') root.requestFullscreen().catch((e) => console.warn('Full screen was refused.', e))
  else if (way === 'swipe') {
    barsOutHeight = innerHeight
    barsOutWidth = innerWidth
    setSwipe('waiting')
  }
}

export function exitFullScreen() {
  if (way === 'api' && document.fullscreenElement) document.exitFullscreen().catch((e) => console.warn('Could not leave full screen.', e))
}

/** The player tapped instead of swiping. */
export function cancelSwipe() {
  if (swipe.value === 'waiting') setSwipe('off')
}
