/**
 * Copying text, where the Clipboard API may be missing: it only exists on
 * secure pages (https, localhost), so not on a dev server opened from a phone
 * by its network address. Falls back to selecting a hidden text field and the
 * older copy command, which still works there in a tap's handler.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch (e) {
    console.warn('Clipboard API refused; trying the copy command.', e)
  }
  return copyWithCommand(text)
}

function copyWithCommand(text: string): boolean {
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  // Off screen, and large enough type that iOS doesn't zoom in on focus.
  field.style.cssText = 'position:fixed;top:0;left:-9999px;font-size:16px'
  document.body.append(field)
  field.focus()
  field.setSelectionRange(0, text.length)
  try {
    return document.execCommand('copy')
  } catch (e) {
    console.warn('The copy command failed too.', e)
    return false
  } finally {
    field.remove()
  }
}

/** The clipboard's text, or null where it can't be read (no Clipboard API, or refused). */
export async function readText(): Promise<string | null> {
  try {
    return navigator.clipboard ? await navigator.clipboard.readText() : null
  } catch (e) {
    console.warn('Could not read the clipboard.', e)
    return null
  }
}
