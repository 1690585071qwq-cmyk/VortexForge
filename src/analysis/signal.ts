// Subtract a fixed offset before averaging. In particular a constant such as
// 0.1 must produce exactly zero, even for a long record with a nonzero mean.
function centered(values: readonly number[], dt: number, minimum: number): Float64Array {
  if (values.length < minimum) throw new RangeError('Expected at least ' + minimum + ' samples')
  if (!(dt > 0 && Number.isFinite(dt * values.length))) {
    throw new RangeError('Expected a finite positive sampling interval and duration')
  }
  const samples = new Float64Array(values.length)
  const origin = values[0]!
  let sum = 0, correction = 0
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) throw new RangeError('Expected finite samples')
    const delta = values[i]! - origin
    if (!Number.isFinite(delta)) throw new RangeError('Sample difference overflow')
    samples[i] = delta
    const term = delta - correction
    const next = sum + term
    correction = (next - sum) - term
    sum = next
  }
  if (!Number.isFinite(sum)) throw new RangeError('Sample sum overflow')
  const mean = sum / samples.length
  for (let i = 0; i < samples.length; i++) samples[i] = samples[i]! - mean
  return samples
}

/** Rising crossings in seconds from sample 0, with a strictly negative and positive side. */
export function risingCrossings(values: readonly number[], dt: number): number[] {
  const samples = centered(values, dt, 2)
  const times: number[] = []
  let previous = -1
  for (let i = 0; i < samples.length; i++) {
    const b = samples[i]!
    if (b === 0) continue
    if (previous >= 0 && samples[previous]! < 0 && b > 0) {
      const a = samples[previous]!
      // A zero plateau between opposite signs contributes one crossing at its midpoint.
      const index = i === previous + 1 ? previous - a / (b - a) : (previous + i) / 2
      times.push(index * dt)
    }
    previous = i
  }
  return times
}

/** In-place radix-2 FFT of a zero-padded real signal. Returns the imaginary part. */
function fft(real: Float64Array) {
  const n = real.length
  const imag = new Float64Array(n)
  // The imaginary part is all zero at the bit-reversal stage.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) {
      const temp = real[i]!
      real[i] = real[j]!
      real[j] = temp
    }
  }
  for (let width = 2; width <= n; width *= 2) {
    const half = width / 2
    for (let k = 0; k < half; k++) {
      const angle = -2 * Math.PI * k / width
      const c = Math.cos(angle), s = Math.sin(angle)
      for (let i = k; i < n; i += width) {
        const j = i + half
        const re = c * real[j]! - s * imag[j]!
        const im = s * real[j]! + c * imag[j]!
        real[j] = real[i]! - re
        imag[j] = imag[i]! - im
        real[i] = real[i]! + re
        imag[i] = imag[i]! + im
      }
    }
  }
  return imag
}

// Three-point parabolic interpolation on log magnitude, before single-sided scaling.
// https://www.dsprelated.com/freebooks/sasp/Peak_Detection_Steps_3.html (H.6)
function peakIndex(magnitudes: readonly number[]): number | null {
  let k = 1 // Skip DC, which can be nonzero after tapering.
  for (let i = 2; i < magnitudes.length; i++) {
    if (magnitudes[i]! > magnitudes[k]!) k = i
  }
  const center = magnitudes[k]!
  if (center === 0) return null
  if (k === magnitudes.length - 1) return k
  const left = magnitudes[k - 1]!, right = magnitudes[k + 1]!
  if (left > center || left === 0 || right === 0) return k
  const a = Math.log(left) - Math.log(center)
  const b = Math.log(right) - Math.log(center)
  return a + b < 0 ? k + 0.5 * (a - b) / (a + b) : k
}

/**
 * Single-sided amplitudes from DC to Nyquist. Sample i is at i·dt, duration is N·dt.
 * Zero padding refines the frequency grid. Neither binHz nor 1/duration is an error bar.
 */
export function hannSpectrum(values: readonly number[], dt: number) {
  const n = values.length
  const fftSize = 2 ** (Math.ceil(Math.log2(n)) + 1)
  if (fftSize >= 2 ** 31) throw new RangeError('Signal exceeds the FFT index range')
  const samples = centered(values, dt, 4)
  const binHz = 1 / (dt * fftSize)
  if (!(binHz > 0 && Number.isFinite(0.5 / dt))) throw new RangeError('Invalid frequency range')
  const real = new Float64Array(fftSize)
  let gain = 0
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1))
    gain += w
    real[i] = samples[i]! * w
  }
  const imag = fft(real)
  const nyquist = fftSize / 2
  const amplitudes = Array.from({ length: nyquist + 1 }, (_, k) => {
    const magnitude = Math.hypot(real[k]!, imag[k]!) / gain
    if (!Number.isFinite(magnitude)) throw new RangeError('Spectrum overflow')
    return magnitude
  })
  const peak = peakIndex(amplitudes)
  // Only interior positive frequencies have a separate negative-frequency counterpart.
  for (let k = 1; k < nyquist; k++) amplitudes[k] = amplitudes[k]! * 2
  return { peakHz: peak === null ? null : peak * binHz, binHz, duration: n * dt, fftSize, amplitudes }
}
