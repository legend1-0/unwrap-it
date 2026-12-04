// The Unwrap It API. A plain fetch-style handler, so Netlify Server runs it in
// production and the Vite dev server runs the same code locally.
//
// Routes
//   GET  /api/health               add ?ai=1 to test one real AI call
//   POST /api/look                 AI guesses and roasts a drawing (before wrapping)
//   POST /api/gifts                wrap a gift: drawing + secret gift + shop link
//   GET  /api/gifts/:id            public info (who it's from, never the gift itself)
//   GET  /api/gifts/:id/drawing    the drawing (the puzzle picture)
//   POST /api/gifts/:id/start      start a 2-minute attempt
//   POST /api/gifts/:id/fail       the attempt ran out of time
//   POST /api/gifts/:id/unwrap     solved: check the time, judge the guess, reveal the gift
//   GET  /api/gifts/:id/status?key=  for the giver: attempts, result
//   GET  /api/gifts/:id/live       WebSocket: the giver watches live and sends reactions

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { lookAtDrawing, judgeGuess, aiEnabled, aiCheck, MODEL } from './ai.js'
import { shopLink } from './shop.js'
import { LiveHub } from './live.js'

export const PUZZLE_SECONDS = 120
const GRACE_MS = 10_000 // the 3-2-1 countdown plus network slack, on top of the 2 minutes
const MAX_IMAGE_BYTES = 450_000
const MAX_ATTEMPTS_KEPT = 30

/**
 * @typedef {object} Deps
 * @property {import('./store.js').GiftStore} store
 * @property {(req: Request) => { socket: any, response: Response }} [upgradeWebSocket]
 * @property {(req: Request) => string} [clientIp]
 * @property {() => number} [now]
 */

/** @param {Deps} deps */
export function createApp(deps) {
  const now = deps.now || Date.now
  const clientIp = deps.clientIp || ((req) => req.headers.get('x-nf-client-connection-ip') || 'local')
  const hub = new LiveHub()
  const lookLimiter = rateLimiter({ max: 20, windowMs: 10 * 60_000, now })
  const wrapLimiter = rateLimiter({ max: 15, windowMs: 10 * 60_000, now })
  const checkLimiter = rateLimiter({ max: 3, windowMs: 60_000, now })

  /** @param {Request} req */
  async function handle(req) {
    const url = new URL(req.url)
    const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean) // ['api', ...]
    if (parts[0] !== 'api') return json({ error: 'Not found' }, 404)
    const [, a, id, action] = parts

    try {
      if (a === 'health' && req.method === 'GET') {
        // /api/health?ai=1 makes one tiny real AI call (rate limited).
        if (url.searchParams.get('ai') === '1') {
          if (!checkLimiter(clientIp(req))) return json({ error: 'Try again in a minute.' }, 429)
          return json({ ok: true, server: 'Netlify Server is running', ...(await aiCheck()) })
        }
        return json({ ok: true, server: 'Netlify Server is running', aiKey: aiEnabled(), model: MODEL })
      }

      if (a === 'look' && req.method === 'POST') {
        if (!lookLimiter(clientIp(req))) return json({ error: 'Slow down! Try again in a few minutes.' }, 429)
        const body = await readJson(req)
        const giftName = cleanText(body.giftName, 60)
        const img = parseImage(body.drawing)
        if (!giftName) return json({ error: 'Tell us what the gift is.' }, 400)
        if ('error' in img) return json({ error: img.error }, 400)
        const look = await lookAtDrawing({ base64: img.base64, mediaType: img.mediaType, giftName })
        return json(look)
      }

      if (a === 'gifts' && !id && req.method === 'POST') {
        if (!wrapLimiter(clientIp(req))) return json({ error: 'Slow down! Try again in a few minutes.' }, 429)
        return await wrapGift(await readJson(req))
      }

      if (a === 'gifts' && id) {
        if (!/^[A-Za-z0-9]{8,16}$/.test(id)) return json({ error: 'Gift not found' }, 404)
        if (!action && req.method === 'GET') return await publicGift(id)
        if (action === 'drawing' && req.method === 'GET') return await drawing(id)
        if (action === 'start' && req.method === 'POST') return await start(id)
        if (action === 'fail' && req.method === 'POST') return await fail(id, await readJson(req))
        if (action === 'unwrap' && req.method === 'POST') return await unwrap(id, await readJson(req))
        if (action === 'status' && req.method === 'GET') return await status(id, url.searchParams.get('key'))
        if (action === 'live' && req.method === 'GET') return await live(id, req, url)
      }
      return json({ error: 'Not found' }, 404)
    } catch (err) {
      if (err instanceof BadRequest) return json({ error: err.message }, 400)
      console.error(err)
      return json({ error: 'Something went wrong on our side. Try again.' }, 500)
    }
  }

  async function wrapGift(body) {
    const from = cleanText(body.from, 30)
    const to = cleanText(body.to, 30)
    const giftName = cleanText(body.giftName, 60)
    if (!from || !to) return json({ error: 'Add both names.' }, 400)
    if (!giftName) return json({ error: 'Tell us what the gift is.' }, 400)
    const img = parseImage(body.drawing)
    if ('error' in img) return json({ error: img.error }, 400)
    const shop = shopLink({ giftName, store: body.store, link: body.link })
    if ('error' in shop) return json({ error: shop.error }, 400)

    const look = body.look && typeof body.look === 'object' ? body.look : null
    const id = randomId(10)
    const key = randomId(16) // the giver's secret, for status and live watching
    const gift = {
      id,
      key,
      from,
      to,
      message: cleanText(body.message, 120),
      giftName,
      drawingType: img.mediaType,
      shopUrl: shop.url,
      storeLabel: shop.storeLabel,
      look: look
        ? { guess: cleanText(look.guess, 60), roast: cleanText(look.roast, 200), score: clampInt(look.score, 1, 10) }
        : null,
      createdAt: now(),
      attempts: [],
      fails: 0,
      result: null,
    }
    await deps.store.setBytes(`drawing/${id}`, img.bytes)
    await deps.store.setJSON(`gift/${id}`, gift)
    return json({ id, key }, 201)
  }

  async function load(id) {
    const gift = await deps.store.getJSON(`gift/${id}`)
    if (!gift) throw new NotFound()
    return gift
  }

  async function publicGift(id) {
    const gift = await deps.store.getJSON(`gift/${id}`)
    if (!gift) return json({ error: 'Gift not found' }, 404)
    return json({
      id,
      from: gift.from,
      to: gift.to,
      seconds: PUZZLE_SECONDS,
      unwrapped: Boolean(gift.result),
      // Once unwrapped, the reveal can be shown again on revisit.
      reveal: gift.result ? revealOf(gift) : null,
    })
  }

  async function drawing(id) {
    const bytes = await deps.store.getBytes(`drawing/${id}`)
    if (!bytes) return json({ error: 'Gift not found' }, 404)
    const type = bytes[0] === 0xff ? 'image/jpeg' : 'image/png'
    return new Response(bytes, {
      headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' },
    })
  }

  async function start(id) {
    const gift = await loadOr404(id)
    if (!gift) return json({ error: 'Gift not found' }, 404)
    const attempt = { id: randomId(12), startedAt: now() }
    gift.attempts = [...gift.attempts, attempt].slice(-MAX_ATTEMPTS_KEPT)
    await deps.store.setJSON(`gift/${id}`, gift)
    hub.broadcast(id, { type: 'started', attempt: gift.attempts.length, seconds: PUZZLE_SECONDS })
    return json({ attemptId: attempt.id, seconds: PUZZLE_SECONDS, attempt: gift.attempts.length })
  }

  async function fail(id, body) {
    const gift = await loadOr404(id)
    if (!gift) return json({ error: 'Gift not found' }, 404)
    const attempt = gift.attempts.find((x) => x.id === body.attemptId)
    if (attempt && !attempt.failed) {
      attempt.failed = true
      gift.fails += 1
      await deps.store.setJSON(`gift/${id}`, gift)
      hub.broadcast(id, { type: 'failed', fails: gift.fails, placed: clampInt(body.placed, 0, 20) })
    }
    return json({ fails: gift.fails })
  }

  async function unwrap(id, body) {
    const gift = await loadOr404(id)
    if (!gift) return json({ error: 'Gift not found' }, 404)
    if (gift.result) return json(revealOf(gift))
    const attempt = gift.attempts.find((x) => x.id === body.attemptId)
    if (!attempt) return json({ error: 'Start the puzzle first.' }, 400)
    const elapsed = now() - attempt.startedAt
    if (elapsed > PUZZLE_SECONDS * 1000 + GRACE_MS) {
      return json({ error: 'Too slow! The 2 minutes ran out.', timeUp: true }, 409)
    }
    const guess = cleanText(body.guess, 60)
    const verdict = await judgeGuess({ guess, giftName: gift.giftName })
    gift.result = {
      solvedAt: now(),
      timeMs: Math.min(elapsed, PUZZLE_SECONDS * 1000),
      attempt: gift.attempts.indexOf(attempt) + 1,
      guess,
      verdict: { correct: verdict.correct, line: cleanText(verdict.line, 200) },
    }
    await deps.store.setJSON(`gift/${id}`, gift)
    hub.broadcast(id, { type: 'unwrapped', result: gift.result })
    return json(revealOf(gift))
  }

  async function status(id, key) {
    const gift = await loadOr404(id)
    if (!gift || !sameSecret(key, gift.key)) return json({ error: 'Gift not found' }, 404)
    return json(statusOf(gift))
  }

  async function live(id, req, url) {
    if (!deps.upgradeWebSocket || req.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return json({ error: 'Connect with a WebSocket.' }, 426)
    }
    const gift = await loadOr404(id)
    if (!gift) return json({ error: 'Gift not found' }, 404)
    const role = url.searchParams.get('role') === 'watch' ? 'watch' : 'play'
    if (role === 'watch' && !sameSecret(url.searchParams.get('key'), gift.key)) {
      return json({ error: 'Gift not found' }, 404)
    }
    const { socket, response } = deps.upgradeWebSocket(req)
    hub.join(id, role, socket, role === 'watch' ? statusOf(gift) : null)
    return response
  }

  async function loadOr404(id) {
    try {
      return await load(id)
    } catch (err) {
      if (err instanceof NotFound) return null
      throw err
    }
  }

  return { handle, hub }
}

function revealOf(gift) {
  return {
    from: gift.from,
    to: gift.to,
    message: gift.message,
    giftName: gift.giftName,
    shopUrl: gift.shopUrl,
    storeLabel: gift.storeLabel,
    look: gift.look,
    result: gift.result,
  }
}

function statusOf(gift) {
  return {
    id: gift.id,
    from: gift.from,
    to: gift.to,
    giftName: gift.giftName,
    attempts: gift.attempts.length,
    fails: gift.fails,
    result: gift.result,
  }
}

// ---------- helpers ----------

class BadRequest extends Error {}
class NotFound extends Error {}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

async function readJson(req) {
  const text = await req.text()
  if (text.length > 1_000_000) throw new BadRequest('That is too big.')
  if (!text) return {}
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' ? v : {}
  } catch {
    throw new BadRequest('Bad request.')
  }
}

/** Trims, collapses whitespace, strips control characters, caps length. */
export function cleanText(v, max) {
  if (typeof v !== 'string') return ''
  return v
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function clampInt(v, min, max) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
}

const SIGS = {
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff],
}

/**
 * Accepts a PNG or JPEG data URL from the drawing pad.
 * @returns {{ base64: string, bytes: Uint8Array, mediaType: 'image/png' | 'image/jpeg' } | { error: string }}
 */
export function parseImage(dataUrl) {
  const m = typeof dataUrl === 'string' && /^data:(image\/(?:png|jpeg));base64,/.exec(dataUrl)
  if (!m) return { error: 'Draw your gift first.' }
  const mediaType = /** @type {'image/png' | 'image/jpeg'} */ (m[1])
  const base64 = dataUrl.slice(m[0].length)
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'))
  if (bytes.length > MAX_IMAGE_BYTES) return { error: 'That drawing is too big.' }
  if (bytes.length < 100 || SIGS[mediaType].some((b, i) => bytes[i] !== b)) {
    return { error: 'That drawing is not a valid picture.' }
  }
  return { base64, bytes, mediaType }
}

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function randomId(len) {
  const bytes = randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length]
  return out
}

function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  return timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

function rateLimiter({ max, windowMs, now }) {
  const hits = new Map()
  return (key) => {
    const t = now()
    const list = (hits.get(key) || []).filter((x) => t - x < windowMs)
    if (list.length >= max) {
      hits.set(key, list)
      return false
    }
    list.push(t)
    hits.set(key, list)
    if (hits.size > 5000) hits.clear()
    return true
  }
}
