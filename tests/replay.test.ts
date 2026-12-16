import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { analyzeRe100 } from '../src/analysis/re100.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'
import { diagnostics } from '../src/web/assessment.ts'
import { ReplaySession, rawReplay, replaySettings, type Reply } from '../src/web/replay.ts'
import { replaySource } from '../src/web/live.ts'
import { machData, webData } from '../scripts/web-data.ts'
import { comparison } from '../src/web/mach.ts'

const run: Re100Run = JSON.parse(readFileSync(new URL('../records/re100-d20-zero.json', import.meta.url), 'utf8')).run
const evidence = analyzeRe100(run)
const replay = {run, evidence, startedAt: '2026-12-16T04:00:00.000Z', elapsedSeconds: 72.789}

function stub() {
  return {
    onmessage: undefined as ((e: {data: Reply}) => void) | undefined,
    onerror: undefined as (() => void) | undefined,
    posted: [] as unknown[],
    stopped: false,
    postMessage(data: unknown) { this.posted.push(data) },
    terminate() { this.stopped = true },
  }
}

test('live | send only scalar parameters, drop stale messages after cancellation and allow restart', () => {
  const s = new ReplaySession()
  const first = stub(), second = stub()
  const calls: string[] = []
  const update = (message: Reply) => calls.push(message.type)
  s.start(run, update, () => first as unknown as Worker)
  s.start(run, update, () => second as unknown as Worker)
  assert.deepEqual(first.posted, [{ diameter: 20, meanSpeed: 0.05, sampleEvery: 4, steps: 96000, outletUy: 'zero' }])
  assert.equal(second.posted.length, 0)
  first.onmessage!({data: {type: 'progress', value: {step: 4000, seconds: 1, peak: .01}}})
  s.cancel()
  assert.ok(first.stopped && !s.running)
  s.start(run, update, () => second as unknown as Worker)
  first.onmessage!({data: {type: 'complete', value: replay}})
  first.onerror!()
  assert.equal(s.running, true)
  assert.deepEqual(calls, ['progress'])
  second.onmessage!({data: {type: 'complete', value: replay}})
  assert.deepEqual(calls, ['progress', 'complete'])
  assert.ok(second.stopped && !s.running)
})

test('live | worker startup and runtime errors release the session', () => {
  const s = new ReplaySession()
  const calls: Reply[] = []
  s.start(run, message => calls.push(message), () => { throw new Error('missing module') })
  assert.equal(s.running, false)
  const worker = stub()
  s.start(run, message => calls.push(message), () => worker as unknown as Worker)
  worker.onerror!()
  assert.ok(!s.running && worker.stopped)
  assert.deepEqual(calls, [{type: 'failed'}, {type: 'failed'}])
})

test('live | downloaded JSON is analyzable, provenance and duration come from the worker', () => {
  const raw = JSON.parse(rawReplay(replay))
  assert.equal(raw.schema, 'vortexforge-re100-v1')
  assert.equal(raw.provenance.runtime, 'browser-worker')
  assert.equal(raw.provenance.elapsedSeconds, replay.elapsedSeconds)
  assert.deepEqual(raw.provenance.settings, replaySettings(run))
  assert.deepEqual(analyzeRe100(raw.run), evidence)
  const view = replaySource(replay, {run, evidence})
  assert.match(view, /72\.79 s/)
  assert.doesNotMatch(view, /108\.51|8f8b904/)
})

test('Mach | only the archive carries control deltas, all three measured cases are traceable', () => {
  const archive = webData(), rows = machData()
  const controls = diagnostics(evidence.long, archive, rows)
  const live = diagnostics(evidence.long)
  const dialog = comparison(rows, archive.main.sha256)
  assert.match(controls, /−0\.05664.*−0\.03082/)
  assert.match(controls, /\+0\.21156.*\+0\.15432/)
  assert.doesNotMatch(live, /<table|0\.21156|0\.03082/)
  assert.match(live, /本次仅复算主算例/)
  for (const r of rows) {
    assert.ok(dialog.includes(r.sha256))
    assert.ok(dialog.includes((r.densityChange * 100).toFixed(5)))
    for (const v of [r.st, r.cdMax, r.clMax]) assert.ok(dialog.includes(v.toFixed(5)))
  }
})
