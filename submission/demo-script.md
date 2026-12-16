# VortexForge — Can You Trust a Simulation?

[Watch the 3-minute demo](https://vortexforge-teal.vercel.app/demo.html) · [Download the MP4](https://github.com/1690585071qwq-cmyk/VortexForge/releases/download/v1.0.0/VortexForge-demo.mp4) · [English captions](VortexForge.en.srt) · [Open the app](https://vortexforge-teal.vercel.app/)

The quoted lines below are the narration. The scene notes describe what happens on screen.

## 00:00 · Which estimate would you cite?

The same final wake stays on screen. One click at 00:14 expands the window from 1,000 to 6,000 samples. The highlighted cursor marks that click.

> **00:00** Would you cite this number in a lab report? It matches a published benchmark.

> **00:06** Look closer. The last second contains just two complete cycles. VortexForge needs eight, so it withholds judgment.

> **00:14** One click extends the window to six seconds. Watch the blue band grow under the very same wake.

> **00:22** Now we have seventeen cycles. The frequency estimate looks identical. But the evidence behind it has changed.

## 00:30 · How the rules work

The rules panel leads into a close-up of the archived lift trace and its spectrum. The four marked crossings enclose three of the 17 complete cycles.

> **00:30** Open the rules. First, we skip startup and check whether the wake has settled.

> **00:37** Next, subtract the average lift. Mark each point where the curve crosses zero on its way up.

> **00:45** Two consecutive marks enclose one full cycle. We discard the fragments at both ends.

> **00:52** We also take a second frequency reading from a Hann-windowed Fourier spectrum.

> **00:58** The two readings must agree within three percent. Here, they agree almost exactly.

> **01:04** Finally, we check for drift and compare the two halves of the sample.

## 01:10 · Three verdicts and the controls

Compare the separate frequency, drag and lift verdicts. Then vary outlet treatment, grid resolution and lattice speed in separate runs.

> **01:10** Let's check the results against the cylinder benchmark. The Strouhal number tells us how fast vortices shed.

> **01:18** Every cycle falls inside the published band. The frequency estimate holds up.

> **01:24** Peak drag is too high. So is peak lift. A good frequency match can hide two force errors.

> **01:32** We changed one input at a time. Adjusting the outlet barely moved either peak.

> **01:38** A finer grid brought both closer. Two grids still can't tell us the convergence rate.

> **01:44** Lower lattice speed also helped. Mach number and relaxation time changed together.

## 01:50 · Reproduce the run

Check the raw file and Git revisions, then follow a browser replay with the wait condensed. The solver took 89.51 s during recording. The terminal excerpt shows four of the 11 synthetic tests.

> **01:50** Want to check the math? Download the raw forces and verify the file against its checksum.

> **01:57** The source panel identifies the exact solver and analysis commits. You can also rerun the solver here.

> **02:05** We've cut the wait. All ninety-six thousand steps took just under ninety seconds in this browser.

> **02:12** And a separate test feeds the analysis a known three-hertz signal. It recovers the right frequency.

## 02:20 · Explore the flow

The recorded sandbox sequence plays in slow motion. A separate full blockage at Re = 500 triggers recovery to Re = 150. The trial uses two other windows. At recording, n = 0.

> **02:20** In the sandbox, draw an obstacle and watch the wake split around it.

> **02:26** Block the channel, and if the flow becomes unstable, the default cylinder returns.

> **02:33** Our trial asks which sample you'd cite and why. We have no participant responses yet.

## 02:40 · Limitations and links

The end card links to the live app and public repository.

> **02:40** These two-dimensional, low Reynolds number cases are for teaching. The force errors remain open questions.

> **02:48** Try the short window yourself. Then change just one thing. How much evidence would you need?

> **02:56** Explore the data and code on GitHub.

## Production notes

The app screens come from a running local build. The close-ups of the wake, individual cycles and FFT use the [force record](../records/re100-d20-zero.json) and its [analysis](../records/t3-d20-zero.json). The synthetic English voice is `af_heart` from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). OpenAI Codex prepared the script, graphics and edit using `@napi-rs/canvas` and FFmpeg. No participant quotations are included.
