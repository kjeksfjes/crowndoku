import type { Pattern } from '../engine/hints'
import type { Technique } from '../engine/types'

/**
 * One-time tips, one per solving pattern: shown the first time that pattern
 * is the next step on the player's board. Singles need no tip.
 */
export const PATTERN_TIPS: Partial<Record<Pattern, string>> = {
  regionInLine:
    "Tip: when all of a color region's open cells are in one row, that row's crown belongs to the region, so the rest of the row is out. The same goes for columns.",
  lineInRegion:
    "Tip: when all of a row's open cells are in one color region, the region's crown is in that row, so the rest of the region is out. The same goes for columns.",
  touchPair: 'Tip: when a row, column or region has only two open cells left, its crown is in one of them. Any cell touching both is out.',
  touchMany:
    'Tip: a cell touching every open cell of a row, column or region is out, even when there are three or more: a crown there would leave no room.',
  reach: 'Tip: if a crown on a cell would rule out every open cell of some row, column or region, by touching or lining up with them, that cell is out.',
  hallRegions:
    'Tip: when two color regions only have open cells in the same two rows, those rows\' crowns belong to them, so everything else in those rows is out. The same goes for columns.',
  hallLines:
    "Tip: when two rows' open cells all sit in the same two color regions, those regions' crowns are in these rows, so the rest of both regions is out. The same goes for columns.",
  forcing: 'Tip: imagine a crown on a cell and follow the rules. If some row, column or region runs out of room, that cell is out.',
}

export const TIP_PATTERNS = Object.keys(PATTERN_TIPS) as Pattern[]

/**
 * The technique each pattern belongs to. A tip shows only on a puzzle whose
 * solution needs that technique: some kinds of step can be spotted on almost
 * any board, even easy ones that never need them.
 */
export const PATTERN_TECHNIQUE: Record<Pattern, Technique> = {
  single: 'single',
  regionInLine: 'confinement',
  lineInRegion: 'confinement',
  touchPair: 'neighborhood',
  touchMany: 'neighborhood',
  reach: 'neighborhood',
  hallRegions: 'hallSet',
  hallLines: 'hallSet',
  forcing: 'forcing',
}

/**
 * Tips given as one card per technique count as the patterns their text
 * covered: the confinement card described both directions, the neighborhood
 * card the general reach rule, and the hall set card regions in lines.
 */
const COVERED: Partial<Record<Technique, Pattern[]>> = {
  confinement: ['regionInLine', 'lineInRegion'],
  neighborhood: ['reach'],
  hallSet: ['hallRegions'],
  forcing: ['forcing'],
}

export const patternsFromTechniques = (techniques: readonly Technique[]): Pattern[] => [...new Set(techniques.flatMap((t) => COVERED[t] ?? []))]
