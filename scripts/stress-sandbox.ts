import { existsSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { Sandbox, SANDBOX } from '../src/sandbox.ts'
import { Flow } from '../src/solver/flow.ts'
import { provenance } from './provenance.ts'

const fullSeconds = 600
const faultInterval = 30
const highSpeed = { meanSpeed: 0.35, nu: 0.0001, tauPlus: 0.5003 }
const limitsMiB = { rss: 512, heapUsed: 128, arrayBuffers: 128 }
const { nx, ny, meanSpeed, minRe, maxRe, defaultRe } = SANDBOX
type Fault = 'nan' | 'highSpeed'

function memory() {
  const { rss, heapUsed, arrayBuffers } = process.memoryUsage()
  return { rss: rss / 2 ** 20, heapUsed: heapUsed / 2 ** 20, arrayBuffers: arrayBuffers / 2 ** 20 }
}

function finiteField(frame: ReturnType<Sandbox['frame']>) {
  return frame.values.length === nx * ny && frame.values.some(Number.isFinite) &&
    frame.values.every(v => v === null || Number.isFinite(v))
}

function supervise() {
  const { values } = parseArgs({ options: {
    out: { type: 'string' }, seconds: { type: 'string', default: String(fullSeconds) },
    seed: { type: 'string', default: '20261216' },
  } })
  const seconds = Number(values.seconds), seed = Number(values.seed)
  if (!values.out?.trim() || existsSync(values.out)) throw new Error('Specify a new file with --out')
  if (!Number.isInteger(seconds) || seconds < 1) throw new RangeError('Expected positive whole seconds')
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) throw new RangeError('Expected a nonzero uint32 seed')
  const source = provenance(['src/sandbox.ts', 'src/solver', 'scripts/stress-sandbox.ts'])
  const out = values.out
  const worker = new Worker(new URL(import.meta.url), { workerData: { seconds, seed } })
  let result: Awaited<ReturnType<typeof run>> | undefined
  const uncaught: string[] = []
  let timeout = false
  const watchdog = setTimeout(() => {
    timeout = true
    void worker.terminate()
  }, (seconds + 60) * 1000)
  worker.on('message', message => { result = message })
  worker.on('error', error => { uncaught.push(String(error)) })
  worker.on('exit', code => {
    clearTimeout(watchdog)
    const completed = !!result?.completed && code === 0 && !uncaught.length && !timeout
    const report = {
      schema: 'vortexforge-t5-v1',
      provenance: { ...source, elapsedSeconds: result?.elapsedSeconds, finishedAt: new Date().toISOString() },
      mode: seconds >= fullSeconds ? 'T5' : 'smoke', t5Passed: seconds >= fullSeconds && completed && !!result?.passed,
      parameters: { seconds, seed, rng: 'xorshift32', sandbox: SANDBOX, faultInterval, highSpeed, nan: 'f0 at (0,0)' },
      frames: result?.frames, actions: result?.actions, recoveries: result?.recoveries, events: result?.events,
      memory: result?.memory, completed, failure: result?.failure, timeout,
      workerExitCode: code, crashes: Number(code !== 0), uncaughtExceptions: uncaught.length, uncaught,
    }
    writeFileSync(out, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
    console.error('T5', report.mode, 'recorded', report.frames, 'random frames in', result?.elapsedSeconds.toFixed(2), 's:', out)
    if (!completed || !result?.memory.memoryBounded || (seconds >= fullSeconds && !report.t5Passed)) process.exitCode = 1
  })
}

async function run({ seconds, seed }: { seconds: number, seed: number }) {
  let state = seed
  function pick(size: number) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return Math.floor((state >>> 0) / 2 ** 32 * size)
  }

  // Only the test harness injects faults. Each reset consumes at most one injection.
  let fault: Fault | undefined
  const box = new Sandbox(options => {
    const inject = fault
    fault = undefined
    if (inject === 'highSpeed') {
      const inlet = options.inlet!.map(u => u * highSpeed.meanSpeed / meanSpeed)
      return new Flow({ ...options, inlet, nu: highSpeed.nu, initialVelocity: (_, y) => [inlet[y]!, 0] })
    }
    const flow = new Flow(options)
    // Corrupt a real population, not a fabricated error or a precomputed display value.
    if (inject === 'nan') flow['current'][0] = NaN
    return flow
  })
  const actions = { draw: 0, erase: 0, minRe: 0, maxRe: 0, randomRe: 0, clear: 0, reset: 0 }
  function operate() {
    const choice = pick(100)
    if (choice < 65) {
      const tool = choice < 36 ? 'draw' : 'erase'
      const x = pick(nx), y = pick(ny)
      box.stroke(x, y, x + pick(49) - 24, y + pick(49) - 24, tool, 1 + pick(8))
      actions[tool]++
    } else if (choice < 75) {
      box.setRe(minRe)
      actions.minRe++
    } else if (choice < 85) {
      box.setRe(maxRe)
      actions.maxRe++
    } else if (choice < 94) {
      box.setRe(minRe + pick(maxRe - minRe + 1))
      actions.randomRe++
    } else if (choice < 97) {
      box.clear()
      actions.clear++
    } else {
      box.reset()
      actions.reset++
    }
  }

  const start = performance.now()
  const elapsed = () => (performance.now() - start) / 1000
  const peakMiB = memory()
  const samples: Array<{ seconds: number, frames: number, recoveries: number, MiB: ReturnType<typeof memory> }> = []
  const events: Array<{ seconds: number, cause: Fault | 'random', reason: string | null, resumedSteps: number, ok: boolean }> = []
  let frames = 0, recoveries = 0, nextFault = 0, nextSample = 0, memoryChecks = 0
  let failure: string | null = null
  function advance(steps: number, cause: Fault | 'random') {
    const frame = box.frame(steps)
    if (!finiteField(frame)) throw new Error('Unusable vorticity frame')
    if (cause === 'random' && frame.recoveries === recoveries) return
    const resumed = box.frame(20)
    const ok = frame.recoveries === recoveries + 1 && frame.re === defaultRe && frame.steps === 0 &&
      !!frame.lastRecovery && resumed.recoveries === frame.recoveries && resumed.steps === 20 && finiteField(resumed)
    events.push({ seconds: elapsed(), cause, reason: frame.lastRecovery, resumedSteps: resumed.steps, ok })
    if (!ok) throw new Error('Recovery did not restore and advance the safe state')
    recoveries = resumed.recoveries
  }
  function sample(record: boolean) {
    const MiB = memory()
    memoryChecks++
    for (const key of Object.keys(MiB) as Array<keyof typeof MiB>) peakMiB[key] = Math.max(peakMiB[key], MiB[key])
    if (record) samples.push({ seconds: elapsed(), frames, recoveries, MiB })
  }
  try {
    while (elapsed() < seconds) {
      const tick = performance.now()
      if (elapsed() >= nextSample) {
        sample(nextSample % 30 === 0)
        if (nextSample % 30 === 0) console.error('T5 seconds', nextSample, 'frames', frames, 'recoveries', recoveries)
        nextSample++
      }
      if (elapsed() >= nextFault) {
        for (const cause of ['highSpeed', 'nan'] as const) {
          fault = cause
          box.reset()
          advance(8, cause)
        }
        nextFault += faultInterval
      }
      if (frames % 3 === 0) operate()
      advance(8 + pick(13), 'random')
      frames++
      await delay(Math.max(0, 1000 / 60 - (performance.now() - tick)))
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
  }
  sample(true)
  const elapsedSeconds = elapsed()
  const memoryBounded = (Object.keys(peakMiB) as Array<keyof typeof peakMiB>).every(key => peakMiB[key] < limitsMiB[key])
  const completed = elapsedSeconds >= seconds && failure === null
  const passed = completed && memoryBounded && Object.values(actions).every(n => n > 0) &&
    events.some(e => e.cause === 'highSpeed') && events.some(e => e.cause === 'nan') && events.every(e => e.ok)
  return {
    frames, actions, recoveries, events, elapsedSeconds, completed, passed, failure,
    memory: { memoryChecks, limitsMiB, peakMiB, memoryBounded, samples },
  }
}

if (isMainThread) supervise()
else parentPort!.postMessage(await run(workerData))
