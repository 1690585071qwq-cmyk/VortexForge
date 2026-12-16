# VortexForge — Can You Trust a Simulation?

[**Open the evidence card**](https://vortexforge-teal.vercel.app/) · [Watch the demo](https://vortexforge-teal.vercel.app/demo.html) · [GitHub](https://github.com/1690585071qwq-cmyk/VortexForge) · [中文复跑手册](docs/reproduction.zh-CN.md)

VortexForge helps students decide which results they can cite from a simulation of flow past a cylinder. Change the sampling window to see how much evidence supports each number.

## Try it in 30 seconds

1. Start on **短采样窗** (short window). The Strouhal number, a measure of vortex shedding frequency, reads **0.29912**. The last second contains **2 complete cycles**. With fewer than 8, all three metrics show **证据不足** (insufficient evidence).
2. Click **稳定段长采样窗** (long window). The wake stays fixed as the window expands to **17 cycles** over six seconds. The Strouhal number still rounds to **0.29912**. Now there’s enough evidence to say it falls within range. Peak drag and lift both exceed their limits.
3. Open **查看判定明细** (details) to inspect the cycles behind each verdict.

[![The wake at 24 seconds above the lift trace from the same run. Blue marks the last six seconds and orange marks the last second.](records/re100-d20-zero.svg)](https://vortexforge-teal.vercel.app/)

## What the solver measured

### Re = 100 · Periodic flow (DFG 2D-2)

The [raw run](records/re100-d20-zero.json) contains 24,000 force samples, one every millisecond of simulation time. Both windows end at step 96,000. The [analysis](records/t3-d20-zero.json) compares each metric with [Schäfer & Turek (1996), Table 4](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=13).

| Metric | Reference | Short¹ (23.001–24.000 s) | Long (18.001–24.000 s) | Long-window verdict |
| --- | ---: | ---: | ---: | --- |
| Strouhal number (St) | 0.295–0.305 | 0.29912 | 0.29912 | Within range |
| Peak drag coefficient (Cd_max) | 3.22–3.24 | 3.42421 | 3.42655 | Above range |
| Peak lift coefficient (Cl_max) | 0.99–1.01 | 1.10573 | 1.10679 | Above range |

¹ All three short-window estimates have insufficient evidence. Times show the first and last samples.

### Re = 20 · Steady flow (DFG 2D-1)

The [steady run](records/re20-d20-u05-ramp4.json) met the [convergence criteria](src/benchmarks/re20.ts) after 94,550 steps. Only drag enters the comparison with [Schäfer & Turek, Table 3](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=12).

| Metric | Measured | Reference used | Verdict |
| --- | ---: | ---: | --- |
| Drag coefficient (Cd) | 5.76769 | 5.5700–5.5900 | Above range |
| Pressure difference (ΔP) | 0.11973 Pa | — | Report only |

## How the card decides

The paper supplies the benchmark ranges. The [thresholds](src/analysis/rules.ts) and [decision logic](src/analysis/evidence.ts) are engineering choices for this project. Open **判定规则** (rules) to inspect them.

1. **Check for startup effects.** Exclude the inlet ramp and two channel transit times. In the six seconds before the window, compare the last three groups of four cycles. Relative drift limits are 1% for period, 0.5% for mean drag, 2% for peak-to-peak lift and 1% for mean lift scaled by peak-to-peak lift.
2. **Count complete cycles.** [Interpolate rising zero crossings](src/analysis/signal.ts) of mean-centered lift. Compute St = D / (Ū × mean period) using cylinder diameter D and mean inlet speed Ū. Take the maximum of each signed force coefficient over complete cycles. Require at least 8 cycles and agreement within 3% between the crossing frequency and the Hann-windowed FFT peak.
3. **Check each metric.** Repeat the drift checks on moving groups of four cycles. Split the cycles into halves and compare estimates. The limits are 1% for St, 0.5% for Cd_max and 2% for Cl_max. A failed check or a cycle range crossing a reference boundary means **insufficient evidence** for the affected metrics. Otherwise report **within** or **outside** the reference range.

Cycle ranges describe observed variation. FFT bin spacing describes the frequency grid. Neither provides a statistical confidence interval.

## What changes the force estimates?

Each [Re = 100 comparison](records/) varies one input while preserving physical sampling times. Both peaks stayed above range in all five long windows.

| Change from baseline | St | Cd_max | Cl_max |
| --- | ---: | ---: | ---: |
| [Baseline · 20 cells across the cylinder, lattice speed 0.050](records/t3-d20-zero.json) | 0.29912 | 3.42655 | 1.10679 |
| [Extrapolate transverse outlet velocity instead of fixing it at zero](records/t3-d20-extrapolate.json) | 0.29913 | 3.42488 | 1.10637 |
| [Resolve the diameter with 30 cells](records/t3-d30-zero.json) | 0.30000 | 3.37482 | 1.06880 |
| [Lower lattice speed to 0.025](records/t3-d20-zero-u025.json) | 0.29882 | 3.36991 | 1.07597 |
| [Raise lattice speed to 0.100](records/t3-d20-zero-u10.json) | 0.30233 | 3.63811 | 1.26110 |

The finer grid reduced both peaks, but two grids cannot establish a convergence order. Changing lattice speed also changes Mach number, relaxation time, time step and ramp duration. Their individual contributions remain unresolved. The [solver](src/solver/flow.ts) uses halfway bounce-back on a stair-stepped cylinder. Interpolated bounce-back remains untested.

The benchmarks cover two-dimensional flow at low Reynolds numbers. In the separate [fluid sandbox](https://vortexforge-teal.vercel.app/sandbox.html), you can draw obstacles and change the Reynolds number to explore the wake qualitatively.

<a name="第05阶段复核"></a>

## Reproduce the results

Try the [solver self-check](https://vortexforge-teal.vercel.app/self-check.html) in your browser, or run the checks below with Node.js 22.18+ and npm. From the project root, run `npm ci` once, then `npm test` and `npm run build`. Use `npm run preview` to serve the local build. Choose new output filenames on repeat runs.

| Check | Command |
| --- | --- |
| [T0 · Lattice and collision checks](records/t0.json) | `npm run --silent check:t0` |
| [T1 · Poiseuille flow and T6 · Mass conservation](records/channel.json) | `npm run bench:channel -- --out channel.local.json` |
| T2 · Re = 20 from rest | `npm run bench:re20 -- --out re20.local.json` |
| T3 · Reanalyze the archived Re = 100 run | `npm run analyze:re100 -- --out t3.local.json` |
| [T4 · Known 3 Hz signal with a transient](tests/synthetic.test.ts) | `node --test tests/synthetic.test.ts` |
| [T5 · Ten-minute sandbox stress test](records/t5-sandbox.json) | `npm run stress:sandbox -- --seconds 600 --seed 20261216 --out stress.local.json` |

**T2 returns exit code 2** after saving the result because drag exceeds the reference range. For T3, read `short.metrics` and `long.metrics` in the output JSON. To recompute the flow from rest, run both commands below.

```sh
npm run bench:re100 -- --out re100.local.json
npm run analyze:re100 -- --input re100.local.json --out replay.local.json
```

In the browser, **现场复算** → **开始完整复算** runs the same [TypeScript solver](src/benchmarks/re100.ts) in a [Web Worker](src/replay.worker.ts). **数据来源** (source) shows the archived run’s Git revision and SHA-256 digest and lets you download the selected record. One [browser run](records/re100-browser-d20-zero.json) took 90.947 s. Timing depends on the device and load.

<a name="分段验收"></a>

See the [Chinese reproduction guide](docs/reproduction.zh-CN.md) for the comparison commands, numerical methods and [experiment reports](docs/reproduction.zh-CN.md#分段验收).

## Verify the release

After `npm run build`, run `npm run check:release` with network access. The [release check](scripts/check-release.ts) compares the production files with your local build, tests MP4 seeking, and checks public access to the GitHub repository and the v1.0.0 release video. A different build can legitimately produce different hashes. The check does not deploy any files.

## User observations

The [optional anonymous trial](https://vortexforge-teal.vercel.app/trial.html) shows two other windows from the same run and asks which result you would cite and what evidence you still need. Responses stay on your device. The participant count was zero at recording and remains zero (n = 0). The [facilitator sheet](submission/trial-record.zh-CN.md) includes a blank form. Run `node scripts/trial.ts` to regenerate the offline page from the archived data.

## Demo materials

[One-page English guide](output/pdf/VortexForge-Quick-Guide.pdf) · [Three-minute MP4](https://github.com/1690585071qwq-cmyk/VortexForge/releases/download/v1.0.0/VortexForge-demo.mp4) · [Transcript and scene notes](submission/demo-script.md) · [English captions](submission/VortexForge.en.srt) · [Project story](submission/devpost.md)

The demo shortens the wait for a separate browser replay that took 89.51 s. The recording shows the actual solver time and the three resulting estimates.

## Tools and credits

Node.js and the browser share a D2Q9 lattice Boltzmann solver with [two relaxation times](src/solver/collision.ts) and momentum exchange for forces. The [plotting script](scripts/plot-re100.ts) draws the figure from the archived simulation. Vite builds the site, and Vercel hosts it.

OpenAI Codex implemented substantial parts of the solver, analysis and interface, wrote and ran tests, checked numerical results and drafted the documentation and submission.

The demo uses screen recordings of the running app, edited with FFmpeg and `@napi-rs/canvas`. [Kokoro-82M v1.0 via kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) synthesized the English narration using the `af_heart` voice.
