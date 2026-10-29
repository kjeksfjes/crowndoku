// Ad-hoc survey of what the generator produces per size. Not part of the suite.
import { test } from 'vitest'
import { attemptPuzzle } from '../src/engine/generator'
import { createRng, mixSeed } from '../src/engine/rng'

test('survey', () => {
  for (const size of [5, 6, 7, 8, 9, 10]) {
    const tally: Record<string, number> = {}
    const labels: Record<string, number> = {}
    let rejected = 0
    const t0 = performance.now()
    const N = 200
    for (let i = 0; i < N; i++) {
      const c = attemptPuzzle(size, createRng(mixSeed(i, size, 77)))
      if (!c) { rejected++; continue }
      const k = `${c.rating.hardest[0]}${c.rating.counts.neighborhood}/${c.rating.counts.hallSet}`
      tally[k] = (tally[k] ?? 0) + 1
      labels[c.difficulty] = (labels[c.difficulty] ?? 0) + 1
    }
    const ms = (performance.now() - t0) / N
    console.log(size, `${ms.toFixed(1)}ms/attempt`, 'rejected', rejected, JSON.stringify(labels))
    console.log('   ', Object.entries(tally).sort().map(([k, v]) => `${k}:${v}`).join(' '))
  }
})
