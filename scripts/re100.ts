import { parseArgs } from 'node:util'
import { existsSync, writeFileSync } from 'node:fs'
import { runRe100 } from '../src/benchmarks/re100.ts'
import { provenance } from './provenance.ts'

function main() {
  const { values } = parseArgs({ options: {
    diameter: { type: 'string' }, speed: { type: 'string' }, steps: { type: 'string' },
    stride: { type: 'string' }, outlet: { type: 'string', default: 'zero' }, out: { type: 'string' },
    help: { type: 'boolean' },
  } })
  if (values.help) {
    console.log('npm run bench:re100 -- --out FILE [--diameter 20] [--speed 0.05] [--outlet zero|extrapolate] [--steps N] [--stride K]')
    return
  }
  if (!values.out?.trim() || existsSync(values.out)) throw new Error('Specify a new file with --out')
  if (values.outlet !== 'zero' && values.outlet !== 'extrapolate') throw new Error('Expected zero or extrapolate')
  const source = provenance(['scripts/re100.ts', 'src/solver', 'src/benchmarks/re100.ts'])
  const start = performance.now()
  const run = runRe100({
    diameter: Number(values.diameter ?? 20), meanSpeed: Number(values.speed ?? 0.05), outletUy: values.outlet,
    steps: values.steps === undefined ? undefined : Number(values.steps),
    sampleEvery: values.stride === undefined ? undefined : Number(values.stride),
  }, (step, seconds, amplitude) => console.error('step', step, 't (s)', seconds.toFixed(3), 'block |Cl| max', amplitude.toFixed(6)))
  const elapsedSeconds = (performance.now() - start) / 1000
  const raw = { schema: 'vortexforge-re100-v1', provenance: { ...source, elapsedSeconds }, run }
  writeFileSync(values.out, JSON.stringify(raw) + '\n', { flag: 'wx' })
  console.error('Recorded', run.samples.cl.length, 'samples and snapshot in', elapsedSeconds.toFixed(2), 's:', values.out)
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
