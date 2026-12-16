import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createServer } from 'vite'
import { webData } from '../scripts/web-data.ts'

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
