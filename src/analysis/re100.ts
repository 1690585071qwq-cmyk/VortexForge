import type { Re100Run } from '../benchmarks/re100.ts'
import { cylinderMask, dfgParameters } from '../solver/dfg.ts'
import { CS2 } from '../solver/lattice.ts'
import { analyzeWindow, type Signal } from './evidence.ts'
import { rules } from './rules.ts'

/** Check the sample clock and snapshot before pairing two windows from one physical run. */
export function analyzeRe100(run: Re100Run) {
  const { samples, parameters: p, setup, snapshot, steps } = run
  const n = samples.cl.length
  const expected = dfgParameters('2D-2', p.diameter, p.meanSpeed)
  if (p.caseId !== '2D-2' || p.re !== 100 || p.physical.meanSpeed !== 1 || p.physical.diameter !== 0.1
    || p.dt !== expected.dt || p.dx !== expected.dx || p.nx !== expected.nx || p.ny !== expected.ny
    || p.physical.length !== expected.physical.length || p.nu !== expected.nu
    || setup.rampSteps !== 4 * Math.ceil(2 * p.nx / Math.sqrt(CS2)))
    throw new RangeError('Expected DFG 2D-2 at Re=100')
  if (samples.firstStep !== samples.sampleEvery || n * samples.sampleEvery !== steps
    || samples.intervalSeconds !== samples.sampleEvery * p.dt || run.simulatedSeconds !== steps * p.dt
    || samples.cd.length !== n || samples.cd.some(v => !Number.isFinite(v)) || samples.cl.some(v => !Number.isFinite(v)))
    throw new RangeError('Inconsistent force record or sampling clock')
  const solid = cylinderMask(p)
  if (snapshot.step !== steps || snapshot.seconds !== steps * p.dt || snapshot.nx !== p.nx || snapshot.ny !== p.ny
    || snapshot.diameter !== p.diameter || snapshot.meanSpeed !== p.meanSpeed || snapshot.order !== 'row-major-bottom-up'
    || snapshot.values.length !== p.nx * p.ny || snapshot.values.some((v, i) => solid[i] ? v !== null : !Number.isFinite(v))
    || snapshot.unresolvedFluidCells !== 0 || solid.reduce((a, v) => a + v, 0) !== setup.solidCells)
    throw new RangeError('Inconsistent snapshot dimensions, time, or fluid values')
  const warmupEnd = setup.rampSteps * p.dt
    + rules.stability.advectiveTransits * p.physical.length / p.physical.meanSpeed
  const input: Signal = {
    ...samples, dt: p.dt, diameter: p.physical.diameter, meanSpeed: p.physical.meanSpeed, warmupEnd,
  }
  const tail = (duration: number) => {
    const size = Math.round(duration / samples.intervalSeconds)
    if (size > n || size < 4) throw new RangeError('Not enough samples to construct the requested windows')
    return analyzeWindow(input, n - size, n)
  }
  return {
    rules, warmupEnd, short: tail(rules.windowsSeconds.short), long: tail(rules.windowsSeconds.long),
  }
}

export type Evidence = ReturnType<typeof analyzeRe100>
