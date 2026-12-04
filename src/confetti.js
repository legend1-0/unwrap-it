// A short burst of confetti for the reveal. Skipped when the user prefers less motion.
export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const c = document.createElement('canvas')
  c.className = 'confetti'
  document.body.appendChild(c)
  const g = c.getContext('2d')
  const dpr = Math.min(2, devicePixelRatio || 1)
  const W = innerWidth
  const H = innerHeight
  c.width = W * dpr
  c.height = H * dpr
  g.scale(dpr, dpr)
  const colors = ['#D63A26', '#1FA971', '#F2B705', '#2F6BFF', '#E85D9E']
  const bits = Array.from({ length: 140 }, () => ({
    x: W / 2 + (Math.random() - 0.5) * 80,
    y: H * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 14 - 4,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    color: colors[Math.floor(Math.random() * colors.length)],
  }))
  const start = performance.now()
  function frame(t) {
    const age = t - start
    g.clearRect(0, 0, W, H)
    for (const b of bits) {
      b.vy += 0.35
      b.vx *= 0.99
      b.x += b.vx
      b.y += b.vy
      b.r += b.vr
      g.save()
      g.translate(b.x, b.y)
      g.rotate(b.r)
      g.globalAlpha = Math.max(0, 1 - age / 2600)
      g.fillStyle = b.color
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r * 2)))
      g.restore()
    }
    if (age < 2600) requestAnimationFrame(frame)
    else c.remove()
  }
  requestAnimationFrame(frame)
}
