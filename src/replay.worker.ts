import { runRe100, type Re100Options } from './benchmarks/re100.ts'
import { analyzeRe100 } from './analysis/re100.ts'
import type { Reply } from './web/replay.ts'

function send(message: Reply) { self.postMessage(message) }

self.onmessage = (event: MessageEvent<Re100Options>) => {
  try {
    const startedAt = new Date().toISOString()
    const clock = performance.now()
    const run = runRe100(event.data, (step, seconds, peak) => {
      send({type: 'progress', value: {step, seconds, peak}})
    })
    // Stop at the snapshot, matching the CLI. Exclude analysis and message transfer.
    const elapsedSeconds = (performance.now() - clock) / 1000
    const evidence = analyzeRe100(run)
    send({type: 'complete', value: {run, evidence, startedAt, elapsedSeconds}})
  } catch {
    send({type: 'failed'})
  }
}
