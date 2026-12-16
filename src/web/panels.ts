import { rules } from '../analysis/rules.ts'
import type { Re100Run } from '../benchmarks/re100.ts'
import { metrics, percent, status } from './assessment.ts'
import { archive, rawUrl } from './data.ts'
import { icon } from './icons.ts'

const source = rules.source
const citation = `<a href="${source.url}" target="_blank" rel="noopener">Schäfer &amp; Turek (1996) · ${source.case} · 第 ${source.page} 页表 ${source.table}${icon('external')}</a>`

export function criteria() {
  const { stability: s, maxSplitDifference: split } = rules
  const r = s.relativeSpan
  return `<p class="intro">适用于二维、低雷诺数、不可压缩流动的教学算例。阈值是本项目的工程约定，逐周期波动不代表统计置信区间。</p>
    <h3>先看证据，再逐项对照</h3>
    <div class="explain">
      <p>${status('insufficient-evidence')} 共同门槛未通过，或该指标出现窗内漂移、前后半窗差异超限、逐周期范围跨越任一参考边界。</p>
      <p>${status('within-reference')} 门槛全部通过，测量值和所有逐周期值都在参考区间内，含端点。</p>
      <p>${status('outside-reference')} 门槛全部通过，测量值和所有逐周期值都在区间同一侧的外部。</p>
    </div>
    <h3>共同门槛</h3>
    <p><b>窗前稳定性。</b>排除入口加速段和 ${s.advectiveTransits} 个通道对流时间。最多回看窗前 ${s.lookbackSeconds} 秒，取最近 ${s.blocks * s.cyclesPerBlock} 个完整周期，分为 ${s.blocks} 组，每组 ${s.cyclesPerBlock} 个。历史不足或任一分组均值相对极差超限，三项都暂缓判定。</p>
    <p><b>完整周期数 Nₘᵢₙ = ${rules.minCycles}。</b>升力系数去均值后，线性插值求向上过零时刻。相邻两次向上过零构成一个周期，舍去两端残缺部分。样本以步号 × Δt 计时。</p>
    <p><b>频率交叉检查。</b>使用去均值的升力信号，加对称 Hann 窗、补零并对 FFT 主峰做三点对数抛物插值。两频率之差的绝对值除以过零频率，超过 ${percent(rules.maxFftDifference)} 或任一频率缺失时，三项均证据不足。1/T 和补零后的格距都不代表测量不确定度。</p>
    <h3>每项如何独立判断</h3>
    <p>St = D / (Ū × 平均周期)。阻力、升力均取完整周期中原始带符号系数的最大值。用连续 ${s.cyclesPerBlock} 个周期的滑动均值复核窗内漂移，阈值与窗前一致。某项超限时仅暂停该项。</p>
    <dl>
      <div><dt>周期</dt><dd>${percent(r.period)}</dd></div>
      <div><dt>阻力系数均值</dt><dd>${percent(r.cdMean)}</dd></div>
      <div><dt>升力系数峰峰值</dt><dd>${percent(r.clPeakToPeak)}</dd></div>
      <div><dt>升力系数均值</dt><dd>${percent(r.clMeanByPeakToPeak)}</dd></div>
    </dl>
    <p>相对极差用最大值与最小值之差除以均值的绝对值，升力均值改用平均峰峰值归一化。再将完整周期分成前后两半，奇数时后半多一个。两半估计值之差取绝对值，除以两者绝对值的平均数。</p>
    <table><thead><tr><th>指标</th><th>半窗相对差上限</th><th>参考范围</th></tr></thead><tbody>
      ${metrics.map((k, i) => `<tr><td>${['St','Cd_max','Cl_max'][i]}</td><td>${percent(split[k])}</td><td>${rules.reference[k].join('–')}</td></tr>`).join('')}
    </tbody></table>
    <p>采用未舍入的数值判定。逐周期范围同时包含边界和边界外侧的值就算跨界，即使最终估计值接近参考值也暂缓判定。</p>
    ${citation}`
}

export function provenance(run?: Re100Run) {
  const { main, grid, outlet } = archive
  const { solver } = main
  const summary = run && run.parameters
  const download = `<a class="download" href="${rawUrl}" download="${main.file}">${icon('download')}下载主算例原始 JSON</a>`
  return `<p class="intro">预计算记录 · DFG 2D-2 · Re = 100<br>
    ${run ? '主算例 SHA-256 校验通过。浏览器按同一份原始力序列计算两个采样窗，显示同一末帧。' : '主算例尚未完成校验，当前没有可用的分析结果。'}</p>
    ${run && summary ? `<h3>算例参数</h3><dl>
      <div><dt>模型与边界</dt><dd>${run.setup.collision} · 半步反弹</dd></div>
      <div><dt>网格 / 圆柱直径</dt><dd>${summary.nx} × ${summary.ny} / D = ${summary.diameter} 格</dd></div>
      <div><dt>通道与圆柱直径</dt><dd>${summary.physical.length} × ${summary.physical.height} m / ${summary.physical.diameter} m</dd></div>
      <div><dt>圆心 (x, y)</dt><dd>(${summary.physical.centerX}, ${summary.physical.centerY}) m</dd></div>
      <div><dt>平均流速 Ū</dt><dd>${summary.physical.meanSpeed} m/s · 格子速度 ${summary.meanSpeed}</dd></div>
      <div><dt>τ⁺ / 入口峰值 Ma</dt><dd>${summary.rates.tauPlus} / ${run.setup.inletPeakMach.toFixed(3)}</dd></div>
      <div><dt>步数 / 仿真时间</dt><dd>${run.steps.toLocaleString('en-US')} 步 / ${run.simulatedSeconds} s</dd></div>
      <div><dt>时间步长 Δt</dt><dd>${summary.dt} s</dd></div>
      <div><dt>采样间隔</dt><dd>${run.samples.sampleEvery} 步 / ${run.samples.intervalSeconds} s</dd></div>
      <div><dt>启动加速段</dt><dd>${run.setup.rampSteps.toLocaleString('en-US')} 步</dd></div>
    </dl><p>入口为抛物线速度剖面，出口定密度，横向速度设为零。另有三档格子速度的马赫数对照，记录了力系数和末帧平均密度的变化。</p>` : ''}
    <h3>实测耗时与存档</h3>
    <p>求解耗时 ${solver.elapsedSeconds.toFixed(2)} s，记录于 ${solver.platform} ${solver.arch} 的 Node ${solver.node}，三组算例并行运行。网页仅重做信号分析。</p>
    <p>求解启动时间（UTC） ${solver.startedAt}<br>原始文件 <code>${main.file}</code></p>
    <div class="hash">求解提交<code>${solver.commit}</code>
      归档分析提交<code>${main.analysis.commit}</code>
      原始文件 SHA-256 · source.sha256<code>${main.sha256}</code></div>
    ${run ? download : ''}
    <h3>单变量对照的来源</h3>
    <p>以下出口与网格对照和主算例的求解、分析提交相同。各组采用相同的物理时长和采样间隔。构建时校验原始文件并重做信号分析，网页仅加载对照摘要。格子速度对照的独立提交及摘要见「马赫数对照」。</p>
    ${[outlet, grid].map((c, i) => `<section><b>${i ? '圆柱直径提高到 30 格' : '出口横向速度改为内邻列外推'}</b>
      <p>长窗 Cd_max ${c.cdMax.toFixed(5)}，Cl_max ${c.clMax.toFixed(5)}。</p>
      <div class="hash">${c.file} · SHA-256<code>${c.sha256}</code></div></section>`).join('')}
    <p>提高分辨率时保持格子平均速度不变，τ⁺ 随单位换算改变。两级网格不足以确定收敛阶。</p>${citation}`
}
