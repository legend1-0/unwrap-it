// Tiny sound effects made in code (no files to download). Muting is remembered.

let ctx = null
let muted = localStorage.getItem('unwrap:muted') === '1'

/** Call from a tap/click so browsers allow audio. */
export function unlockAudio() {
  if (ctx) return
  const AC = window.AudioContext || window.webkitAudioContext
  if (AC) ctx = new AC()
}

export const isMuted = () => muted
export function setMuted(v) {
  muted = v
  try {
    localStorage.setItem('unwrap:muted', v ? '1' : '0')
  } catch {
    /* private mode */
  }
}

function tone(freq, { at = 0, dur = 0.12, type = 'sine', gain = 0.12, slideTo } = {}) {
  if (muted || !ctx) return
  const t = ctx.currentTime + at
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(ctx.destination)
  o.start(t)
  o.stop(t + dur + 0.02)
}

export const sfx = {
  snap() {
    tone(880, { dur: 0.08, type: 'triangle', gain: 0.1 })
    tone(1320, { at: 0.03, dur: 0.07, type: 'sine', gain: 0.06 })
  },
  tick() {
    tone(1200, { dur: 0.04, type: 'square', gain: 0.03 })
  },
  go() {
    tone(660, { dur: 0.18, type: 'triangle', gain: 0.1 })
  },
  count() {
    tone(440, { dur: 0.12, type: 'triangle', gain: 0.08 })
  },
  win() {
    // A little bell arpeggio.
    ;[784, 988, 1175, 1568].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.35, type: 'sine', gain: 0.09 }))
  },
  fail() {
    tone(392, { dur: 0.25, type: 'triangle', gain: 0.09, slideTo: 196 })
    tone(330, { at: 0.2, dur: 0.35, type: 'triangle', gain: 0.08, slideTo: 150 })
  },
}
