import assert from 'node:assert/strict'
import test from 'node:test'
import { cylinderMask, dfgParameters, inletSpeed, type DfgCase } from '../src/solver/dfg.ts'

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) <= 1e-13 * Math.abs(expected),
    `expected ${expected}, got ${actual}`)
}

test('DFG presets preserve Reynolds number and convert lattice time, velocity and viscosity', () => {
  for (const [id, re, mean, peak, dt, tauPlus, tauMinus] of [
    ['2D-1', 20, 0.2, 0.3, 0.00125, 0.65, 1.75],
    ['2D-2', 100, 1, 1.5, 0.00025, 0.53, 6.75],
  ] as const) {
    const p = dfgParameters(id)
    assert.equal(p.re, re)
    assert.equal(p.physical.maxSpeed, peak)
    assert.equal(p.physical.density, 1)
    assert.equal(p.physical.nu, 0.001)
    close(p.physical.meanSpeed, mean)
    close(p.physical.meanSpeed * p.physical.diameter / p.physical.nu, re)
    close(p.meanSpeed * p.diameter / p.nu, re)
    close(p.dx, 0.005)
    close(p.dt, dt)
    close(p.meanSpeed * p.dx / p.dt, mean)
    close(p.maxSpeed * p.dx / p.dt, peak)
    close(p.nu * p.dx ** 2 / p.dt, p.physical.nu)
    close(p.rates.tauPlus, tauPlus)
    close(p.rates.tauMinus, tauMinus)
  }
})

test('DFG cell centers resolve the off-axis cylinder with the lower wall at y = 0', () => {
  const p = dfgParameters('2D-1')
  assert.deepEqual([p.nx, p.ny], [440, 82])
  assert.deepEqual([p.physical.centerX, p.physical.centerY], [0.2, 0.2])
  const mask = cylinderMask(p)
  assert.equal(mask.length, p.nx * p.ny)
  assert.equal(mask.reduce((sum, v) => sum + v, 0), 316)
  for (let row = 0; row < p.ny; row++) {
    for (let col = 0; col < p.nx; col++) {
      const x = (col + 0.5) * p.dx
      const y = (row + 0.5) * p.dx
      const solid = Math.hypot(x - 0.2, y - 0.2) <= 0.05
      assert.equal(mask[row * p.nx + col], Number(solid))
    }
  }
})

test('DFG inlet samples the analytic parabola half a cell away from each wall', () => {
  const p = dfgParameters('2D-2', 30, 0.04)
  assert.deepEqual([p.nx, p.ny], [660, 123])
  close(p.nx * p.dx, 2.2)
  close(p.ny * p.dx, 0.41)
  close(inletSpeed(p, 61), 0.06)
  for (let row = 0; row < p.ny; row++) {
    const y = (row + 0.5) * p.dx
    close(inletSpeed(p, row) * p.dx / p.dt, 4 * 1.5 * y * (0.41 - y) / 0.41 ** 2)
  }
  for (const row of [-1, p.ny, 0.5]) {
    assert.throws(() => inletSpeed(p, row), RangeError)
  }
})

test('DFG rejects unknown cases, misaligned grids and invalid lattice speeds', () => {
  assert.throws(() => dfgParameters('2D-3' as DfgCase), RangeError)
  for (const d of [-10, 0, 19.99, 21, 25, Infinity, NaN, 1e10]) {
    assert.throws(() => dfgParameters('2D-1', d), RangeError)
  }
  for (const speed of [-1, 0, NaN, Infinity]) {
    assert.throws(() => dfgParameters('2D-2', 20, speed), RangeError)
  }
})
