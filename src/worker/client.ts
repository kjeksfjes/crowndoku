import type { LevelResult } from '../game/levels'
import type { GenerateRequest, GenerateResponse } from './generator.worker'

/**
 * Generates levels off the main thread and caches the promise per level, so a
 * prefetched next level is ready the moment it is needed. Falls back to the
 * main thread if workers are unavailable or the worker crashes.
 */

type Pending = { resolve: (r: LevelResult) => void; reject: (e: Error) => void; level: number }

let worker: Worker | null = null
let workerBroken = typeof Worker === 'undefined'
let nextId = 1
const pending = new Map<number, Pending>()
const cache = new Map<number, Promise<LevelResult>>()

async function generateOnMainThread(level: number): Promise<LevelResult> {
  const { generateLevel } = await import('../game/levels')
  return generateLevel(level)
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
      generateOnMainThread(job.level).then(job.resolve, job.reject)
    }
  }
  return worker
}

function request(level: number): Promise<LevelResult> {
  const w = getWorker()
  if (!w) return generateOnMainThread(level)
  return new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject, level })
    w.postMessage({ id, level } satisfies GenerateRequest)
  })
}

export function loadLevel(level: number): Promise<LevelResult> {
  let promise = cache.get(level)
  if (!promise) {
    promise = request(level)
    cache.set(level, promise)
    // A failed generation should be retryable.
    promise.catch(() => cache.delete(level))
  }
  // Keep the cache small: only the current neighbourhood of levels.
  for (const key of cache.keys()) if (key < level - 1 || key > level + 2) cache.delete(key)
  return promise
}

export const prefetchLevel = (level: number) => void loadLevel(level).catch(() => {})
