import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { analyzeRe100 } from '../src/analysis/re100.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'
import { SANDBOX } from '../src/sandbox.ts'

function read(name: string) {
  return JSON.parse(readFileSync(new URL('../records/' + name + '.json', import.meta.url), 'utf8'))
}

test('stage 05 | browser recording reproduces both windows and the benchmark at display precision', () => {
  const browser = read('re100-browser-d20-zero')
  const run: Re100Run = browser.run
  const original: Re100Run = read('re100-d20-zero').run
  assert.equal(browser.provenance.runtime, 'browser-worker')
  assert.ok(browser.provenance.elapsedSeconds > 0)
  assert.deepEqual(run.parameters, original.parameters)
  assert.deepEqual(run.setup, original.setup)
  assert.equal(run.steps, original.steps)
  assert.equal(run.samples.sampleEvery, original.samples.sampleEvery)
  const a = analyzeRe100(original), b = analyzeRe100(run)
  for (const w of ['short', 'long'] as const) {
    assert.deepEqual(b[w].range, a[w].range)
    assert.equal(b[w].cycles.length, a[w].cycles.length)
    for (const key of ['st', 'cdMax', 'clMax'] as const) {
      const left = a[w].metrics[key], right = b[w].metrics[key]
      assert.equal(right.verdict, left.verdict)
      assert.equal(right.value!.toFixed(7), left.value!.toFixed(7))
    }
  }
})

test('T5 | archived stress run covers 600 seconds and resumes after every recorded fault', () => {
  const log = read('t5-sandbox')
  assert.equal(log.mode, 'T5')
  assert.equal(log.provenance.codeDirty, false)
  assert.deepEqual(log.parameters.sandbox, SANDBOX)
  assert.ok(log.completed && log.t5Passed && !log.timeout && !log.failure)
  assert.equal(log.workerExitCode, 0)
  assert.equal(log.uncaughtExceptions + log.crashes, 0)
  assert.ok(log.provenance.elapsedSeconds >= 600 && log.memory.samples.at(-1).seconds >= 600)
  for (const key of ['rss', 'heapUsed', 'arrayBuffers']) {
    assert.ok(log.memory.peakMiB[key] > 0 && log.memory.peakMiB[key] < log.memory.limitsMiB[key])
  }
  for (const key of ['draw', 'erase', 'minRe', 'maxRe', 'randomRe', 'clear', 'reset']) assert.ok(log.actions[key] > 0)
  assert.equal(log.events.length, log.recoveries)
  for (const event of log.events) assert.ok(event.ok && event.reason && event.resumedSteps === 20)
  for (const type of ['highSpeed', 'nan']) {
    assert.equal(log.events.filter((e: { cause: string }) => e.cause === type).length,
      Math.ceil(log.parameters.seconds / log.parameters.faultInterval))
  }
})
