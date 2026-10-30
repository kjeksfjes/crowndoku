/**
 * Haptic feedback.
 *
 * Android and other browsers with the Vibration API get real vibration
 * patterns. iPhone Safari has no Vibration API; there, an experimental
 * fallback borrows the system tap Safari plays when a native switch
 * (<input type="checkbox" switch>) is toggled by a genuine user tap.
 *
 * Since iOS 26.5, switches toggled from script no longer tap, so the board is
 * wrapped in a <label> for a hidden, normally disabled switch. Arming the
 * switch enables it until the current gesture's click arrives: the player's
 * own finger lift toggles it, and iOS plays the tap. Taps that change a cell,
 * crowns and mistakes arm it; taps that do nothing don't. This relies on an
 * undocumented WebKit behaviour and may stop working in a future iOS.
 */

export const hapticsSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'

/**
 * Touch devices without the Vibration API whose inputs know the `switch`
 * attribute – in practice iPhone/iPad Safari.
 */
export const switchHapticsSupported =
  !hapticsSupported &&
  typeof window !== 'undefined' &&
  window.matchMedia('(pointer: coarse)').matches &&
  'switch' in document.createElement('input')

export function vibrate(pattern: number | number[]) {
  if (hapticsSupported) navigator.vibrate(pattern)
}

/** An armed switch disarms itself if no click claims it within this time. */
const ARM_WINDOW_MS = 1200

let switchInput: HTMLInputElement | null = null
let disarmTimer: ReturnType<typeof setTimeout> | undefined

function disarm() {
  clearTimeout(disarmTimer)
  if (switchInput) switchInput.disabled = true
}

/** Registers the hidden switch inside the board's label (null to unregister). */
export function registerHapticSwitch(input: HTMLInputElement | null) {
  switchInput?.removeEventListener('click', onSwitchClick)
  switchInput = input
  if (!input) return
  input.disabled = true
  input.addEventListener('click', onSwitchClick)
}

function onSwitchClick() {
  // This click toggled the switch (and played the tap); the next one must not.
  setTimeout(disarm)
}

/** Lets the click that ends the current tap toggle the switch. */
export function armSwitchTap() {
  if (!switchInput) return
  clearTimeout(disarmTimer)
  switchInput.disabled = false
  disarmTimer = setTimeout(disarm, ARM_WINDOW_MS)
}
