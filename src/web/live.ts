import { icon } from './icons.ts'
import { rawReplay, ReplaySession, type RecordData, type Replay } from './replay.ts'

export function introduction(base: RecordData) {
  const {parameters: p, steps, simulatedSeconds, samples} = base.run
  return `<p class="intro">从静止状态开始，在当前浏览器的独立 Worker 中运行完整的 DFG 2D-2 求解器。</p>
    <dl>
      <div><dt>网格与圆柱直径</dt><dd>${p.nx} × ${p.ny} · D = ${p.diameter} 格</dd></div>
      <div><dt>总步数 / 仿真时长</dt><dd>${steps.toLocaleString('en-US')} 步 / ${simulatedSeconds} s</dd></div>
      <div><dt>采样间隔</dt><dd>${samples.sampleEvery} 步 / ${samples.intervalSeconds} s</dd></div>
    </dl>
    <p>复算会持续使用处理器。期间可切换采样窗、查看规则或随时取消。离开本页会中止计算。</p>
    <p>完成后自动展示新的末帧与判定，同时保留预计算记录供切换。耗时由浏览器实测。</p>
    <button class="download" id="begin">${icon('replay')}开始完整复算</button>`
}

export function replaySource(replay: Replay, base: RecordData) {
  const { run, evidence, startedAt, elapsedSeconds } = replay
  const p = run.parameters
  return `<p class="intro">浏览器现场复算 · DFG 2D-2 · Re = ${p.re}<br>当前曲线、涡量和判定均来自本次 Web Worker 运行。</p>
    <dl>
      <div><dt>实际求解耗时</dt><dd>${elapsedSeconds.toFixed(2)} s</dd></div>
      <div><dt>开始时间 (UTC)</dt><dd>${startedAt}</dd></div>
      <div><dt>网格 / 直径</dt><dd>${p.nx} × ${p.ny} / D = ${p.diameter} 格</dd></div>
      <div><dt>格子平均速度 / τ⁺</dt><dd>${p.meanSpeed} / ${p.rates.tauPlus}</dd></div>
      <div><dt>入口峰值 Ma</dt><dd>${run.setup.inletPeakMach.toFixed(4)}</dd></div>
      <div><dt>步数 / 仿真时长</dt><dd>${run.steps.toLocaleString('en-US')} / ${run.simulatedSeconds} s</dd></div>
      <div><dt>采样间隔</dt><dd>${run.samples.sampleEvery} 步 / ${run.samples.intervalSeconds} s</dd></div>
    </dl>
    <p>以 performance.now() 计时，涵盖从初始化到末帧涡量计算的用时，另行做信号分析和绘图。与 Node 使用同一个 runRe100 和 analyzeRe100。</p>
    <h3>长窗测量对照</h3>
    <div class="scroll"><table><thead><tr><th>来源</th><th>St</th><th>Cd_max</th><th>Cl_max</th></tr></thead>
    <tbody>${[evidence, base.evidence].map((e, i) =>
      `<tr><td>${i ? '预计算' : '本次复算'}</td>${Object.values(e.long.metrics).map(m => '<td>' + (m.value?.toFixed(7) ?? '—') + '</td>').join('')}</tr>`
    ).join('')}</tbody></table></div>
    <p>表中只对比相同设置下的测量值。完整精度和两个采样窗的结果可从本次原始文件重新分析。</p>
    <button id="save-live" class="download">${icon('download')}下载本次原始 JSON</button>`
}

export function saveReplay(record: Replay) {
  const url = URL.createObjectURL(new Blob([rawReplay(record)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'vortexforge-re100-' + record.startedAt.replace(/\D/g, '') + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function bindReplay(base: RecordData, display: (data: RecordData | Replay) => void) {
  const session = new ReplaySession()
  const bar = document.querySelector<HTMLElement>('#session')!
  const launch = document.querySelector<HTMLButtonElement>('#live')!
  launch.disabled = false
  const steps = base.run.steps
  const number = (v: number) => v.toLocaleString('en-US')
  let timer: number
  let live: Replay | undefined
  let showingLive = false

  function ready(note: string) {
    clearInterval(timer)
    launch.disabled = false
    bar.innerHTML = `<div role="status">${note}</div>
      ${live ? '<button id="swap"></button>' : ''}
      <button id="dismiss" class="icon-button" aria-label="收起复算状态">${icon('close')}</button>`
    const swap = bar.querySelector<HTMLButtonElement>('#swap')
    const dismiss = bar.querySelector<HTMLButtonElement>('#dismiss')!
    dismiss.hidden = !!live
    dismiss.onclick = () => { bar.hidden = true }
    if (swap && live) {
      swap.textContent = showingLive ? '切回预计算' : '查看本次复算'
      swap.onclick = () => show(!showingLive)
    }
  }

  function show(useLive: boolean) {
    showingLive = useLive
    display(useLive ? live! : base)
    ready(useLive ? `浏览器现场复算完成 · ${number(steps)} 步 · 实测 ${live!.elapsedSeconds.toFixed(2)} s`
      : '当前显示预计算记录，本次复算仍保留在本页。')
  }

  function cancel() {
    if (!session.running) return
    session.cancel()
    ready('已取消复算，保留原有结果。')
  }
  window.addEventListener('pagehide', cancel)

  return () => {
    if (session.running) return
    launch.disabled = true
    bar.hidden = false
    bar.innerHTML = `<b>正在现场复算</b><progress aria-label="现场复算进度" max="${steps}" value="0"></progress>
      <span id="position">0 / ${number(steps)} 步</span><span id="elapsed">已用 0.0 s</span><button>取消复算</button>`
    bar.querySelector('button')!.onclick = cancel
    const elapsed = bar.querySelector('#elapsed')!
    const barTime = performance.now()
    timer = window.setInterval(() => {
      elapsed.textContent = '已用 ' + ((performance.now() - barTime) / 1000).toFixed(1) + ' s'
    }, 200)
    session.start(base.run, message => {
      if (message.type === 'failed') {
        ready('复算未完成，保留原有结果。可重新启动现场复算。')
      } else if (message.type === 'progress') {
        const { step, seconds } = message.value
        bar.querySelector('progress')!.value = step
        bar.querySelector('#position')!.textContent = `${number(step)} / ${number(steps)} 步 · t = ${seconds.toFixed(1)} s`
      } else {
        live = message.value
        show(true)
      }
    })
  }
}
