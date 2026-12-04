import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp, parseImage, cleanText } from '../netlify/server/app.js'
import { memoryStore } from '../netlify/server/store.js'
import { shopLink } from '../netlify/server/shop.js'
import { roughMatch } from '../netlify/server/ai.js'

delete process.env.ANTHROPIC_API_KEY // canned AI lines in tests

// Smallest valid PNG (1x1), padded past the 100-byte sanity check.
const PNG =
  'data:image/png;base64,' +
  Buffer.concat([
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
    Buffer.alloc(64),
  ]).toString('base64')

function setup() {
  let t = 1_000_000
  const app = createApp({ store: memoryStore(), now: () => t })
  const call = async (method, path, body) => {
    const res = await app.handle(
      new Request(`http://x${path}`, { method, body: body ? JSON.stringify(body) : undefined }),
    )
    const type = res.headers.get('content-type') || ''
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.arrayBuffer() }
  }
  return { call, tick: (ms) => (t += ms) }
}

const wrapBody = {
  from: 'Jacob',
  to: 'Mum',
  giftName: 'Oraimo earbuds',
  store: 'jumia',
  drawing: PNG,
  message: 'Merry Christmas!',
  look: { guess: 'a potato', roast: 'lol', score: 2 },
}

test('wrap, start, solve in time, reveal', async () => {
  const { call, tick } = setup()
  const wrapped = await call('POST', '/api/gifts', wrapBody)
  assert.equal(wrapped.status, 201)
  const { id, key } = wrapped.body

  const pub = await call('GET', `/api/gifts/${id}`)
  assert.equal(pub.status, 200)
  assert.equal(pub.body.from, 'Jacob')
  assert.equal(pub.body.giftName, undefined, 'the gift stays secret')
  assert.equal(JSON.stringify(pub.body).includes('Oraimo'), false)
  assert.equal(JSON.stringify(pub.body).includes(key), false, 'giver key never leaks')

  const img = await call('GET', `/api/gifts/${id}/drawing`)
  assert.equal(img.status, 200)

  const start = await call('POST', `/api/gifts/${id}/start`)
  tick(80_000)
  const done = await call('POST', `/api/gifts/${id}/unwrap`, { attemptId: start.body.attemptId, guess: 'earbuds' })
  assert.equal(done.status, 200)
  assert.equal(done.body.giftName, 'Oraimo earbuds')
  assert.match(done.body.shopUrl, /^https:\/\/www\.jumia\.com\.ng\/catalog\/\?q=Oraimo%20earbuds$/)
  assert.equal(done.body.result.verdict.correct, true)
  assert.equal(done.body.result.timeMs, 80_000)

  const st = await call('GET', `/api/gifts/${id}/status?key=${key}`)
  assert.equal(st.body.result.guess, 'earbuds')
  const bad = await call('GET', `/api/gifts/${id}/status?key=wrong`)
  assert.equal(bad.status, 404)

  const again = await call('GET', `/api/gifts/${id}`)
  assert.equal(again.body.unwrapped, true)
  assert.equal(again.body.reveal.giftName, 'Oraimo earbuds')
})

test('too slow is rejected, a fresh attempt works', async () => {
  const { call, tick } = setup()
  const { id } = (await call('POST', '/api/gifts', wrapBody)).body
  const a1 = await call('POST', `/api/gifts/${id}/start`)
  tick(131_000)
  const late = await call('POST', `/api/gifts/${id}/unwrap`, { attemptId: a1.body.attemptId, guess: 'x' })
  assert.equal(late.status, 409)
  assert.equal(late.body.timeUp, true)
  await call('POST', `/api/gifts/${id}/fail`, { attemptId: a1.body.attemptId, placed: 12 })

  const a2 = await call('POST', `/api/gifts/${id}/start`)
  assert.equal(a2.body.attempt, 2)
  tick(30_000)
  const ok = await call('POST', `/api/gifts/${id}/unwrap`, { attemptId: a2.body.attemptId, guess: 'a phone' })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.result.attempt, 2)
  assert.equal(ok.body.result.verdict.correct, false)
})

test('unwrap needs a real attempt', async () => {
  const { call } = setup()
  const { id } = (await call('POST', '/api/gifts', wrapBody)).body
  const res = await call('POST', `/api/gifts/${id}/unwrap`, { attemptId: 'nope', guess: 'x' })
  assert.equal(res.status, 400)
})

test('wrap validation', async () => {
  const { call } = setup()
  assert.equal((await call('POST', '/api/gifts', { ...wrapBody, from: '' })).status, 400)
  assert.equal((await call('POST', '/api/gifts', { ...wrapBody, drawing: 'data:image/png;base64,AAAA' })).status, 400)
  assert.equal((await call('POST', '/api/gifts', { ...wrapBody, store: 'link', link: 'http://x.com' })).status, 400)
  const custom = await call('POST', '/api/gifts', { ...wrapBody, store: 'link', link: 'https://www.jumia.com.ng/some-item.html' })
  assert.equal(custom.status, 201)
  assert.equal((await call('GET', '/api/gifts/../etc')).status, 404)
})

test('look returns a roast without AI configured', async () => {
  const { call } = setup()
  const res = await call('POST', '/api/look', { giftName: 'a bicycle', drawing: PNG })
  assert.equal(res.status, 200)
  assert.equal(res.body.source, 'canned')
  assert.ok(res.body.roast.length > 0)
})

test('helpers', () => {
  assert.equal(cleanText('  hi\n\tthere  ', 5), 'hi th')
  assert.ok('error' in parseImage('nope'))
  assert.equal(shopLink({ giftName: 'x', store: 'nope' }).error, 'Pick a store.')
  assert.equal(shopLink({ giftName: 'red shoes', store: 'amazon' }).url, 'https://www.amazon.com/s?k=red%20shoes')
  assert.equal(roughMatch('Earbud', 'Oraimo earbuds'), true)
  assert.equal(roughMatch('phone', 'Oraimo earbuds'), false)
})
