import type { Puzzle } from '../engine/types'
import { neighbors4 } from '../engine/rules'
import { createRng } from '../engine/rng'

/**
 * Soft, warm region colours. Twelve, so every region on a 12×12 board is unique.
 * Each dark variant keeps its light colour's OKLCH hue, at about 0.70 lightness
 * (with less of the light set's spread) and somewhat more chroma: bright
 * mid-tones that glow against the dark tray, stay distinct, and keep dark
 * crosses on them at 4.7:1 contrast or more.
 */
export const PALETTE: { name: string; hex: string; dark: string }[] = [
  { name: 'peach', hex: '#f7c59f', dark: '#cb8c5a' },
  { name: 'butter', hex: '#f4e19c', dark: '#bfa646' },
  { name: 'sage', hex: '#c5dca8', dark: '#8ca865' },
  { name: 'mint', hex: '#a9dec9', dark: '#66ac92' },
  { name: 'sky', hex: '#afd5f0', dark: '#71a1c4' },
  { name: 'periwinkle', hex: '#c1c4f2', dark: '#8d91ca' },
  { name: 'lilac', hex: '#ddbdeb', dark: '#ae87c0' },
  { name: 'rose', hex: '#f5b8c8', dark: '#ca7f94' },
  { name: 'coral', hex: '#f4a99a', dark: '#d07260' },
  { name: 'seafoam', hex: '#9ed6d8', dark: '#5aa6aa' },
  { name: 'pistachio', hex: '#dce8a4', dark: '#a2af55' },
  { name: 'sand', hex: '#e9d3b4', dark: '#b79b74' },
]

/** A palette colour as CSS, following the page's colour scheme. */
export const regionColor = (i: number) => `light-dark(${PALETTE[i].hex}, ${PALETTE[i].dark})`

/** sRGB hex → OKLab, for perceptual colour distance. */
function oklab(hex: string): [number, number, number] {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const LIGHT = PALETTE.map((p) => oklab(p.hex))
const DARK = PALETTE.map((p) => oklab(p.dark))
const between = (lab: [number, number, number][], a: number, b: number) => Math.hypot(...lab[a].map((v, i) => v - lab[b][i]))
/** Perceptual distance between two palette colours, in the theme where they're closest. */
export const colorDistance = (a: number, b: number) => Math.min(between(LIGHT, a, b), between(DARK, a, b))

/**
 * Colours closer than this (OKLab) read as the same colour on a board.
 * Provisional, set by eye: butter and pistachio (0.034 light, 0.044 dark)
 * looked alike; sky and periwinkle (0.049, 0.056) are just told apart.
 */
export const TOO_CLOSE = 0.05

/**
 * For each board size, the colour sets with the fewest too-close pairs. Up to
 * 7 colours there are sets with none; from 8 the palette is too crowded, so
 * a board gets as few as it can and the colouring keeps those from touching.
 */
const bestSets = new Map<number, number[][]>()
function colorSets(n: number): number[][] {
  let sets = bestSets.get(n)
  if (sets) return sets
  sets = []
  let fewest = Infinity
  for (let mask = 0; mask < 1 << PALETTE.length; mask++) {
    const set = [...PALETTE.keys()].filter((i) => mask & (1 << i))
    if (set.length !== n) continue
    let close = 0
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (colorDistance(set[a], set[b]) < TOO_CLOSE) close++
    if (close < fewest) {
      fewest = close
      sets = []
    }
    if (close === fewest) sets.push(set)
  }
  bestSets.set(n, sets)
  return sets
}

/**
 * Gives each region a distinct palette colour: a set with as few too-close
 * pairs as the board size allows, placed to maximise the perceptual
 * difference between touching regions. Seeded by the puzzle, so a board
 * always looks the same, while boards differ.
 */
export function assignRegionColors(puzzle: Pick<Puzzle, 'size' | 'regions' | 'seed'>): number[] {
  const { size, regions } = puzzle
  const rng = createRng(puzzle.seed ^ 0x5bd1e995)
  const adj = Array.from({ length: size }, () => new Set<number>())
  regions.forEach((id, cell) => {
    for (const n of neighbors4(cell, size)) if (regions[n] !== id) adj[id].add(regions[n])
  })
  const order = rng.shuffle([...Array(size).keys()]).sort((a, b) => adj[b].size - adj[a].size)
  const colors = new Array<number>(size).fill(-1)
  const sets = colorSets(size)
  const free = new Set(rng.shuffle([...rng.pick(sets)]))
  for (const id of order) {
    let best = -1
    let bestScore = -Infinity
    for (const c of free) {
      const near = [...adj[id]].filter((n) => colors[n] >= 0).map((n) => colorDistance(c, colors[n]))
      const score = near.length ? Math.min(...near) : 1
      if (score > bestScore) {
        bestScore = score
        best = c
      }
    }
    colors[id] = best
    free.delete(best)
  }
  improveBySwaps(colors, adj)
  return colors
}

/**
 * How a colouring does on the touching pairs: how many are too close (fewer
 * is better), then the closest one's distance (larger is better).
 */
function touchingScore(colors: number[], adj: Set<number>[]): [number, number] {
  let close = 0
  let min = Infinity
  adj.forEach((ns, a) => {
    for (const b of ns) {
      if (b < a) continue
      const d = colorDistance(colors[a], colors[b])
      if (d < TOO_CLOSE) close++
      min = Math.min(min, d)
    }
  })
  return [close, min]
}

/**
 * Placing colours one region at a time can leave a too-close pair touching
 * that a swap would part, so swap any two regions' colours while it helps.
 */
function improveBySwaps(colors: number[], adj: Set<number>[]) {
  let score = touchingScore(colors, adj)
  for (let improved = true; improved; ) {
    improved = false
    for (let a = 0; a < colors.length; a++) {
      for (let b = a + 1; b < colors.length; b++) {
        ;[colors[a], colors[b]] = [colors[b], colors[a]]
        const next = touchingScore(colors, adj)
        if (next[0] < score[0] || (next[0] === score[0] && next[1] > score[1])) {
          score = next
          improved = true
        } else [colors[a], colors[b]] = [colors[b], colors[a]]
      }
    }
  }
}
