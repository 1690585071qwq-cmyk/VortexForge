import rawUrl from '../../records/re100-d20-zero.json?url'
import type { MachSummary, webData } from '../../scripts/web-data.ts'
import { analyzeRe100 } from '../analysis/re100.ts'
import type { Re100Run } from '../benchmarks/re100.ts'

declare const __VF_ARCHIVE__: ReturnType<typeof webData>
declare const __VF_MACH__: MachSummary[]
export const mach = __VF_MACH__
export const archive = __VF_ARCHIVE__
export { rawUrl }

/** Verify the original bytes before deriving both windows from this single record. */
export async function loadEvidence() {
  if (!globalThis.crypto?.subtle) throw new Error('请通过 HTTPS 或 localhost 打开页面以校验证据。')
  const response = await fetch(rawUrl)
  if (!response.ok) throw new Error('无法读取预计算记录，HTTP ' + response.status)
  const bytes = await response.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
  if (sha256 !== archive.main.sha256) throw new Error('原始记录的 SHA-256 与存档不符，已停止分析。')
  const { run }: { run: Re100Run } = JSON.parse(new TextDecoder().decode(bytes))
  return { run, evidence: analyzeRe100(run) }
}
