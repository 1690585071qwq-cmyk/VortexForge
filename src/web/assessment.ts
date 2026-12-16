import type { Evidence } from '../analysis/re100.ts'
import { rules, type Verdict } from '../analysis/rules.ts'
import { icon } from './icons.ts'
import type { MachSummary, webData } from '../../scripts/web-data.ts'

type Sample = Evidence['short']
type Archive = ReturnType<typeof webData>
const labels = {
  st: ['St', '斯特劳哈尔数'],
  cdMax: ['C<sub>D,max</sub>', '最大阻力系数'],
  clMax: ['C<sub>L,max</sub>', '最大升力系数'],
}
export const metrics = ['st', 'cdMax', 'clMax'] as const
export const percent = (x: number) => Number((x * 100).toPrecision(4)) + '%'
export const timing = (r: Sample['range']) => r.firstSeconds.toFixed(3) + '–' + r.lastSeconds.toFixed(3) + ' s'

export function status(v: Verdict, compact = false) {
  const [style, text] = ({
    'insufficient-evidence': ['wait', '证据不足'],
    'within-reference': ['ok', '与参考范围一致'],
    'outside-reference': ['alert', '超出参考范围'],
  } as const)[v]
  const short = style === 'ok' ? '范围内' : style === 'alert' ? '超出' : text
  return `<span class="state ${style}">${icon(style)}${compact ? '<span>' + text + '</span><span>' + short + '</span>' : text}</span>`
}

export function assessment({cycles, metrics: values}: Sample) {
  const n = cycles.length
  const tooShort = n < rules.minCycles
  const segments = Array.from({ length: rules.minCycles }, (_, i) => i < n ? '<b></b>' : '<i></i>').join('')
  const note = tooShort
    ? `仅 ${n} 个完整周期，低于最低要求 ${rules.minCycles} 个。以下为估算值。`
    : `已达到 ${rules.minCycles} 个完整周期的要求，按指标分别核对。`
  const rows = metrics.map(key => {
    const m = values[key]
    const [symbol, name] = labels[key]
    const otherReasons = m.reasons.filter(r => !(tooShort && r.startsWith('仅 ' + n + ' 个完整周期')))
    return `<div class="metric">
      <div><em>${symbol}</em><small>${name}</small></div>
      <div><strong>${m.value?.toFixed(5) ?? '—'}</strong><small>参考 ${m.reference.join('–')}</small></div>
      ${status(m.verdict)}
      ${otherReasons.length ? '<p>' + otherReasons.join('') + '</p>' : ''}
    </div>`
  }).join('')
  return `<div class="coverage ${tooShort ? 'limited' : ''}">
    <div><b>完整周期</b><div class="meter" aria-hidden="true">${segments}</div>
    <span><strong>${n}</strong> / ${rules.minCycles} <small>最低要求</small></span></div>
    <p>${note}</p>
  </div>${rows}`
}

function controls({ main, outlet, grid }: Archive, speeds: MachSummary[]) {
  const row = (label: string, control: Pick<Archive['outlet'], 'cdMax' | 'clMax'>) => {
    const delta = (d: number) => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(5)
    return `<tr><td>${label}</td><td>${delta(control.cdMax - main.cdMax)}</td><td>${delta(control.clMax - main.clMax)}</td></tr>`
  }
  return `<h3>${icon('inspect')}单变量对照 <small>相对主算例的长窗变化</small></h3>
    <table><thead><tr><th>仅改变一项</th><th>ΔC<sub>D,max</sub></th><th>ΔC<sub>L,max</sub></th></tr></thead>
    <tbody>${row('出口横向速度外推', outlet)}${row('直径 20 → 30 格', grid)}
      ${speeds.filter(s => s.sha256 !== main.sha256).map(s => row('格子速度 ' + s.meanSpeed.toFixed(3), s)).join('')}</tbody></table>
    <p>偏差成因未确定。插值反弹边界待排查。</p>`
}

export function diagnostics(w: Sample, archive?: Archive, speeds: MachSummary[] = []) {
  const { frequency: f, stability: s } = w
  const outside = [w.metrics.cdMax, w.metrics.clMax].some(m => m.verdict === 'outside-reference')
  const prior = s.historyRange
  const checks = `<h3>${icon('inspect')}采样核验</h3>
    <dl>
      <div><dt>窗前稳定性</dt><dd>${prior ? timing(prior) : '历史不足'}　${s.confirmed ? '通过' : '未确认'}</dd></div>
      <div><dt>过零法 / FFT 主峰</dt><dd>${f.crossingHz?.toFixed(5) ?? '—'} / ${f.fftHz?.toFixed(5) ?? '—'} Hz</dd></div>
      <div><dt>频率相对差</dt><dd>${f.relativeDifference === null ? '无法比较' : percent(f.relativeDifference)}　上限 ${percent(rules.maxFftDifference)}</dd></div>
    </dl>
    ${w.cycles.length < rules.minCycles ? '<p>即使估算值落在参考范围内，周期太少也无法下结论。切换到长采样窗，再看同一次仿真。</p>' : ''}
    ${outside && !archive ? '<p>本次仅复算主算例。请切回预计算查看对应的单变量对照。</p>' : ''}`
  return `<div>${outside && archive ? controls(archive, speeds) : checks}</div>
    <button data-open="details">查看判定明细 ${icon('next')}</button>`
}

export function details(w: Sample, warmup: number) {
  const { frequency: f, spectrum: s, stability, range, cycles } = w
  const differences = (changes: Sample['moving']['changes']) =>
    changes.length ? changes.map(c => `<div><dt>${c.name}</dt><dd>${percent(c.relativeSpan)} / ${percent(c.limit)}</dd></div>`).join('')
      : `<p>不足 ${rules.stability.cyclesPerBlock + 1} 个周期，无法比较两组滑动均值。</p>`
  return `<p class="intro">${timing(range)} · ${range.samples.toLocaleString('en-US')} 个样本 · ${cycles.length} 个完整周期</p>
    <h3>各项测量与判定</h3>
    ${metrics.map(key => {
      const m = w.metrics[key], c = m.cycleRange, split = m.split
      return `<section><h4><em>${labels[key][0]}</em> ${status(m.verdict)}</h4>
        <dl><div><dt>逐周期范围</dt><dd>${c ? c.min.toFixed(7) + '–' + c.max.toFixed(7) : '—'}</dd></div>
        <div><dt>前半 / 后半</dt><dd>${split ? split.first.toFixed(7) + ' / ' + split.second.toFixed(7) : '—'}</dd></div>
        <div><dt>相对差 / 上限</dt><dd>${split ? percent(split.relative) + ' / ' + percent(split.limit) : '—'}</dd></div></dl>
        <p>${m.reasons.join('') || '各项门槛通过。'} 参考范围 ${m.reference.join('–')}。</p></section>`
    }).join('')}
    <h3>窗前稳定性 · ${stability.confirmed ? '通过' : '未确认'}</h3>
    <p>启动排除至 ${warmup.toFixed(3)} s。核验段 ${stability.historyRange ? timing(stability.historyRange) : '缺失'} 有 ${stability.availableCycles} 个完整周期。以下为分组均值的相对极差与上限。</p>
    <dl>${differences(stability.changes)}</dl>
    <h3>窗内滑动均值 · 相对极差与上限</h3><dl>${differences(w.moving.changes)}</dl>
    <h3>频率交叉检查</h3>
    <dl><div><dt>过零频率</dt><dd>${f.crossingHz?.toFixed(7) ?? '—'} Hz</dd></div>
    <div><dt>FFT 主峰</dt><dd>${f.fftHz?.toFixed(7) ?? '—'} Hz</dd></div>
    <div><dt>相对差 / 上限</dt><dd>${f.relativeDifference === null ? '—' : percent(f.relativeDifference)} / ${percent(rules.maxFftDifference)}</dd></div>
    <div><dt>原始格距 1/T</dt><dd>${(1 / s.duration).toFixed(6)} Hz</dd></div>
    <div><dt>补零至 ${s.fftSize} 点后</dt><dd>${s.binHz.toFixed(6)} Hz</dd></div></dl>
    <p>频率格距不表示测量不确定度。下表只保留相邻向上过零点之间的完整周期。</p>
    <div class="scroll"><table><thead><tr><th>周期</th><th>起点 (s)</th><th>终点 (s)</th><th>频率 (Hz)</th><th>St</th></tr></thead><tbody>
    ${cycles.map((c, i) => `<tr><td>${i+1}</td><td>${c.startSeconds.toFixed(5)}</td><td>${c.endSeconds.toFixed(5)}</td><td>${(1 / c.period).toFixed(5)}</td><td>${c.st.toFixed(6)}</td></tr>`).join('')}
    </tbody></table></div>`
}
