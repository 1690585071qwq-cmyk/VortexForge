import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { webData } from '../scripts/web-data.ts'
import type { Evidence } from '../src/analysis/re100.ts'
import { assessment, details, diagnostics } from '../src/web/assessment.ts'

const archive = webData()
const { short, long, warmupEnd, rules }: Evidence = JSON.parse(
  readFileSync(new URL('../records/t3-d20-zero.json', import.meta.url), 'utf8'),
)
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test('card | show each estimate, reference and separate verdict for both archived windows', () => {
  const verdicts = {
    'insufficient-evidence': '证据不足',
    'within-reference': '与参考范围一致',
    'outside-reference': '超出参考范围',
  }
  for (const w of [short, long]) {
    const card = text(assessment(w))
    assert.ok(card.includes(w.cycles.length + ' / ' + rules.minCycles))
    for (const m of Object.values(w.metrics)) {
      const row = [m.value!.toFixed(5), '参考', m.reference.join('–'), verdicts[m.verdict]].join(' ')
      assert.ok(card.includes(row), row)
    }
  }
  assert.match(text(assessment(short)), /仅 2 个完整周期.*最低要求 8 个.*估算值/)
  assert.doesNotMatch(diagnostics(short, archive), /单变量对照/)
  const controls = text(diagnostics(long, archive))
  assert.match(controls, /出口横向速度外推 −0\.00167 −0\.00042/)
  assert.match(controls, /20 → 30 格 −0\.05173 −0\.03799/)
  assert.match(controls, /待排查/)
})

test('card | a new verdict or reason overrides the previous result without changing the window', () => {
  const w = structuredClone(long)
  w.metrics.cdMax.verdict = 'insufficient-evidence'
  w.metrics.cdMax.reasons = ['前后两段差异超限。']
  for (const view of [assessment(w), details(w, warmupEnd)]) {
    assert.match(text(view), /D,max .*?证据不足 .*?前后两段差异超限。.*?L,max .*?超出参考范围/)
  }
  const changed = structuredClone(archive)
  changed.outlet.cdMax = changed.main.cdMax + 0.01
  assert.match(text(diagnostics(w, changed)), /出口横向速度外推 \+0\.01000/)
  w.metrics.clMax.verdict = 'within-reference'
  assert.doesNotMatch(diagnostics(w, archive), /单变量对照/)
})

for (const [window, w] of Object.entries({ short, long })) {
  test('card | ' + window + ' details use the selected history, spectrum and complete cycles', () => {
    const view = text(details(w, warmupEnd))
    for (const range of [w.range, w.stability.historyRange!]) {
      assert.ok(view.includes(range.firstSeconds.toFixed(3) + '–' + range.lastSeconds.toFixed(3) + ' s'))
    }
    assert.ok(view.includes(warmupEnd.toFixed(3) + ' s'))
    assert.ok(view.includes(w.frequency.fftHz!.toFixed(7) + ' Hz'))
    assert.ok(view.includes((1 / w.spectrum.duration).toFixed(6) + ' Hz'))
    assert.ok(view.includes(w.spectrum.binHz.toFixed(6) + ' Hz'))
    for (const c of w.cycles) {
      assert.ok(view.includes(c.startSeconds.toFixed(5) + ' ' + c.endSeconds.toFixed(5)))
    }
  })
}
