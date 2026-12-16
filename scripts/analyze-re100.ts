import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { analyzeRe100 } from '../src/analysis/re100.ts'
import { provenance } from './provenance.ts'

function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string', default: 'records/re100-d20-zero.json' },
    out: { type: 'string' }, help: { type: 'boolean' },
  } })
  if (values.help) {
    console.log('npm run analyze:re100 -- [--input RAW.json] [--out T3.json]')
    return
  }
  const bytes = readFileSync(values.input)
  const raw = JSON.parse(bytes.toString('utf8'))
  if (raw.schema !== 'vortexforge-re100-v1' || !raw.provenance) throw new Error('Unknown record schema')
  const evidence = analyzeRe100(raw.run)
  const source = {
    file: basename(values.input), sha256: createHash('sha256').update(bytes).digest('hex'),
    provenance: raw.provenance, parameters: raw.run.parameters, setup: raw.run.setup,
    steps: raw.run.steps, sampleEvery: raw.run.samples.sampleEvery, snapshotStep: raw.run.snapshot.step,
  }
  const result = {
    schema: 'vortexforge-t3-v1', source,
    analysis: provenance(['src/analysis', 'src/solver', 'scripts/analyze-re100.ts']),
    ...evidence,
  }
  const json = JSON.stringify(result) + '\n'
  if (values.out) writeFileSync(values.out, json, { flag: 'wx' })
  else process.stdout.write(json)
  // A mixed verdict is a normal analysis result. An invalid record or write failure is an error.
  for (const key of ['short', 'long'] as const) {
    const { cycles, metrics, range } = evidence[key]
    console.error(key, 'steps', range.firstStep, 'to', range.lastStep, 'complete cycles:', cycles.length)
    for (const [name, m] of Object.entries(metrics)) {
      console.error(name, m.verdict, 'estimate:', m.value, m.reasons.join(' '))
    }
  }
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
