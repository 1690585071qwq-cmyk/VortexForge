import assert from 'node:assert/strict'
import test from 'node:test'
import { Sandbox, SANDBOX } from '../src/sandbox.ts'
import { Flow } from '../src/solver/flow.ts'

const { nx, ny, diameter, meanSpeed, minRe, maxRe, defaultRe } = SANDBOX

test('Sandbox | paused strokes fill gaps, erase locally and keep both open ends clear', () => {
  const box = new Sandbox()
  box.clear()
  box.stroke(-5, 10, nx + 5, 10, 'draw', 2)
  box.stroke(50, 10, 50, 10, 'erase', 1)
  const frame = box.frame(0)
  assert.equal(frame.steps, 0)
  assert.equal(frame.recoveries, 0)
  for (let x = 0; x < nx; x++) {
    const drawn = x >= 2 && x < nx - 2
    assert.equal(frame.solid[x + 10 * nx], Number(drawn && Math.abs(x - 50) > 1))
    assert.equal(frame.solid[x + 12 * nx], Number(drawn))
    assert.equal(frame.solid[x + 13 * nx], 0)
  }
  box.clear()
  assert.ok(box.frame(0).solid.every(cell => cell === 0))
})

test('Sandbox | Re endpoints change relaxation and reset discards pending edits', () => {
  const box = new Sandbox()
  const initial = box.frame(0)
  assert.equal(initial.re, defaultRe)
  assert.ok(initial.solid.some(Boolean))
  for (const re of [minRe, maxRe]) {
    box.setRe(re)
    const frame = box.frame(1)
    assert.equal(frame.re, re)
    assert.ok(Math.abs(frame.tauPlus - (0.5 + 3 * meanSpeed * diameter / re)) < 1e-12)
    assert.deepEqual(frame.solid, initial.solid)
  }
  box.clear()
  box.reset()
  assert.deepEqual(box.frame(0), initial)
})

for (const fault of ['NaN population', 'high-speed divergence'] as const) {
  test(`Sandbox | ${fault} restores the default flow and resumes stepping`, () => {
    let inject = false
    const box = new Sandbox(options => {
      if (!inject) return new Flow(options)
      inject = false
      if (fault === 'NaN population') {
        const flow = new Flow(options)
        flow['current'][0] = NaN
        return flow
      }
      const inlet = options.inlet!.map(u => u * 0.35 / meanSpeed)
      return new Flow({ ...options, inlet, nu: 0.0001, initialVelocity: (_, y) => [inlet[y]!, 0] })
    })
    const initial = box.frame(0)
    box.setRe(maxRe)
    inject = true
    if (fault === 'high-speed divergence') assert.equal(box.frame(0).recoveries, 0)
    const recovered = box.frame(8)
    assert.match(recovered.lastRecovery ?? '', /Invalid density at/)
    assert.deepEqual(recovered, { ...initial, recoveries: 1, lastRecovery: recovered.lastRecovery })

    const resumed = box.frame(20)
    assert.equal(resumed.recoveries, 1)
    assert.equal(resumed.steps, 20)
    assert.equal(resumed.values.length, nx * ny)
    assert.ok(resumed.values.every((v, k) => resumed.solid[k] ? v === null : Number.isFinite(v)))
  })
}

test('Sandbox | invalid controls are rejected without triggering recovery', () => {
  const box = new Sandbox()
  const initial = box.frame(0)
  for (const re of [NaN, Infinity, minRe - 1, maxRe + 1]) assert.throws(() => box.setRe(re), RangeError)
  for (const steps of [NaN, -1, 0.5, 21]) assert.throws(() => box.frame(steps), RangeError)
  for (const radius of [NaN, 0, 9]) assert.throws(() => box.stroke(0, 0, 5, 5, 'draw', radius), RangeError)
  assert.throws(() => box.stroke(0, 0, Infinity, 1, 'erase'), RangeError)
  assert.throws(() => box.stroke(0, 0, 5, 5, 'fill' as 'draw'), RangeError)
  assert.deepEqual(box.frame(0), initial)
})
