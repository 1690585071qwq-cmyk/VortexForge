import { SANDBOX } from '../sandbox.ts'
import type { Edits, Frame } from '../sandbox.worker.ts'
import { icon, type Icon } from './icons.ts'
import { VORTICITY_COLORS as palette } from './plots.ts'

const { nx, ny, diameter, meanSpeed, minRe, maxRe, defaultRe } = SANDBOX
const el = (id: string) => document.getElementById(id)!
const canvas = el('vorticity') as HTMLCanvasElement
const brush = el('brush'), probe = el('probe'), hint = probe.textContent
const re = el('re') as HTMLInputElement, radius = el('radius') as HTMLInputElement
const pause = el('pause'), state = el('state'), notice = el('notice')
let frame: Frame | undefined
let paused = false

for (const item of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  item.outerHTML = icon(item.dataset.icon as Icon)
}
el('grid').textContent = `${nx} × ${ny} 网格`
el('diameter').textContent = `D = ${diameter} 格`
el('speed').textContent = `Ū = ${meanSpeed} 格/步`
document.querySelector<HTMLElement>('.gradient')!.style.background =
  'linear-gradient(to right,' + palette.map(rgb => 'rgb(' + rgb + ')').join(',') + ')'

canvas.width = nx
canvas.height = ny
const ctx = canvas.getContext('2d')!
const image = ctx.createImageData(nx, ny)
function render({ values, solid }: Frame) {
  for (let i = 0; i < values.length; i++) {
    const k = ((ny - 1 - Math.floor(i / nx)) * nx + i % nx) * 4
    const v = values[i]!
    if (v === null) {
      // A narrow fluid pocket can lack a neighbor required for the derivative.
      image.data.set(solid[i] ? [21, 36, 60, 255] : [188, 196, 208, 255], k)
      continue
    }
    const u = Math.max(0, Math.min(8, v + 4)), j = Math.min(7, Math.floor(u))
    for (let c = 0; c < 3; c++) {
      image.data[k + c] = palette[j]![c]! * (1 - (u - j)) + palette[j + 1]![c]! * (u - j)
    }
    image.data[k + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
}

// One scheduled or in-flight frame. Batch edits until the previous frame arrives.
let worker: Worker
let pending: Edits | undefined
let busy = false
function requestFrame(): Edits {
  if (!busy) {
    busy = true
    requestAnimationFrame(() => {
      worker.postMessage({ ...pending, paused })
      pending = undefined
    })
  }
  return pending ??= { strokes: [] }
}

function updateState() {
  state.textContent = paused ? '已暂停' : '运行中'
  state.classList.toggle('live', !paused)
}
function receive({ data }: MessageEvent<Frame>) {
  busy = false
  if (!frame) updateState()
  if (data.lastRecovery && data.recoveries !== frame?.recoveries) {
    notice.textContent = `检测到数值不稳定，已自动回退到默认圆柱和 Re = ${data.re}，步数从零重计。`
    notice.hidden = false
    if (pending?.re === undefined) setRe(data.re)
  } else if (!data.lastRecovery) notice.hidden = true
  frame = data
  render(data)
  updateProbe()
  el('tau').textContent = 'τ⁺ = ' + data.tauPlus.toFixed(5)
  el('steps').textContent = data.steps.toLocaleString('zh-CN') + ' 步'
  el('recoveries').textContent = String(data.recoveries)
  if (pending || !paused) requestFrame()
}

pause.onclick = () => {
  paused = !paused
  pause.classList.toggle('resume', paused)
  pause.querySelector('path')!.setAttribute('d', paused ? 'M7 4v16l13-8z' : 'M8 5v14M16 5v14')
  pause.querySelector('span')!.textContent = paused ? '继续' : '暂停'
  updateState()
  if (!paused) requestFrame()
}

let mode: 'draw' | 'erase' = 'draw'
function setMode(tool: typeof mode) {
  mode = tool
  brush.classList.toggle('erase', mode === 'erase')
  for (const id of ['draw', 'erase']) el(id).setAttribute('aria-pressed', String(mode === id))
}
function setRadius(value: number) {
  radius.valueAsNumber = value
  el('radius-value').textContent = value + ' 格'
  brush.style.width = (2 * value + 1) * 100 / nx + '%'
}
function setRe(value: number) {
  re.valueAsNumber = value
  el('re-value').textContent = String(value)
}
re.min = String(minRe)
re.max = String(maxRe)
setRe(defaultRe)
setRadius(SANDBOX.radius)
el('draw').onclick = () => setMode('draw')
el('erase').onclick = () => setMode('erase')
radius.oninput = () => setRadius(radius.valueAsNumber)
re.oninput = () => {
  setRe(re.valueAsNumber)
  requestFrame().re = re.valueAsNumber
}
el('clear').onclick = () => {
  const edits = requestFrame()
  edits.clear = true
  edits.strokes.length = 0
}
el('reset').onclick = () => {
  setMode('draw')
  setRadius(SANDBOX.radius)
  setRe(defaultRe)
  pending = { reset: true, strokes: [] }
  requestFrame()
}

let x = nx / 2, y = ny / 2
let pointer: number | undefined
let space = false
function updateProbe() {
  if (!frame || brush.hidden) return
  const i = x + y * nx, value = frame.values[i]
  const readout = frame.solid[i] ? '固体' : value == null ? '流体 · 邻点不足' : 'ω* = ' + value.toFixed(3)
  probe.textContent = `(${x}, ${y})　${readout}`
}
function move(col: number, row: number, paint = false) {
  const x0 = x, y0 = y
  x = Math.max(0, Math.min(nx - 1, col))
  y = Math.max(0, Math.min(ny - 1, row))
  brush.hidden = false
  brush.style.left = (x + .5) * 100 / nx + '%'
  brush.style.top = (ny - y - .5) * 100 / ny + '%'
  updateProbe()
  if (paint) requestFrame().strokes.push([x0, y0, x, y, mode, radius.valueAsNumber])
}
function hideBrush() {
  brush.hidden = true
  probe.textContent = hint
}
function track(e: PointerEvent) {
  if (!e.isPrimary || (pointer !== undefined && pointer !== e.pointerId)) return
  const rect = canvas.getBoundingClientRect()
  move(Math.floor((e.clientX - rect.left) * nx / rect.width),
    ny - 1 - Math.floor((e.clientY - rect.top) * ny / rect.height), pointer !== undefined)
}
canvas.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0 || pointer !== undefined) return
  canvas.setPointerCapture(e.pointerId)
  track(e)
  pointer = e.pointerId
  move(x, y, true)
}
canvas.onpointermove = track
canvas.onpointerup = e => {
  if (e.pointerId !== pointer) return
  track(e)
  pointer = undefined
  if (e.pointerType === 'touch') hideBrush()
}
canvas.onpointercancel = canvas.onlostpointercapture = e => {
  if (e.pointerId !== pointer) return
  pointer = undefined
  hideBrush()
}
canvas.onpointerleave = () => { if (pointer === undefined) hideBrush() }
canvas.onfocus = () => move(x, y)
canvas.onblur = () => {
  space = false
  hideBrush()
}
canvas.onkeydown = e => {
  if (e.altKey || e.ctrlKey || e.metaKey || pointer !== undefined) return
  if (e.key === ' ') space = true
  else if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
  e.preventDefault()
  const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
  const dy = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')
  move(x + dx, y + dy, space)
}
canvas.onkeyup = e => { if (e.key === ' ') space = false }

function stop() {
  worker?.terminate()
  state.textContent = '已停止'
  state.classList.remove('live')
  notice.textContent = '沙盒计算中断，请刷新页面重试。'
  notice.hidden = false
  canvas.inert = true
  for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('button,input')) {
    control.disabled = true
  }
}
try {
  worker = new Worker(new URL('../sandbox.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = receive
  worker.onerror = worker.onmessageerror = stop
  requestFrame()
} catch {
  stop()
}
