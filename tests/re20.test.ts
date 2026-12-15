import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { classifyDrag, pressureDrop, runRe20 } from '../src/benchmarks/re20.ts'
import { dfgParameters } from '../src/solver/dfg.ts'
import { Flow } from '../src/solver/flow.ts'

test('T2 | convergence precedes the inclusive drag interval, regardless of pressure', () => {
  assert.equal(classifyDrag(false, 5.58), 'insufficient-evidence')
  assert.equal(classifyDrag(true, NaN), 'insufficient-evidence')
  for (const cd of [5.57, 5.58, 5.59]) assert.equal(classifyDrag(true, cd), 'within-reference')
  for (const cd of [5.569999, 5.590001]) assert.equal(classifyDrag(true, cd), 'outside-reference')
})

test('T2 | centerline extrapolation recovers an affine density drop in physical Pa', () => {
  for (const d of [10, 20, 30]) {
    const p = dfgParameters('2D-1', d)
    const result = pressureDrop(p, {
      at(x, y) {
        const X = (x + 0.5) * p.dx, Y = (y + 0.5) * p.dx
        assert.ok(X < 0.15 || X > 0.25)
        return { rho: 1.2 - 0.08 * X + 0.1 * Y, ux: 0, uy: 0 }
      },
    })
    assert.ok(Math.abs(result.frontRho - 1.208) < 1e-13)
    assert.ok(Math.abs(result.backRho - 1.2) < 1e-13)
    assert.ok(Math.abs(result.deltaPPa - 0.008 * 16 / 3) < 1e-13)
  }
})

test('T2 | startup changes inlet amplitude only and cannot bypass convergence', () => {
  const inlet = Float64Array.of(0.02, 0.06, 0.06, 0.02)
  const flow = new Flow({ nx: 10, ny: 4, nu: 0.05, inlet })
  for (const scale of [0, 0.25, 0.7, 1]) {
    flow.step(scale)
    inlet.forEach((u, y) => assert.ok(Math.abs(flow.at(0, y).ux - scale * u) < 1e-14))
  }
  assert.throws(() => flow.step(NaN), RangeError)
  assert.throws(() => runRe20({ rampBlocks: -1 }), RangeError)
  assert.throws(() => runRe20({ maxSteps: 0 }), RangeError)
  const r = runRe20({ diameter: 10, maxSteps: 800 })
  assert.equal(r.steps, 800)
  assert.equal(r.convergence.history.length, 1)
  assert.equal(r.convergence.history[0]?.stableBlocks, 0)
  assert.equal(r.converged, false)
  assert.equal(r.drag.cd, null)
  assert.equal(r.drag.window, null)
  assert.equal(r.drag.verdict, 'insufficient-evidence')
  assert.equal(r.pressure.reportOnly, true)
})

test('T2 | CLI writes parseable JSON on budget exhaustion and rejects invalid parameters', () => {
  const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/benchmark.ts', 're20', ...args],
    { cwd: new URL('../', import.meta.url), encoding: 'utf8' })
  const limited = run('--max-steps', '5', '--ramp-blocks', '0')
  assert.equal(limited.status, 3)
  const { t2 } = JSON.parse(limited.stdout)
  assert.equal(t2.setup.rampSteps, 0)
  assert.equal(t2.drag.verdict, 'insufficient-evidence')
  assert.equal(t2.steps, 5)
  assert.equal(run('--diameter', '21').status, 1)
  assert.equal(run('--speed', 'NaN').status, 1)
})

test('T2 | recompute the convergence decision and Cd mean from the archived blocks', () => {
  const files = ['d10-u05', 'd20-u05', 'd10-u05-ramp4', 'd20-u05-ramp4', 'd20-u035-ramp4']
  for (const suffix of files) {
    const json = readFileSync(new URL(`../records/re20-${suffix}.json`, import.meta.url), 'utf8')
    const { provenance, t2 } = JSON.parse(json) as {
      provenance: { codeDirty: boolean, commit: string }
      t2: ReturnType<typeof runRe20>
    }
    assert.equal(provenance.codeDirty, false)
    assert.match(provenance.commit, /^[0-9a-f]{40}$/)
    const { interval, minSteps, maxSteps, history } = t2.convergence
    const p = t2.parameters
    assert.equal(p.re, 20)
    assert.equal(history.length, Math.floor(t2.steps / interval))
    assert.equal(t2.simulatedSeconds, t2.steps * p.dt)
    assert.equal(t2.pressure.reportOnly, true)
    assert.ok(Math.abs(t2.diagnostics.finalCd - 2 * t2.diagnostics.finalFx / (p.meanSpeed ** 2 * p.diameter)) < 1e-12)
    let streak = 0
    for (const [i, b] of history.entries()) {
      assert.equal(b.step, (i + 1) * interval)
      assert.ok(b.cdMin <= b.cdMean && b.cdMean <= b.cdMax)
      const stable = i * interval >= minSteps && Math.max(b.velocityChange, b.adjacentChange) < 1e-5
        && b.cdMax - b.cdMin < 1e-4
      streak = stable ? streak + 1 : 0
      assert.equal(b.stableBlocks, streak)
      if (streak === 4) assert.equal(t2.steps, b.step)
    }
    assert.equal(t2.converged, streak === 4)
    if (t2.converged) {
      assert.equal(t2.drag.window?.firstStep, t2.steps - 4 * interval + 1)
      assert.equal(t2.drag.window?.lastStep, t2.steps)
      assert.equal(t2.drag.cd, history.slice(-4).reduce((s, b) => s + b.cdMean, 0) / 4)
    } else {
      assert.equal(t2.steps, maxSteps)
      assert.equal(t2.drag.cd, null)
      assert.equal(t2.drag.window, null)
    }
    assert.equal(t2.drag.verdict, classifyDrag(t2.converged, t2.drag.cd ?? NaN))
    assert.equal(t2.drag.passed, t2.drag.verdict === 'within-reference')
  }
})
