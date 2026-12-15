import { Flow } from '../solver/flow.ts'

// All quantities here are in lattice units. The T1 and T6 limits are engineering choices.
function poiseuille() {
  const nx = 32, ny = 16, nu = 0.08, peak = 0.02
  const column = nx / 2, relativeL2Limit = 0.01
  const interval = 64, minSteps = 1024, maxSteps = 65536
  const changeLimit = 1e-7, requiredConsecutive = 4
  const inlet = Float64Array.from({ length: ny }, (_, row) => {
    const s = (row + 0.5) / ny
    return 4 * peak * s * (1 - s)
  })
  const flow = new Flow({ nx, ny, nu, inlet, initialVelocity: () => [0, 0] })

  // Plane Poiseuille solution normalized by its centerline speed, with the walls at y=0,H.
  // https://mfix.netl.doe.gov/doc/vvuq-manual/main/html/fluid/fld-01.html (3.2)
  const reference = Array.from({ length: ny }, (_, row) => peak * (1 - ((2 * row + 1) / ny - 1) ** 2))
  const normSquared = reference.reduce((sum, u) => sum + u * u, 0)
  const sample = () => reference.map((expectedUx, row) => {
    const { ux, uy } = flow.at(column, row)
    return { y: row + 0.5, expectedUx, ux, uy }
  })

  // Both the change and the error use the fixed analytical norm, including transverse error.
  function change(a: ReturnType<typeof sample>, b: ReturnType<typeof sample>) {
    const squared = a.reduce((sum, { ux, uy }, row) =>
      sum + (ux - b[row]!.ux) ** 2 + (uy - b[row]!.uy) ** 2, 0)
    return Math.sqrt(squared / normSquared)
  }
  let profile = sample()
  const history: { step: number, change: number, adjacentChange: number }[] = []
  let consecutive = 0
  for (let i = interval; i <= maxSteps; i += interval) {
    for (let j = 1; j < interval; j++) flow.step()
    // An even sampling interval can hide an alternating mode. Check the adjacent step too.
    const adjacent = sample()
    flow.step()
    const previous = profile
    profile = sample()
    const intervalChange = change(profile, previous)
    const adjacentChange = change(profile, adjacent)
    history.push({ step: flow.steps, change: intervalChange, adjacentChange })
    const steady = Math.max(intervalChange, adjacentChange) < changeLimit
    consecutive = i >= minSteps && steady ? consecutive + 1 : 0
    if (consecutive === requiredConsecutive) break
  }
  const errorSquared = profile.reduce((sum, { ux, uy, expectedUx }) =>
    sum + (ux - expectedUx) ** 2 + uy ** 2, 0)
  const relativeL2 = Math.sqrt(errorSquared / normSquared)
  const converged = consecutive === requiredConsecutive
  return {
    passed: converged && relativeL2 < relativeL2Limit,
    parameters: { nx, ny, nu, peak, column, initial: 'rest', inlet: 'parabolic', outlet: 'pressure' },
    steps: flow.steps, converged,
    convergence: {
      interval, minSteps, maxSteps, changeLimit, requiredConsecutive,
      checks: history.length, firstCheck: history[0], finalChecks: history.slice(-requiredConsecutive),
    },
    relativeL2, relativeL2Limit, profile,
  }
}

// T6 uses periodic x boundaries so physical inflow and outflow cannot mask numerical losses.
function massConservation() {
  const nx = 32, ny = 16, nu = 0.05, steps = 1024
  const relativeDriftLimit = 1e-10
  const cylinder = { x: 11, y: 7, radius: 3 }
  const solid = Uint8Array.from({ length: nx * ny }, (_, index) => {
    const dx = index % nx + 0.5 - cylinder.x
    const dy = Math.floor(index / nx) + 0.5 - cylinder.y
    return Number(dx * dx + dy * dy <= cylinder.radius ** 2)
  })
  const flow = new Flow({
    nx, ny, nu, solid,
    initialVelocity(x, y) {
      const s = Math.sin(Math.PI * (y + 0.5) / ny)
      return [0.02 * s, 0.006 * s * s * Math.cos(2 * Math.PI * (x + 0.5) / nx)]
    },
  })
  const initialMass = flow.mass()
  const probe = { x: 2, y: 7 }
  const initialUx = flow.at(probe.x, probe.y).ux
  let finalMass = initialMass, maxRelativeDrift = 0, worstStep = 0
  for (let i = 1; i <= steps; i++) {
    flow.step()
    finalMass = flow.mass()
    const drift = Math.abs(finalMass - initialMass) / initialMass
    if (!Number.isFinite(drift)) throw new Error('T6 encountered non-finite mass at step ' + i)
    if (drift > maxRelativeDrift) {
      maxRelativeDrift = drift
      worstStep = i
    }
  }
  return {
    passed: initialMass > 0 && maxRelativeDrift < relativeDriftLimit,
    parameters: {
      nx, ny, nu, cylinder, xBoundary: 'periodic', yBoundary: 'halfway bounce-back',
      initial: 's=sin(pi*y/ny), ux=0.02*s, uy=0.006*s^2*cos(2*pi*x/nx) at cell centers',
    },
    steps: flow.steps, sampleInterval: 1, initialMass, finalMass,
    probe: { ...probe, initialUx, finalUx: flow.at(probe.x, probe.y).ux },
    maxRelativeDrift, worstStep, relativeDriftLimit,
  }
}

export function runChannelChecks() {
  return { t1: poiseuille(), t6: massConservation() }
}
