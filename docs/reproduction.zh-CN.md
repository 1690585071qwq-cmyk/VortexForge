# VortexForge 中文复跑手册

[English README](../README.md) · [打开交互证据卡](https://vortexforge-teal.vercel.app/) · [流体沙盒](https://vortexforge-teal.vercel.app/sandbox.html) · [原始记录目录](../records/) · [原始力序列与涡量场](../records/re100-d20-zero.json) · [T3 判定与频谱](../records/t3-d20-zero.json) · [T0 自检页](https://vortexforge-teal.vercel.app/self-check.html)

在同一次 Re=100 仿真中，短窗与长窗的 St 保留五位小数都是 0.29912。末尾 1 秒只有 2 个完整周期，低于最低要求 8 个，三项均证据不足。切换到「稳定段长采样窗」，末尾 6 秒有 17 个完整周期。按 [Schäfer 与 Turek 表 4](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=13) 分别判断，St 在参考范围内，Cd_max = 3.42655 和 Cl_max = 1.10679 均高于上限。

## 准备环境

所有命令均从含有 `package.json` 的项目根目录运行。使用 Node.js 22.18+ 和 npm，复核环境为 Node.js 24.23.0。首次运行先执行 `npm ci`。下文的 `*.local.json` 为本地输出，命令会保护已有文件。重跑时请更换文件名，并同步更改下一条命令的 `--input`。

```sh
npm ci
npm test
npm run build
npm run preview
```

从终端给出的 localhost 地址预览，或通过 HTTPS 访问，以便使用浏览器的 SHA-256 校验。按 Ctrl+C 停止预览服务后可继续运行其他命令。开发时可改用 `npm run dev`。

| 目标 | 最短复核路径 |
| --- | --- |
| [T0 格子自检](#t0-格子自检) | `npm run --silent check:t0` |
| [T1 直通道和 T6 质量守恒](#t1t2t6-稳态与守恒) | `npm run bench:channel -- --out channel.local.json` |
| [T2 稳态圆柱绕流](#t1t2t6-稳态与守恒) | `npm run bench:re20 -- --out re20.local.json`，主算例预期退出码为 2 |
| [T3 周期流与 T4 合成信号](#t3t4-周期流与合成信号) | `npm run analyze:re100 -- --out t3.local.json` 复核存档，`node --test tests/synthetic.test.ts` 单独检查判定逻辑 |
| [T5 沙盒压力测试](#现场复算马赫数对照与-t5-压力测试) | `npm run stress:sandbox -- --seconds 600 --seed 20261216 --out stress.local.json` |

## 现场复算、马赫数对照与 T5 压力测试

1. **现场复算**　首页点击「现场复算」再点击「开始完整复算」。[浏览器 Worker](../src/replay.worker.ts) 从静止推进 96,000 步。可取消、重启或继续查看原有证据。完成后可切换来源，从「数据来源」下载本次 JSON。浏览器实测时间覆盖初始化到末帧涡量计算，设备及负载会影响耗时。[本机样本](../records/re100-browser-d20-zero.json) 耗时 90.947 s。
2. **马赫数对照**　在相同 Re、网格和物理采样时刻下，对比格子平均速度 [0.025](../records/t3-d20-zero-u025.json)、[0.050](../records/t3-d20-zero.json) 和 [0.100](../records/t3-d20-zero-u10.json)。三组均未发散，力系数峰值仍全部超界。速度变化同时影响 Ma、τ⁺、时间步长和启动时长，不能据此分配各项误差。
3. **流体沙盒**　拖动画笔或橡皮擦，也可聚焦画布后用方向键移动、按空格绘制。雷诺数范围为 20–500，参考直径固定为 12 格。编辑会重建边界，保留未变流体格点的速度，密度重新初始化为 1。失稳时恢复默认圆柱和 Re = 150。仅用于定性观察。
4. **T5 压力测试**　[脚本](../scripts/stress-sandbox.ts)在 Node Worker 中调用与网页相同的[沙盒核心](../src/sandbox.ts)，随机操作 600 秒，定期注入非有限值和高流速失稳条件，检查回退后能否继续推进。[查看实测日志](../records/t5-sandbox.json)。缩短时长只用于快速自测。

以下命令依次复核已存档的浏览器记录、重做两组速度对照并运行完整 T5。要分析刚下载的 JSON，请把第一行的 `--input` 换成本次下载路径。

```sh
npm run analyze:re100 -- --input records/re100-browser-d20-zero.json --out browser-check.local.json
npm run bench:re100 -- --diameter 20 --speed 0.025 --outlet zero --steps 192000 --stride 8 --out low.local.json
npm run analyze:re100 -- --input low.local.json --out low-t3.local.json
npm run bench:re100 -- --diameter 20 --speed 0.1 --outlet zero --steps 48000 --stride 2 --out high.local.json
npm run analyze:re100 -- --input high.local.json --out high-t3.local.json
npm run stress:sandbox -- --seconds 600 --seed 20261216 --out stress.local.json
```

## 复核交互证据卡

- 两个采样窗共享 24 s 的末帧。指向或轻触图表读取格点、时序样本、逐周期 St 或频谱幅值。「查看判定明细」列出实际使用的完整周期及各项检查。
- [构建检查](../scripts/web-data.ts)对照五份预计算原始文件、T3 记录和分析结果。浏览器单独加载主算例，校验 SHA-256 后调用[共用分析器](../src/analysis/re100.ts)。「数据来源」支持下载当前来源的原始 JSON，分别标明 Node 预计算或浏览器实测耗时。
- 逐周期范围描述观测波动，FFT 格距描述频率采样。判定门槛为教学用工程约定，不能据此给出统计置信区间。

![同一主算例的末帧涡量和升力系数，蓝色为长窗，橙色为短窗](../records/re100-d20-zero.svg)

## T3、T4 周期流与合成信号

[T4 合成测试](../tests/synthetic.test.ts)不依赖流场，用已知频率 3 Hz、含启动瞬态的信号检查两窗判定。运行 `node --test tests/synthetic.test.ts`，可核对短窗证据不足、长窗恢复 3 Hz、逐周期范围跨界及频率冲突等情形。

只想复核已有数据时，运行 `npm run analyze:re100 -- --out t3.local.json`。分析器默认读取归档的 20 格主算例。以下命令从静止重算 24 秒物理时间，并分别改变出口横向速度处理和网格分辨率。

```sh
npm run bench:re100 -- --out re100.local.json
npm run analyze:re100 -- --input re100.local.json --out replay.local.json
npm run bench:re100 -- --outlet extrapolate --out outlet.local.json
npm run analyze:re100 -- --input outlet.local.json --out outlet-t3.local.json
npm run bench:re100 -- --diameter 30 --out grid.local.json
npm run analyze:re100 -- --input grid.local.json --out grid-t3.local.json
```

[出口对照](../records/t3-d20-extrapolate.json)把出口横向速度从强制为零改为从内邻列复制。[网格对照](../records/t3-d30-zero.json)将圆柱直径从 20 格提高到 30 格，格子平均速度不变，τ⁺ 随单位换算改变。两组的阻力、升力峰值仍高于上限。两档分辨率不足以确定网格收敛阶，插值反弹的影响待排查。

分析成功只表示生成完整报告，各指标结论请查看 `short.metrics` 和 `long.metrics`。原始文件与分析结果由 `source.sha256` 配对。`node scripts/plot-re100.ts` 从已归档的主算例重新绘制上图。

[判定规则](../src/analysis/rules.ts)集中定义采样窗、稳定性门槛、最少周期数、FFT 交叉检查和各项参考区间。[频率测量](../src/analysis/signal.ts)与[窗口判定](../src/analysis/evidence.ts)可直接由 Node 和浏览器共用。FFT 格点间隔和逐周期波动均不代表统计置信区间。

## T1、T2、T6 稳态与守恒

[T1 和 T6 存档](../records/channel.json)记录了直通道泊肃叶速度剖面的相对 L2 误差 0.00239244（上限 0.01）与封闭算例的最大相对质量漂移 6.75 × 10⁻¹⁵（上限 10⁻¹⁰）。T6 采用水平周期边界，开放通道的密度变化需另行分析。

Re=20 主算例达到了本项目的稳态判据。实测 Cd = 5.76769，高于 [Schäfer 与 Turek 表 3](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=12) 的 5.5700–5.5900。ΔP = 0.11973 Pa，仅记录。[查看 Re=20 主算例 JSON](../records/re20-d20-u05-ramp4.json)。

T2 先排除入口缓启动和两个通道对流时间，再要求连续四个检查段的段间及相邻步速度场相对变化均小于 10⁻⁵，段内 Cd 极差小于 10⁻⁴。满足条件后，取这四段的 Cd 均值判定。

```sh
npm run bench:channel -- --out channel.local.json
npm run bench:re20 -- --out re20.local.json
```

若要将 JSON 直接输出到标准输出，省略 `--out` 并使用 `npm run --silent bench:re20`。进度和摘要写入标准错误。无论 Cd 是否在参考区间内，已完成的算例都保留判定与参数记录。

| 退出码 | 含义 |
| --- | --- |
| 0 | 满足对应检查 |
| 1 | 参数、文件或运行错误 |
| 2 | 已收敛但超出参考区间或误差门槛。当前 Re=20 主算例预期返回 2 |
| 3 | 在步数上限内未收敛，不给出稳态 Cd |

默认直径 20 格、格子平均速度 0.05、半余弦缓启动 4 个检查段。可传入 `--diameter`、`--speed`、`--ramp-blocks`、`--max-steps`。用 `--ramp-blocks 0` 可复现旧版突加入口。算法见[流场模块](../src/solver/flow.ts)、[直通道与闭域检查](../src/benchmarks/channel.ts)、[收敛和判定](../src/benchmarks/re20.ts)。

`npm test` 会重算 T1 和 T6、核验 T2 记录并覆盖短程算例。完整的 T2 复跑由上面的 `bench:re20` 命令执行。自动化测试通过与 Cd 在参考区间内是两个独立结论。

## T0 格子自检

1. 从首页打开「T0 自检」，查看六项结果。展开「平衡态矩恢复」，核对输入密度、速度、最大绝对偏差与允许偏差。
2. 在左图选择 2 号方向，确认速度为 (0, 1)、权重为 1/9，4 号方向高亮。选择 0 号时，反向也是 0。
3. 点击「重新自检」，检查完成时间更新。下载 JSON 后，可与下列命令的输出逐项核对。网页偏差显示三位有效数字，JSON 保留原始计算值。

运行 `npm run --silent check:t0` 可获取六项结果的 JSON。若有失败项，命令以退出码 1 结束。

### T0 方法与限度

- [格子定义](../src/solver/lattice.ts)采用 y 轴向上，按静止、东、北、西、南、东北、西北、西南、东南排列。每个格点连续存放九个双精度分布值。
- [碰撞](../src/solver/collision.ts)对相反方向的偶分量和奇分量分别松弛。格子单位下，τ⁺ = ½ + 3ν，τ⁻ = ½ + (3/16)/(τ⁺ − ½)。参见 [Weinmiller 等，式 (2)–(6) 和附录 A](https://doi.org/10.1029/2023WR034770)。
- [自检](../src/solver/self-check.ts)中，权重乘以 36 后按整数检查，方向配对也要求零偏差。其余四项取各自最大绝对偏差，容差设为 32 × Number.EPSILON（约 7.11 × 10⁻¹⁵），只适用于这里量级约为 1 的单格浮点运算。
- [独立测试](../tests/lattice.test.ts)还按逐方向公式对非平衡分布计算碰撞期望值，检查每个分量及相邻格点。单格守恒无法说明长时间的总密度漂移，也无法确定阻力、升力或频率的误差。

### 几何与单位

[DFG 参数](../src/solver/dfg.ts)和[预设测试](../tests/dfg.test.ts)采用 [Schäfer 与 Turek（1996）第 2.1–2.2 节、图 1](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=3) 的定义。通道为 2.2 m × 0.41 m，圆柱直径为 0.1 m，圆心在 (0.2, 0.2) m。物理运动黏度为 0.001 m²/s。格点中心与上下壁相距半格，入口抛物线按格点中心取样。

下表为参数换算示例，采用直径 20 格、格子平均速度 0.05、网格 440 × 82。要求直径取 10 的正整数倍，以便网格与通道边缘对齐。

| 预设 | 物理入口峰速 (m/s) | 物理平均速度 (m/s) | 每步物理时间 (s) | 格子 ν | τ⁺ | τ⁻ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2D-1，Re = 20 | 0.3 | 0.2 | 0.00125 | 0.05 | 0.65 | 1.75 |
| 2D-2，Re = 100 | 1.5 | 1 | 0.00025 | 0.01 | 0.53 | 6.75 |

每份基准记录另存实际参数和运行步数。T2 的稳态判据与 T3 的周期稳定性判据分别核查。

## 分段验收

第 01–06 阶段已验收。下表保留各阶段交付时的原始报告。第 07 阶段仅保存参赛草稿，未正式提交。

| 阶段 | 验收内容 |
| --- | --- |
| [第01阶段 · 验收报告](../reports/VortexForge-第01阶段-求解器骨架与T0自检-验收报告.md) | 本地 Git 仓库、TypeScript 工程、D2Q9 / TRT 核心、T0、Vercel 自检页 |
| [第02阶段 · 验收报告](../reports/VortexForge-第02阶段-Re20圆柱绕流与守恒测试-验收报告.md) | 流场推进与边界、泊肃叶流 T1、质量守恒 T6、Re = 20 CLI 复跑与带参数的收敛记录 T2。Cd 单独判定，ΔP 仅报告 |
| [第03阶段 · 验收报告](../reports/VortexForge-第03阶段-Re100预计算与分指标判定-验收报告.md) | 核对 DFG 参考区间，进行 T4 合成信号测试，完成 Re = 100 预计算、来源记录和 T3 分指标判定 |
| [第04阶段 · 验收报告](../reports/VortexForge-第04阶段-交互证据卡与上线核验-验收报告.md) | 同次仿真的长短窗证据卡、判定规则、指标与来源核查、生产部署 |
| [第05阶段 · 验收报告](../reports/VortexForge-第05阶段-现场复算与流体沙盒及压力测试-验收报告.md) | P1 现场复算、沙盒、马赫数对照与 T5 压力测试 |
| [第06阶段 · 验收报告](../reports/VortexForge-第06阶段-参赛材料与发布核验-验收报告.md) | 公开源码、三分钟视频、README、Devpost 文案、匿名试用页与发布核验。尚无试用记录（n = 0），尚未提交 Devpost |
| 第07阶段 · 提交前核验 | [英文操作指南](../output/pdf/VortexForge-Quick-Guide.pdf)、[图集](../submission/gallery/)、[发布检查脚本](../scripts/check-release.ts)。含非公开链接的报告仅保留在本机 |

使用 Node.js 24.23.0 在项目根目录依次运行 `npm ci`、`npm run build`、`npm run check:release`。最后一条命令匿名请求正式站与 GitHub，对比文件内容，检查视频分段和原始成片。若在其他环境重建后发现差异，先核对构建版本、依赖锁文件与提交版本。可选参数 `-- --video "<平台观看链接>"` 只检查网址格式。平台实播和 Devpost 提交回执须另行核对。
