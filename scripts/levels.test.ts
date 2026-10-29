// Generates a long run of progression levels and reports fallbacks and timing.
import { test } from 'vitest'
import { generateLevel } from '../src/game/levels'
import { levelConfig } from '../src/engine/progression'

test('levels', () => {
  const from = Number(process.env.FROM ?? 1)
  const to = Number(process.env.TO ?? 200)
  let fallbacks = 0
  let worst = 0
  const slow: string[] = []
  for (let level = from; level <= to; level++) {
    const t0 = performance.now()
    const r = generateLevel(level)
    const ms = performance.now() - t0
    worst = Math.max(worst, ms)
    const cfg = levelConfig(level)
    if (r.fallback) { fallbacks++; console.log(`fallback L${level} ${cfg.size} ${cfg.difficulty} -> ${r.puzzle.difficulty}`) }
    if (ms > 300) slow.push(`L${level}:${cfg.size}${cfg.difficulty[0]}:${ms.toFixed(0)}ms`)
  }
  console.log({ fallbacks, worstMs: worst.toFixed(0), slow: slow.join(' ') })
})
