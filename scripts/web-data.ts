import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { analyzeRe100 } from '../src/analysis/re100.ts'
import type { Metric, Verdict } from '../src/analysis/rules.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'
import { dfgParameters } from '../src/solver/dfg.ts'
import { CS2 } from '../src/solver/lattice.ts'
import type { provenance } from './provenance.ts'

type Metadata = ReturnType<typeof provenance>
type Reader = (name: string) => Buffer
const readRecord: Reader = file => readFileSync(new URL('../records/' + file, import.meta.url))

/** Build only. Verify the raw record, its provenance and the paired analysis before summarizing. */
function verifiedRun(read: Reader, diameter: number, outlet: 'zero' | 'extrapolate', meanSpeed = 0.05, suffix = '') {
  const id = 'd' + diameter + '-' + outlet + suffix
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
  assert.deepEqual(run.parameters, dfgParameters('2D-2', diameter, meanSpeed), id + ' DFG parameters mismatch')
  assert.equal(run.setup.outletUy, outlet)
  assert.equal(run.setup.meanMach, meanSpeed / Math.sqrt(CS2), id + ' mean Mach mismatch')
  assert.equal(run.setup.inletPeakMach, run.parameters.maxSpeed / Math.sqrt(CS2), id + ' peak Mach mismatch')
  // D=30 uses a repeating step duration. Compare physical times to roundoff.
  assert.ok(Math.abs(run.simulatedSeconds - 24) < 1e-12)
  assert.ok(Math.abs(run.samples.intervalSeconds - 0.001) < 1e-16)

  // Verify the displayed verdicts and peaks against the shared analysis before publishing.
  const replay = analyzeRe100(run)
  assert.deepEqual(t3.rules, replay.rules)
  assert.equal(t3.warmupEnd, replay.warmupEnd)
  for (const window of ['short', 'long'] as const) {
    for (const key of ['range', 'cycles', 'stability', 'moving', 'metrics'] as const) {
      assert.deepEqual(t3[window][key], replay[window][key], id + ' ' + window + ' ' + key + ' mismatch')
    }
  }
  return {
    file, sha256, run, replay,
    solver: {
      commit: solver.commit, startedAt: solver.startedAt, elapsedSeconds: solver.elapsedSeconds,
      node: solver.node, platform: solver.platform, arch: solver.arch,
    },
    analysis: { commit: analysis.commit, startedAt: analysis.startedAt },
  }
}

function summary(read: Reader, diameter: number, outlet: 'zero' | 'extrapolate') {
  const { file, sha256, replay, solver, analysis } = verifiedRun(read, diameter, outlet)
  const { cdMax, clMax } = replay.long.metrics
  assert.ok(cdMax.value !== null && clMax.value !== null)
  return { file, sha256, cdMax: cdMax.value, clMax: clMax.value, solver, analysis }
}

export function webData(read: Reader = readRecord) {
  const main = summary(read, 20, 'zero')
  const outlet = summary(read, 20, 'extrapolate')
  const grid = summary(read, 30, 'zero')
  for (const control of [outlet, grid]) {
    assert.equal(control.solver.commit, main.solver.commit)
    assert.equal(control.analysis.commit, main.analysis.commit)
  }
  return { main, outlet, grid }
}

export interface MachSummary {
  file: string
  sha256: string
  solverCommit: string
  analysisCommit: string
  meanSpeed: number
  tauPlus: number
  meanMach: number
  peakMach: number
  steps: number
  stride: number
  dt: number
  rampSeconds: number
  warmupEnd: number
  elapsedSeconds: number
  densityChange: number
  cycles: number
  st: number
  cdMax: number
  clMax: number
  verdicts: Record<Metric, Verdict>
  reasons: Record<Metric, string[]>
}

/** U is the input. At fixed Re and grid, the lattice viscosity, relaxation times and dt follow. */
export function machData(read: Reader = readRecord): MachSummary[] {
  const low = verifiedRun(read, 20, 'zero', 0.025, '-u025')
  const main = verifiedRun(read, 20, 'zero')
  const high = verifiedRun(read, 20, 'zero', 0.1, '-u10')
  // Both speed controls were recorded together. The baseline retains its original provenance.
  assert.equal(low.solver.commit, high.solver.commit)
  assert.equal(low.analysis.commit, high.analysis.commit)
  return [low, main, high].map(({ file, sha256, run, replay, solver, analysis }) => {
    const { parameters: p, setup, mass, steps, samples } = run
    const { meanMach, inletPeakMach } = setup
    assert.deepEqual(setup, { ...main.run.setup, meanMach, inletPeakMach }, file + ' setup mismatch')

    // Fixed fluid volume, initially rho=1. The open-domain mass change therefore
    // measures the final mean density offset relative to the initial state.
    const { initialMass, finalMass, openDomainRelativeChange } = mass
    const fluidCells = p.nx * p.ny - setup.solidCells
    assert.ok(Math.abs(initialMass / fluidCells - 1) < 1e-10)
    assert.ok(Number.isFinite(finalMass) && finalMass > 0)
    assert.equal(openDomainRelativeChange, (finalMass - initialMass) / initialMass, file + ' density change mismatch')

    const { st, cdMax, clMax } = replay.long.metrics
    assert.ok(st.value !== null && cdMax.value !== null && clMax.value !== null)
    return {
      file, sha256, solverCommit: solver.commit, analysisCommit: analysis.commit,
      meanSpeed: p.meanSpeed, tauPlus: p.rates.tauPlus, meanMach, peakMach: inletPeakMach,
      steps, stride: samples.sampleEvery, dt: p.dt, rampSeconds: setup.rampSteps * p.dt, warmupEnd: replay.warmupEnd,
      elapsedSeconds: solver.elapsedSeconds, densityChange: openDomainRelativeChange, cycles: replay.long.cycles.length,
      st: st.value, cdMax: cdMax.value, clMax: clMax.value,
      verdicts: { st: st.verdict, cdMax: cdMax.verdict, clMax: clMax.verdict },
      reasons: { st: st.reasons, cdMax: cdMax.reasons, clMax: clMax.reasons },
    }
  })
}
