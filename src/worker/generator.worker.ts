/// <reference lib="webworker" />
import { runJob, type GenerateJob } from '../game/levels'

export interface GenerateRequest {
  id: number
  job: GenerateJob
}

export type GenerateResponse =
  | { id: number; ok: true; result: ReturnType<typeof runJob> }
  | { id: number; ok: false; message: string }

self.onmessage = (event: MessageEvent<GenerateRequest>) => {
  const { id, job } = event.data
  let response: GenerateResponse
  try {
    response = { id, ok: true, result: runJob(job) }
  } catch (e) {
    response = { id, ok: false, message: e instanceof Error ? e.message : String(e) }
  }
  ;(self as unknown as DedicatedWorkerGlobalScope).postMessage(response)
}
