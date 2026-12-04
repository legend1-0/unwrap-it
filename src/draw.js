// Drawing pad. The picture sits on festive "wrapping paper", which also gives
// every puzzle piece a different background so the puzzle is solvable.

export const DRAW_W = 480
export const DRAW_H = 600

export const COLORS = ['#14161A', '#D63A26', '#1FA971', '#2F6BFF', '#F2B705', '#8B5A2B', '#E85D9E', '#7B4BD6', '#FFFFFF']
export const SIZES = [4, 9, 18]

/** Paints the wrapping-paper background onto a 2D context. */
export function paintPaper(g, w, h, seed = 0) {
  const grad = g.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#FFE3DC')
  grad.addColorStop(0.5, '#FFF6E0')
  grad.addColorStop(1, '#DDF3E8')
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
  // Diagonal ribbons and dots: each area looks a bit different.
  g.save()
  g.globalAlpha = 0.18
  g.strokeStyle = '#D63A26'
  g.lineWidth = 10
  for (let i = -h; i < w + h; i += 90) {
    g.beginPath()
    g.moveTo(i, 0)
    g.lineTo(i + h * 0.6, h)
    g.stroke()
  }
  g.globalAlpha = 0.22
  g.fillStyle = '#1FA971'
  let s = seed || 7
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 70; i++) {
    g.beginPath()
    g.arc(rand() * w, rand() * h, 3 + rand() * 6, 0, Math.PI * 2)
    g.fill()
  }
  g.restore()
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ onChange?: (strokes: number) => void }} [opts]
 */
export function createPad(canvas, opts = {}) {
  canvas.width = DRAW_W
  canvas.height = DRAW_H
  const g = canvas.getContext('2d')
  g.lineCap = 'round'
  g.lineJoin = 'round'

  /** @type {{ color: string, size: number, points: number[][] }[]} */
  let strokes = []
  let current = null
  let color = COLORS[0]
  let size = SIZES[1]

  function redraw() {
    paintPaper(g, DRAW_W, DRAW_H)
    for (const s of strokes) drawStroke(s)
    if (current) drawStroke(current)
  }

  function drawStroke(s) {
    g.strokeStyle = s.color
    g.fillStyle = s.color
    g.lineWidth = s.size
    const pts = s.points
    if (pts.length === 1) {
      g.beginPath()
      g.arc(pts[0][0], pts[0][1], s.size / 2, 0, Math.PI * 2)
      g.fill()
      return
    }
    g.beginPath()
    g.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2
      const my = (pts[i][1] + pts[i + 1][1]) / 2
      g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my)
    }
    const last = pts[pts.length - 1]
    g.lineTo(last[0], last[1])
    g.stroke()
  }

  function toLocal(e) {
    const r = canvas.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * DRAW_W, ((e.clientY - r.top) / r.height) * DRAW_H]
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (current) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    current = { color, size, points: [toLocal(e)], id: e.pointerId }
    redraw()
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!current || e.pointerId !== current.id) return
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]
    for (const ev of events) current.points.push(toLocal(ev))
    redraw()
  })
  const end = (e) => {
    if (!current || e.pointerId !== current.id) return
    strokes.push(current)
    current = null
    redraw()
    opts.onChange?.(strokes.length)
  }
  canvas.addEventListener('pointerup', end)
  canvas.addEventListener('pointercancel', end)

  redraw()

  return {
    setColor(c) {
      color = c
    },
    setSize(s) {
      size = s
    },
    undo() {
      strokes.pop()
      redraw()
      opts.onChange?.(strokes.length)
    },
    clear() {
      strokes = []
      redraw()
      opts.onChange?.(0)
    },
    strokes: () => strokes.length,
    /** How much ink there is, so we can nudge empty drawings. */
    inkPoints: () => strokes.reduce((n, s) => n + s.points.length, 0),
    toDataURL: () => canvas.toDataURL('image/png'),
    /** Saved strokes, to restore the pad after going back a step. */
    save: () => structuredClone(strokes),
    load(saved) {
      strokes = structuredClone(saved || [])
      redraw()
      opts.onChange?.(strokes.length)
    },
  }
}
