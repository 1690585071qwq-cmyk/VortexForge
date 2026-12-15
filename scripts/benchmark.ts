import { execFileSync } from 'node:child_process'
import { writeFileSync, existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { runRe20 } from '../src/benchmarks/re20.ts'
import { runChannelChecks } from '../src/benchmarks/channel.ts'

function revision() {
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: new URL('../', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
  try {
    return {
      commit: git('rev-parse', 'HEAD'),
      codeDirty: git('status', '--porcelain', '--', 'src', 'scripts', 'package.json', 'package-lock.json') !== '',
    }
  } catch {
    return { commit: null, codeDirty: null }
  }
}

function main() {
  const mode = process.argv[2]
  if (mode !== 're20' && mode !== 'channel') throw new Error('Expected re20 or channel')
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: {
      diameter: { type: 'string' }, speed: { type: 'string' }, 'max-steps': { type: 'string' },
      'ramp-blocks': { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log('npm run bench:re20 -- [--diameter 20] [--speed 0.05] [--ramp-blocks 4] [--max-steps N] [--out FILE]')
    console.log('npm run bench:channel -- [--out FILE]')
    console.log('Exit codes: 0 passed, 1 error, 2 outside reference / failed tolerance, 3 no convergence.')
    return
  }
  if (values.out !== undefined && (!values.out.trim() || existsSync(values.out))) {
    throw new Error('Use a new output file. Existing records are preserved.')
  }
  if (mode === 'channel' && Object.keys(values).some(k => k !== 'out')) throw new Error('channel takes only --out')
  const provenance = {
    ...revision(), startedAt: new Date().toISOString(), node: process.version,
    platform: process.platform, arch: process.arch, args: process.argv.slice(2),
  }
  const start = performance.now()
  function write(results: object) {
    const elapsedSeconds = (performance.now() - start) / 1000
    const json = JSON.stringify({ provenance: { ...provenance, elapsedSeconds }, ...results }, null, 2) + '\n'
    if (values.out === undefined) process.stdout.write(json)
    else writeFileSync(values.out, json, { flag: 'wx' })
    console.error('Elapsed:', elapsedSeconds.toFixed(2), 's. JSON:', values.out ?? 'stdout')
  }

  if (mode === 'channel') {
    const checks = runChannelChecks()
    write(checks)
    console.error('T1 relative L2:', checks.t1.relativeL2, 'T6 maximum drift:', checks.t6.maxRelativeDrift)
    if (!checks.t1.converged) process.exitCode = 3
    else if (!checks.t1.passed || !checks.t6.passed) process.exitCode = 2
    return
  }

  let blockCount = 0
  const t2 = runRe20({
    diameter: Number(values.diameter ?? 20), meanSpeed: Number(values.speed ?? 0.05),
    rampBlocks: values['ramp-blocks'] === undefined ? undefined : Number(values['ramp-blocks']),
    maxSteps: values['max-steps'] === undefined ? undefined : Number(values['max-steps']),
  }, b => {
    if (++blockCount % 5 === 0 || b.stableBlocks > 0) {
      console.error('step', b.step, 'velocity change', b.velocityChange.toExponential(3),
        'adjacent', b.adjacentChange.toExponential(3), 'Cd span', (b.cdMax - b.cdMin).toExponential(3),
        'stable blocks', b.stableBlocks)
    }
  })
  write({ t2 })
  console.error('T2:', t2.drag.verdict, 'Cd:', t2.drag.cd, 'pressure difference (Pa, report only):', t2.pressure.deltaPPa)
  if (!t2.converged) process.exitCode = 3
  else if (!t2.drag.passed) process.exitCode = 2
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
