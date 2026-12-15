import test from 'node:test'
import assert from 'node:assert/strict'
import { CX, CY, OPP, Q, WEIGHTS, CS2, equilibrium, moments } from '../src/solver/lattice.ts'
import { MAGIC, collideTRT, trtRates } from '../src/solver/collision.ts'
import { runT0 } from '../src/solver/self-check.ts'

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) <= 32 * Number.EPSILON, 'expected ' + actual + ' ≈ ' + expected)
}

test('T0 | 9 unique directions and exact integer weights, opposite pairs and moments', () => {
  const vectors = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]]
  assert.equal(Q, 9)
  assert.equal(CS2, 1 / 3)
  assert.deepEqual(CX.map((x, i) => [x, CY[i]]), vectors)
  assert.deepEqual(OPP, [0, 3, 4, 1, 2, 7, 8, 5, 6])
  const weights = WEIGHTS.map(w => 36 * w)
  assert.deepEqual(weights, [16, 4, 4, 4, 4, 1, 1, 1, 1])
  for (let i = 0; i < Q; i++) {
    const j: number = OPP[i]!
    assert.equal(OPP[j], i)
    assert.equal(CX[i]! + CX[j]!, 0)
    assert.equal(CY[i]! + CY[j]!, 0)
    assert.equal(WEIGHTS[i], WEIGHTS[j])
  }
  // Scale the sums by 36 to test exact integer identities, independent of the UI tolerance.
  const moment = (a: number, b: number) =>
    weights.reduce((s, w, i) => s + w * CX[i]! ** a * CY[i]! ** b, 0)
  assert.equal(moment(0, 0), 36)
  for (const [a, b] of [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [3, 1], [1, 3]] as const) {
    assert.equal(moment(a, b), 0)
  }
  assert.equal(moment(2, 0), 12)
  assert.equal(moment(0, 2), 12)
  assert.equal(moment(4, 0), 12)
  assert.equal(moment(0, 4), 12)
  assert.equal(moment(2, 2), 4)
})

test('T0 | equilibrium density, velocity and stress tensor across flow directions', () => {
  for (const rho of [0.88, 1, 1.15]) {
    for (const ux of [-0.08, 0, 0.03]) {
      for (const uy of [-0.035, 0, 0.09]) {
        const f = equilibrium(rho, ux, uy)
        const m = moments(f)
        near(m.rho, rho)
        near(m.ux, ux)
        near(m.uy, uy)
        const second = (a: readonly number[], b: readonly number[]) =>
          f.reduce((s, fi, i) => s + fi * a[i]! * b[i]!, 0)
        near(second(CX, CX), rho * (1 / 3 + ux ** 2))
        near(second(CY, CY), rho * (1 / 3 + uy ** 2))
        near(second(CX, CY), rho * ux * uy)
        const before = f.slice()
        collideTRT(f, trtRates(0.01))
        f.forEach((fi, i) => near(fi, before[i]!))
      }
    }
  }
})

test('T0 | TRT matches the independent even/odd update and conserves mass and momentum', () => {
  assert.equal(MAGIC, 3 / 16)
  // Explicit raw moments here avoid reusing the solver's indexing or moments().
  const raw = (f: Float64Array) => {
    const rho = f.reduce((a, b) => a + b, 0)
    const x = f[1]! - f[3]! + f[5]! - f[6]! - f[7]! + f[8]!
    const y = f[2]! - f[4]! + f[5]! + f[6]! - f[7]! - f[8]!
    return { rho, x, y }
  }
  for (const nu of [0.01, 0.05, 0.13]) {
    const rates = trtRates(nu)
    const plus = 0.5 + 3 * nu
    const minus = 0.5 + (3 / 16) / (3 * nu)
    near(rates.tauPlus, plus)
    near(rates.tauMinus, minus)
    near(rates.omegaPlus, 1 / plus)
    near(rates.omegaMinus, 1 / minus)
    const f = Float64Array.of(0.48, 0.111, 0.093, 0.105, 0.104, 0.035, 0.026, 0.027, 0.029)
    const before = raw(f)
    const eq = equilibrium(before.rho, before.x / before.rho, before.y / before.rho)
    const delta = f.map((v, i) => v - eq[i]!)
    const expected = f.map((fi, i) => {
      const d = delta[i]!, opposite = delta[OPP[i]!]!
      return fi - (d + opposite) / (2 * plus) - (d - opposite) / (2 * minus)
    })
    collideTRT(f, rates)
    f.forEach((v, i) => near(v, expected[i]!))
    const after = raw(f)
    near(after.rho, before.rho)
    near(after.x, before.x)
    near(after.y, before.y)
  }
})

test('T0 | a cell update respects the supplied offset and leaves neighbors untouched', () => {
  const cells = new Float64Array(3 * Q).fill(7)
  equilibrium(1.1, 0.04, 0.01, cells, Q)
  near(moments(cells, Q).ux, 0.04)
  cells[Q + 3] = cells[Q + 3]! + 0.01
  const isolated = cells.slice(Q, 2 * Q)
  const rates = trtRates(0.05)
  collideTRT(isolated, rates)
  collideTRT(cells, rates, Q)
  assert.deepEqual(cells.slice(Q, 2 * Q), isolated)
  assert.ok(cells.slice(0, Q).every(v => v === 7))
  assert.ok(cells.slice(2 * Q).every(v => v === 7))
})

test('T0 | invalid inputs fail explicitly before modifying a cell', () => {
  for (const x of [0, -1, NaN, Infinity]) {
    assert.throws(() => trtRates(x), RangeError)
    assert.throws(() => equilibrium(x, 0, 0), RangeError)
  }
  assert.throws(() => equilibrium(1, NaN, 0), RangeError)
  const f = new Float64Array(Q)
  for (const index of [-1, 0.5, 1]) {
    assert.throws(() => equilibrium(1, 0, 0, f, index), RangeError)
  }
  assert.throws(() => collideTRT(f, trtRates(0.01)), RangeError)
  assert.deepEqual(f, new Float64Array(Q))
})

test('T0 | shared Node / Worker report has six measured results', () => {
  const report = runT0()
  assert.deepEqual(report.map(r => r.id), ['weights', 'opposite', 'isotropy', 'equilibrium', 'relaxation', 'collision'])
  for (const r of report) {
    assert.ok(r.passed && r.residual !== null && r.residual <= r.tolerance, r.label)
  }
})
