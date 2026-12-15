import { Flow } from '../solver/flow.ts'
import { cylinderMask, dfgParameters, inletSpeed, type DfgParameters } from '../solver/dfg.ts'
import { CS2 } from '../solver/lattice.ts'

// Schäfer & Turek (1996), p. 12, table 3, 2D-1. ΔP is intentionally not a criterion.
export const reference = {
  source: 'https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=12',
  table: 3, cdMin: 5.57, cdMax: 5.59,
} as const

export function classifyDrag(converged: boolean, cd: number) {
  if (!converged || !Number.isFinite(cd)) return 'insufficient-evidence'
  return cd >= reference.cdMin && cd <= reference.cdMax ? 'within-reference' : 'outside-reference'
}

/** Pressure at the two nominal surface points, extrapolated from the fluid side. */
export function pressureDrop(p: DfgParameters, flow: Pick<Flow, 'at'>) {
  const cx = Math.round(p.physical.centerX / p.dx), cy = Math.round(p.physical.centerY / p.dx)
  const sample = (x: number) => (flow.at(x, cy - 1).rho + flow.at(x, cy).rho) / 2
  const left = cx - p.diameter / 2, right = cx + p.diameter / 2
  // The front/back faces lie 0.5 and 1.5 lattice spacings from the two sample columns.
  const frontRho = (3 * sample(left - 1) - sample(left - 2)) / 2
  const backRho = (3 * sample(right) - sample(right + 1)) / 2
  const deltaPPa = (frontRho - backRho) * CS2 * p.physical.density * (p.dx / p.dt) ** 2
  return { frontRho, backRho, deltaPPa }
}

function velocities(flow: Flow, solid: Uint8Array, dest: Float64Array) {
  let i = 0
  for (let y = 0; y < flow.ny; y++) {
    for (let x = 0; x < flow.nx; x++) {
      if (solid[x + flow.nx * y]) continue
      const { ux, uy } = flow.at(x, y)
      dest[i++] = ux
      dest[i++] = uy
    }
  }
}

function relativeChange(before: Float64Array, after: Float64Array) {
  let change = 0, norm = 0
  for (let i = 0; i < after.length; i++) {
    change += (after[i]! - before[i]!) ** 2
    norm += after[i]! ** 2
  }
  if (!(norm > 0) || !Number.isFinite(norm + change)) throw new Error('Invalid velocity field')
  return Math.sqrt(change / norm)
}

export interface Block {
  step: number
  seconds: number
  velocityChange: number
  adjacentChange: number
  cdMin: number
  cdMax: number
  cdMean: number
  stableBlocks: number
}

export interface Options {
  diameter?: number
  meanSpeed?: number
  maxSteps?: number
  rampBlocks?: number
}

/** Users can set a step budget. Reaching it never implies convergence. */
export function runRe20(options: Options = {}, onBlock?: (block: Block) => void) {
  const p = dfgParameters('2D-1', options.diameter, options.meanSpeed)
  const { nx, ny, nu, diameter, meanSpeed } = p
  // Smooth startup suppresses the outlet's odd/even mode. The ramp is excluded
  // from the subsequent two advective transit times and all measured blocks.
  const interval = Math.ceil(2 * nx / Math.sqrt(CS2))
  const rampBlocks = options.rampBlocks ?? 4
  const rampSteps = rampBlocks * interval
  if (!Number.isSafeInteger(rampBlocks) || rampBlocks < 0 || !Number.isSafeInteger(rampSteps))
    throw new RangeError('Expected a nonnegative integer rampBlocks')
  const minSteps = rampSteps + Math.ceil(2 * nx / meanSpeed)
  const maxSteps = options.maxSteps ?? Math.ceil(600 * diameter / meanSpeed)
  if (!Number.isSafeInteger(maxSteps) || maxSteps <= 0) throw new RangeError('Expected a positive integer maxSteps')
  const velocityLimit = 1e-5, cdSpanLimit = 1e-4, requiredBlocks = 4
  const solid = cylinderMask(p)
  const inlet = Float64Array.from({ length: ny }, (_, y) => inletSpeed(p, y))
  const flow = new Flow({ nx, ny, nu, solid, inlet })
  const fluidCells = solid.reduce((n, s) => n + (1 - s), 0)
  let previous = new Float64Array(2 * fluidCells), current = new Float64Array(2 * fluidCells)
  const adjacent = new Float64Array(2 * fluidCells)
  const mass0 = flow.mass()
  const history: Block[] = []
  let stableBlocks = 0, cdMin = Infinity, cdMax = -Infinity, sum = 0
  const normalization = 2 / (meanSpeed * meanSpeed * diameter) // lattice reference density = 1

  while (flow.steps < maxSteps && stableBlocks < requiredBlocks) {
    if ((flow.steps + 1) % interval === 0) velocities(flow, solid, adjacent)
    const n = flow.steps + 1
    flow.step(n < rampSteps ? (1 - Math.cos(Math.PI * n / rampSteps)) / 2 : 1)
    const cd = flow.fx * normalization
    if (!Number.isFinite(cd)) throw new Error('Invalid cylinder force at step ' + flow.steps)
    cdMin = Math.min(cd, cdMin)
    cdMax = Math.max(cd, cdMax)
    sum += cd
    if (flow.steps % interval !== 0) continue

    velocities(flow, solid, current)
    const velocityChange = relativeChange(previous, current)
    const adjacentChange = relativeChange(adjacent, current)
    const stable = flow.steps - interval >= minSteps && velocityChange < velocityLimit
      && adjacentChange < velocityLimit && cdMax - cdMin < cdSpanLimit
    stableBlocks = stable ? stableBlocks + 1 : 0
    const block = {
      step: flow.steps, seconds: flow.steps * p.dt, velocityChange, adjacentChange,
      cdMin, cdMax, cdMean: sum / interval, stableBlocks,
    }
    history.push(block)
    onBlock?.(block)
    const swap = previous
    previous = current
    current = swap
    cdMin = Infinity
    cdMax = -Infinity
    sum = 0
  }

  const converged = stableBlocks === requiredBlocks
  const accepted = converged ? history.slice(-requiredBlocks) : []
  const cd = converged ? accepted.reduce((a, b) => a + b.cdMean, 0) / requiredBlocks : null
  const verdict = classifyDrag(converged, cd ?? NaN)
  const mass = flow.mass()
  const pressure = pressureDrop(p, flow)
  if (!Number.isFinite(mass) || !Number.isFinite(pressure.deltaPPa)) throw new Error('Invalid final field')
  return {
    parameters: p,
    setup: {
      initial: 'rho=1, u=0', collision: 'D2Q9 TRT', walls: 'halfway bounce-back',
      obstacle: 'cell-center disk, halfway bounce-back', fluidCells, solidCells: nx * ny - fluidCells,
      inlet: 'Zou/He velocity at first column, parabolic, uy=0',
      rampBlocks, rampSteps, startup: rampSteps ? 'half cosine to target, then constant' : 'abrupt',
      outlet: 'Zou/He pressure at last column, rho=1, uy=0',
      meanMach: meanSpeed / Math.sqrt(CS2), inletPeakMach: p.maxSpeed / Math.sqrt(CS2),
      force: 'stationary momentum exchange, cylinder only', referenceDensity: 1,
    },
    steps: flow.steps, simulatedSeconds: flow.steps * p.dt, converged,
    convergence: { interval, minSteps, maxSteps, velocityLimit, cdSpanLimit, requiredBlocks, history },
    drag: {
      cd, verdict, reference, passed: verdict === 'within-reference',
      window: converged ? { firstStep: flow.steps - interval * requiredBlocks + 1, lastStep: flow.steps } : null,
    },
    pressure: { ...pressure, reportOnly: true, method: 'final field, centerline average and linear extrapolation from fluid' },
    diagnostics: {
      finalFx: flow.fx, finalFy: flow.fy, finalCd: flow.fx * normalization,
      finalCl: flow.fy * normalization, initialMass: mass0, finalMass: mass,
      openDomainRelativeMassChange: (mass - mass0) / mass0,
    },
  }
}
