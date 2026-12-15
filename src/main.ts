import './style.css'
import type { Check } from './solver/self-check.ts'
import { mountLattice } from './lattice-view.ts'

const run = document.querySelector<HTMLButtonElement>('#run')!
const download = document.querySelector<HTMLButtonElement>('#download')!
const status = document.querySelector<HTMLElement>('#status')!
const results = document.querySelector<HTMLElement>('#results')!
const updated = document.querySelector<HTMLElement>('#updated')!
const dialog = document.querySelector<HTMLDialogElement>('dialog')!
let report: Check[] = []

function display(value: number | null) {
  if (value === null) return '无结果'
  return value === 0 ? '0' : value.toExponential(2).replace('e-', 'e−')
}

function row(check: Check) {
  const details = document.createElement('details')
  if (!check.passed) details.className = 'failed'
  details.innerHTML = `
    <summary>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/>
        <path d="${check.passed ? 'M7.5 12.5l3 3 6-7' : 'M8 8l8 8M16 8l-8 8'}"/>
      </svg>
      <span class="name"><span class="sr-only">${check.passed ? '通过' : '失败'}</span>${check.label}</span>
      <span class="number">${display(check.residual)}</span>
      <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </summary>
    <div class="detail"><p>${check.method}</p>
      <span>允许偏差 ≤ ${display(check.tolerance)}</span>
    </div>`
  if (check.error) {
    const message = document.createElement('p')
    message.textContent = check.error
    details.querySelector('.detail')!.append(message)
  }
  return details
}

function runChecks() {
  run.disabled = download.disabled = true
  status.textContent = '正在自检…'
  status.className = ''
  results.replaceChildren()
  results.setAttribute('aria-busy', 'true')
  updated.textContent = ''
  report = []

  let worker: Worker | undefined
  function finish(checks: Check[]) {
    worker?.terminate()
    run.disabled = false
    results.removeAttribute('aria-busy')
    if (checks.length === 0) {
      status.textContent = '运行失败'
      status.className = 'failed'
      results.textContent = '无法启动自检，请刷新页面后重试。'
      return
    }
    report = checks
    const passed = checks.filter(c => c.passed).length
    status.className = passed === checks.length ? 'passed' : 'failed'
    status.textContent = `${passed} / ${checks.length} 通过`
    results.replaceChildren(...checks.map(row))
    updated.textContent = '完成于 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false })
    download.disabled = false
  }

  try {
    worker = new Worker(new URL('./t0.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<Check[]>) => finish(event.data)
    worker.onerror = worker.onmessageerror = () => finish([])
    worker.postMessage('run')
  } catch {
    finish([])
  }
}

download.onclick = () => {
  const data = new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(data)
  link.download = 'vortexforge-t0.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
document.querySelector<HTMLButtonElement>('#about')!.onclick = () => dialog.showModal()
run.onclick = runChecks
mountLattice()
runChecks()
