import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { trialPage } from '../scripts/trial.ts'
import { analyzeWindow } from '../src/analysis/evidence.ts'
import type { Re100Run } from '../src/benchmarks/re100.ts'

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const html = read('public/trial.html')

test('trial | standalone page is current and asks only the observation question without disclosing verdicts', () => {
  assert.equal(html, trialPage(), 'Regenerate public/trial.html with node scripts/trial.ts')
  assert.ok(html.includes('你会引用哪一组？还缺什么证据？'))
  assert.equal(html.match(/[?？]/g)?.length, 2)
  assert.doesNotMatch(html, /证据不足|与参考范围一致|超出参考范围|最低要求|判定|长窗|短窗|verdict|insufficient-evidence|within-reference|outside-reference/)
  assert.doesNotMatch(html, /(?:href|src)="(?!data:)|<form|fetch\(|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|document.cookie/)
  assert.ok(html.includes("default-src 'none'"))
})

test('trial | both windows precede the main card and reproduce the raw samples and complete-cycle estimates', () => {
  const { run }: { run: Re100Run } = JSON.parse(read('records/re100-d20-zero.json'))
  const t3 = JSON.parse(read('records/t3-d20-zero.json'))
  const { samples, parameters: p } = run
  const signal = { ...samples, dt: p.dt, diameter: p.physical.diameter, meanSpeed: p.physical.meanSpeed, warmupEnd: t3.warmupEnd }
  const sections = [...html.matchAll(/<section[^>]*>([\s\S]*?)<\/section>/g)]
  assert.equal(sections.length, 2)
  const windows = [[13999, 17500, 10], [10999, 12500, 4]] as const
  for (const [i, [start, end, count]] of windows.entries()) {
    const section = sections[i]![1]!
    const { range, cycles, metrics } = analyzeWindow(signal, start, end)
    assert.ok(range.lastStep < Math.min(t3.long.range.firstStep, t3.short.range.firstStep))
    assert.equal(cycles.length, count)
    assert.ok(section.includes(`${range.firstSeconds.toFixed(3)}–${range.lastSeconds.toFixed(3)} s`))
    assert.ok(section.includes(`${range.samples} 点 · ${count} 个完整周期`))
    const points = section.match(/<polyline points="([^"]+)"/)![1]!.split(' ')
    assert.equal(points.length, range.samples)
    points.forEach((point, x) => {
      const [index, y] = point.split(',').map(Number)
      assert.equal(index, x)
      assert.ok(Math.abs((100 - y!) / 80 - samples.cl[start + x]!) < 0.000063)
    })
    const cells = [...section.matchAll(/<td>([^<]+)<\/td>/g)].map(match => match[1])
    const values = [metrics.st, metrics.cdMax, metrics.clMax]
    assert.deepEqual(cells, [
      ...values.map(m => m.value!.toFixed(5)), ...values.map(m => m.split!.first.toFixed(5)),
      ...values.map(m => m.split!.second.toFixed(5)), ...values.map(m => m.reference.join('–')),
    ])
  }
})

test('trial | local actions preserve the unedited response, refuse blanks and clear it on the next visit', async () => {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]!
  const quote = { value: '  ', focus() {} }
  const copy = { onclick: async () => {} }, download = { onclick() {} }, window = { onpageshow() {} }
  const elements = { quote, copy, download, notice: { textContent: '' } }
  let copied = ''
  const saved: Blob[] = []
  runInNewContext(script, {
    document: { getElementById: (id: keyof typeof elements) => elements[id], createElement: () => ({ click() {} }) },
    navigator: { clipboard: { writeText: (text: string) => { copied = text } } },
    URL: { createObjectURL: (blob: Blob) => saved.push(blob) },
    Blob, window, setTimeout() {},
  })
  await copy.onclick()
  download.onclick()
  assert.equal(copied, '')
  assert.equal(saved.length, 0)
  quote.value = '  一行\n第二行 <&>  '
  await copy.onclick()
  download.onclick()
  assert.equal(copied, quote.value)
  assert.equal(await saved[0]?.text(), quote.value)
  window.onpageshow()
  assert.equal(quote.value, '')
  assert.equal(elements.notice.textContent, '')
})
