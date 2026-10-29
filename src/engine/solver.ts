import type { Board } from './types'
import { regionCells } from './rules'

export interface SolveOptions {
  /** Stop after this many solutions. 2 is enough to decide uniqueness. */
  limit?: number
  /** Cells that may not hold a crown. */
  forbidden?: ArrayLike<boolean | number>
}

export interface SolveResult {
  count: number
  /** Solutions found, each as `cols[row]`. At most `limit` entries. */
  solutions: number[][]
}

/**
 * Exact backtracking solver. It knows nothing about any intended solution: it
 * enumerates crown placements row by row and counts every arrangement that
 * satisfies the rules, so it can prove uniqueness (count === 1) on its own.
 *
 * Pruning: column and region bitmasks, the touch rule against the previous row,
 * and a feasibility check that every unused region can still be reached by a
 * free column in a remaining row.
 */
export function solve(board: Board, options: SolveOptions = {}): SolveResult {
  const { size, regions } = board
  const limit = options.limit ?? 2
  const forbidden = options.forbidden
  const allowed = (cell: number) => !forbidden || !forbidden[cell]
  const cellsByRegion = regionCells(board)
  const cols = new Array<number>(size).fill(-1)
  const solutions: number[][] = []
  let count = 0

  const regionsReachable = (row: number, colMask: number, regionMask: number) => {
    for (let id = 0; id < size; id++) {
      if (regionMask & (1 << id)) continue
      let ok = false
      for (const cell of cellsByRegion[id]) {
        const r = (cell / size) | 0
        if (r > row && !(colMask & (1 << cell % size)) && allowed(cell)) {
          ok = true
          break
        }
      }
      if (!ok) return false
    }
    return true
  }

  const dfs = (row: number, colMask: number, regionMask: number) => {
    if (row === size) {
      count++
      solutions.push(cols.slice())
      return
    }
    const prev = row > 0 ? cols[row - 1] : -10
    for (let c = 0; c < size && count < limit; c++) {
      if (colMask & (1 << c)) continue
      if (Math.abs(c - prev) <= 1) continue
      const cell = row * size + c
      if (!allowed(cell)) continue
      const region = regions[cell]
      if (regionMask & (1 << region)) continue
      const nextCols = colMask | (1 << c)
      const nextRegions = regionMask | (1 << region)
      if (!regionsReachable(row, nextCols, nextRegions)) continue
      cols[row] = c
      dfs(row + 1, nextCols, nextRegions)
    }
    cols[row] = -1
  }

  dfs(0, 0, 0)
  return { count, solutions }
}

export const countSolutions = (board: Board, limit = 2) => solve(board, { limit }).count
