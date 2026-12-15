import assert from 'node:assert/strict'
import test from 'node:test'
import { collideTRT, trtRates } from '../src/solver/collision.ts'
import { Flow } from '../src/solver/flow.ts'
import { CX, CY, OPP, Q, equilibrium, moments } from '../src/solver/lattice.ts'

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `expected ${actual} ≈ ${expected}`)
}

test('Flow | a single solid cell receives twice the incoming momentum, excluding channel walls', () => {
  const nx = 9, ny = 7, solid = new Uint8Array(nx * ny)
  solid[3 * nx + 4] = 1
  const flow = new Flow({ nx, ny, nu: 0.05, solid, initialVelocity: () => [0.03, -0.02] })
  assert.equal(flow.steps, 0)
  near(flow.mass(), nx * ny - 1)
  flow.step()
  // Each of the eight incoming directions contributes 2 fᵢ cᵢ. At equilibrium their sum is 2 ρ u.
  near(flow.fx, 0.06)
  near(flow.fy, -0.04)
})

test('Flow | compare each step with explicit periodic streaming, bounce-back and single-cell TRT', () => {
  const nx = 11, ny = 8, nu = 0.037
  const solid = new Uint8Array(nx * ny)
  solid[3 * nx + 4] = solid[3 * nx + 5] = solid[4 * nx + 4] = 1
  const initialVelocity = (x: number, y: number): [number, number] =>
    [0.02 + 0.002 * x - 0.001 * y, -0.01 + 0.003 * y - 0.002 * x]
  const flow = new Flow({ nx, ny, nu, solid, initialVelocity })
  const rates = trtRates(nu)
  let cells = Array.from(solid, (_, p) => equilibrium(1, ...initialVelocity(p % nx, Math.floor(p / nx))))
  for (let step = 1; step <= 12; step++) {
    const next = cells.map(() => new Float64Array(Q))
    let fx = 0, fy = 0
    // Push populations one link at a time, without the optimized kernel's indexing.
    for (const [p, cell] of cells.entries()) {
      if (solid[p]) continue
      for (let i = 0; i < Q; i++) {
        const dx = CX[i]!, dy = CY[i]!
        const x = (p % nx + dx + nx) % nx
        const y = Math.floor(p / nx) + dy
        const q = y * nx + x
        if (y < 0 || y >= ny || solid[q]) {
          next[p]![OPP[i]!] = cell[i]!
          if (solid[q]) {
            fx += 2 * cell[i]! * dx
            fy += 2 * cell[i]! * dy
          }
        } else {
          next[q]![i] = cell[i]!
        }
      }
    }
    flow.step()
    assert.equal(flow.steps, step)
    near(flow.fx, fx)
    near(flow.fy, fy)
    for (const [p, cell] of next.entries()) {
      if (solid[p]) continue
      collideTRT(cell, rates)
      const expected = moments(cell)
      const actual = flow.at(p % nx, Math.floor(p / nx))
      near(actual.rho, expected.rho)
      near(actual.ux, expected.ux)
      near(actual.uy, expected.uy)
    }
    cells = next
  }
})

test('Flow | imposed velocity and pressure hold at the open ends, including corner cells', () => {
  const nx = 13, ny = 7
  const inlet = Float64Array.of(0.005, 0.012, 0.02, 0.025, 0.022, 0.013, 0.006)
  const flow = new Flow({ nx, ny, nu: 0.06, inlet, initialVelocity: () => [0, 0] })
  for (let step = 1; step <= 80; step++) {
    flow.step()
    for (let y = 0; y < ny; y++) {
      const left = flow.at(0, y)
      near(left.ux, inlet[y]!)
      near(left.uy, 0)
      if (step === 1) near(left.rho, 1 / (1 - inlet[y]!))
      const right = flow.at(nx - 1, y)
      near(right.rho, 1)
      near(right.uy, 0)
    }
    near(flow.fx, 0)
    near(flow.fy, 0)
  }
})

test('Flow | reject malformed profiles, incompatible masks and probes outside the fluid', () => {
  const grid = { nx: 8, ny: 4, nu: 0.05 }
  const inlet = new Float64Array(grid.ny)
  const solid = new Uint8Array(grid.nx * grid.ny)
  assert.throws(() => new Flow({ ...grid, inlet: inlet.slice(1) }), RangeError)
  assert.throws(() => new Flow({ ...grid, inlet: Float64Array.of(0, NaN, 0, 0) }), RangeError)
  assert.throws(() => new Flow({ ...grid, solid: solid.slice(1) }), RangeError)
  solid[grid.nx] = 1
  assert.throws(() => new Flow({ ...grid, inlet, solid }), RangeError)
  const flow = new Flow({ ...grid, solid })
  assert.throws(() => flow.at(0, 1), RangeError)
  assert.throws(() => flow.at(grid.nx, 0), RangeError)
  assert.throws(() => flow.at(1, 0.5), RangeError)
})
