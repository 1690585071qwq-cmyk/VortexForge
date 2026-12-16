import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { analyzeWindow, type Signal } from '../src/analysis/evidence.ts'
import { analyzeRe100 } from '../src/analysis/re100.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url))

function panel(group: string, signal: Signal, from: number, to: number) {
  // Both labelled endpoints are samples. analyzeWindow takes a half-open index range.
  const index = (seconds: number) => (seconds / signal.dt - signal.firstStep) / signal.sampleEvery
  const { range, cycles, metrics } = analyzeWindow(signal, index(from), index(to) + 1)
  const { firstSeconds, lastSeconds, samples } = range
  const half = Math.floor(cycles.length / 2)
  const width = samples - 1
  const divider = width * (cycles[half]!.startSeconds - firstSeconds) / (lastSeconds - firstSeconds)
  const points = signal.cl.slice(range.start, range.end).map((lift, i) => {
    assert.ok(Math.abs(lift) <= 1.25, 'Cl outside common plot scale')
    return i + ',' + (100 - 80 * lift).toFixed(2)
  }).join(' ')
  const columns = [metrics.st, metrics.cdMax, metrics.clMax]
  const row = (title: string, cell: (m: typeof metrics.st) => string) =>
    `<tr><th scope="row">${title}</th>${columns.map(m => `<td>${cell(m)}</td>`).join('')}</tr>`
  const time = `${firstSeconds.toFixed(3)}–${lastSeconds.toFixed(3)} s`
  return `<section aria-labelledby="group-${group}">
    <div class="row">
      <h2 id="group-${group}"><span>${group} 组</span> ${time}</h2>
      <p>${samples} 点 · ${cycles.length} 个完整周期</p>
    </div>
    <figure>
      <figcaption class="row"><span>升力系数 C<sub>L</sub></span><span>仿真时间 (s)</span></figcaption>
      <div class="plot">
        <div class="y"><span>1</span><span>0</span><span>−1</span></div>
        <svg role="img" aria-label="${group} 组升力系数随仿真时间变化，${time}，${cycles.length} 个完整周期"
             viewBox="0 0 ${width} 200" preserveAspectRatio="none">
          <path d="M0 20H${width} M0 100H${width} M0 180H${width}" stroke="#d7e0ed" vector-effect="non-scaling-stroke"/>
          <path d="M${divider.toFixed(2)} 0V200" stroke="#526785" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
          <polyline points="${points}" fill="none" stroke="#2258e7" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        </svg>
        <div class="row"><span>${firstSeconds.toFixed(2)}</span><span>${((firstSeconds + lastSeconds) / 2).toFixed(2)}</span><span>${lastSeconds.toFixed(2)}</span></div>
      </div>
    </figure>
    <table aria-label="${group} 组估计值与参考范围">
      <thead><tr><th scope="col">指标</th><th scope="col">St<small>无量纲频率</small></th>
        <th scope="col">C<sub>D,max</sub><small>最大阻力系数</small></th>
        <th scope="col">C<sub>L,max</sub><small>最大升力系数</small></th></tr></thead>
      <tbody>
        ${row('估计值', m => m.value!.toFixed(5))}
        ${row('前 ' + half + ' 周期', m => m.split!.first.toFixed(5))}
        ${row('后 ' + (cycles.length - half) + ' 周期', m => m.split!.second.toFixed(5))}
      </tbody>
      <tfoot>${row('参考范围', m => m.reference.join('–'))}</tfoot>
    </table>
  </section>`
}

/** Generate a portable, offline copy. Only the two selected traces and measurements go into the page. */
export function trialPage() {
  const bytes = read('records/re100-d20-zero.json')
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const archive = JSON.parse(read('records/t3-d20-zero.json').toString('utf8'))
  assert.equal(archive.source.sha256, sha256, 'Main recording SHA-256 mismatch')
  const { run }: { run: Re100Run } = JSON.parse(bytes.toString('utf8'))
  const { warmupEnd, rules } = analyzeRe100(run)
  const { parameters: p, samples } = run
  const signal = { ...samples, dt: p.dt, diameter: p.physical.diameter, meanSpeed: p.physical.meanSpeed, warmupEnd }
  const mark = 'data:image/svg+xml;base64,' + read('public/mark.svg').toString('base64')
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
  <meta name="source" content="records/re100-d20-zero.json SHA-256 ${sha256}">
  <title>圆柱绕流 · 试用观察 | VortexForge</title>
  <link rel="icon" href="${mark}">
  <style>
    :root { color: #142338; background: #f4f7fb; font: 14px/1.5 "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; font-variant-numeric: tabular-nums }
    * { box-sizing: border-box }
    body, h1, h2, p, figure { margin: 0 }
    main, header > div { width: min(1100px, 94%); margin: auto }
    .row, h2, .brand, .actions { display: flex; align-items: center; gap: 10px }
    .row { justify-content: space-between; flex-wrap: wrap; gap: 4px }
    header { background: white; border-bottom: 1px solid #dde5ef; color: #52647e }
    header .row { min-height: 60px }
    .brand { font: 750 22px/1 "Segoe UI", sans-serif; color: #101e36; letter-spacing: -.8px }
    main { padding: 19px 0 28px }
    h1 { font-size: clamp(22px, 2vw, 27px) }
    p, figure, output { color: #4c607a }
    .intro { margin: 4px 0 15px }
    .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px }
    section, .answer { padding: 17px clamp(12px, 1.8vw, 24px); border-radius: 16px; background: white; border: 1px solid #d9e2ee; box-shadow: 0 4px 18px #23385806 }
    h2 { font-size: 17px }
    h2 span { padding: 4px 9px; color: #204eb8; background: #edf4ff; border-radius: 6px; font-size: 15px }
    figure { margin: 16px 0 11px; font-size: 13px }
    .plot { position: relative; margin: 5px 0 0 24px; font-size: 12px }
    .y { position: absolute; right: calc(100% + 7px); top: 0; height: 120px; text-align: right; display: flex; flex-direction: column; justify-content: space-between; line-height: 24px }
    svg { width: 100%; height: 120px; display: block; background: #f8faff }
    table { width: 100%; border-collapse: collapse; text-align: center; color: #314561 }
    th, td { padding: 6px 2px; font-weight: 450 }
    th:first-child { text-align: left }
    thead th { font-weight: 600 }
    small { display: block; font-size: 12px; font-weight: 400; color: #52647e }
    sub { font-size: .72em; line-height: 0 }
    tbody tr { border-top: 1px solid #e4ebf3 }
    tbody tr:first-child > * { color: #142338; font-weight: 650 }
    tfoot { background: #f4f7fb; font-size: 13px }
    .method { margin: 11px 3px 16px; font-size: 13px; line-height: 1.7 }
    label { font-size: clamp(17px, 2vw, 20px); font-weight: 650 }
    textarea { display: block; width: 100%; margin: 11px 0; font: inherit; font-size: 16px; color: inherit; border: 1px solid #bdccde; border-radius: 8px; padding: 8px; resize: vertical }
    .actions { flex-wrap: wrap }
    button { min-height: 42px; font: inherit; font-weight: 600; padding: 8px 14px; border: 1px solid #c7d5e8; border-radius: 8px; cursor: pointer; color: #2258e7; background: white }
    button:hover { background: #edf4ff }
    :focus-visible { outline: 3px solid #5288ff; outline-offset: 2px }
    @media (max-width: 850px) { .pair { grid-template-columns: minmax(0, 1fr) } }
    @media (max-width: 480px) {
      .brand { font-size: 18px; gap: 6px }
      header, section p, .answer p { font-size: 12px }
      section .row:first-child { gap: 7px }
      h2 { font-size: 15px; gap: 6px }
      table { font-size: 13px }
      tfoot { font-size: 12px }
      button { padding-inline: 10px }
    }
    @media print { header, .answer p, textarea, .actions { display: none } .pair { grid-template-columns: 1fr 1fr } }
  </style>
</head>
<body>
  <header><div class="row">
    <div class="brand"><img src="${mark}" alt="" width="33" height="33">VortexForge</div>
    <span>匿名试用 · 第一眼</span>
  </div></header>
  <main>
    <div class="row"><h1>圆柱绕流的两组采样</h1><p>${rules.source.case} · Re = ${p.re}</p></div>
    <p class="intro">两组数据来自同一次仿真，每 ${samples.intervalSeconds} s 记录一次。两图的纵轴刻度相同，横轴分别标出各自的仿真时间。</p>
    <div class="pair">
      ${panel('A', signal, 14, 17.5)}
      ${panel('B', signal, 11, 12.5)}
    </div>
    <p class="method">升力系数连续两次向上穿过本组均值，间隔为一个完整周期。虚线标出完整周期分成前后两段的位置。St 由平均周期换算，力系数取完整周期内的最大值。参考范围来自 Schäfer 与 Turek（1996）表 ${rules.source.table}。</p>
    <div class="answer">
      <label for="quote">你会引用哪一组？还缺什么证据？</label>
      <p id="privacy">请只写原话，不填个人信息。页面不会上传或自动保存回答。共用设备时，请在下一人试用前刷新页面。</p>
      <textarea id="quote" aria-describedby="privacy" rows="2" autocomplete="off" spellcheck="false"></textarea>
      <div class="actions">
        <button id="copy" type="button">复制匿名原话</button>
        <button id="download" type="button">下载本机文本</button>
        <output id="notice" aria-live="polite"></output>
      </div>
    </div>
  </main>
  <script>
    const quote = document.getElementById('quote')
    const notice = document.getElementById('notice')
    quote.oninput = () => { notice.textContent = '' }
    window.onpageshow = () => { quote.value = ''; notice.textContent = '' }
    function hasText() {
      if (quote.value.trim()) return true
      notice.textContent = '请先填写原话。'
      quote.focus()
      return false
    }
    document.getElementById('copy').onclick = async () => {
      if (!hasText()) return
      try {
        await navigator.clipboard.writeText(quote.value)
        notice.textContent = '已复制原话。'
      } catch {
        quote.focus()
        quote.select()
        notice.textContent = '已选中原话，请使用设备的复制功能。'
      }
    }
    document.getElementById('download').onclick = () => {
      if (!hasText()) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([quote.value], { type: 'text/plain;charset=utf-8' }))
      link.download = 'vortexforge-trial.txt'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      notice.textContent = '已请求下载，请查看本机下载记录。'
    }
  </script>
</body>
</html>
`
}

if (import.meta.main) writeFileSync(new URL('../public/trial.html', import.meta.url), trialPage())
