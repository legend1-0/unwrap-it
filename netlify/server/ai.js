// The funny part: Claude looks at the drawing and roasts it, then judges the
// recipient's guess. On Netlify, AI Gateway provides ANTHROPIC_API_KEY and
// ANTHROPIC_BASE_URL, so no key is stored in the project. When there is no
// key, or any call fails, we fall back to canned lines so the game never breaks.

import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'

// Sonnet 5.5 is listed in Netlify's AI Gateway announcements; Opus 5.5 is not
// (as of 2026-12-04). Override with the UNWRAP_AI_MODEL environment variable.
export const MODEL = process.env.UNWRAP_AI_MODEL || 'claude-sonnet-5-5'

/** @type {Anthropic | null} */
let client = null
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null
  if (!client) client = new Anthropic({ timeout: 20_000, maxRetries: 1 })
  return client
}

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY)
}

/**
 * Makes one tiny real call, so you can confirm AI works on the live site.
 * @returns {Promise<{ ai: 'off' | 'works' | 'failed', model: string, reply?: string, error?: string }>}
 */
export async function aiCheck() {
  const c = getClient()
  if (!c) return { ai: 'off', model: MODEL, error: 'No ANTHROPIC_API_KEY. Is AI Gateway on for this site?' }
  try {
    const res = await c.messages.create({
      model: MODEL,
      max_tokens: 200,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'Reply with exactly: ho ho ho' }],
    })
    const text = res.content.find((b) => b.type === 'text')?.text || ''
    return { ai: 'works', model: MODEL, reply: text.slice(0, 40) }
  } catch (err) {
    return { ai: 'failed', model: MODEL, error: String(err?.message || err).slice(0, 300) }
  }
}

const LookSchema = z.object({
  guess: z.string().describe('What the drawing looks like, 1 to 6 words, lowercase'),
  roast: z.string().describe('One short, playful roast of the drawing, max 22 words'),
  score: z.number().int().min(1).max(10).describe('How recognisable the drawing is as the gift, 1 to 10'),
})

const JudgeSchema = z.object({
  correct: z.boolean().describe('True if the guess names the same kind of thing as the gift'),
  line: z.string().describe('One short, playful reaction to the guess, max 20 words'),
})

const SYSTEM = `You are the host of "Unwrap It", a party game for friends. Givers draw a gift badly; friends solve a puzzle of the drawing to unwrap it.
Your tone: a cheeky friend at a Christmas party. Playful teasing, never cruel. No insults about people's bodies, race, religion or intelligence. No swearing. Nigerian-friendly humour is welcome. Keep it short.`

/**
 * @param {{ base64: string, mediaType: 'image/png' | 'image/jpeg', giftName: string }} input
 * @returns {Promise<{ guess: string, roast: string, score: number, source: 'ai' | 'canned' }>}
 */
export async function lookAtDrawing({ base64, mediaType, giftName }) {
  const c = getClient()
  if (c) {
    try {
      const res = await c.messages.parse({
        model: MODEL,
        max_tokens: 2000,
        output_config: { effort: 'low', format: zodOutputFormat(LookSchema) },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
              {
                type: 'text',
                text: `This is someone's drawing of a gift. The gift is secretly: "${giftName}".
First, say honestly what the drawing looks like WITHOUT using the secret (your guess). Then roast the drawing in one line, comparing what it looks like to what it is supposed to be. Never reveal the secret gift name in the guess.`,
              },
            ],
          },
        ],
      })
      if (res.stop_reason !== 'refusal' && res.parsed_output) {
        return { ...res.parsed_output, source: 'ai' }
      }
    } catch (err) {
      console.error('lookAtDrawing failed:', err?.message || err)
    }
  }
  return { ...cannedLook(), source: 'canned' }
}

/**
 * @param {{ guess: string, giftName: string }} input
 * @returns {Promise<{ correct: boolean, line: string, source: 'ai' | 'canned' }>}
 */
export async function judgeGuess({ guess, giftName }) {
  const quick = roughMatch(guess, giftName)
  const c = getClient()
  if (c && guess.trim()) {
    try {
      const res = await c.messages.parse({
        model: MODEL,
        max_tokens: 1500,
        output_config: { effort: 'low', format: zodOutputFormat(JudgeSchema) },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: `The gift is: "${giftName}". The friend solved the puzzle of the giver's bad drawing and guessed: "${guess}".
Is the guess right (same kind of thing counts, e.g. "earbuds" for "Oraimo FreePods")? Then react in one line.`,
          },
        ],
      })
      if (res.stop_reason !== 'refusal' && res.parsed_output) {
        return { ...res.parsed_output, source: 'ai' }
      }
    } catch (err) {
      console.error('judgeGuess failed:', err?.message || err)
    }
  }
  return { correct: quick, line: pick(quick ? CANNED_RIGHT : CANNED_WRONG), source: 'canned' }
}

/** Loose word match used when AI is off. */
export function roughMatch(guess, giftName) {
  const words = (s) =>
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  const g = new Set(words(guess).map(stem))
  return words(giftName).some((w) => g.has(stem(w)))
}

function stem(w) {
  return w.replace(/(es|s)$/, '')
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)]
}

const CANNED_ROASTS = [
  'Picasso is shaking. Not with fear. With laughter.',
  'I have seen clearer pictures drawn by a toddler on a moving danfo.',
  'Bold of you to call this a drawing. Very bold.',
  'This looks like it was drawn during NEPA blackout.',
  'Ten out of ten for confidence. Two for accuracy.',
  'Your gift is safe. Nobody will ever guess what this is.',
]
const CANNED_GUESSES = ['a confused potato', 'modern art', 'a very sad cloud', 'a brick with feelings', 'abstract jollof']
const CANNED_RIGHT = ['You actually got it! Are you two sharing a brain?', 'Correct! The drawing did not deserve you.']
const CANNED_WRONG = ['Not even close, but honestly, look at that drawing.', 'Wrong! But we blame the artist, not you.']

function cannedLook() {
  return { guess: pick(CANNED_GUESSES), roast: pick(CANNED_ROASTS), score: 3 }
}
