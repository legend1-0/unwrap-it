// The playable puzzle: a canvas with 20 pieces cut from the drawing.
// Drag a piece near its spot on the board and it snaps in.

import { cutGrid, rng, scatter, tracePiece, TAB } from './shapes.js'

export const ROWS = 5
export const COLS = 4

/**
 * @param {HTMLElement} host  element the canvas fills
 * @param {HTMLImageElement} image  the drawing (4:5)
 * @param {{ seed: string, onPlace?: (placed: number) => void, onSolved?: () => void }} opts
 */
export function createPuzzle(host, image, opts) {
  const canvas = document.createElement('canvas')
  canvas.className = 'puzzle-canvas'
  host.appendChild(canvas)
  const ctx = canvas.getContext('2d')

  const specs = cutGrid(ROWS, COLS, rng(opts.seed))
  let shuffleSeed = 1
  /** @type {{ spec: any, x: number, y: number, placed: boolean, sprite: HTMLCanvasElement | null, path: Path2D | null, flash: number }[]} */
  let pieces = specs.map((spec) => ({ spec, x: 0, y: 0, placed: false, sprite: null, path: null, flash: 0 }))
  let order = pieces.map((_, i) => i) // draw order, last = top
  let layout = null
  let drag = null
  let locked = false
  let dirty = true
  let raf = 0
  let destroyed = false

  function computeLayout() {
    const rect = host.getBoundingClientRect()
    const w = Math.max(200, rect.width)
    const h = Math.max(300, rect.height)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    // Board takes the top part on phones, the left-middle on wide screens.
    const wide = w > h * 1.1
    const boardH = wide ? h * 0.82 : Math.min(h * 0.52, ((w * 0.78) / COLS) * ROWS)
    const boardW = (boardH / ROWS) * COLS
    const cellW = boardW / COLS
    const cellH = boardH / ROWS
    const board = wide
      ? { x: Math.max(16, w * 0.5 - boardW - 24), y: (h - boardH) / 2, w: boardW, h: boardH }
      : { x: (w - boardW) / 2, y: 14, w: boardW, h: boardH }
    const prev = layout
    layout = { w, h, dpr, board, cellW, cellH, pad: Math.ceil(Math.min(cellW, cellH) * (TAB + 0.04)) + 2 }
    buildSprites()

    if (!prev) {
      shuffle()
    } else {
      // Keep loose pieces where they were, scaled to the new size.
      for (const p of pieces) {
        if (p.placed) {
          p.x = home(p).x
          p.y = home(p).y
        } else {
          p.x = clamp((p.x / prev.w) * w, 0, w - cellW)
          p.y = clamp((p.y / prev.h) * h, 0, h - cellH)
        }
      }
    }
    dirty = true
  }

  function home(p) {
    return { x: layout.board.x + p.spec.col * layout.cellW, y: layout.board.y + p.spec.row * layout.cellH }
  }

  function buildSprites() {
    const { cellW, cellH, pad, dpr } = layout
    const sw = Math.ceil((cellW + pad * 2) * dpr)
    const sh = Math.ceil((cellH + pad * 2) * dpr)
    for (const p of pieces) {
      const path = new Path2D()
      tracePiece(path, p.spec.edges, cellW, cellH, pad, pad)
      p.path = path
      const c = document.createElement('canvas')
      c.width = sw
      c.height = sh
      const g = c.getContext('2d')
      g.scale(dpr, dpr)
      g.save()
      g.clip(path)
      g.fillStyle = '#fff'
      g.fillRect(0, 0, sw, sh)
      // Draw the matching slice of the picture.
      const sx = image.naturalWidth / COLS
      const sy = image.naturalHeight / ROWS
      const scaleX = cellW / sx
      const scaleY = cellH / sy
      g.drawImage(
        image,
        p.spec.col * sx - pad / scaleX,
        p.spec.row * sy - pad / scaleY,
        sx + (pad * 2) / scaleX,
        sy + (pad * 2) / scaleY,
        0,
        0,
        cellW + pad * 2,
        cellH + pad * 2,
      )
      g.restore()
      g.lineWidth = 1.5
      g.strokeStyle = 'rgba(255,255,255,0.9)'
      g.stroke(path)
      g.lineWidth = 0.75
      g.strokeStyle = 'rgba(20,22,26,0.35)'
      g.stroke(path)
      p.sprite = c
    }
  }

  function shuffle() {
    const pts = scatter(
      pieces.length,
      { w: layout.w, h: layout.h },
      layout.board,
      Math.max(layout.cellW, layout.cellH),
      rng(`${opts.seed}:${shuffleSeed++}:${Date.now()}`),
    )
    const shuffled = [...pieces].sort(() => Math.random() - 0.5)
    shuffled.forEach((p, i) => {
      p.x = pts[i].x
      p.y = pts[i].y
      p.placed = false
    })
    order = shuffled.map((p) => pieces.indexOf(p))
    dirty = true
  }

  function draw() {
    const { w, h, board, cellW, cellH, pad } = layout
    ctx.clearRect(0, 0, w, h)

    // Board: a faint ghost of the picture and the empty slots.
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    roundRect(ctx, board.x - 6, board.y - 6, board.w + 12, board.h + 12, 14)
    ctx.fill()
    ctx.globalAlpha = 0.16
    ctx.drawImage(image, board.x, board.y, board.w, board.h)
    ctx.globalAlpha = 1
    ctx.strokeStyle = 'rgba(20,22,26,0.10)'
    ctx.lineWidth = 1
    for (const p of pieces) {
      if (p.placed) continue
      const hp = home(p)
      ctx.save()
      ctx.translate(hp.x - pad, hp.y - pad)
      ctx.stroke(p.path)
      ctx.restore()
    }
    ctx.restore()

    const now = performance.now()
    let animating = false
    // Placed pieces first, then loose ones in stacking order.
    const drawList = [...order.filter((i) => pieces[i].placed), ...order.filter((i) => !pieces[i].placed)]
    for (const i of drawList) {
      const p = pieces[i]
      const lifted = drag && drag.piece === p
      ctx.save()
      if (lifted) {
        ctx.shadowColor = 'rgba(20,22,26,0.35)'
        ctx.shadowBlur = 18
        ctx.shadowOffsetY = 8
      } else if (!p.placed) {
        ctx.shadowColor = 'rgba(20,22,26,0.18)'
        ctx.shadowBlur = 4
        ctx.shadowOffsetY = 2
      }
      const s = lifted ? 1.06 : 1
      const cx = p.x + cellW / 2
      const cy = p.y + cellH / 2
      ctx.translate(cx, cy)
      ctx.scale(s, s)
      ctx.drawImage(p.sprite, -cellW / 2 - pad, -cellH / 2 - pad, cellW + pad * 2, cellH + pad * 2)
      ctx.restore()

      if (p.flash) {
        const t = (now - p.flash) / 450
        if (t < 1) {
          ctx.save()
          ctx.translate(p.x - pad, p.y - pad)
          ctx.globalAlpha = 1 - t
          ctx.lineWidth = 3 + 4 * (1 - t)
          ctx.strokeStyle = '#1FA971'
          ctx.stroke(p.path)
          ctx.restore()
          animating = true
        } else p.flash = 0
      }
    }
    return animating
  }

  function loop() {
    if (destroyed) return
    if (dirty) {
      dirty = draw()
    }
    raf = requestAnimationFrame(loop)
  }

  // ---------- input ----------

  function pointAt(e) {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function hit(pt) {
    const { pad, cellW, cellH } = layout
    // Top-most loose piece first; be forgiving with a fat-finger margin.
    const loose = order.filter((i) => !pieces[i].placed).reverse()
    for (const i of loose) {
      const p = pieces[i]
      const lx = pt.x - p.x + pad
      const ly = pt.y - p.y + pad
      if (ctx.isPointInPath(p.path, lx * layout.dpr, ly * layout.dpr)) return p
    }
    let best = null
    let bestD = Math.min(cellW, cellH) * 0.75
    for (const i of loose) {
      const p = pieces[i]
      const d = Math.hypot(pt.x - (p.x + cellW / 2), pt.y - (p.y + cellH / 2))
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    return best
  }

  function onDown(e) {
    if (locked || drag) return
    const pt = pointAt(e)
    const p = hit(pt)
    if (!p) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    drag = { piece: p, id: e.pointerId, dx: pt.x - p.x, dy: pt.y - p.y }
    const idx = pieces.indexOf(p)
    order = [...order.filter((i) => i !== idx), idx]
    dirty = true
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return
    const pt = pointAt(e)
    drag.piece.x = clamp(pt.x - drag.dx, -layout.cellW * 0.5, layout.w - layout.cellW * 0.5)
    drag.piece.y = clamp(pt.y - drag.dy, -layout.cellH * 0.5, layout.h - layout.cellH * 0.5)
    dirty = true
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return
    const p = drag.piece
    drag = null
    const hp = home(p)
    const snap = Math.min(layout.cellW, layout.cellH) * 0.32
    if (Math.hypot(p.x - hp.x, p.y - hp.y) < snap) {
      p.x = hp.x
      p.y = hp.y
      p.placed = true
      p.flash = performance.now()
      navigator.vibrate?.(12)
      const placed = pieces.filter((q) => q.placed).length
      opts.onPlace?.(placed)
      if (placed === pieces.length) {
        locked = true
        opts.onSolved?.()
      }
    }
    dirty = true
  }

  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  const ro = new ResizeObserver(() => computeLayout())
  ro.observe(host)

  computeLayout()
  loop()

  return {
    /** Scatter everything again for a new attempt. */
    reset() {
      locked = false
      drag = null
      for (const p of pieces) p.flash = 0
      shuffle()
    },
    lock() {
      locked = true
      drag = null
      dirty = true
    },
    unlock() {
      locked = false
    },
    placed: () => pieces.filter((p) => p.placed).length,
    /** Test helper: solve every piece but `leave`. */
    _solveAllBut(leave = 0) {
      const loose = pieces.filter((p) => !p.placed)
      for (const p of loose.slice(0, Math.max(0, loose.length - leave))) {
        const hp = home(p)
        p.x = hp.x
        p.y = hp.y
        p.placed = true
      }
      const placed = pieces.filter((q) => q.placed).length
      opts.onPlace?.(placed)
      if (placed === pieces.length) {
        locked = true
        opts.onSolved?.()
      }
      dirty = true
    },
    /** Screen position of a piece and its home, for tests. */
    _where(i) {
      const p = pieces[i]
      const hp = home(p)
      const r = canvas.getBoundingClientRect()
      const centre = { x: p.x + layout.cellW / 2, y: p.y + layout.cellH / 2 }
      return {
        onTop: hit(centre) === p,
        from: { x: r.left + centre.x, y: r.top + centre.y },
        to: { x: r.left + hp.x + layout.cellW / 2, y: r.top + hp.y + layout.cellH / 2 },
        placed: p.placed,
      }
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.remove()
    },
  }
}

function clamp(v, a, b) {
  return Math.min(b, Math.max(a, v))
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
