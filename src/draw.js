// Drawing pad. The picture sits on festive "wrapping paper", which also gives
// every puzzle piece a different background so the puzzle is solvable.
// Ink lives on its own layer, so the eraser removes ink but keeps the paper.

export const DRAW_W = 480
export const DRAW_H = 600

export const COLORS = ['#17191E', '#D63A26', '#1B8A5A', '#2F6BFF', '#F2B705', '#8B5A2B', '#E85D9E', '#7B4BD6']
export const SIZES = [4, 9, 18]

/** Paints the wrapping-paper background onto a 2D context. */
export function paintPaper(g, w, h, seed = 7) {
  const grad = g.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#FFE6DF')
  grad.addColorStop(0.5, '#FFF7E6')
  grad.addColorStop(1, '#E0F2E8')
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
  g.save()
  g.globalAlpha = 0.16
  g.strokeStyle = '#D63A26'
  g.lineWidth = 10
  for (let i = -h; i < w + h; i += 90) {
    g.beginPath()
    g.moveTo(i, 0)
    g.lineTo(i + h * 0.6, h)
    g.stroke()
  }
  g.globalAlpha = 0.2
  g.fillStyle = '#1B8A5A'
  let s = seed
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 70; i++) {
    g.beginPath()
    g.arc(rand() * w, rand() * h, 3 + rand() * 6, 0, Math.PI * 2)
    g.fill()
  }
  g.restore()
}

/** Draws one stroke onto a context (used by the pad and the demo drawing). */
export function drawStroke(g, s) {
  g.save()
  g.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
  g.strokeStyle = s.color
  g.fillStyle = s.color
  g.lineWidth = s.size
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const pts = s.points
  if (pts.length === 1) {
    g.beginPath()
    g.arc(pts[0][0], pts[0][1], s.size / 2, 0, Math.PI * 2)
    g.fill()
  } else {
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
  const ink = document.createElement('canvas')
  ink.width = DRAW_W
  ink.height = DRAW_H
  const ig = ink.getContext('2d')

  /** @type {{ color: string, size: number, erase?: boolean, points: number[][] }[]} */
  let strokes = []
  let current = null
  let color = COLORS[0]
  let size = SIZES[1]
  let erasing = false

  function redraw() {
    ig.clearRect(0, 0, DRAW_W, DRAW_H)
    for (const s of strokes) drawStroke(ig, s)
    if (current) drawStroke(ig, current)
    paintPaper(g, DRAW_W, DRAW_H)
    g.drawImage(ink, 0, 0)
  }

  function toLocal(e) {
    const r = canvas.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * DRAW_W, ((e.clientY - r.top) / r.height) * DRAW_H]
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (current) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    current = { color, size: erasing ? size * 2.2 : size, erase: erasing, points: [toLocal(e)], id: e.pointerId }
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
    delete current.id
    strokes.push(current)
    current = null
    redraw()
    opts.onChange?.(inkStrokes())
  }
  canvas.addEventListener('pointerup', end)
  canvas.addEventListener('pointercancel', end)

  const inkStrokes = () => strokes.filter((s) => !s.erase).length

  redraw()

  return {
    setColor(c) {
      color = c
      erasing = false
    },
    setSize(s) {
      size = s
    },
    setEraser(on) {
      erasing = on
    },
    undo() {
      strokes.pop()
      redraw()
      opts.onChange?.(inkStrokes())
    },
    clear() {
      strokes = []
      redraw()
      opts.onChange?.(0)
    },
    /** How much ink there is, so we can nudge near-empty drawings. */
    inkPoints: () => strokes.reduce((n, s) => n + (s.erase ? 0 : s.points.length), 0),
    save: () => structuredClone(strokes),
    load(saved) {
      strokes = structuredClone(saved || [])
      redraw()
      opts.onChange?.(inkStrokes())
    },
  }
}
