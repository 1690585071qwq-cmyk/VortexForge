import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeWindow } from '../src/analysis/evidence.ts'

// T4 is independent of LBM. Use a nonzero step origin and sample every fourth solver step.
const rate = 600
const start = 12 * rate, end = 18 * rate

function synthetic(hz = 3) {
  const cl: number[] = [], cd: number[] = []
  for (let i = 0; i < end; i++) {
    const t = i / rate
    const phase = 2 * Math.PI * hz * t
    const transient = Math.max(0, 1 - t / 3)
    cl.push((1 - 0.45 * transient) * Math.cos(phase) + 0.6 * transient)
    cd.push(3.2 + 0.03 * Math.cos(2 * phase) + 0.24 * transient)
  }
  return { cl, cd, dt: 1 / 2400, firstStep: 1200, sampleEvery: 4, diameter: 0.1, meanSpeed: 1, warmupEnd: 3.5 }
}

function near(value: number | null, expected: number, tolerance = 1e-10) {
  assert.ok(value !== null && Math.abs(value - expected) < tolerance, `expected ${value} ≈ ${expected}`)
}

function expectInsufficient(result: ReturnType<typeof analyzeWindow>) {
  for (const metric of Object.values(result.metrics)) {
    assert.equal(metric.verdict, 'insufficient-evidence')
    assert.ok(metric.reasons.length > 0)
  }
}

test('T4 | the same transient signal is insufficient over 1 s and recovers 3 Hz over 6 s', () => {
  const input = synthetic()
  const short = analyzeWindow(input, end - rate, end)
  assert.equal(short.stability.confirmed, true)
  assert.equal(short.cycles.length, 2)
  expectInsufficient(short)
  for (const metric of Object.values(short.metrics)) {
    assert.ok(metric.reasons.some(reason => reason.includes('2') && reason.includes('8')))
  }

  const long = analyzeWindow(input, start, end)
  assert.equal(long.stability.confirmed, true)
  assert.equal(long.stability.blocks.length, 3)
  assert.equal(long.range.firstStep, 30000)
  assert.equal(long.range.lastStep, 44396)
  near(long.range.firstSeconds, 12.5)
  near(long.range.lastSeconds, 18.5 - 1 / rate)
  near(long.spectrum.duration, 6)
  assert.equal(long.cycles.length, 17)
  near(long.cycles[0]!.startSeconds, 12.75)
  near(long.frequency.crossingHz, 3)
  near(long.frequency.fftHz, 3, 0.001)
  for (const cycle of long.cycles) {
    assert.equal(cycle.count, 200)
    near(cycle.period, 1 / 3)
    near(cycle.st, 0.3)
    near(cycle.clMax, 1)
    near(cycle.cdMax, 3.23)
  }
  near(long.metrics.st.value, 0.3)
  near(long.metrics.cdMax.value, 3.23)
  near(long.metrics.clMax.value, 1)
  for (const metric of Object.values(long.metrics)) assert.equal(metric.verdict, 'within-reference')

  // Preserve all physical times when changing solver step size and stride together.
  const finer = analyzeWindow({ ...input, dt: 1 / 4800, sampleEvery: 8, firstStep: 2400 }, start, end)
  near(finer.frequency.crossingHz, 3)
  near(finer.frequency.fftHz, 3, 0.001)
  near(finer.metrics.st.value, 0.3)
  near(finer.cycles[0]!.startSeconds, 12.75)
})

test('T4 | negative lift troughs are not positive maxima', () => {
  const input = synthetic()
  input.cl = input.cl.map(v => 1.2 * v - 0.2) // Min −1.4, max +1.
  const { cycles, metrics } = analyzeWindow(input, start, end)
  near(metrics.clMax.value, 1)
  assert.equal(metrics.clMax.verdict, 'within-reference')
  for (const cycle of cycles) near(cycle.clMax, 1)
})

test('T4 | extra upward crossings conflict with the dominant frequency in a two-tone lift signal', () => {
  const input = synthetic()
  for (let i = start; i < end; i++) {
    const phase = 2 * Math.PI * 3 * i / rate + 0.15
    input.cl[i] = Math.sin(phase) + 0.7 * Math.sin(2 * phase)
  }
  const result = analyzeWindow(input, start, end)
  near(result.frequency.crossingHz, 6, 0.001)
  near(result.frequency.fftHz, 3, 0.001)
  assert.ok(result.stability.confirmed && result.cycles.length > 8)
  expectInsufficient(result)
  assert.ok(result.metrics.st.reasons.some(r => r.includes('FFT') && r.includes('3%')))
})

test('T4 | changing Cd baseline with constant maxima invalidates just the drag estimate', () => {
  const input = synthetic()
  for (let i = start; i < end; i++) {
    input.cd[i] = 3.23 - (0.03 + 0.8 * (i - start) / (end - start)) * (1 - Math.cos(12 * Math.PI * i / rate))
  }
  const { metrics } = analyzeWindow(input, start, end)
  near(metrics.cdMax.value, 3.23)
  assert.equal(metrics.cdMax.verdict, 'insufficient-evidence')
  assert.ok(metrics.cdMax.reasons.some(s => s.includes('滑动均值')))
  assert.equal(metrics.st.verdict, 'within-reference')
  assert.equal(metrics.clMax.verdict, 'within-reference')
})

test('T4 | eight complete cycles suffice, but seven or a constant signal do not', () => {
  const input = synthetic()
  const eight = analyzeWindow(input, end - 3 * rate, end)
  assert.equal(eight.cycles.length, 8)
  assert.equal(eight.metrics.st.verdict, 'within-reference')
  const seven = analyzeWindow(input, end - 8 * rate / 3, end)
  assert.equal(seven.cycles.length, 7)
  expectInsufficient(seven)
  input.cl.fill(0.1, start)
  const flat = analyzeWindow(input, start, end)
  assert.equal(flat.frequency.crossingHz, null)
  assert.equal(flat.metrics.st.value, null)
  expectInsufficient(flat)
})

test('T4 | partial cycles at both edges cannot contribute force maxima', () => {
  const input = synthetic()
  for (const i of [start, end - 1]) {
    input.cl[i] = 2
    input.cd[i] = 4
  }
  const { cycles, metrics } = analyzeWindow(input, start, end)
  assert.equal(cycles.length, 17)
  near(metrics.clMax.value, 1)
  near(metrics.cdMax.value, 3.23)
})

test('T4 | a stable deviation in just one metric does not change either other verdict', () => {
  for (const target of ['st', 'cdMax', 'clMax'] as const) {
    const input = synthetic(target === 'st' ? 19 / 6 : 3)
    if (target === 'cdMax') input.cd = input.cd.map(v => v + 0.02)
    if (target === 'clMax') input.cl = input.cl.map(v => v * 0.96)
    const { metrics } = analyzeWindow(input, start, end)
    for (const [key, metric] of Object.entries(metrics)) {
      assert.equal(metric.verdict, key === target ? 'outside-reference' : 'within-reference', target + ' → ' + key)
    }
  }
})

test('T4 | cycle maxima straddling the Cd upper boundary are inconclusive', () => {
  const input = synthetic()
  input.cd = input.cd.map((v, i) => v + (i >= 13 * rate && i < 14 * rate ? 0.012 : 0.008))
  const { metrics, cycles } = analyzeWindow(input, start, end)
  near(Math.min(...cycles.map(c => c.cdMax)), 3.238)
  near(metrics.cdMax.value, 3.242)
  assert.ok(metrics.cdMax.split && metrics.cdMax.split.relative < 0.005)
  assert.equal(metrics.cdMax.verdict, 'insufficient-evidence')
  assert.deepEqual(metrics.cdMax.reasons, ['逐周期范围 [3.238, 3.242] 跨越参考上界 3.24。'])
  assert.equal(metrics.st.verdict, 'within-reference')
  assert.equal(metrics.clMax.verdict, 'within-reference')
})

test('T4 | cycle ranges identify both boundaries and retain precision near a crossing', () => {
  const drag = (min: number, max: number) => {
    const input = synthetic()
    input.cd.fill(min, start)
    input.cd.fill(max, 13 * rate, 14 * rate)
    const { cdMax } = analyzeWindow(input, start, end).metrics
    assert.deepEqual(cdMax.cycleRange, { min, max })
    return cdMax
  }
  const both = drag(3.2187654321, 3.24123456789)
  assert.equal(both.verdict, 'insufficient-evidence')
  assert.ok(both.reasons.includes('逐周期范围 [3.21877, 3.24123] 跨越参考下界 3.22、上界 3.24。'))
  const nearLow = drag(3.21999998, 3.22)
  assert.equal(nearLow.verdict, 'insufficient-evidence')
  assert.deepEqual(nearLow.reasons, ['逐周期范围 [3.21999998, 3.22] 跨越参考下界 3.22。'])
  assert.ok(!drag(3.22, 3.24).reasons.some(reason => reason.includes('跨越')))
})

test('T4 | Cd subwindows can disagree by more than 0.5% even when all maxima are in range', () => {
  const input = synthetic()
  input.cd = input.cd.map((v, i) => v + (i < 15 * rate ? -0.0098 : 0.0098))
  const { metrics, cycles } = analyzeWindow(input, start, end)
  assert.ok(cycles.every(c => c.cdMax > 3.22 && c.cdMax < 3.24))
  near(metrics.cdMax.value, 3.2398)
  assert.ok(metrics.cdMax.split && metrics.cdMax.split.relative > 0.005)
  assert.equal(metrics.cdMax.verdict, 'insufficient-evidence')
  assert.ok(metrics.cdMax.reasons.length > 0)
  assert.equal(metrics.st.verdict, 'within-reference')
  assert.equal(metrics.clMax.verdict, 'within-reference')
})

test('T4 | a perfect 6 s signal cannot substitute for missing or unsettled prior history', () => {
  const input = synthetic()
  const cropped = {
    ...input, cl: input.cl.slice(start), cd: input.cd.slice(start),
    firstStep: input.firstStep + start * input.sampleEvery,
  }
  const missing = analyzeWindow(cropped, 0, end - start)
  const cl = input.cl.map((v, i) => i >= 10 * rate && i < start ? v * 0.4 : v)
  const changing = analyzeWindow({ ...input, cl }, start, end)
  for (const result of [missing, changing]) {
    near(result.frequency.crossingHz, 3)
    assert.equal(result.cycles.length, 17)
    assert.equal(result.stability.confirmed, false)
    expectInsufficient(result)
  }
})
