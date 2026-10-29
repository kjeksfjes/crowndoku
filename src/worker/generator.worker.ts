/// <reference lib="webworker" />
import { generateLevel } from '../game/levels'

export interface GenerateRequest {
  id: number
  level: number
}

export type GenerateResponse =
  | { id: number; ok: true; result: ReturnType<typeof generateLevel> }
  | { id: number; ok: false; message: string }

self.onmessage = (event: MessageEvent<GenerateRequest>) => {
  const { id, level } = event.data
  let response: GenerateResponse
  try {
    response = { id, ok: true, result: generateLevel(level) }
  } catch (e) {
    response = { id, ok: false, message: e instanceof Error ? e.message : String(e) }
  }
  ;(self as unknown as DedicatedWorkerGlobalScope).postMessage(response)
}
