# VortexForge 第06阶段验收报告

**2026 年 12 月 16 日 · 参赛材料与公开发布 · 待验收**

[观看 3 分钟演示](https://vortexforge-teal.vercel.app/demo.html) · [打开证据卡](https://vortexforge-teal.vercel.app/) · [GitHub 源码](https://github.com/1690585071qwq-cmyk/VortexForge) · [下载 MP4](https://github.com/1690585071qwq-cmyk/VortexForge/releases/download/v1.0.0/VortexForge-demo.mp4)

网站、源码和视频均已公开。英文 README、九段 Devpost 文案、试用页和空表已备齐。**真实试用 n = 0，Devpost 尚未提交。** 本阶段保留既有判定规则与数值记录，没有新增 P2 功能。

## 一、建议按这个顺序验收

1. 打开[证据卡](https://vortexforge-teal.vercel.app/)。短窗只有 2 个完整周期，最低要求为 8 个。即使 St 看起来落在参考范围内，三项仍显示“证据不足”。
2. 点击一次“稳定段长采样窗”。涡量图维持在同一末帧，选区从 1,000 点扩大到 6,000 点，共 17 个完整周期。打开“查看判定明细”和“判定规则”复核。
3. 播放[演示视频](https://vortexforge-teal.vercel.app/demo.html)，重点看开头切换、1 分 10 秒的逐项判断、1 分 50 秒的复跑证据。可在章节列表直接跳转。
4. 用未登录的浏览器打开 [GitHub 版本页](https://github.com/1690585071qwq-cmyk/VortexForge/releases/tag/v1.0.0)，下载成片或源码。在离线环境可直接打开 [MP4](../public/VortexForge-demo.mp4) 和[试用页](../public/trial.html)。
5. 验收试用流程时只用测试文字。确认可复制或下载，刷新后输入框为空。演练不计入 n。

![正式站播放页与六章导航](../docs/screenshots/stage06-demo.jpg)

## 二、关键读数

Re = 100，DFG 2D-2。短窗为 23.001–24.000 s，长窗为 18.001–24.000 s。比较基于未舍入的数字，表中列出显示值。参考范围来自 [Schäfer 与 Turek 原文表 4](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=13)。

| 指标 | 短窗估算，均证据不足 | 长窗实测 | 参考范围 | 长窗判定 |
| --- | ---: | ---: | ---: | --- |
| St | 0.29912 | 0.29912 | 0.295–0.305 | 范围内 |
| Cd_max | 3.42421 | 3.42655 | 3.22–3.24 | 高于上限 |
| Cl_max | 1.10573 | 1.10679 | 0.99–1.01 | 高于上限 |

- 长窗过零频率 2.99120 Hz，Hann FFT 主峰 2.99125 Hz，相对差 0.001689%，限值 3%。逐周期范围描述观测波动，频谱格距描述频率网格。
- 改出口对两个力峰值影响较小。细网格和较低格子速度下峰值降低，仍高于上限。两级网格不足以确定收敛阶，马赫数、松弛时间、时间步长与入口加速时长的影响仍待区分。
- Re = 20 稳态 Cd 为 5.76769，高于 5.5700–5.5900。ΔP 为 0.11973 Pa，仅报告。完整数据及五组对照见 [README](../README.md)。

## 三、视频、讲稿和参赛文案

| 时间 | 画面与核验内容 |
| --- | --- |
| 0:00–0:30 | 同一张涡量图，约第 14 秒切换短、长窗。St 显示值相同，证据等级改变 |
| 0:30–1:10 | 公开判据、窗前稳定性、向上过零、完整周期、Hann FFT 交叉检查与半窗比较 |
| 1:10–1:50 | St 与两项力峰值分别判定，展示出口、网格、格子速度对照 |
| 1:50–2:20 | 原始记录 SHA-256、求解和分析提交、浏览器复算实测、T4 已知 3 Hz 信号测试 |
| 2:20–2:40 | 沙盒手绘障碍慢放，另一次全堵塞触发回退，展示匿名试用与 n = 0 |
| 2:40–3:00 | 二维低雷诺数范围、力系数偏差、正式站与公开仓库 |

- 成片时长 180.000 s，1920 × 1080，25 fps，共 4,500 帧，H.264 视频、AAC 音频。6 个章节，26 条英文字幕。文件为 7,081,845 字节。
- 画面取自本地构建的实际操作，标注了点击位置，并用归档数据重绘曲线和频谱特写。复算等待段经过剪辑，**本次录制实测 89.51 s**。第05阶段存档的 90.947 s 来自另一次运行，设备与并行负载会影响耗时。
- 英语合成旁白采用 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) 的 `af_heart` 音色。成片已内嵌英语字幕。另附[逐段讲稿](../submission/demo-script.md)、[独立 SRT](../submission/VortexForge.en.srt)、[封面](../public/demo-cover.jpg)。
- [Devpost 英文稿](../submission/devpost.md)按任务书九段组织，含实测数据、[教学模拟器对照](https://physics.weber.edu/schroeder/fluids/)、局限性、AI 辅助开发和合成旁白披露。

## 四、试用观察

[匿名试用页](https://vortexforge-teal.vercel.app/trial.html) · [界面截图](../docs/screenshots/stage06-trial.jpg) · [主持人空表](../submission/trial-record.zh-CN.md)

仅向 2–3 位未接触过本工具的人展示试用页，先不展示主卡、视频或判据。A、B 两段都早于主卡采样窗，页面给出曲线和数字，不显示判断结果。只问以下问题。

> 你会引用哪一组？还缺什么证据？

回答仅在参与者设备上处理。可复制原话或下载本机文本，无自动提交。实填记录放入被 Git 忽略的 `submission/trial.local/`。记录匿名留存和公开引用两项授权。现无真实原话，未作教学效果推断。后续有获准引用的回答时，同步更新文案和演示中的样本量与引语。

## 五、上线与复跑证据

| 项目 | 实测结果 |
| --- | --- |
| 公开仓库 | 匿名 GitHub API 返回公开状态。版本 [v1.0.0](https://github.com/1690585071qwq-cmyk/VortexForge/tree/v1.0.0) 对应 [902f261](https://github.com/1690585071qwq-cmyk/VortexForge/commit/902f261f55395c595ca83f2197c9885114bf520e)，保留此前 13 次提交 |
| 干净环境复跑 | 从公开标签重新克隆，Node.js 24.23.0 下执行 `npm ci`、`npm test`、`npm run build`。72/72 通过，其中 T4 为 11 项，试用页新增 3 项。重建 21 个文件与发布构建逐字节一致 |
| 试用数据 | `node scripts/trial.ts` 重建后无差异，测试逐点核对 5,002 个坐标和 24 个数值单元格。浏览器实测本地下载、刷新清空 |
| Vercel | 生产部署 `dpl_BKrYtjgtBe8NC97BBzkip6PsBqG2` 为 READY。正式域名全部 21 个文件匿名 HTTP 200，逐文件 SHA-256 匹配 |
| 视频访问 | GitHub Release 匿名下载与原件逐字节一致。正式站 MP4 分段请求返回 HTTP 206，类型为 video/mp4。浏览器实播，6 个章节均可跳转，时间与高亮一致 |
| 页面检查 | [主卡](https://vortexforge-teal.vercel.app/)、[沙盒](https://vortexforge-teal.vercel.app/sandbox.html)、[自检](https://vortexforge-teal.vercel.app/self-check.html)、演示、试用共 5 页在本次操作中无控制台警告或错误。自检 6/6 通过。另检查了 320 和 390 像素宽的播放器及 390 像素宽的试用页 |
| 日志抽查 | 该部署近 15 分钟的运行日志未返回 error 或 fatal 记录，未配置外部日志转发。检查范围仅覆盖本次发布与验收操作 |

成片 SHA-256 为 `a6adcc8cf1c89b78c364522cedeb52e7c614254c1d9bed717ae53ce5e4052a43`。在项目根目录可用以下命令独立复核。完整 T0–T6 命令与记录见[中文复跑手册](../docs/reproduction.zh-CN.md)。

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
Get-FileHash -Algorithm SHA256 -LiteralPath public/VortexForge-demo.mp4
npm.cmd run preview
```

## 六、提交前仍需完成

- [ ] 邀请 2–3 位新用户试用。如未收到可用原话，保留 n = 0，不加入引语。
- [ ] 验收后选择视频平台。[Devpost 视频栏说明](https://help.devpost.com/article/85-uploading-a-demo-video)要求 YouTube、Vimeo 或优酷链接。当前公开播放页和 MP4 可用于验收或正文，不能直接填入该栏。
- [ ] 确认参赛信息、团队和披露内容，提交 Devpost 初版并核对成功回执。**目前仅备好文案，未向 Devpost 提交。**
- [ ] [赛事规则](https://stem-for-tomorrow.devpost.com/rules)所列截止时间为 2026 年 12 月 18 日 23:59 PST，即北京时间 12 月 19 日 15:59。按任务书，目标为北京时间 12 月 19 日 12:00 前提交初版，15:00 前复查公开权限、播放、仓库和站点。

本次交付止于第06阶段验收。
