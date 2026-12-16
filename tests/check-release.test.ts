import assert from 'node:assert/strict'
import test from 'node:test'
import { compareFile, getPublic, videoPlatform } from '../scripts/check-release.ts'

test('release | canonical platform URLs are parsed offline and arbitrary URLs are rejected', () => {
  assert.equal(videoPlatform('https://www.youtube.com/watch?v=abcDEF012_-'), 'YouTube')
  assert.equal(videoPlatform('https://youtu.be/abcDEF012_-?t=30'), 'YouTube')
  assert.equal(videoPlatform('https://vimeo.com/12345678'), 'Vimeo')
  assert.equal(videoPlatform('https://v.youku.com/v_show/id_X1234==.html'), 'Youku')
  for (const url of [
    'https://vortexforge-teal.vercel.app/demo.html', 'https://example.com/demo.mp4',
    'http://youtube.com/watch?v=abcDEF012_-', 'https://youtube.com/watch?v=abcDEF012_-&v=abcDEF012_-',
    'https://www.youtube.com.invalid/watch?v=abcDEF012_-', 'https://id@vimeo.com/12345678',
    'https://vimeo.com/abc', 'https://youtu.be/', 'invalid',
  ]) assert.equal(videoPlatform(url), undefined, url)
})

test('release | content changes are distinct from HTTP and network failures', async t => {
  const bytes = Buffer.from('different')
  assert.throws(() => compareFile(bytes, Buffer.from('expected')), /\[MISMATCH\] SHA-256/)
  const url = 'https://vortexforge-teal.vercel.app/'
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  await assert.rejects(getPublic(url), /\[HTTP\] Received 503/)
  fetch.mock.mockImplementation(async () => { throw new TypeError('fetch failed') })
  await assert.rejects(getPublic(url), /\[NETWORK\] TypeError/)
})

test('release | a full response does not satisfy an anonymous range check', async t => {
  const url = 'https://vortexforge-teal.vercel.app/VortexForge-demo.mp4'
  const requests: RequestInit[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    requests.push(init)
    return new Response('abc', { status: 200 })
  })
  await assert.rejects(getPublic(url, 'bytes=0-2'), /\[HTTP\] Received 200, expected 206/)
  assert.equal(requests.length, 1)
  assert.equal(requests[0]?.credentials, 'omit')
  assert.equal(requests[0]?.redirect, 'manual')
  assert.deepEqual(requests[0]?.headers, { Range: 'bytes=0-2', 'Accept-Encoding': 'identity' })
})
