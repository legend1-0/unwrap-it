// A demo gift that runs fully in the browser, so anyone (judges included)
// can try the puzzle without wrapping a gift first.

import { paintPaper, drawStroke, DRAW_W, DRAW_H } from './draw.js'

export const DEMO_SECONDS = 120

/** Draws a deliberately bad pair of socks. */
function demoDrawing() {
  const c = document.createElement('canvas')
  c.width = DRAW_W
  c.height = DRAW_H
  const g = c.getContext('2d')
  paintPaper(g, DRAW_W, DRAW_H, 11)
  const sock = (dx, color) => [
    { color, size: 14, points: [[110 + dx, 120], [112 + dx, 330], [95 + dx, 420], [120 + dx, 470], [200 + dx, 465], [215 + dx, 420], [175 + dx, 380], [178 + dx, 120], [110 + dx, 120]] },
    { color: '#FFFFFF', size: 18, points: [[112 + dx, 150], [176 + dx, 150]] },
  ]
  const strokes = [
    ...sock(0, '#D63A26'),
    ...sock(170, '#1B8A5A'),
    { color: '#17191E', size: 6, points: [[160, 520], [190, 545], [230, 520]] },
    { color: '#F2B705', size: 9, points: [[60, 80], [70, 60], [80, 80], [60, 66], [82, 66], [60, 80]] },
  ]
  for (const s of strokes) drawStroke(g, s)
  return c.toDataURL('image/jpeg', 0.9)
}

const GIFT = {
  from: 'Santa',
  to: 'you',
  message: 'Your feet deserve this. 🎄',
  giftName: 'Fluffy Christmas socks',
  shopUrl: 'https://www.jumia.com.ng/catalog/?q=fluffy%20christmas%20socks',
  storeLabel: 'Jumia',
  look: { guess: 'two angry boots', roast: 'Santa clearly drew this with oven mitts on.', score: 4 },
}

/** Same shape as the real gift source in unwrap.js. */
export function demoSource() {
  let startedAt = 0
  let attempt = 0
  const image = demoDrawing()
  return {
    demo: true,
    image,
    async load() {
      return { id: 'demo', from: GIFT.from, to: GIFT.to, seconds: DEMO_SECONDS, unwrapped: false, reveal: null }
    },
    async start() {
      startedAt = Date.now()
      attempt += 1
      return { attemptId: `demo-${attempt}`, seconds: DEMO_SECONDS, attempt }
    },
    async fail() {},
    async unwrap(_attemptId, guess) {
      const correct = /sock|stocking/i.test(guess)
      return {
        ...GIFT,
        result: {
          timeMs: Math.min(Date.now() - startedAt, DEMO_SECONDS * 1000),
          attempt,
          guess,
          verdict: {
            correct,
            line: correct ? 'Correct! You can read Santa like a book.' : guess ? 'Not quite. To be fair, Santa cannot draw.' : '',
          },
        },
      }
    },
  }
}
