import type { Evidence } from '../analysis/re100.ts'
import type { Re100Run } from '../benchmarks/re100.ts'

export interface RecordData {
  run: Re100Run
  evidence: Evidence
}

export interface Replay extends RecordData {
  startedAt: string
  elapsedSeconds: number
}

export interface Progress { step: number; seconds: number; peak: number }
export type Reply = { type: 'progress'; value: Progress } | { type: 'complete'; value: Replay } | { type: 'failed' }

// Copy scalar settings only. An existing force series or snapshot never enters the worker.
export function replaySettings({parameters, samples, setup, steps}: Re100Run) {
  if (setup.outletUy !== 'zero' && setup.outletUy !== 'extrapolate') throw new Error('未知出口设置')
  return {
    diameter: parameters.diameter, meanSpeed: parameters.meanSpeed, steps,
    sampleEvery: samples.sampleEvery, outletUy: setup.outletUy,
  } as const
}

export function rawReplay({run, startedAt, elapsedSeconds}: Replay) {
  return JSON.stringify({
    schema: 'vortexforge-re100-v1',
    provenance: { runtime: 'browser-worker', startedAt, elapsedSeconds, clock: 'performance.now', settings: replaySettings(run) },
    run,
  }) + '\n'
}

export class ReplaySession {
  private worker?: Worker

  get running() { return !!this.worker }

  start(run: Re100Run, update: (message: Reply) => void,
    create = () => new Worker(new URL('../replay.worker.ts', import.meta.url), { type: 'module' })) {
    if (this.worker) return
    const receive = (worker: Worker, message: Reply) => {
      if (this.worker !== worker) return
      if (message.type !== 'progress') this.cancel()
      update(message)
    }
    try {
      const worker = create()
      this.worker = worker
      worker.onmessage = (e: MessageEvent<Reply>) => receive(worker, e.data)
      worker.onerror = worker.onmessageerror = () => receive(worker, {type: 'failed'})
      worker.postMessage(replaySettings(run))
    } catch {
      this.cancel()
      update({type: 'failed'})
    }
  }

  cancel() {
    this.worker?.terminate()
    this.worker = undefined
  }
}
