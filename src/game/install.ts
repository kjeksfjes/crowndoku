import { computed, shallowRef } from 'vue'

/**
 * Installing Crowndoku as a home screen web app, which opens without the
 * browser's bars: the closest thing to full screen on an iPhone.
 */

/** Running as the installed app rather than in a browser tab. */
export const installed =
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** iPhone or iPad (iPadOS reports itself as a Mac with touch), where Share → Add to Home Screen installs. */
export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** Chrome's install prompt (Android, desktop), held until the player asks for it. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
const promptEvent = shallowRef<InstallPromptEvent | null>(null)
addEventListener('beforeinstallprompt', (e) => {
  // Our own card offers it at a calm moment instead of the browser's banner.
  e.preventDefault()
  promptEvent.value = e as InstallPromptEvent
})
addEventListener('appinstalled', () => (promptEvent.value = null))

/** The browser can install with one tap (Android's Chrome); on an iPhone it takes the Share menu. */
export const canPromptInstall = computed(() => promptEvent.value !== null)

/** A phone or tablet browser that can install the game. Desktop browsers aren't asked. */
export const installable = computed(
  () => !installed && matchMedia('(pointer: coarse)').matches && (isIos || promptEvent.value !== null),
)

/** Shows the browser's install prompt; true if the player installed. */
export async function promptInstall(): Promise<boolean> {
  const e = promptEvent.value
  if (!e) return false
  promptEvent.value = null
  await e.prompt()
  return (await e.userChoice).outcome === 'accepted'
}
