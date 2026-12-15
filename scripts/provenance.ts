import { execFileSync } from 'node:child_process'

export function provenance(paths: string[]) {
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: new URL('../', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
  let commit: string | null = null, codeDirty: boolean | null = null
  try {
    commit = git('rev-parse', 'HEAD')
    codeDirty = git('status', '--porcelain', '--', ...paths, 'scripts/provenance.ts', 'package.json', 'package-lock.json') !== ''
  } catch { /* Source trees without Git have unknown revision or status. */ }
  return {
    commit, codeDirty, startedAt: new Date().toISOString(), node: process.version,
    platform: process.platform, arch: process.arch, args: process.argv.slice(2),
  }
}
