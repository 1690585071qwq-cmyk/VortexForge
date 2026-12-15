import { cylinderMask, dfgParameters, inletSpeed } from '../solver/dfg.ts'
import { Flow } from '../solver/flow.ts'
import { CS2 } from '../solver/lattice.ts'
import { vorticitySnapshot } from '../solver/vorticity.ts'

export interface Re100Options {
  diameter?: number
  meanSpeed?: number
  outletUy?: 'zero' | 'extrapolate'
  steps?: number
  sampleEvery?: number
}

/** Fixed physical duration, no selection by closeness to a benchmark number. */
export function runRe100(options: Re100Options = {}, progress?: (step: number, seconds: number, peakCl: number) => void) {
  const p = dfgParameters('2D-2', options.diameter, options.meanSpeed)
  const { nx, ny, nu, diameter, meanSpeed, dt } = p
  const outletUy = options.outletUy ?? 'zero'
  const sampleEvery = options.sampleEvery ?? Math.max(1, Math.round(0.001 / dt))
  const steps = options.steps ?? Math.round(24 / (sampleEvery * dt)) * sampleEvery
  if (!Number.isSafeInteger(sampleEvery) || sampleEvery <= 0 || !Number.isSafeInteger(steps)
    || steps < 4 * sampleEvery || steps % sampleEvery !== 0)
    throw new RangeError('Use positive integer steps and stride with at least four complete sampling intervals')
  const rampSteps = 4 * Math.ceil(2 * nx / Math.sqrt(CS2))
  const solid = cylinderMask(p)
  const inlet = Float64Array.from({ length: ny }, (_, y) => inletSpeed(p, y))
  const flow = new Flow({ nx, ny, nu, solid, inlet, outletUy })
  const scale = 2 / (meanSpeed ** 2 * diameter)
  const cd: number[] = [], cl: number[] = []
  const initialMass = flow.mass()
  const logInterval = Math.max(1, Math.round(2 / dt))
  let maxAbsCl = 0
  for (let step = 1; step <= steps; step++) {
    flow.step(step < rampSteps ? (1 - Math.cos(Math.PI * step / rampSteps)) / 2 : 1)
    const drag = flow.fx * scale, lift = flow.fy * scale
    if (!Number.isFinite(drag + lift)) throw new Error('Invalid force at step ' + step)
    if (step % sampleEvery === 0) {
      cd.push(drag)
      cl.push(lift)
    }
    maxAbsCl = Math.max(maxAbsCl, Math.abs(lift))
    if (step % logInterval === 0 || step === steps) {
      progress?.(step, step * dt, maxAbsCl)
      maxAbsCl = 0
    }
  }
  const finalMass = flow.mass()
  if (!Number.isFinite(finalMass)) throw new Error('Invalid final mass')
  return {
    parameters: p,
    setup: {
      initial: 'rho=1, u=0', collision: 'D2Q9 TRT', walls: 'halfway bounce-back',
      cylinder: 'cell-center disk, halfway bounce-back', solidCells: solid.reduce((n, v) => n + v, 0),
      force: 'momentum exchange on cylinder links, reference rho=1, signed +y lift',
      inlet: 'Zou/He parabolic velocity, half-cosine startup', rampSteps,
      outlet: 'Zou/He pressure rho=1', outletUy, meanMach: meanSpeed / Math.sqrt(CS2),
      inletPeakMach: p.maxSpeed / Math.sqrt(CS2),
    },
    steps, simulatedSeconds: steps * dt,
    samples: { firstStep: sampleEvery, sampleEvery, intervalSeconds: sampleEvery * dt, cd, cl },
    mass: { initialMass, finalMass, openDomainRelativeChange: (finalMass - initialMass) / initialMass },
    snapshot: { step: steps, seconds: steps * dt, ...vorticitySnapshot(flow, solid, diameter, meanSpeed) },
  }
}

export type Re100Run = ReturnType<typeof runRe100>
