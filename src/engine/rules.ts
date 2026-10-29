import type { Board } from './types'

export const rowOf = (cell: number, size: number) => Math.floor(cell / size)
export const colOf = (cell: number, size: number) => cell % size

/** Orthogonal neighbours of a cell. */
export function neighbors4(cell: number, size: number): number[] {
  const r = rowOf(cell, size)
  const c = colOf(cell, size)
  const out: number[] = []
  if (r > 0) out.push(cell - size)
  if (r < size - 1) out.push(cell + size)
  if (c > 0) out.push(cell - 1)
  if (c < size - 1) out.push(cell + 1)
  return out
}

/** All 8 surrounding cells (the cells a crown "touches"). */
export function neighbors8(cell: number, size: number): number[] {
  const r = rowOf(cell, size)
  const c = colOf(cell, size)
  const out: number[] = []
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const rr = r + dr
      const cc = c + dc
      if (rr >= 0 && rr < size && cc >= 0 && cc < size) out.push(rr * size + cc)
    }
  }
  return out
}

/** Cells per region id. */
export function regionCells(board: Board): number[][] {
  const out: number[][] = Array.from({ length: board.size }, () => [])
  board.regions.forEach((id, cell) => out[id].push(cell))
  return out
}

/** True if `cells` form one orthogonally connected group. */
export function isConnected(cells: readonly number[], size: number): boolean {
  if (cells.length === 0) return false
  const inSet = new Set(cells)
  const seen = new Set([cells[0]])
  const stack = [cells[0]]
  while (stack.length) {
    const cur = stack.pop()!
    for (const n of neighbors4(cur, size)) {
      if (inSet.has(n) && !seen.has(n)) {
        seen.add(n)
        stack.push(n)
      }
    }
  }
  return seen.size === cells.length
}

/**
 * Cells that cannot hold a crown once a crown sits on `cell`:
 * the rest of its row, column and region, plus every touching cell.
 */
export function attackedCells(board: Board, cell: number): number[] {
  const { size, regions } = board
  const r = rowOf(cell, size)
  const c = colOf(cell, size)
  const out = new Set<number>()
  for (let i = 0; i < size; i++) {
    out.add(r * size + i)
    out.add(i * size + c)
  }
  regions.forEach((id, other) => {
    if (id === regions[cell]) out.add(other)
  })
  for (const n of neighbors8(cell, size)) out.add(n)
  out.delete(cell)
  return [...out]
}

/** Structural problems with a board: region count, ids and connectivity. */
export function boardErrors(board: Board): string[] {
  const { size, regions } = board
  const errors: string[] = []
  if (regions.length !== size * size) errors.push(`expected ${size * size} cells, got ${regions.length}`)
  if (regions.some((id) => !Number.isInteger(id) || id < 0 || id >= size)) errors.push('region id out of range')
  if (errors.length) return errors
  regionCells(board).forEach((cells, id) => {
    if (cells.length === 0) errors.push(`region ${id} is empty`)
    else if (!isConnected(cells, size)) errors.push(`region ${id} is not connected`)
  })
  return errors
}

/** Checks a full crown placement (`cols[row]`) against all four rules. */
export function isValidSolution(board: Board, cols: readonly number[]): boolean {
  const { size, regions } = board
  if (cols.length !== size) return false
  const colSeen = new Set<number>()
  const regionSeen = new Set<number>()
  for (let r = 0; r < size; r++) {
    const c = cols[r]
    if (!Number.isInteger(c) || c < 0 || c >= size) return false
    if (colSeen.has(c)) return false
    colSeen.add(c)
    const region = regions[r * size + c]
    if (regionSeen.has(region)) return false
    regionSeen.add(region)
    if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) return false
  }
  return true
}

export const solutionCells = (cols: readonly number[], size: number) => cols.map((c, r) => r * size + c)
