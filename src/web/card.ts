import { rules } from '../analysis/rules.ts'
import { archive, loadEvidence, mach } from './data.ts'
import { comparison } from './mach.ts'
import { bindReplay, introduction, replaySource, saveReplay } from './live.ts'
import type { RecordData, Replay } from './replay.ts'
import { charts, field } from './plots.ts'
import { assessment, details, diagnostics, percent, timing } from './assessment.ts'
import { criteria, provenance } from './panels.ts'
import { icon, type Icon } from './icons.ts'

const el = (id: string) => document.getElementById(id)!
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-window]')
const dialog = document.querySelector('dialog')!
const panels = { rules: '判定规则', source: '数据来源', details: '判定明细', field: '末帧涡量场',
  replay: '现场复算 · Live Re-run', mach: '马赫数对照' }
type WindowName = keyof typeof rules.windowsSeconds
let current: WindowName = 'short'
let base: RecordData
let data: RecordData | Replay | undefined
let begin: () => void

for (const item of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  item.outerHTML = icon(item.dataset.icon as Icon)
}
for (const button of buttons) {
  const name = button.dataset.window as WindowName
  button.querySelector('small')!.textContent = rules.windowsSeconds[name] + ' s'
  button.onclick = () => select(name)
}
el('reference').setAttribute('href', rules.source.url)

function redraw() {
  if (data) charts(data.run, data.evidence, data.evidence[current])
}

function select(name: WindowName) {
  if (!data) return
  current = name
  const w = data.evidence[current]
  const { range, cycles, metrics, frequency } = w
  for (const button of buttons) {
    button.disabled = false
    button.setAttribute('aria-pressed', String(button.dataset.window === name))
  }
  el('results').innerHTML = assessment(w)
  el('diagnostics').innerHTML = data === base ? diagnostics(w, archive, mach) : diagnostics(w)
  el('window-range').textContent = timing(range) + ' · ' + range.samples.toLocaleString('en-US') + ' 点'
  el('count').textContent = cycles.length + ' 个周期'
  const spread = metrics.st.cycleRange!
  el('range').innerHTML = `范围 ${spread.min.toFixed(6)} – ${spread.max.toFixed(6)}<br>按周期序号排列 · 范围非置信区间`
  el('frequency').innerHTML = `过零 ${frequency.crossingHz!.toFixed(5)} Hz · 差 ${percent(frequency.relativeDifference!)}<br>幅度谱 · 格距不代表不确定度`
  redraw()
}

function openPanel(id: keyof typeof panels) {
  const panel = el('panel')
  el('dialog-title').textContent = panels[id]
  dialog.classList.toggle('wide', id === 'field')
  dialog.classList.toggle('mach', id === 'mach')
  if (id === 'source') {
    if (data && 'elapsedSeconds' in data) {
      const record = data
      panel.innerHTML = replaySource(record, base)
      el('save-live').onclick = () => saveReplay(record)
    } else panel.innerHTML = provenance(data?.run)
  }
  if (id === 'mach') panel.innerHTML = comparison(mach, archive.main.sha256)
  if (id === 'replay' && base) {
    panel.innerHTML = introduction(base)
    el('begin').onclick = () => {
      dialog.close()
      begin()
    }
  }
  if (id === 'rules') panel.innerHTML = criteria()
  if (id === 'details' && data) panel.innerHTML = details(data.evidence[current], data.evidence.warmupEnd)
  if (id === 'field' && data) {
    panel.innerHTML = `<div class="row"><b>${el('time').textContent}</b><div class="scale">ω*　−4 <i class="gradient"></i> +4</div></div>
      <div class="plot map"><canvas role="img" aria-label="放大的无量纲涡量场"></canvas></div>
      <p>入口在左。ω* = (∂uᵧ/∂x − ∂uₓ/∂y) D / Ū。蓝色表示顺时针，红色表示逆时针，深色圆柱为固体。超出 ±4 的值显示端点色。指向或轻触流场可读取原始格点值。</p>`
    field(panel.querySelector('canvas')!, data.run)
  }
  dialog.showModal()
  panel.scrollTop = 0
}

document.addEventListener('click', e => {
  const button = (e.target as Element).closest<HTMLButtonElement>('[data-open]')
  if (button) openPanel(button.dataset.open as keyof typeof panels)
})
dialog.querySelector('button')!.onclick = () => dialog.close()
dialog.onclick = e => {
  const r = dialog.getBoundingClientRect()
  if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom))
    dialog.close()
}

function display(next: RecordData | Replay) {
  data = next
  const { run } = next
  const { parameters: p, setup, samples } = run
  const live = 'elapsedSeconds' in next
  el('origin').textContent = live ? '现场复算' : '预计算'
  el('origin').classList.toggle('live', live)
  el('time').textContent = 't = ' + run.snapshot.seconds.toFixed(3) + ' s'
  el('warmup').textContent = '启动排除 ' + data.evidence.warmupEnd.toFixed(3) + ' s'
  field(el('vorticity') as HTMLCanvasElement, run)
  const origin = live ? ['浏览器实测 ' + next.elapsedSeconds.toFixed(2) + ' s']
    : ['求解 ' + archive.main.solver.commit.slice(0, 7), '分析 ' + archive.main.analysis.commit.slice(0, 7)]
  const items = [p.nx + ' × ' + p.ny + ' 网格', 'D = ' + p.diameter + ' 格', run.steps.toLocaleString('en-US') + ' 步',
    `每 ${samples.sampleEvery} 步采样 (${samples.intervalSeconds} s)`, 'τ⁺ = ' + p.rates.tauPlus,
    '峰值 Ma = ' + setup.inletPeakMach.toFixed(3), ...origin]
  el('parameters').innerHTML = items.map(t => '<span>' + t + '</span>').join('')
  select(current)
  if (dialog.open) {
    const active = (['source','field','details'] as const).find(id => panels[id] === el('dialog-title').textContent)
    if (active) openPanel(active)
  }
}

async function start() {
  const status = el('status')
  const card = document.querySelector('article')!
  try {
    base = await loadEvidence()
    card.hidden = false
    display(base)
    begin = bindReplay(base, display)
    new ResizeObserver(redraw).observe(document.querySelector('.signals')!)
    status.hidden = true
  } catch (err) {
    data = undefined
    card.hidden = true
    buttons.forEach(b => { b.disabled = true })
    status.textContent = (err instanceof Error ? err.message : '加载失败') + ' 暂不显示判定。'
    const retry = document.createElement('button')
    retry.textContent = '重新加载'
    retry.onclick = () => location.reload()
    status.append(retry)
  }
}
void start()
