import { hannSpectrum, risingCrossings } from './signal.ts'
import { rules, type Metric, type Verdict } from './rules.ts'

export interface Signal {
  cl: readonly number[]
  cd: readonly number[]
  dt: number // seconds per solver step
  sampleEvery: number
  firstStep: number
  diameter: number // metres
  meanSpeed: number // metres per second
  warmupEnd: number // seconds
}

function checkInput(s: Signal, start: number, end: number) {
  if (s.cd.length !== s.cl.length || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)
    || start < 0 || end > s.cl.length || end - start < 4)
    throw new RangeError('Expected aligned Cd/Cl and at least four samples in [start,end)')
  if (![s.dt, s.diameter, s.meanSpeed].every(x => x > 0 && Number.isFinite(x))
    || !Number.isSafeInteger(s.firstStep) || s.firstStep < 0
    || !Number.isSafeInteger(s.sampleEvery) || s.sampleEvery < 1
    || !(s.warmupEnd >= 0 && Number.isFinite(s.warmupEnd))
    || !Number.isSafeInteger(s.firstStep + (end - 1) * s.sampleEvery)
    || !Number.isFinite((s.firstStep + (end - 1) * s.sampleEvery) * s.dt))
    throw new RangeError('Invalid physical time base or velocity/diameter')
}

function range(s: Signal, start: number, end: number) {
  const firstStep = s.firstStep + start * s.sampleEvery
  const lastStep = s.firstStep + (end - 1) * s.sampleEvery
  return { start, end, firstStep, lastStep, samples: end - start, firstSeconds: firstStep * s.dt, lastSeconds: lastStep * s.dt }
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
const span = (v: number[]) => Math.max(...v) - Math.min(...v)
const percent = (x: number) => Number((100 * x).toPrecision(5)) + '%'

/** Only complete intervals between two rising crossings. The peaks use original signed data. */
function extract(s: Signal, start: number, end: number) {
  const cl = s.cl.slice(start, end), cd = s.cd.slice(start, end)
  if (cd.some(x => !Number.isFinite(x))) throw new RangeError('Invalid Cd sample')
  const dt = s.sampleEvery * s.dt
  const t0 = (s.firstStep + start * s.sampleEvery) * s.dt
  const crossings = risingCrossings(cl, dt)
  // Keep half-open periods consecutive when a crossing is exactly on the sampling grid
  // but round-off places it a few ulps above an integer sample index.
  const ceilIndex = (time: number) => Math.ceil(time / dt - 16 * Number.EPSILON * cl.length)
  const cycles = []
  for (let i = 1; i < crossings.length; i++) {
    const a = crossings[i - 1]!, b = crossings[i]!, period = b - a
    const first = ceilIndex(a), stop = ceilIndex(b)
    let cdMax = -Infinity, clMax = -Infinity, clMin = Infinity, cdSum = 0, clSum = 0
    for (let j = first; j < stop; j++) {
      cdMax = Math.max(cdMax, cd[j]!)
      clMax = Math.max(clMax, cl[j]!)
      clMin = Math.min(clMin, cl[j]!)
      cdSum += cd[j]!
      clSum += cl[j]!
    }
    const count = stop - first
    cycles.push({
      startSeconds: a + t0, endSeconds: b + t0, period, count, st: s.diameter / (s.meanSpeed * period),
      clMax, cdMax, clMin, cdMean: cdSum / count, clMean: clSum / count,
    })
  }
  return cycles
}

type Cycle = ReturnType<typeof extract>[number]

function block(cycles: Cycle[]) {
  return {
    startSeconds: cycles[0]!.startSeconds, endSeconds: cycles.at(-1)!.endSeconds,
    period: mean(cycles.map(c => c.period)), cdMean: mean(cycles.map(c => c.cdMean)),
    clMean: mean(cycles.map(c => c.clMean)), clPeakToPeak: mean(cycles.map(c => c.clMax - c.clMin)),
  }
}

function drift(blocks: ReturnType<typeof block>[]) {
  if (blocks.length < 2) return []
  const limits = rules.stability.relativeSpan
  const heights = blocks.map(b => b.clPeakToPeak)
  const check = (metric: Metric, name: string, values: number[], limit: number, scale = Math.abs(mean(values))) => ({
    metric, name, relativeSpan: span(values) / Math.max(scale, Number.EPSILON), limit,
  })
  return [
    check('st', '周期', blocks.map(b => b.period), limits.period),
    check('cdMax', 'Cd', blocks.map(b => b.cdMean), limits.cdMean),
    check('clMax', 'Cl 峰峰值', heights, limits.clPeakToPeak),
    check('clMax', 'Cl（按峰峰值归一）', blocks.map(b => b.clMean), limits.clMeanByPeakToPeak, mean(heights)),
  ]
}

/** A causal check: only samples before the requested range can confirm the end of startup. */
function priorStability(s: Signal, start: number) {
  const rule = rules.stability, dt = s.sampleEvery * s.dt
  const first = Math.max(0, start - Math.round(rule.lookbackSeconds / dt),
    Math.ceil((s.warmupEnd / s.dt - s.firstStep) / s.sampleEvery))
  const history = start - first >= 2 ? extract(s, first, start) : []
  const required = rule.blocks * rule.cyclesPerBlock
  const recent = history.slice(-required)
  const blocks = []
  const reasons: string[] = []
  if (recent.length < required) {
    reasons.push(`窗口前的有效历史仅有 ${recent.length} 个完整周期，需要 ${required} 个，无法确认瞬态结束。`)
  } else {
    for (let i = 0; i < required; i += rule.cyclesPerBlock) {
      blocks.push(block(recent.slice(i, i + rule.cyclesPerBlock)))
    }
  }
  const changes = drift(blocks)
  for (const { name, relativeSpan, limit } of changes) {
    if (relativeSpan > limit) reasons.push(`${name} 的窗前分组均值相对极差 ${percent(relativeSpan)} 超过 ${percent(limit)}，未确认瞬态结束。`)
  }
  return {
    confirmed: !reasons.length, reasons, availableCycles: history.length,
    historyRange: first < start ? range(s, first, start) : null, blocks, changes,
  }
}

function estimate(name: Metric, cycles: Cycle[], s: Signal) {
  if (name === 'st') return s.diameter / (s.meanSpeed * mean(cycles.map(c => c.period)))
  return cycles.reduce((max, c) => Math.max(max, c[name]), -Infinity)
}

// Keep the displayed endpoint on the same side of each boundary as the unrounded value.
function formatEndpoint(value: number, low: number, high: number) {
  for (let digits = 6; digits < 17; digits++) {
    const rounded = Number(value.toPrecision(digits))
    if (Math.sign(rounded - low) === Math.sign(value - low)
      && Math.sign(rounded - high) === Math.sign(value - high)) return String(rounded)
  }
  return String(value)
}

function assess(name: Metric, cycles: Cycle[], s: Signal, common: string[], changes: ReturnType<typeof drift>) {
  const [low, high] = rules.reference[name]
  const reasons = [...common]
  for (const c of changes) {
    if (c.metric === name && c.relativeSpan > c.limit)
      reasons.push(`${c.name} 的窗内滑动均值相对极差 ${percent(c.relativeSpan)} 超过 ${percent(c.limit)}。`)
  }
  const value = cycles.length ? estimate(name, cycles, s) : null
  let split = null, cycleRange = null
  if (cycles.length >= 2) {
    const middle = Math.floor(cycles.length / 2)
    const first = estimate(name, cycles.slice(0, middle), s)
    const second = estimate(name, cycles.slice(middle), s)
    const relative = Math.abs(first - second) / Math.max((Math.abs(first) + Math.abs(second)) / 2, Number.EPSILON)
    const limit = rules.maxSplitDifference[name]
    split = { first, second, relative, limit }
    if (relative > limit) reasons.push(`前后两段相差 ${percent(relative)}，超过 ${percent(limit)}。`)
  }
  if (cycles.length) {
    const values = cycles.map(c => c[name])
    const min = Math.min(...values), max = Math.max(...values)
    cycleRange = { min, max }
    const crossed = []
    if (min < low && max >= low) crossed.push(`下界 ${low}`)
    if (min <= high && max > high) crossed.push(`上界 ${high}`)
    if (crossed.length) {
      const bounds = [min, max].map(v => formatEndpoint(v, low, high))
      reasons.push(`逐周期范围 [${bounds.join(', ')}] 跨越参考${crossed.join('、')}。`)
    }
  }
  let verdict: Verdict = 'insufficient-evidence'
  if (!reasons.length && value !== null) {
    verdict = value >= low && value <= high ? 'within-reference' : 'outside-reference'
  }
  return { value, reference: rules.reference[name], cycleRange, split, reasons, verdict }
}

export function analyzeWindow(s: Signal, start: number, end: number) {
  checkInput(s, start, end)
  const stability = priorStability(s, start)
  const cycles = extract(s, start, end)
  const width = rules.stability.cyclesPerBlock
  const moving = []
  for (let i = width; i <= cycles.length; i++) moving.push(block(cycles.slice(i - width, i)))
  const changes = drift(moving)
  const spectrum = hannSpectrum(s.cl.slice(start, end), s.dt * s.sampleEvery)
  const crossingHz = cycles.length ? 1 / mean(cycles.map(c => c.period)) : null
  const fftHz = spectrum.peakHz
  const relative = crossingHz && fftHz ? Math.abs(crossingHz - fftHz) / crossingHz : null
  const common = [...stability.reasons]
  if (cycles.length < rules.minCycles) common.push(`仅 ${cycles.length} 个完整周期，低于最低要求 ${rules.minCycles} 个。`)
  // All three measurements rely on the same Cl-derived cycle boundaries.
  if (relative === null) common.push('缺少可交叉核对的过零频率或 FFT 主峰。')
  else if (relative > rules.maxFftDifference) {
    common.push(`过零与 FFT 频率相差 ${percent(relative)}，超过 ${percent(rules.maxFftDifference)}。`)
  }
  return {
    range: range(s, start, end), stability, cycles, spectrum, moving: { blocks: moving, changes },
    frequency: { crossingHz, fftHz, relativeDifference: relative },
    metrics: {
      st: assess('st', cycles, s, common, changes),
      cdMax: assess('cdMax', cycles, s, common, changes),
      clMax: assess('clMax', cycles, s, common, changes),
    },
  }
}
