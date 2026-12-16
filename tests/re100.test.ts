import assert from 'node:assert/strict'
import test from 'node:test'
import { runRe100 } from '../src/benchmarks/re100.ts'
import { cylinderMask, dfgParameters } from '../src/solver/dfg.ts'
import { Flow, type FlowOptions } from '../src/solver/flow.ts'

function near(actual: number, expected: number, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) < tolerance, `expected ${actual} ≈ ${expected}`)
}

test('Outlet | copy transverse velocity at the current step while preserving unit density', () => {
  const nx = 12, ny = 7
  const grid: FlowOptions = {
    nx, ny, nu: 0.04, inlet: new Float64Array(ny).fill(0.025),
    initialVelocity: (x, y) => [0.02 - 0.001 * x, 0.004 * (y - 2) + 0.001 * x],
  }
  const flow = new Flow({ ...grid, outletUy: 'extrapolate' })
  const old = new Flow(grid)
  const zero = new Flow({ ...grid, outletUy: 'zero' })
  for (let step = 0; step < 10; step++) {
    const before = flow.at(nx - 2, 3).uy
    flow.step()
    old.step()
    zero.step()
    for (let y = 0; y < ny; y++) {
      const right = flow.at(nx - 1, y)
      near(right.rho, 1)
      near(right.uy, flow.at(nx - 2, y).uy)
      near(old.at(nx - 1, y).uy, 0)
      assert.deepEqual(old.at(nx - 1, y), zero.at(nx - 1, y))
    }
    if (step === 0) {
      const after = flow.at(nx - 1, 3).uy
      assert.ok(Math.abs(after) > 1e-4 && Math.abs(after - before) > 1e-6)
    }
  }
})

test('Outlet | reject extrapolation without a fluid column next to an open outlet', () => {
  const grid = { nx: 7, ny: 4, nu: 0.05 }
  const inlet = new Float64Array(grid.ny)
  const solid = new Uint8Array(grid.nx * grid.ny)
  solid[grid.nx * 2 - 2] = 1
  assert.throws(() => new Flow({ ...grid, inlet, outletUy: 'other' as 'zero' }), RangeError)
  assert.throws(() => new Flow({ ...grid, outletUy: 'extrapolate' }), RangeError)
  assert.throws(() => new Flow({ ...grid, inlet, solid, outletUy: 'extrapolate' }), RangeError)
  assert.doesNotThrow(() => new Flow({ ...grid, inlet, solid }))
})

test('Re=100 | require whole sampling intervals and derive default stride from simulation time', () => {
  for (const [steps, sampleEvery] of [[16, 0], [16, -2], [16, 1.5], [8.5, 2], [15, 2], [6, 2]] as const) {
    assert.throws(() => runRe100({ steps, sampleEvery }), RangeError)
  }
  const r = runRe100({ diameter: 10, meanSpeed: 0.05, steps: 8 })
  near(r.parameters.dt, 0.0005)
  assert.equal(r.samples.sampleEvery, 2)
  assert.equal(r.samples.cd.length, 4)
  near(r.samples.intervalSeconds, 0.001)
})

test('Re=100 | independent short replay matches signed force samples, timestamps and final curl', () => {
  const steps = 96, sampleEvery = 8, diameter = 10, meanSpeed = 0.04
  const progress: number[][] = []
  const r = runRe100({ steps, sampleEvery, diameter, meanSpeed, outletUy: 'extrapolate' },
    (...point) => progress.push(point))
  const { samples, snapshot } = r
  assert.equal(r.parameters.re, 100)
  assert.equal(r.setup.outletUy, 'extrapolate')
  assert.equal(r.steps, steps)
  // Physical diameter 0.1 m and mean speed 1 m/s in 2D-2.
  const dt = (0.1 / diameter) * meanSpeed
  near(r.parameters.dt, dt)
  near(r.simulatedSeconds, steps * dt)
  assert.equal(samples.firstStep, sampleEvery)
  assert.equal(samples.sampleEvery, sampleEvery)
  near(samples.intervalSeconds, sampleEvery * dt)
  assert.equal(samples.cd.length, steps / sampleEvery)
  assert.equal(samples.cl.length, samples.cd.length)

  const p = dfgParameters('2D-2', diameter, meanSpeed)
  const solid = cylinderMask(p)
  const inlet = Float64Array.from({ length: p.ny }, (_, y) => {
    const h = (y + 0.5) / p.ny
    return 6 * meanSpeed * h * (1 - h)
  })
  const flow = new Flow({ ...p, solid, inlet, outletUy: 'extrapolate' })
  const ramp = 4 * Math.ceil(2 * p.nx * Math.sqrt(3))
  const forceUnit = 0.5 * diameter * meanSpeed ** 2
  let peak = 0
  for (let i = 0; i < samples.cd.length; i++) {
    for (let j = 0; j < sampleEvery; j++) {
      flow.step(Math.sin(Math.PI * (flow.steps + 1) / (2 * ramp)) ** 2)
      peak = Math.max(peak, Math.abs(flow.fy) / forceUnit)
    }
    near(samples.cd[i]!, flow.fx / forceUnit, 1e-10)
    near(samples.cl[i]!, flow.fy / forceUnit, 1e-10)
  }
  assert.ok(peak > 1e-6)
  assert.equal(progress.length, 1)
  assert.equal(progress[0]![0], steps)
  near(progress[0]![1]!, steps * dt)
  near(progress[0]![2]!, peak, 1e-10)
  assert.equal(snapshot.step, flow.steps)
  near(snapshot.seconds, samples.cd.length * samples.intervalSeconds)
  assert.deepEqual([snapshot.nx, snapshot.ny], [p.nx, p.ny])
  assert.equal(snapshot.values.length, solid.length)
  assert.equal(snapshot.values.filter(v => v === null).length, r.setup.solidCells)
  assert.equal(snapshot.values[20 * p.nx + 20], null)
  // A fluid probe upstream of the cylinder sees the startup wave by the final step.
  const duy = flow.at(13, 10).uy - flow.at(11, 10).uy
  const dux = flow.at(12, 11).ux - flow.at(12, 9).ux
  const curl = (duy - dux) * diameter / (2 * meanSpeed)
  assert.ok(Math.abs(curl) > 1e-8)
  near(snapshot.values[10 * p.nx + 12]!, curl, 1e-10)
})
