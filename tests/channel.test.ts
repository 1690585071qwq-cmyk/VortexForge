import assert from 'node:assert/strict'
import test from 'node:test'
import { runChannelChecks } from '../src/benchmarks/channel.ts'

const { t1, t6 } = runChannelChecks()

test('T1 | the interior Poiseuille profile settles and meets the analytical vector L2 limit', () => {
  const { column, ny, nx, peak } = t1.parameters
  assert.ok(column > 0 && column < nx - 1)
  const { checks, firstCheck, finalChecks, minSteps, maxSteps, interval, requiredConsecutive, changeLimit } = t1.convergence
  assert.equal(checks * interval, t1.steps)
  assert.ok(t1.steps <= maxSteps)
  assert.equal(t1.converged, true)
  assert.ok(firstCheck && firstCheck.change > changeLimit)
  assert.equal(finalChecks.length, requiredConsecutive)
  for (const [i, { step, change, adjacentChange }] of finalChecks.entries()) {
    assert.equal(step, t1.steps - (requiredConsecutive - 1 - i) * interval)
    assert.ok(step >= minSteps && change < changeLimit && adjacentChange < changeLimit)
  }

  assert.equal(t1.profile.length, ny)
  let error = 0, norm = 0
  for (const [row, { y, expectedUx, ux, uy }] of t1.profile.entries()) {
    assert.equal(y, row + 0.5)
    const exact = 4 * peak * y * (ny - y) / ny ** 2
    assert.ok(Math.abs(expectedUx - exact) < 1e-15)
    error += (ux - exact) ** 2 + uy ** 2
    norm += exact ** 2
  }
  assert.ok(Math.abs(t1.relativeL2 - Math.sqrt(error / norm)) < 1e-14)
  assert.equal(t1.relativeL2Limit, 0.01)
  assert.ok(t1.relativeL2 < t1.relativeL2Limit, 'relative L2 = ' + t1.relativeL2)
  assert.equal(t1.passed, true)
})

test('T6 | fluid mass stays bounded at every step as a closed channel flow evolves', () => {
  const { nx, ny } = t6.parameters
  // The radius-three disk covers 32 cell centers. Initially rho=1 in each fluid cell.
  assert.ok(Math.abs(t6.initialMass - (nx * ny - 32)) < 1e-10)
  assert.ok(Math.abs(t6.probe.initialUx) > 0.01)
  assert.ok(Math.abs(t6.probe.initialUx - t6.probe.finalUx) > 1e-3)
  assert.equal(t6.steps, 1024)
  assert.equal(t6.sampleInterval, 1)
  assert.ok(t6.worstStep >= 0 && t6.worstStep <= t6.steps)
  assert.ok(Math.abs(t6.finalMass - t6.initialMass) / t6.initialMass <= t6.maxRelativeDrift)
  assert.equal(t6.relativeDriftLimit, 1e-10)
  assert.ok(t6.maxRelativeDrift < t6.relativeDriftLimit, 'maximum drift = ' + t6.maxRelativeDrift)
  assert.equal(t6.passed, true)
})
