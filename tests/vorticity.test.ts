import assert from 'node:assert/strict'
import test from 'node:test'
import { vorticitySnapshot } from '../src/solver/vorticity.ts'

test('Vorticity | rigid rotation has signed curl 2Ω, including edges and cylinder neighbors', () => {
  const nx = 7, ny = 5
  const solid = new Uint8Array(nx * ny)
  solid[2 * nx + 3] = 1
  for (const omega of [-0.002, 0, 0.002]) {
    const at = (x: number, y: number) => {
      assert.equal(solid[x + nx * y], 0)
      return { rho: 1, ux: 0.03 - omega * y, uy: omega * x }
    }
    const field = vorticitySnapshot({ nx, ny, at }, solid, 20, 0.05)
    assert.equal(field.unresolvedFluidCells, 0)
    assert.equal(field.values.length, nx * ny)
    for (const [k, v] of field.values.entries()) {
      if (solid[k]) assert.equal(v, null)
      else assert.ok(v !== null && Math.abs(v - 2 * omega * 20 / 0.05) < 1e-13)
    }
  }
})

test('Vorticity | quadratic velocities distinguish centered and one-sided slopes in bottom-up order', () => {
  const nx = 5, ny = 3
  const solid = new Uint8Array(nx * ny)
  solid[nx + 2] = 1
  const at = (x: number, y: number) => ({ rho: 1, ux: y * y / 512, uy: x * x / 256 })
  const field = vorticitySnapshot({ nx, ny, at }, solid, 16, 1 / 32)
  // In the interior the scaled curl is 4x − 2y. At x=2 the top and bottom
  // cells have no fluid neighbor in y, so those derivatives are unresolved.
  assert.equal(field.unresolvedFluidCells, 2)
  assert.deepEqual(field.values, [
    1, 3, null, 11, 13,
    0, 0, null, 12, 12,
    -1, 1, null, 9, 11,
  ])
})

test('Vorticity | invalid scales, masks and non-finite velocities cannot enter JSON as missing data', () => {
  const grid = { nx: 4, ny: 3, at: () => ({ rho: 1, ux: NaN, uy: 0 }) }
  const solid = new Uint8Array(12)
  assert.throws(() => vorticitySnapshot(grid, solid.slice(1), 20, 0.05), /mask/)
  assert.throws(() => vorticitySnapshot(grid, solid, 20, 0), /scale/)
  assert.throws(() => vorticitySnapshot(grid, solid, Infinity, 0.05), /scale/)
  assert.throws(() => vorticitySnapshot(grid, solid, 20, 0.05), /velocity/)
})
