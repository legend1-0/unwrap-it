import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cutGrid, rng, scatter, tracePiece } from '../src/puzzle/shapes.js'

test('cutGrid makes 20 pieces whose neighbours fit', () => {
  const pieces = cutGrid(5, 4, rng('gift123'))
  assert.equal(pieces.length, 20)
  const at = (r, c) => pieces[r * 4 + c]
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 4; c++) {
      const p = at(r, c)
      if (r === 0) assert.equal(p.edges.top, 0)
      if (r === 4) assert.equal(p.edges.bottom, 0)
      if (c === 0) assert.equal(p.edges.left, 0)
      if (c === 3) assert.equal(p.edges.right, 0)
      if (r < 4) assert.equal(p.edges.bottom, -at(r + 1, c).edges.top)
      if (c < 3) assert.equal(p.edges.right, -at(r, c + 1).edges.left)
      if (r < 4) assert.notEqual(p.edges.bottom, 0)
    }
  }
})

test('same seed, same cut', () => {
  assert.deepEqual(cutGrid(5, 4, rng('abc')), cutGrid(5, 4, rng('abc')))
})

test('scatter keeps pieces on screen and mostly off the board', () => {
  const area = { w: 390, h: 760 }
  const board = { x: 40, y: 80, w: 310, h: 388 }
  const pts = scatter(20, area, board, 77, rng(7))
  assert.equal(pts.length, 20)
  for (const p of pts) {
    assert.ok(p.x >= 0 && p.x + 77 <= area.w + 1)
    assert.ok(p.y >= 0 && p.y + 77 <= area.h + 1)
  }
})

test('tracePiece closes the path', () => {
  const calls = []
  const rec = new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]) })
  tracePiece(rec, { top: 0, right: 1, bottom: -1, left: 0 }, 100, 100)
  assert.equal(calls[0][0], 'moveTo')
  assert.equal(calls.at(-1)[0], 'closePath')
  assert.ok(calls.some((c) => c[0] === 'bezierCurveTo'))
})
