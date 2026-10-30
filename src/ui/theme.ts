import { onBeforeUnmount, watchEffect } from 'vue'
import type { ThemePref } from '../game/persistence'

/**
 * Applies the theme preference to the page. `data-theme` pins the colour
 * scheme that style.css's light-dark() pairs follow; without it the device's
 * appearance decides. The browser chrome (theme-color) takes the resolved page
 * background, and follows the device when it switches appearance.
 *
 * index.html applies a pinned theme before first paint; this keeps it in sync.
 */
export function useTheme(pref: () => ThemePref) {
  const root = document.documentElement
  const deviceDark = matchMedia('(prefers-color-scheme: dark)')

  function syncChrome() {
    const bg = getComputedStyle(root).backgroundColor
    // index.html has one per device appearance; a pinned theme overrides both.
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = bg
  }

  watchEffect(() => {
    const p = pref()
    if (p === 'system') delete root.dataset.theme
    else root.dataset.theme = p
    syncChrome()
  })
  deviceDark.addEventListener('change', syncChrome)
  onBeforeUnmount(() => deviceDark.removeEventListener('change', syncChrome))
}
