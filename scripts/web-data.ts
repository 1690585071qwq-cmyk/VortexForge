import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { analyzeRe100 } from '../src/analysis/re100.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'
import type { provenance } from './provenance.ts'

type Metadata = ReturnType<typeof provenance>
type Reader = (name: string) => Buffer

/** Build only. Check that the three labels still describe comparable, reproducible runs. */
function summary(read: Reader, diameter: number, outlet: 'zero' | 'extrapolate') {
  const id = 'd' + diameter + '-' + outlet
  const file = 're100-' + id + '.json'
  const bytes = read(file)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const raw = JSON.parse(bytes.toString('utf8'))
  const t3 = JSON.parse(read('t3-' + id + '.json').toString('utf8'))
  assert.equal(raw.schema, 'vortexforge-re100-v1')
  assert.equal(t3.schema, 'vortexforge-t3-v1')
  assert.equal(t3.source.sha256, sha256, file + ' SHA-256 mismatch')
  const run: Re100Run = raw.run
  const solver: Metadata & { elapsedSeconds: number } = raw.provenance
  const analysis: Metadata = t3.analysis
  assert.deepEqual(t3.source, {
    file, sha256, provenance: solver, parameters: run.parameters, setup: run.setup,
    steps: run.steps, sampleEvery: run.samples.sampleEvery, snapshotStep: run.snapshot.step,
  }, file + ' source mismatch')
  for (const meta of [solver, analysis]) {
    assert.equal(meta.codeDirty, false)
    assert.ok(Number.isFinite(Date.parse(meta.startedAt)) && meta.args.includes('records/' + file))
  }
  assert.ok(solver.commit && analysis.commit)
  assert.match(solver.commit, /^[a-f0-9]{40}$/)
  assert.match(analysis.commit, /^[a-f0-9]{40}$/)
  assert.ok(solver.elapsedSeconds > 0 && Number.isFinite(solver.elapsedSeconds))
  assert.equal(run.parameters.diameter, diameter)
  assert.equal(run.parameters.meanSpeed, 0.05)
  assert.equal(run.setup.outletUy, outlet)
  // D=30 uses a repeating step duration. Compare physical times to roundoff.
  assert.ok(Math.abs(run.simulatedSeconds - 24) < 1e-12)
  assert.ok(Math.abs(run.samples.intervalSeconds - 0.001) < 1e-16)

  // Verify the displayed verdicts and peaks against the shared analysis before publishing.
  const replay = analyzeRe100(run)
  assert.deepEqual(t3.rules, replay.rules)
  for (const window of ['short', 'long'] as const) {
    assert.deepEqual(t3[window].metrics, replay[window].metrics, id + ' ' + window + ' metrics mismatch')
  }
  const { cdMax, clMax } = replay.long.metrics
  assert.ok(cdMax.value !== null && clMax.value !== null)
  return {
    file, sha256, cdMax: cdMax.value, clMax: clMax.value,
    solver: {
      commit: solver.commit, startedAt: solver.startedAt, elapsedSeconds: solver.elapsedSeconds,
      node: solver.node, platform: solver.platform, arch: solver.arch,
    },
    analysis: { commit: analysis.commit, startedAt: analysis.startedAt },
  }
}

export function webData(read: Reader = file => readFileSync(new URL('../records/' + file, import.meta.url))) {
  const main = summary(read, 20, 'zero')
  const outlet = summary(read, 20, 'extrapolate')
  const grid = summary(read, 30, 'zero')
  for (const control of [outlet, grid]) {
    assert.equal(control.solver.commit, main.solver.commit)
    assert.equal(control.analysis.commit, main.analysis.commit)
  }
  return { main, outlet, grid }
}
