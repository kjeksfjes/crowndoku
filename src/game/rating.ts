/**
 * Crowns earned for a solve, 1–3. Every mistake and every hint is a slip:
 * 3 crowns for none, 2 for one or two, 1 for more. Always derived from the
 * stored mistake and hint counts, never stored itself.
 */
export type Rating = 1 | 2 | 3

export const MAX_RATING = 3
/** Most slips that still earn two crowns. */
export const TWO_CROWN_SLIPS = 2

export function ratingFor(mistakes: number, hints: number): Rating {
  const slips = mistakes + hints
  if (slips === 0) return 3
  return slips <= TWO_CROWN_SLIPS ? 2 : 1
}
