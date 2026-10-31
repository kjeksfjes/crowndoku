import { sound, type SoundName } from '../game/audio'

const CONTROL = 'button, input[type="checkbox"], input[type="radio"], [data-sound]'

/**
 * Quiet sounds for controls outside the board, by delegation: a button taps,
 * a switch or radio clicks on or off. `data-sound` on a control picks another
 * sound, or "none" where its action plays a sound of its own (an undo, a
 * crown) or opens or closes a sheet, which sounds by itself (SheetDialog).
 */
export function installUiSounds() {
  document.addEventListener(
    'click',
    (e) => {
      // Programmatic clicks (the haptics switch trick) stay silent.
      if (!e.isTrusted) return
      const control = (e.target as Element).closest<HTMLElement>(CONTROL)
      const name = control && soundFor(control)
      // A tick later, once the control's new state and the Sound setting itself have applied.
      if (name) setTimeout(() => sound.play(name))
    },
    true,
  )
}

function soundFor(control: HTMLElement): SoundName | null {
  const chosen = control.dataset.sound
  if (chosen) return chosen === 'none' ? null : (chosen as SoundName)
  if (control instanceof HTMLInputElement) return control.type === 'radio' || control.checked ? 'toggleOn' : 'toggleOff'
  return 'tap'
}
