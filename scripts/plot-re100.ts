import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Re100Run } from '../src/benchmarks/re100.ts'
import type { Evidence } from '../src/analysis/re100.ts'

// Static figure for the stage report. No interpolation between cells or between runs.
const root = new URL('../records/', import.meta.url)
const bytes = readFileSync(new URL('re100-d20-zero.json', root))
const { run }: { run: Re100Run } = JSON.parse(bytes.toString('utf8'))
const evidence: Evidence & { source: { sha256: string } } =
  JSON.parse(readFileSync(new URL('t3-d20-zero.json', root), 'utf8'))
if (createHash('sha256').update(bytes).digest('hex') !== evidence.source.sha256) throw new Error('Archive mismatch')

const { nx, ny, values } = run.snapshot
const levels = 64, limit = 5
function color(index: number) {
  if (index === levels + 1) return '#172839'
  const [r, g, b] = index < 0 ? [19, 83, 179] : [200, 48, 33]
  const u = Math.abs(index) / levels
  const mix = (c: number) => Math.round(252 + u * (c - 252))
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`
}
const rows = values.map(v => v === null ? levels + 1 :
  Math.round(levels * Math.max(-1, Math.min(v / limit, 1))))
const bands = new Map<number, string[]>()
for (let y = 0; y < ny; y++) {
  let x = 0
  while (x < nx) {
    const key = rows[y * nx + x]!
    let end = x + 1
    while (end < nx && rows[y * nx + end] === key) end++
    if (!bands.has(key)) bands.set(key, [])
    bands.get(key)!.push(`M${x} ${ny - y - 1}h${end - x}v1H${x}Z`)
    x = end
  }
}
const field = Array.from(bands, ([key, paths]) => `<path fill="${color(key)}" d="${paths.join('')}"/>`).join('\n')
const xAt = (time: number) => 60 + 1100 * time / run.simulatedSeconds
const yAt = (lift: number) => 444 - lift * 53
const line = run.samples.cl.map((v, i) => {
  const t = (run.samples.firstStep + i * run.samples.sampleEvery) * run.parameters.dt
  return xAt(t).toFixed(2) + ',' + yAt(v).toFixed(2)
}).join(' ')
const ticks = Array.from({ length: 13 }, (_, i) => {
  const x = xAt(i * 2)
  return `<path d="M${x} 368v152" stroke="#dce4ee"/><text x="${x}" y="544">${i * 2}</text>`
}).join('')
const windows = [evidence.long, evidence.short].map((w, i) => {
  const x = xAt(w.range.firstSeconds)
  const fill = i ? '#dc7b15' : '#1c6fbc'
  return `<rect x="${x}" width="${1160-x}" y="368" height="152" fill="${fill}" opacity=".12"/>
          <rect x="${x}" width="${1160-x}" y="${353+i*6}" height="4" fill="${fill}"/>`
}).join('')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="590" viewBox="0 0 1200 590">
  <title>DFG 2D-2 · Re = 100 · Vorticity at 24 s and lift history</title>
  <desc>Numerical field and force samples. Source SHA-256 ${evidence.source.sha256}.</desc>
  <defs><linearGradient id="scale"><stop stop-color="${color(-levels)}"/><stop offset=".5" stop-color="#fcfcfc"/><stop offset="1" stop-color="${color(levels)}"/></linearGradient></defs>
  <rect width="1200" height="590" fill="#fff"/>
  <g font-family="Segoe UI,Arial,sans-serif" font-size="16" fill="#20324b">
    <text x="60" y="41" font-size="22" font-weight="bold">DFG 2D-2  /  Re = 100</text>
    <text x="306" y="41">Vorticity · t = ${run.snapshot.seconds} s · ${nx} × ${ny}</text>
    <text x="740" y="41">ω D / Ū</text>
    <text x="838" y="41">≤ −5</text><rect x="889" y="27" width="202" height="16" fill="url(#scale)"/>
    <text x="1106" y="41">≥ +5</text>
    <g transform="translate(60 65) scale(${1100/nx})" shape-rendering="crispEdges">${field}</g>
    <rect x="60" y="65" width="1100" height="205" stroke="#c3d2e1" fill="none"/>
    <text x="60" y="332" font-size="21" font-weight="bold">Lift coefficient · Cl</text>
    <g fill="#1c6fbc"><rect x="645" y="319" width="21" height="5"/><text x="677" y="328">Long · ${evidence.long.cycles.length} complete cycles</text></g>
    <g fill="#b15b05"><rect x="925" y="319" width="21" height="5"/><text x="957" y="328">Short · ${evidence.short.cycles.length} complete cycles</text></g>
    <g text-anchor="middle" fill="#586a80">${ticks}
      <text x="35" y="397">1</text><text x="35" y="450">0</text><text x="35" y="503">−1</text>
      <text x="610" y="574">Simulation time (s)</text>
    </g>
    ${windows}
    <path stroke="#cbd8e3" d="M60 391h1100 M60 444h1100 M60 497h1100"/>
    <polyline points="${line}" fill="none" stroke="#1b3e65" stroke-width="1.65" stroke-linejoin="round"/>
  </g>
</svg>`
writeFileSync(new URL('re100-d20-zero.svg', root), svg + '\n')
