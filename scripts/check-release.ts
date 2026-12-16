// npm run build && node scripts/check-release.ts [--video <platform URL>]
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const site = 'https://vortexforge-teal.vercel.app/'
const repo = '1690585071qwq-cmyk/VortexForge'
const github = 'https://github.com/' + repo
const api = 'https://api.github.com/repos/' + repo
const version = 'v1.0.0'
const movie = 'VortexForge-demo.mp4'
const movieHash = 'a6adcc8cf1c89b78c364522cedeb52e7c614254c1d9bed717ae53ce5e4052a43'
const download = github + '/releases/download/' + version + '/' + movie
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const pages = ['index.html', 'trial.html', 'demo.html', 'sandbox.html', 'self-check.html', 'demo-cover.jpg', 'mark.svg', movie]
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

// A format hint only. Never fetch the supplied URL or print its query parameters.
export function videoPlatform(input: string) {
  const url = URL.parse(input)
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password) return
  const host = url.hostname.replace(/^www\./, '')
  if (host === 'youtu.be' && /^\/[\w-]{11}\/?$/.test(url.pathname)) return 'YouTube'
  if (host === 'youtube.com' && url.pathname === '/watch' && url.searchParams.getAll('v').length === 1 &&
      /^[\w-]{11}$/.test(url.searchParams.get('v')!)) return 'YouTube'
  if (host === 'vimeo.com' && /^\/\d+(?:\/[\da-zA-Z]+)?\/?$/.test(url.pathname)) return 'Vimeo'
  if (host === 'v.youku.com' && /^\/v_show\/id_[\w=-]+\.html$/.test(url.pathname)) return 'Youku'
}

// Keep unexpected files (including local trial notes) out of both disk reads and URL paths.
function manifest() {
  const files: string[] = []
  const assets = join(dist, 'assets')
  if (!lstatSync(dist).isDirectory() || !lstatSync(assets).isDirectory()) throw Error('Expected dist/ and dist/assets/ directories')
  for (const file of readdirSync(dist, { withFileTypes: true })) {
    if (file.isDirectory() && file.name === 'assets') continue
    if (!file.isFile() || !pages.includes(file.name)) throw Error('Unexpected dist entry. Review the build before publishing.')
    files.push(file.name)
  }
  for (const name of pages) if (!files.includes(name)) throw Error('Missing ' + name)
  for (const file of readdirSync(assets, { withFileTypes: true })) {
    if (!file.isFile() || !/^[\w-]+(?:\.worker)?-[\w-]{8}\.(js|css|json)$/.test(file.name)) {
      throw Error('Unexpected dist/assets entry. Review the build before publishing.')
    }
    files.push('assets/' + file.name)
  }
  for (const ext of ['.js', '.css', '.json']) if (!files.some(f => f.endsWith(ext))) throw Error('Missing ' + ext + ' assets')
  return files.sort()
}

function requireMatch(ok: boolean, message: string) {
  if (!ok) throw Error('[MISMATCH] ' + message)
}

export async function getPublic(url: string, range = '') {
  const options = {
    credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(30000),
    headers: range ? { Range: range, 'Accept-Encoding': 'identity' } : undefined,
  } satisfies RequestInit
  try {
    let response = await fetch(url, options)
    if (response.status === 302 && url === download) {
      const target = URL.parse(response.headers.get('location') ?? '')
      await response.body?.cancel()
      if (!target || target.origin !== 'https://release-assets.githubusercontent.com' || target.username || target.password) {
        throw Error('[HTTP] Unexpected GitHub asset redirect')
      }
      response = await fetch(target, options)
    }
    if (response.status !== (range ? 206 : 200)) {
      await response.body?.cancel()
      throw Error('[HTTP] Received ' + response.status + ', expected ' + (range ? 206 : 200))
    }
    return { headers: response.headers, bytes: Buffer.from(await response.arrayBuffer()) }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('[HTTP]')) throw error
    // Do not log signed release redirects.
    throw Error('[NETWORK] ' + (error instanceof Error ? error.name : 'Unable to fetch'))
  }
}

export function compareFile(actual: Uint8Array, expected: Uint8Array) {
  const got = sha(actual)
  const wanted = sha(expected)
  requireMatch(got === wanted, 'SHA-256 ' + got + ' differs from local ' + wanted)
}

async function run() {
  const { values } = parseArgs({ options: { video: { type: 'string' } } })
  let failed = 0
  const platform = values.video === undefined ? undefined : videoPlatform(values.video)
  if (values.video !== undefined && !platform) {
    console.error('[FORMAT] Expected an HTTPS YouTube watch, youtu.be, Vimeo or Youku video URL.')
    failed++
  }
  console.log(platform ? 'Platform URL format only: ' + platform : 'Platform upload unconfirmed. No usable video URL supplied.')
  console.log('Platform playback and Devpost submission are not verified. Check playback signed out and retain the submission receipt.')
  const files = manifest()
  const local = readFileSync(join(dist, movie))
  requireMatch(sha(local) === movieHash, 'Local MP4 differs from the accepted ' + version + ' video')
  const checks: [string, () => Promise<void>][] = files.map(file => [file, async () => {
    const remote = await getPublic(site + (file === 'index.html' ? '' : file))
    compareFile(remote.bytes, readFileSync(join(dist, file)))
  }])
  checks.push(['MP4 seek', async () => {
    const { bytes, headers } = await getPublic(site + movie, 'bytes=524288-525311')
    requireMatch(headers.get('content-range') === 'bytes 524288-525311/' + local.length, 'Content-Range')
    requireMatch(headers.get('content-type')?.split(';')[0] === 'video/mp4', 'Content-Type')
    compareFile(bytes, local.subarray(524288, 525312))
  }], ['GitHub repository', async () => {
    const data = JSON.parse((await getPublic(api)).bytes.toString())
    requireMatch(data.full_name === repo && data.private === false && data.html_url === github, 'Repository identity or visibility')
  }], ['GitHub ' + version, async () => {
    const data = JSON.parse((await getPublic(api + '/releases/tags/' + version)).bytes.toString())
    requireMatch(data.tag_name === version && data.draft === false && data.prerelease === false, 'Release tag or status')
    const asset = data.assets.find((item: { name: string }) => item.name === movie)
    requireMatch(asset?.browser_download_url === download && asset.size === local.length && asset.state === 'uploaded', 'Release asset')
  }], ['GitHub MP4 SHA-256', async () => compareFile((await getPublic(download)).bytes, local)])

  console.log(new Date().toISOString(), site, files.length + ' dist files', movieHash)
  for (let i = 0; i < checks.length; i += 4) {
    await Promise.all(checks.slice(i, i + 4).map(async ([name, check]) => {
      try {
        await check()
        console.log('[OK]', name)
      } catch (error) {
        failed++
        const message = error instanceof SyntaxError ? '[MISMATCH] Invalid GitHub JSON' : String(error)
        console.error(name, message)
      }
    }))
  }
  console.log('Failures including optional URL format:', failed)
  if (failed) process.exitCode = 1
}

if (import.meta.main) run().catch(error => {
  console.error('Release check aborted. Check the arguments and run npm run build first.', String(error))
  process.exitCode = 1
})
