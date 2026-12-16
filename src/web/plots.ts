import type { Evidence } from '../analysis/re100.ts'
import type { Re100Run } from '../benchmarks/re100.ts'

type Sample = Evidence['short']
type Hover = (x: number, y: number) => string
const clamp = (x: number, max: number) => Math.max(0, Math.min(max, x))
const blue = '#235bea', purple = '#7852cc', teal = '#008e89'

function inspect(canvas: HTMLCanvasElement, read: Hover) {
  const parent = canvas.parentElement!
  const tip = parent.querySelector('output') ?? parent.appendChild(document.createElement('output'))
  tip.hidden = true
  tip.setAttribute('aria-hidden', 'true')
  const update = ({offsetX: x, offsetY: y}: PointerEvent) => {
    tip.textContent = read(x, y)
    tip.hidden = !tip.textContent
    tip.style.left = clamp(x - tip.offsetWidth / 2, canvas.clientWidth - tip.offsetWidth) + 'px'
    tip.style.top = (y < 32 ? y + 12 : y - 32) + 'px'
  }
  canvas.onpointerdown = canvas.onpointermove = update
  canvas.onpointerleave = canvas.onpointercancel = () => { tip.hidden = true }
}

export const VORTICITY_COLORS = [[21,57,161], [22,92,217], [74,154,252], [175,217,254],
    [248,251,253], [255,199,173], [255,116,83], [237,55,56], [178,16,49]]

// One pixel per cell. Reversing rows places the positive y direction upwards.
export function field(canvas: HTMLCanvasElement, { snapshot: { nx, ny, values }, parameters: { dx } }: Re100Run) {
  const palette = VORTICITY_COLORS
  document.querySelectorAll<HTMLElement>('.gradient').forEach(bar => {
    bar.style.background = 'linear-gradient(to right,' + palette.map(rgb => 'rgb(' + rgb + ')').join(',') + ')'
  })
  canvas.width = nx
  canvas.height = ny
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(nx, ny)
  for (let i = 0; i < nx * ny; i++) {
    const v = values[i]!
    const k = ((ny - 1 - Math.floor(i / nx)) * nx + i % nx) * 4
    if (v === null) {
      image.data.set([21,36,60,255], k)
      continue
    }
    const u = clamp(v + 4, 8), j = Math.min(7, Math.floor(u))
    for (let c = 0; c < 3; c++) {
      image.data[k + c] = palette[j]![c]! * (1 - (u - j)) + palette[j + 1]![c]! * (u - j)
    }
    image.data[k + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  inspect(canvas, (x, y) => {
    const col = clamp(Math.floor(x * nx / canvas.clientWidth), nx - 1)
    const row = ny - 1 - clamp(Math.floor(y * ny / canvas.clientHeight), ny - 1)
    const v = values[row * nx + col]!
    return `(${((col + .5) * dx).toFixed(4)}, ${((row + .5) * dx).toFixed(4)}) m   ${v === null ? '圆柱' : 'ω* = ' + v.toFixed(3)}`
  })
}

function plot(id: string, left: number, domain: number, low: number, high: number) {
  const canvas = document.querySelector<HTMLCanvasElement>('#' + id)!
  const width = canvas.clientWidth, height = canvas.clientHeight
  const scale = window.devicePixelRatio || 1
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.font = '11.5px "Segoe UI", Arial, sans-serif'
  ctx.textBaseline = 'middle'
  const top = 8, bottom = height - 21, right = width - 13
  const x = (t: number) => left + (right - left) * t / domain
  const y = (a: number) => bottom - (bottom - top) * (a - low) / (high - low)
  const value = (px: number) => domain * clamp((px - left) / (right - left), 1)
  function line(a: number, b: number, c: number, d: number, color = '#dfe6f0') {
    ctx.beginPath()
    ctx.moveTo(a, b)
    ctx.lineTo(c, d)
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.stroke()
  }
  function axes(xt: number[], yt: number[], digits: number, suffix = '') {
    ctx.fillStyle = '#62728a'
    ctx.textAlign = 'right'
    for (const v of yt) {
      line(left, y(v), right, y(v))
      ctx.fillText(v.toFixed(digits), left - 7, y(v))
    }
    ctx.textAlign = 'center'
    for (const t of xt) {
      line(x(t), top, x(t), bottom, '#e7edf580')
      ctx.fillText(String(t) + (t === xt.at(-1) ? suffix : ''), x(t), height - 7)
    }
    line(left, bottom, right, bottom)
  }
  function dot(cx: number, cy: number, color: string) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(cx, cy, 4, 0, 2 * Math.PI)
    ctx.fill()
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 1.4
    ctx.stroke()
  }
  return { ctx, canvas, top, bottom, right, x, y, value, axes, line, dot }
}

function history(run: Re100Run, warmupEnd: number, {range, stability}: Sample) {
  const { samples: { cl, intervalSeconds: dt }, simulatedSeconds } = run
  const { ctx, canvas, top, bottom, right, x, y, value, axes, line } = plot('trace', 29, simulatedSeconds, -1.3, 1.3)
  const prior = stability.historyRange!
  const band = (a: number, b: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(x(a), top, x(b) - x(a), bottom - top)
  }
  band(0, warmupEnd, '#eff1f5')
  band(prior.firstSeconds, prior.lastSeconds, '#e0f6f3')
  band(range.firstSeconds, range.lastSeconds, '#d2e2ff')
  axes([0,4,8,12,16,20,24], [-1,0,1], 0)
  ctx.setLineDash([3, 3])
  for (const t of [warmupEnd, prior.firstSeconds]) line(x(t), top, x(t), bottom, '#8da1b5')
  ctx.setLineDash([])
  line(x(range.firstSeconds), top, x(range.firstSeconds), bottom, blue)
  line(right, top, right, bottom, blue)
  // The archive starts at the first stride, not at t = 0.
  for (const [a, b, color] of [[0, range.start, '#536e99'], [range.start - 1, cl.length, blue]] as const) {
    ctx.beginPath()
    for (let i = a; i < b; i++) ctx.lineTo(x((i + 1) * dt), y(cl[i]!))
    ctx.strokeStyle = color
    ctx.lineWidth = a ? 1.8 : 1.35
    ctx.stroke()
  }
  canvas.setAttribute('aria-label', `升力系数，前 ${warmupEnd.toFixed(3)} 秒排除，${prior.firstSeconds.toFixed(3)} 至 ${prior.lastSeconds} 秒核验，${range.firstSeconds.toFixed(3)} 至 ${range.lastSeconds} 秒采样`)
  inspect(canvas, px => {
    const i = clamp(Math.round(value(px) / dt) - 1, cl.length - 1)
    const t = (i + 1) * dt
    const region = i >= range.start ? '当前采样' : i >= prior.start ? '窗前核验' : t < warmupEnd ? '启动排除' : ''
    return `${region}  ${t.toFixed(3)} s   Cʟ = ${cl[i]!.toFixed(4)}`
  })
}

function points({ cycles, metrics }: Sample, evidence: Evidence) {
  const n = cycles.length
  // Keep the same zoom across switches, including all observed cycles in both windows.
  const all = [...evidence.short.cycles, ...evidence.long.cycles].map(c => c.st)
  const min = Math.min(...all), max = Math.max(...all)
  const pad = Math.max((max - min) * .12, .00001)
  const { ctx, canvas, right, x, y, value, axes, line, dot } = plot('points', 47, n + 1, min - pad, max + pad)
  const stride = Math.max(1, Math.ceil((n - 1) / 4))
  const ticks = cycles.map((_, i) => i + 1).filter(i => (i - 1) % stride === 0 || i === n)
  const step = Math.max(1, Math.ceil((max - min) * 10000 / 4))
  const levels = []
  for (let k = Math.ceil((min - pad) * 10000); k <= (max + pad) * 10000; k += step) levels.push(k / 10000)
  axes(ticks, levels, 4)
  ctx.setLineDash([4, 3])
  const center = y(metrics.st.value!)
  line(x(0), center, right, center, '#9877d8')
  ctx.setLineDash([])
  cycles.forEach((c, i) => dot(x(i + 1), y(c.st), purple))
  const label = (i: number) => `第 ${i + 1} 周期   St ${cycles[i]!.st.toFixed(6)}`
  canvas.setAttribute('aria-label', cycles.map((_, i) => label(i)).join('，'))
  inspect(canvas, px => label(clamp(Math.round(value(px)) - 1, n - 1)))
}

function spectrum({ spectrum: { amplitudes, binHz, peakHz }, frequency }: Sample) {
  const domain = Math.max(8, 4 * Math.ceil((peakHz ?? 0) / 3))
  const k = Math.min(Math.ceil(domain / binHz), amplitudes.length - 1)
  const height = Math.max(.1, Math.max(...amplitudes.slice(0, k + 1)) * 1.15)
  const tick = Math.max(.1, Math.round(4 * height) / 10)
  const { ctx, canvas, top, bottom, x, y, value, axes, line, dot } = plot('spectrum', 27, domain, 0, height)
  axes([0,1,2,3,4].map(i => i * domain / 4), [0, tick, 2 * tick].filter(v => v <= height), 1, ' Hz')
  ctx.save()
  ctx.beginPath()
  ctx.rect(x(0), top, x(domain) - x(0), bottom - top + 1)
  ctx.clip()
  ctx.beginPath()
  for (let i = 0; i <= k; i++) ctx.lineTo(x(i * binHz), y(amplitudes[i]!))
  ctx.strokeStyle = teal
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.lineTo(x(k * binHz), bottom)
  ctx.lineTo(x(0), bottom)
  const fill = ctx.createLinearGradient(0, top, 0, bottom)
  fill.addColorStop(0, '#1cbcb679')
  fill.addColorStop(1, '#1cbcb60c')
  ctx.fillStyle = fill
  ctx.fill()
  ctx.restore()
  if (peakHz !== null) {
    const peak = x(peakHz)
    ctx.setLineDash([3, 3])
    line(peak, top, peak, bottom, teal)
    ctx.setLineDash([])
    dot(peak, y(amplitudes[Math.round(peakHz / binHz)]!), teal)
    ctx.fillStyle = '#007e7b'
    const onRight = peakHz <= domain / 2
    ctx.textAlign = onRight ? 'right' : 'left'
    ctx.fillText(peakHz.toFixed(5) + ' Hz', onRight ? x(domain) - 4 : x(0) + 4, top + 6)
  }
  canvas.setAttribute('aria-label', `升力单边幅度谱，显示 0 至 ${domain} Hz，Hann 窗主峰 ${peakHz?.toFixed(5) ?? '—'} Hz，过零频率 ${frequency.crossingHz?.toFixed(5) ?? '—'} Hz`)
  inspect(canvas, px => {
    const i = clamp(Math.round(value(px) / binHz), Math.min(k, Math.floor(domain / binHz)))
    return `${(i * binHz).toFixed(4)} Hz   幅值 ${amplitudes[i]!.toFixed(5)}`
  })
}

export function charts(run: Re100Run, evidence: Evidence, sample: Sample) {
  history(run, evidence.warmupEnd, sample)
  points(sample, evidence)
  spectrum(sample)
}
