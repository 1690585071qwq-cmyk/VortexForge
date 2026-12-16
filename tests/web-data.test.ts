import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createServer } from 'vite'
import { machData, webData } from '../scripts/web-data.ts'
import type { Evidence } from '../src/analysis/re100.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'

const read = (name: string) => readFileSync(new URL('../records/' + name, import.meta.url))

test('web | only inject compact metadata and the verified long-window control peaks', () => {
  const data = webData()
  assert.ok(JSON.stringify(data).length < 2000)
  for (const { file, sha256, solver, analysis, cdMax, clMax } of Object.values(data)) {
    const t3 = JSON.parse(read(file.replace('re100-', 't3-')).toString('utf8'))
    assert.equal(sha256, t3.source.sha256)
    assert.equal(solver.commit, t3.source.provenance.commit)
    assert.equal(solver.elapsedSeconds, t3.source.provenance.elapsedSeconds)
    assert.equal(analysis.commit, t3.analysis.commit)
    assert.equal(cdMax, t3.long.metrics.cdMax.value)
    assert.equal(clMax, t3.long.metrics.clMax.value)
  }
})

test('web | block a stale control digest, changed analysis commit or edited force result', () => {
  type Fields = {
    source: { sha256: string }
    analysis: { commit: string }
    long: { metrics: { cdMax: { value: number } } }
  }
  const check = (edit: (record: Fields) => void) => webData(file => {
    const bytes = read(file)
    if (file !== 't3-d20-extrapolate.json') return bytes
    const record = JSON.parse(bytes.toString('utf8'))
    edit(record)
    return Buffer.from(JSON.stringify(record))
  })
  assert.throws(() => check(t => { t.source.sha256 = '0'.repeat(64) }), /SHA-256 mismatch/)
  assert.throws(() => check(t => { t.analysis.commit = 'a'.repeat(40) }), assert.AssertionError)
  assert.throws(() => check(t => { t.long.metrics.cdMax.value += 0.1 }), /metrics mismatch/)
})

test('web | compact Mach summaries use the same physical samples and verified long-window verdicts', () => {
  const rows = machData()
  assert.deepEqual(rows.map(r => r.meanSpeed), [0.025, 0.05, 0.1])
  assert.ok(Buffer.byteLength(JSON.stringify(rows)) < 4000)
  for (const row of rows) {
    const bytes = read(row.file)
    const { run, provenance } = JSON.parse(bytes.toString('utf8'))
    const t3 = JSON.parse(read(row.file.replace('re100-', 't3-')).toString('utf8'))
    assert.equal(row.sha256, createHash('sha256').update(bytes).digest('hex'))
    assert.equal(row.solverCommit, provenance.commit)
    assert.equal(row.analysisCommit, t3.analysis.commit)
    assert.equal(row.elapsedSeconds, provenance.elapsedSeconds)
    assert.equal(row.steps * row.dt, 24)
    assert.equal(row.stride * row.dt, 0.001)
    assert.equal(row.steps / row.stride, 24000)
    assert.equal(row.rampSeconds, 6100 * row.dt)
    assert.equal(row.warmupEnd, t3.warmupEnd)
    assert.ok(row.warmupEnd < t3.long.stability.historyRange.firstSeconds)
    assert.equal(t3.long.stability.historyRange.firstSeconds, 12.001)
    assert.equal(t3.long.range.firstSeconds, 18.001)
    assert.equal(row.tauPlus, 0.5 + 3 * row.meanSpeed * 20 / 100)
    assert.ok(Math.abs(row.meanMach - Math.sqrt(3) * row.meanSpeed) < 1e-15)
    assert.ok(Math.abs(row.peakMach - 1.5 * row.meanMach) < 1e-15)
    assert.ok(Math.abs(row.densityChange - (run.mass.finalMass / run.mass.initialMass - 1)) < 1e-15)
    assert.equal(row.cycles, t3.long.cycles.length)
    for (const metric of ['st', 'cdMax', 'clMax'] as const) {
      const { value, verdict, reasons } = t3.long.metrics[metric]
      assert.equal(row[metric], value)
      assert.equal(row.verdicts[metric], verdict)
      assert.deepEqual(row.reasons[metric], reasons)
    }
  }
})

test('web | reject an inconsistent Mach control even with a matching raw digest and source', () => {
  const rawName = 're100-d20-zero-u10.json', t3Name = 't3-d20-zero-u10.json'
  const check = (edit: (run: Re100Run, evidence: Evidence) => void) => {
    const raw = JSON.parse(read(rawName).toString('utf8'))
    const t3 = JSON.parse(read(t3Name).toString('utf8'))
    edit(raw.run, t3)
    const bytes = Buffer.from(JSON.stringify(raw))
    t3.source.parameters = raw.run.parameters
    t3.source.setup = raw.run.setup
    t3.source.sha256 = createHash('sha256').update(bytes).digest('hex')
    return machData(file => file === rawName ? bytes : file === t3Name ? Buffer.from(JSON.stringify(t3)) : read(file))
  }
  assert.throws(() => check(r => {
    r.parameters = { ...r.parameters, rates: { ...r.parameters.rates, tauPlus: 0.53 } }
  }), /DFG parameters/)
  assert.throws(() => check(r => { r.setup.inletPeakMach = r.setup.meanMach }), /peak Mach/)
  assert.throws(() => check(r => { r.setup.walls = 'different boundary' }), /setup mismatch/)
  assert.throws(() => check(r => { r.mass.openDomainRelativeChange = 0 }), /density change/)
  assert.throws(() => check(r => { r.samples.cd[23500] = 100 }), /cycles mismatch/)
  // A small change before the long window alters the stability checks but leaves the verdicts intact.
  assert.throws(() => check(r => { r.samples.cd[16000] = r.samples.cd[16000]! + 0.01 }), /long stability mismatch/)
  assert.throws(() => check((_, t) => { t.long.moving.blocks.pop() }), /long moving mismatch/)
})

test('web | Vite client loads both windows from one fetch and rejects even whitespace changes', async t => {
  const vite = await createServer({
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const client = await vite.ssrLoadModule('/src/web/data.ts') as typeof import('../src/web/data.ts')
  assert.equal(client.rawUrl, '/records/' + client.archive.main.file)
  let body = read(client.archive.main.file).toString('utf8')
  const fetch = t.mock.method(globalThis, 'fetch', (url: string) => {
    assert.equal(url, client.rawUrl)
    return Promise.resolve(new Response(body))
  })
  const { run, evidence } = await client.loadEvidence()
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(evidence.short.range.lastStep, run.snapshot.step)
  assert.equal(evidence.long.range.lastStep, run.snapshot.step)
  assert.equal(evidence.long.metrics.cdMax.value, client.archive.main.cdMax)
  body += ' '
  await assert.rejects(client.loadEvidence(), /SHA-256/)
})
