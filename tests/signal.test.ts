import assert from 'node:assert/strict'
import test from 'node:test'
import { hannSpectrum, risingCrossings } from '../src/analysis/signal.ts'

function near(actual: number, expected: number, tolerance: number) {
  assert.ok(Math.abs(actual - expected) < tolerance, `expected ${actual} ≈ ${expected}`)
}

test('Rising crossings | remove DC, interpolate only negative to positive transitions and scale by dt', () => {
  // Mean = 100. The root is at sample 0.75, then 3.5. The falling crossing at 2.5 is excluded.
  const values = Object.freeze([97, 101, 102, 98, 102])
  assert.deepEqual(risingCrossings(values, 0.25), [0.1875, 0.875])
  assert.deepEqual(risingCrossings(values, 2), [1.5, 7])
  assert.deepEqual(risingCrossings([-1, 0, 0, 1, 0, 1, -1], 1), [1.5])
  assert.deepEqual(risingCrossings([0, 1, -1, 0], 1), [])
  assert.deepEqual(risingCrossings([-1, 0, 1], 1), [1])
})

test('Hann spectrum | every bin agrees with direct DFT, including DC and Nyquist', () => {
  // Use a different window expression and independent O(n²) DFT on odd and even sample counts.
  for (const values of [[2, 9, -4, 3, 0.5, 1, 0, 4, -1], [0, 1, 1, 1, 2, -3, -2, 4]]) {
    const n = values.length
    const mean = values.reduce((a, b) => a + b) / n
    const window = values.map((_, i) => Math.sin(Math.PI * i / (n - 1)) ** 2)
    const gain = window.reduce((a, b) => a + b)
    const { fftSize, amplitudes, duration, binHz } = hannSpectrum(values, 0.125)
    assert.equal(fftSize, n === 9 ? 32 : 16)
    assert.equal(duration, n * 0.125)
    assert.equal(binHz, 8 / fftSize)
    assert.equal(amplitudes.length, fftSize / 2 + 1)
    for (const [k, amplitude] of amplitudes.entries()) {
      let a = 0, b = 0
      for (let i = 0; i < n; i++) {
        const angle = 2 * Math.PI * i * k / fftSize
        const sample = (values[i]! - mean) * window[i]!
        a += sample * Math.cos(angle)
        b += sample * Math.sin(angle)
      }
      const oneSided = k === 0 || k === fftSize / 2 ? 1 : 2
      near(amplitude, oneSided * Math.hypot(a, b) / gain, 1e-13)
    }
  }
})

test('Off-grid sinusoid | crossing periods and the interpolated Hann peak recover frequency independently', () => {
  const dt = 0.003, frequency = 4.37
  const values = Array.from({ length: 1503 }, (_, i) => 17 + 2 * Math.sin(2 * Math.PI * frequency * i * dt + 0.37))
  const times = risingCrossings(values, dt)
  assert.equal(times.length, 19)
  const meanPeriod = (times.at(-1)! - times[0]!) / (times.length - 1)
  near(1 / meanPeriod, frequency, 1e-6)
  const { peakHz, binHz } = hannSpectrum(values, dt)
  assert.ok(peakHz !== null)
  near(peakHz, frequency, 0.001)
  const nearestBin = Math.round(frequency / binHz) * binHz
  assert.ok(Math.abs(peakHz - frequency) < Math.abs(nearestBin - frequency))
  near(hannSpectrum(values, dt * 2).peakHz!, peakHz / 2, 1e-13)
})

test('Nyquist sinusoid | no double counting or spurious shift to the adjacent FFT bin', () => {
  const values = Array.from({ length: 64 }, (_, i) => i % 2 ? 5 : -1)
  const { peakHz, amplitudes } = hannSpectrum(values, 0.01)
  assert.equal(peakHz, 50)
  near(amplitudes.at(-1)!, 3, 1e-13)
})

test('No signal | flat DC and a zero-energy tapered window have no dominant frequency', () => {
  const constant = new Array<number>(1003).fill(0.1)
  assert.deepEqual(risingCrossings(constant, 1), [])
  for (const values of [constant, [1, 0, 0, -1]]) {
    const { peakHz, amplitudes } = hannSpectrum(values, 1)
    assert.equal(peakHz, null)
    assert.ok(amplitudes.every(a => a === 0))
  }
})

test('Signal methods | reject invalid intervals, nonfinite samples and insufficient input', () => {
  for (const measure of [risingCrossings, hannSpectrum]) {
    for (const dt of [-1, 0, Infinity, NaN, Number.MAX_VALUE]) {
      assert.throws(() => measure([1, 2, 3, 4], dt), RangeError)
    }
    for (const bad of [Infinity, -Infinity, NaN]) {
      assert.throws(() => measure([1, bad, 3, 4], 1), RangeError)
    }
    assert.throws(() => measure([], 1), RangeError)
    assert.throws(() => measure([1], 1), RangeError)
  }
  assert.throws(() => hannSpectrum([1, 2, 3], 1), RangeError)
  assert.throws(() => hannSpectrum([1, 2, 3, 4], Number.MIN_VALUE), RangeError)
})
