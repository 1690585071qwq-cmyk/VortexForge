import type { MachSummary } from '../../scripts/web-data.ts'
import { rules } from '../analysis/rules.ts'
import { metrics, status } from './assessment.ts'

export function comparison(rows: MachSummary[], mainDigest: string) {
  const reference = rows.find(r => r.sha256 === mainDigest)!
  const scale = Math.max(...rows.map(r => Math.abs(r.densityChange)), Number.EPSILON)
  const row = (name: string, format: (r: MachSummary) => string) =>
    `<tr><th scope="row">${name}</th>${rows.map(r => `<td>${format(r)}</td>`).join('')}</tr>`
  const header = `<thead><tr><th>格子速度 Ū</th>${rows.map(r =>
    `<th>${r.meanSpeed.toFixed(3)}${r === reference ? ' · 主' : ''}</th>`).join('')}</tr></thead>`
  const names = {st:'St', cdMax:'Cd_max', clMax:'Cl_max'}
  const measurements = metrics.map(key => row(
    `${names[key]} <small>${rules.reference[key].join('–')}</small>`,
    r => `<strong>${r[key].toFixed(5)}</strong>${status(r.verdicts[key], true)}`
  )).join('')
  const reasons = rows.flatMap(r => metrics.flatMap(key => r.reasons[key].map(
    why => `<p>${r.meanSpeed.toFixed(3)} · ${names[key]}　${why}</p>`)))
  return `<p class="intro">固定 Re = 100、440 × 82 网格、直径 20 格及出口条件，只调整格子平均速度。三组预计算均完成 24 s 仿真，每 0.001 s 采样，比较末尾 6 s。</p>
    <h3>数值稳定，峰值就准确吗？</h3>
    <div class="scroll"><table class="comparison">${header}<tbody>
      ${row('τ⁺', r => r.tauPlus.toFixed(3))}
      ${row('峰值 Ma', r => r.peakMach.toFixed(4))}
      ${row('完整周期', r => String(r.cycles))}
      ${measurements}
    </tbody></table></div>
    ${reasons.join('')}
    <h3>末帧平均密度相对初始值的变化</h3>
    <div class="bars">${rows.map(r => `<div>
      <span>Ū = ${r.meanSpeed.toFixed(3)}</span><span class="track"><i style="width:${100 * Math.abs(r.densityChange) / scale}%"></i></span>
      <b>${r.densityChange >= 0 ? '+' : '−'}${(Math.abs(r.densityChange) * 100).toFixed(5)}%</b></div>`).join('')}</div>
    <p>三组都没有发散。随格子速度增加，τ⁺ 远离 0.5，末帧密度偏移和两个力系数峰值都增大。即使在最低速度下，两个峰值仍高于各自上限。</p>
    <p>密度偏移反映开放流场的末帧状态，不能当作封闭系统的守恒误差。马赫数、黏度、时间步长和启动时长随速度联动，实验只能说明对格子速度的敏感性，无法分离弱可压缩性的误差占比。</p>
    <details><summary>运行参数与记录来源</summary>
      <div class="scroll"><table class="comparison">${header}<tbody>
        ${row('平均 Ma', r => r.meanMach.toFixed(5))}
        ${row('Δt (ms)', r => (r.dt * 1000).toFixed(3))}
        ${row('总步数', r => r.steps.toLocaleString('en-US'))}
        ${row('采样步距', r => String(r.stride))}
        ${row('入口加速 (s)', r => r.rampSeconds.toFixed(4))}
        ${row('启动排除至 (s)', r => r.warmupEnd.toFixed(4))}
        ${row('Node 耗时 (s)', r => r.elapsedSeconds.toFixed(2))}
      </tbody></table></div>
      <p>各组均在 12.001 s 的窗前核验起点之前完成启动排除。记录包含并行运行，耗时仅作实录。</p>
      ${rows.map(r => `<section class="hash"><b>${r.file}</b><br>求解 ${r.solverCommit.slice(0,7)} · 分析 ${r.analysisCommit.slice(0,7)} · 原始文件 SHA-256<code>${r.sha256}</code></section>`).join('')}
    </details>`
}
