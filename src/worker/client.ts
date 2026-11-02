import type { GenerateResult } from '../engine/generator'
import type { CustomPuzzle, GenerateJob } from '../game/levels'
import type { GenerateRequest, GenerateResponse } from './generator.worker'

/**
 * Generates levels off the main thread and caches the promise per level, so a
 * prefetched next level is ready the moment it is needed. Falls back to the
 * main thread if workers are unavailable or the worker crashes.
 */

type Pending = { resolve: (r: GenerateResult) => void; reject: (e: Error) => void; job: GenerateJob }

let worker: Worker | null = null
let workerBroken = typeof Worker === 'undefined'
let nextId = 1
const pending = new Map<number, Pending>()
const cache = new Map<number, Promise<GenerateResult>>()

async function generateOnMainThread(job: GenerateJob): Promise<GenerateResult> {
  const { runJob } = await import('../game/levels')
  return runJob(job)
}

function getWorker(): Worker | null {
  if (workerBroken) return null
  if (worker) return worker
  worker = new Worker(new URL('./generator.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<GenerateResponse>) => {
    const msg = event.data
    const job = pending.get(msg.id)
    if (!job) return
    pending.delete(msg.id)
    if (msg.ok) job.resolve(msg.result)
    else job.reject(new Error(msg.message))
  }
  worker.onerror = (event) => {
    console.warn('Generator worker failed, generating on the main thread instead.', event.message)
    workerBroken = true
    worker?.terminate()
    worker = null
    for (const [id, job] of pending) {
      pending.delete(id)
      generateOnMainThread(job.job).then(job.resolve, job.reject)
    }
  }
  return worker
}

function request(job: GenerateJob): Promise<GenerateResult> {
  const w = getWorker()
  if (!w) return generateOnMainThread(job)
  return new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject, job })
    w.postMessage({ id, job } satisfies GenerateRequest)
  })
}

export function loadLevel(level: number): Promise<GenerateResult> {
  let promise = cache.get(level)
  if (!promise) {
    promise = request({ level })
    cache.set(level, promise)
    // A failed generation should be retryable.
    promise.catch(() => cache.delete(level))
  }
  // Keep the cache small: only the current neighbourhood of levels.
  for (const key of cache.keys()) if (key < level - 1 || key > level + 2) cache.delete(key)
  return promise
}

export const prefetchLevel = (level: number) => void loadLevel(level).catch(() => {})

/** Custom puzzles are one-offs, so only a prefetched one is kept, until it is loaded. */
let prefetched: { key: string; promise: Promise<GenerateResult> } | null = null
const customKey = (c: CustomPuzzle) => `${c.size}-${c.difficulty}-${c.seed}`

export function loadCustom(custom: CustomPuzzle): Promise<GenerateResult> {
  const hit = prefetched?.key === customKey(custom) ? prefetched.promise : null
  if (hit) prefetched = null
  return hit ?? request({ custom })
}

export function prefetchCustom(custom: CustomPuzzle) {
  const promise = request({ custom })
  promise.catch(() => {})
  prefetched = { key: customKey(custom), promise }
}
