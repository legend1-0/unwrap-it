// Pure puzzle maths: no DOM here, so it is easy to test.

/** Small seeded random generator (mulberry32). */
export function rng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed))
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * @typedef {{ top: number, right: number, bottom: number, left: number }} Edges
 *   0 = flat border, 1 = tab sticks out, -1 = hole goes in
 * @typedef {{ index: number, row: number, col: number, edges: Edges }} PieceSpec
 */

/**
 * Cuts a rows x cols grid into jigsaw pieces whose tabs fit together.
 * @returns {PieceSpec[]}
 */
export function cutGrid(rows, cols, random) {
  // down[r][c]: edge under row r. +1 = the upper piece's tab points down.
  const down = Array.from({ length: rows - 1 }, () => Array.from({ length: cols }, () => (random() < 0.5 ? 1 : -1)))
  // across[r][c]: edge right of column c. +1 = the left piece's tab points right.
  const across = Array.from({ length: rows }, () => Array.from({ length: cols - 1 }, () => (random() < 0.5 ? 1 : -1)))
  const pieces = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      pieces.push({
        index: row * cols + col,
        row,
        col,
        edges: {
          top: row === 0 ? 0 : -down[row - 1][col],
          right: col === cols - 1 ? 0 : across[row][col],
          bottom: row === rows - 1 ? 0 : down[row][col],
          left: col === 0 ? 0 : -across[row][col - 1],
        },
      })
    }
  }
  return pieces
}

/** How far a tab sticks out, as a share of the shorter cell side. */
export const TAB = 0.3

// One side's tab, in (along, out) units: along 0..1, out as a share of the tab size.
const TAB_CURVE = [
  ['L', 0.36, 0],
  ['C', 0.4, 0, 0.41, 0.07, 0.38, 0.13],
  ['C', 0.33, 0.24, 0.39, 0.32, 0.5, 0.32],
  ['C', 0.61, 0.32, 0.67, 0.24, 0.62, 0.13],
  ['C', 0.59, 0.07, 0.6, 0, 0.64, 0],
  ['L', 1, 0],
]

/**
 * Traces a piece outline with its top-left cell corner at (ox, oy).
 * Works with a CanvasRenderingContext2D or a Path2D.
 * @param {{ moveTo: Function, lineTo: Function, bezierCurveTo: Function, closePath: Function }} p
 */
export function tracePiece(p, edges, w, h, ox = 0, oy = 0) {
  const size = Math.min(w, h)
  const sides = [
    { from: [0, 0], to: [w, 0], normal: [0, -1], e: edges.top },
    { from: [w, 0], to: [w, h], normal: [1, 0], e: edges.right },
    { from: [w, h], to: [0, h], normal: [0, 1], e: edges.bottom },
    { from: [0, h], to: [0, 0], normal: [-1, 0], e: edges.left },
  ]
  p.moveTo(ox, oy)
  for (const s of sides) {
    const dx = s.to[0] - s.from[0]
    const dy = s.to[1] - s.from[1]
    const pt = (along, out) => [
      ox + s.from[0] + dx * along + s.normal[0] * out * size * s.e,
      oy + s.from[1] + dy * along + s.normal[1] * out * size * s.e,
    ]
    if (s.e === 0) {
      p.lineTo(ox + s.to[0], oy + s.to[1])
      continue
    }
    for (const seg of TAB_CURVE) {
      if (seg[0] === 'L') p.lineTo(...pt(seg[1], seg[2]))
      else p.bezierCurveTo(...pt(seg[1], seg[2]), ...pt(seg[3], seg[4]), ...pt(seg[5], seg[6]))
    }
  }
  p.closePath()
}

/**
 * Random spots for loose pieces, kept out of the board where possible.
 * @param {number} n
 * @param {{ w: number, h: number }} area  the whole play area
 * @param {{ x: number, y: number, w: number, h: number }} board
 * @param {number} cell  piece size, so pieces stay fully on screen
 * @returns {{ x: number, y: number }[]}  top-left cell corners
 */
export function scatter(n, area, board, cell, random) {
  const out = []
  const margin = cell * 0.35
  const minX = margin
  const maxX = Math.max(minX, area.w - cell - margin)
  const minY = margin
  const maxY = Math.max(minY, area.h - cell - margin)
  for (let i = 0; i < n; i++) {
    let best = null
    let bestScore = -Infinity
    for (let tries = 0; tries < 40; tries++) {
      const x = minX + random() * (maxX - minX)
      const y = minY + random() * (maxY - minY)
      const overBoard =
        x + cell > board.x + cell * 0.25 &&
        x < board.x + board.w - cell * 0.25 &&
        y + cell > board.y + cell * 0.25 &&
        y < board.y + board.h - cell * 0.25
      let nearest = Infinity
      for (const q of out) nearest = Math.min(nearest, Math.hypot(q.x - x, q.y - y))
      const score = (overBoard ? -1e6 : 0) + Math.min(nearest, cell * 1.2)
      if (score > bestScore) {
        bestScore = score
        best = { x, y }
      }
    }
    out.push(best)
  }
  return out
}
