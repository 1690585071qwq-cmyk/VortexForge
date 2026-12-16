import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { analyzeRe100, type Evidence } from '../src/analysis/re100.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'
import { dfgParameters } from '../src/solver/dfg.ts'

const read = (name: string) => readFileSync(new URL('../records/' + name, import.meta.url))

// FFT trigonometric functions may differ by a few ulps across JS engines.
function compare(actual: unknown, expected: unknown, key = 'evidence') {
  if (typeof actual === 'number' && typeof expected === 'number') {
    assert.ok(Math.abs(actual - expected) < 1e-11 * Math.max(1, Math.abs(expected)), key)
  } else if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    assert.equal(Array.isArray(actual), Array.isArray(expected), key)
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), key)
    for (const [k, v] of Object.entries(expected)) compare(Reflect.get(actual, k), v, key + '.' + k)
  } else assert.equal(actual, expected, key)
}

for (const [diameter, outlet] of [[20, 'zero'], [20, 'extrapolate'], [30, 'zero']] as const) {
  const id = 'd' + diameter + '-' + outlet
  test('T3 | replay archived data, verify sample times and signed peaks for ' + id, () => {
    const file = 're100-' + id + '.json'
    const bytes = read(file)
    const raw = JSON.parse(bytes.toString('utf8'))
    const run: Re100Run = raw.run
    const { parameters: p, samples, snapshot, setup, steps } = run
    const { schema, source, analysis, ...archived } = JSON.parse(read('t3-' + id + '.json').toString('utf8'))
    assert.equal(schema, 'vortexforge-t3-v1')
    assert.equal(raw.schema, 'vortexforge-re100-v1')
    for (const meta of [raw.provenance, analysis]) {
      assert.match(meta.commit, /^[0-9a-f]{40}$/)
      assert.equal(meta.codeDirty, false)
      assert.ok(Number.isFinite(Date.parse(meta.startedAt)) && meta.node && meta.platform && meta.arch)
      assert.ok(meta.args.includes('records/' + file))
    }
    assert.ok(raw.provenance.elapsedSeconds > 0)
    assert.deepEqual(source, {
      file, sha256: createHash('sha256').update(bytes).digest('hex'), provenance: raw.provenance,
      parameters: p, setup, steps, sampleEvery: samples.sampleEvery, snapshotStep: snapshot.step,
    })
    compare(p, dfgParameters('2D-2', diameter, 0.05))
    assert.equal(setup.outletUy, outlet)
    compare(setup.meanMach, p.meanSpeed * Math.sqrt(3))
    compare(setup.inletPeakMach, p.maxSpeed * Math.sqrt(3))
    compare(run.simulatedSeconds, 24)
    compare(samples.intervalSeconds, 0.001)
    assert.equal(snapshot.step, steps)
    for (const [i, value] of snapshot.values.entries()) {
      const x = (i % p.nx + 0.5) * p.dx, y = (Math.floor(i / p.nx) + 0.5) * p.dx
      assert.equal(value === null, Math.hypot(x - 0.2, y - 0.2) <= 0.05)
    }

    const evidence: Evidence = archived
    compare(analyzeRe100(run), evidence)
    const time = (i: number) => (samples.firstStep + i * samples.sampleEvery) * p.dt
    for (const name of ['short', 'long'] as const) {
      const { range, stability, cycles, metrics } = evidence[name]
      assert.equal(range.end, samples.cl.length)
      assert.equal(range.lastStep, snapshot.step)
      compare(time(range.start), range.firstSeconds)
      compare(range.samples * samples.intervalSeconds, evidence.rules.windowsSeconds[name])
      const history = stability.historyRange
      assert.ok(history && history.firstSeconds >= evidence.warmupEnd && history.end === range.start)
      for (const b of stability.blocks) assert.ok(b.startSeconds >= history.firstSeconds && b.endSeconds < range.firstSeconds)
      // Re-slice raw values by physical time, independently of the detector's index rounding.
      let i = range.start
      for (const c of cycles) {
        while (i < range.end && time(i) < c.startSeconds) i++
        const first = i
        while (i < range.end && time(i) < c.endSeconds) i++
        assert.equal(i - first, c.count)
        assert.equal(c.clMax, Math.max(...samples.cl.slice(first, i)))
        assert.equal(c.cdMax, Math.max(...samples.cd.slice(first, i)))
      }
      const elapsed = cycles.at(-1)!.endSeconds - cycles[0]!.startSeconds
      compare(metrics.st.value, p.physical.diameter * cycles.length / (p.physical.meanSpeed * elapsed))
      assert.equal(metrics.clMax.value, Math.max(...cycles.map(c => c.clMax)))
      assert.equal(metrics.cdMax.value, Math.max(...cycles.map(c => c.cdMax)))
    }
    assert.ok(evidence.short.cycles.length < evidence.rules.minCycles)
    assert.ok(evidence.long.cycles.length >= evidence.rules.minCycles)
    for (const m of Object.values(evidence.short.metrics)) {
      assert.equal(m.verdict, 'insufficient-evidence')
      assert.ok(m.reasons.length > 0)
    }
  })
}

test('T3 | reject a jointly rescaled clock, stale snapshot or displaced cylinder mask', () => {
  const run: Re100Run = JSON.parse(read('re100-d20-zero.json').toString('utf8')).run
  const warped = structuredClone(run)
  warped.parameters = { ...warped.parameters, dt: warped.parameters.dt * 0.9 }
  warped.samples.intervalSeconds = warped.parameters.dt * warped.samples.sampleEvery
  warped.simulatedSeconds = warped.snapshot.seconds = warped.steps * warped.parameters.dt
  assert.throws(() => analyzeRe100(warped), RangeError)
  assert.throws(() => analyzeRe100({ ...run, snapshot: { ...run.snapshot, step: run.steps - 1 } }), RangeError)
  const v = run.snapshot.values
  const inside = v.indexOf(null)
  v[inside] = v[0]!
  v[0] = null
  assert.throws(() => analyzeRe100(run), RangeError)
})
