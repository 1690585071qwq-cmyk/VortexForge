# VortexForge — Can You Trust a Simulation?

[Open the evidence card](https://vortexforge-teal.vercel.app/) · [Watch the demo](https://vortexforge-teal.vercel.app/demo.html) · [Code and data on GitHub](https://github.com/1690585071qwq-cmyk/VortexForge)

## Inspiration

**Would you cite 0.29912 in a lab report?** Two estimates of the Strouhal number agree to five decimal places. Only one has enough evidence for a benchmark comparison. VortexForge lets students investigate why.

## What it does

The final second of flow past a cylinder contains **2 complete cycles**. The evidence card requires 8, so all three metrics show **insufficient evidence**. Click **稳定段长采样窗** (six seconds). The wake stays fixed as the highlighted lift trace expands to **17 cycles**.

The rules panel (判定规则) explains checks for startup effects, drift and disagreement between window halves. If cycle values straddle a benchmark boundary, the card withholds judgment on that metric.

In a classroom, a teacher can pause before the switch and ask students what evidence they would need to defend a result. The goal is to help students explain why a plausible number might still need more data.

## How we built it

Node.js and a Web Worker share a TypeScript lattice Boltzmann solver (D2Q9 with two relaxation times). It measures forces by momentum exchange. We time successive upward crossings of the mean lift and require the resulting frequency to agree with the Hann-windowed FFT peak within 3%. The analyzer recovered 3 Hz from a synthetic signal with a startup transient.

[Check the solver](https://vortexforge-teal.vercel.app/self-check.html), inspect the commit IDs, SHA-256 digest and raw data (数据来源), or rerun 96,000 steps in your browser (现场复算).

## Results

At Reynolds number 100, we compared samples from 18.001–24.000 seconds with [Schäfer and Turek’s DFG 2D-2 benchmark, Table 4](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=13).

- **Strouhal number (St) 0.29912**, the dimensionless shedding frequency, falls within 0.295–0.305.
- **Peak drag coefficient (Cd_max) 3.42655** exceeds 3.22–3.24.
- **Peak lift coefficient (Cl_max) 1.10679** exceeds 0.99–1.01.

A browser rerun reproduced all six verdicts. At Re = 20, the steady drag coefficient converged to 5.76769, above [Table 3’s range of 5.5700–5.5900](https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=12).

## Challenges

Changing the outlet treatment barely moved the force peaks. Refining the grid from 20 to 30 cells across the cylinder lowered peak drag to 3.37482 and peak lift to 1.06880. Both remained above range.

Across three lattice speeds (0.025, 0.050 and 0.100), both peaks rose with speed. Mach number, relaxation time, time step and startup duration changed together, so we could not isolate the effect of compressibility.

## Limitations

The benchmarks cover two-dimensional flow at low Reynolds numbers. Two grids cannot establish a convergence rate. Interpolated bounce-back remains untested. Sampling thresholds are engineering choices. Neither cycle ranges nor FFT bin spacing gives a confidence interval.

## Comparison

[Dan Schroeder’s Fluid Dynamics Simulation at Weber State University](https://physics.weber.edu/schroeder/fluids/) lets learners draw barriers, vary viscosity and inspect forces. VortexForge pairs a [freehand sandbox](https://vortexforge-teal.vercel.app/sandbox.html) with a fixed benchmark where students can change the sampling window on the same run.

## User observations

The [anonymous trial](https://vortexforge-teal.vercel.app/trial.html) shows two other windows and asks, “Which set would you cite, and what evidence is still missing?” We had no participant responses when the demo was recorded (n = 0). No responses have been collected since.

## Disclosures & Credits

OpenAI Codex implemented substantial parts of the solver, analysis and interface, wrote and ran tests, checked numerical results and drafted the documentation and this submission. Vite builds the site, and Vercel hosts it. All simulation data comes from the project's own solver. The calculations use no external APIs.

The demo uses screen recordings of the running app, edited with FFmpeg and `@napi-rs/canvas`. [Kokoro-82M v1.0 via kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) synthesized the English narration using the `af_heart` voice.

Method references include [Weinmiller et al. on D2Q9 and TRT](https://doi.org/10.1029/2023WR034770), [Zou and He on flow boundaries](https://arxiv.org/abs/comp-gas/9611001), [Mei et al. on momentum exchange](https://doi.org/10.1103/PhysRevE.65.041203), the [MFiX channel-flow solution](https://mfix.netl.doe.gov/doc/vvuq-manual/main/html/fluid/fld-01.html) and [Smith on spectral peak estimation](https://www.dsprelated.com/freebooks/sasp/Peak_Detection_Steps_3.html).
