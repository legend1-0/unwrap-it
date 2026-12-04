import { esc, $, api, fmtTime, pick, toast, liveSocket } from '../lib.js'
import { createPuzzle } from '../puzzle/game.js'
import { confetti } from '../confetti.js'
import { brandBar, logo } from '../ui.js'
import { demoSource } from '../demo.js'
import { sfx, unlockAudio, isMuted, setMuted } from '../sound.js'

const FAIL_LINES = [
  'Your gift is now in the bin 😭 Just kidding. Try again.',
  'So close! The gift is still wrapped.',
  'Time up! The pieces are laughing at you.',
  'Na wa o. Two minutes finished just like that.',
]

/** Talks to the real API for one gift. Same shape as demoSource(). */
function apiSource(id) {
  const base = `/api/gifts/${encodeURIComponent(id)}`
  return {
    demo: false,
    image: `${base}/drawing`,
    liveUrl: `${base}/live?role=play`,
    load: () => api(base),
    start: () => api(`${base}/start`, { method: 'POST' }),
    fail: (attemptId, placed) => api(`${base}/fail`, { method: 'POST', body: { attemptId, placed } }),
    unwrap: (attemptId, guess) => api(`${base}/unwrap`, { method: 'POST', body: { attemptId, guess } }),
  }
}

/** The recipient's flow: intro → countdown → 2-minute puzzle → guess → reveal. */
export function renderUnwrap(root, id, { demo = false } = {}) {
  const src = demo ? demoSource() : apiSource(id)
  let gift = null
  let puzzle = null
  let image = null
  let timer = 0
  let attempt = null
  let deadline = 0
  let live = null
  let lastSent = 0
  let lastTick = 0
  let watching = 0

  root.innerHTML = `<section class="screen center-screen"><div class="spinner" aria-label="Loading"></div></section>`
  load()

  async function load() {
    try {
      gift = await src.load()
    } catch (err) {
      root.innerHTML = `
        <section class="screen">
          ${brandBar()}
          <div class="card center">
            <h1>Gift not found 🤔</h1>
            <p class="sub">${esc(err.status === 404 ? 'Check the link, or ask them to send it again.' : err.message)}</p>
            <a class="btn primary big" href="/" data-nav>Wrap your own gift</a>
          </div>
        </section>`
      return
    }
    if (gift.reveal) return showReveal(gift.reveal, { replay: true })
    image = new Image()
    image.src = src.image
    if (src.liveUrl) live = liveSocket(src.liveUrl, onLive)
    showIntro()
  }

  function onLive(msg) {
    if (msg.type === 'react') popReaction(msg.emoji)
    if (msg.type === 'presence') {
      watching = msg.watching
      const el = $('#watching', root)
      if (el) el.innerHTML = watchingText()
    }
  }

  const watchingText = () => (watching ? `<span class="live-dot"></span>${esc(gift.from)} watching` : '')

  function showIntro() {
    root.innerHTML = `
      <section class="screen intro">
        ${brandBar()}
        <div class="card center">
          <div class="intro-art">${logo(120, 'wobble')}</div>
          <p class="eyebrow">${demo ? 'Demo gift' : `For ${esc(gift.to)}`}</p>
          <h1>${esc(gift.from)} got you a gift!</h1>
          <p class="sub">To unwrap it, solve the <b>20-piece puzzle</b> of their drawing in <b>2 minutes</b>.</p>
          <ul class="rules">
            <li><span>👆</span>Drag pieces onto the board. They snap when close.</li>
            <li><span>⏱️</span>Out of time? You can try again.</li>
            <li><span>🔊</span>Sound on for the full effect.</li>
          </ul>
          <button class="btn primary big" id="go">I'm ready</button>
          <p class="watching" id="watching">${watchingText()}</p>
        </div>
      </section>`
    $('#go', root).addEventListener('click', () => {
      unlockAudio()
      startAttempt()
    })
    live?.send({ type: 'opened' })
  }

  async function startAttempt() {
    const btn = $('#go', root)
    if (btn) {
      btn.disabled = true
      btn.textContent = 'Shuffling the pieces…'
    }
    try {
      await imageReady()
      attempt = await src.start()
    } catch (err) {
      toast(err.message)
      if (btn) {
        btn.disabled = false
        btn.textContent = "I'm ready"
      }
      return
    }
    showPuzzle()
    await countdown()
    beginClock()
  }

  function imageReady() {
    if (image.complete && image.naturalWidth) return Promise.resolve()
    return new Promise((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Could not load the puzzle. Check your connection.'))
    })
  }

  function showPuzzle() {
    root.innerHTML = `
      <section class="screen play">
        <header class="hud">
          <div class="clock" id="clock" role="timer" aria-label="Time left">2:00</div>
          <div class="hud-mid">
            <div class="count"><span class="nowrap"><b id="placed">0</b>/20 pieces</span><span class="watching inline" id="watching">${watchingText()}</span></div>
            <div class="bar"><span id="bar"></span></div>
          </div>
          <button class="icon-btn sound ${isMuted() ? 'off' : ''}" id="mute" aria-label="${isMuted() ? 'Turn sound on' : 'Turn sound off'}">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path class="wave" d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"/><path class="cross" d="M16 9l6 6M22 9l-6 6"/></svg>
          </button>
        </header>
        <div class="stage" id="stage"></div>
        <div class="reactions" id="reactions" aria-hidden="true"></div>
      </section>`
    document.body.classList.add('no-scroll')
    $('#mute', root).addEventListener('click', (e) => {
      setMuted(!isMuted())
      e.currentTarget.classList.toggle('off', isMuted())
      e.currentTarget.setAttribute('aria-label', isMuted() ? 'Turn sound on' : 'Turn sound off')
    })
    puzzle?.destroy()
    puzzle = createPuzzle($('#stage', root), image, {
      seed: id,
      onPlace: (n) => {
        $('#placed', root).textContent = String(n)
        $('#bar', root).style.width = `${(n / 20) * 100}%`
        if (n < 20) sfx.snap()
        sendProgress(n, true)
      },
      onSolved: solved,
    })
    puzzle.lock()
    window.__unwrap = puzzle // handy for automated tests
  }

  /** 3, 2, 1, go! The pieces are visible so they can plan. */
  async function countdown() {
    const el = document.createElement('div')
    el.className = 'countdown'
    $('#stage', root).appendChild(el)
    for (const n of ['3', '2', '1']) {
      el.innerHTML = `<span>${n}</span>`
      sfx.count()
      await wait(650)
    }
    el.innerHTML = '<span class="go">Go!</span>'
    sfx.go()
    await wait(350)
    el.remove()
  }

  function beginClock() {
    puzzle.unlock()
    deadline = performance.now() + attempt.seconds * 1000
    tick()
  }

  function tick() {
    const left = deadline - performance.now()
    const clock = $('#clock', root)
    if (!clock) return
    clock.textContent = fmtTime(left)
    clock.classList.toggle('hurry', left < 15_000)
    if (left < 10_000 && left > 0 && Math.ceil(left / 1000) !== lastTick) {
      lastTick = Math.ceil(left / 1000)
      sfx.tick()
    }
    sendProgress(puzzle.placed(), false)
    if (left <= 0) return timeUp()
    timer = setTimeout(tick, 200)
  }

  function sendProgress(placed, force) {
    if (!live) return
    const t = performance.now()
    if (!force && t - lastSent < 1000) return
    lastSent = t
    live.send({ type: 'progress', placed, left: Math.max(0, Math.round((deadline - t) / 1000)) })
  }

  function timeUp() {
    clearTimeout(timer)
    puzzle.lock()
    sfx.fail()
    navigator.vibrate?.([40, 60, 40])
    src.fail(attempt.attemptId, puzzle.placed()).catch(() => {})
    overlay(`
      <div class="sheet">
        <div class="big-emoji" aria-hidden="true">⏰</div>
        <h2>Time's up!</h2>
        <p class="sub">${esc(pick(FAIL_LINES))}</p>
        <p class="muted">You placed ${puzzle.placed()} of 20.</p>
        <button class="btn primary big" id="again">Try again</button>
      </div>`)
    $('#again', root).addEventListener('click', async () => {
      const btn = $('#again', root)
      btn.disabled = true
      try {
        attempt = await src.start()
      } catch (err) {
        toast(err.message)
        btn.disabled = false
        return
      }
      closeOverlay()
      $('#placed', root).textContent = '0'
      $('#bar', root).style.width = '0%'
      puzzle.reset()
      puzzle.lock()
      await countdown()
      beginClock()
    })
  }

  function solved() {
    clearTimeout(timer)
    const timeMs = attempt.seconds * 1000 - (deadline - performance.now())
    sfx.win()
    navigator.vibrate?.([20, 40, 20, 40, 60])
    $('#clock', root)?.classList.remove('hurry')
    setTimeout(() => {
      overlay(`
        <form class="sheet" id="guessForm">
          <div class="big-emoji" aria-hidden="true">🧩</div>
          <h2>Solved in ${fmtTime(timeMs)}!</h2>
          <p class="sub">One last thing. Looking at that drawing, what do you think ${esc(gift.from)} got you?</p>
          <input name="guess" maxlength="60" autocomplete="off" placeholder="I think it's…" aria-label="Your guess" required/>
          <button class="btn primary big">Unwrap it!</button>
          <button class="btn link" type="button" id="skip">No idea, just show me</button>
        </form>`)
      const form = $('#guessForm', root)
      form.guess.focus()
      form.addEventListener('submit', (e) => {
        e.preventDefault()
        unwrap(String(new FormData(form).get('guess') || ''))
      })
      $('#skip', root).addEventListener('click', () => unwrap(''))
    }, 600)
  }

  async function unwrap(guess) {
    const btn = $('#guessForm button', root)
    if (btn) {
      btn.disabled = true
      btn.textContent = 'Unwrapping…'
    }
    try {
      showReveal(await src.unwrap(attempt.attemptId, guess))
    } catch (err) {
      if (err.data?.timeUp) {
        closeOverlay()
        timeUp()
        return
      }
      toast(err.message)
      if (btn) {
        btn.disabled = false
        btn.textContent = 'Unwrap it!'
      }
    }
  }

  function showReveal(r, { replay = false } = {}) {
    document.body.classList.remove('no-scroll')
    puzzle?.destroy()
    puzzle = null
    const res = r.result || {}
    const shareText = res.timeMs
      ? `I unwrapped ${r.from}'s gift puzzle in ${fmtTime(res.timeMs)} 🎁 Think you can beat that? ${location.origin}`
      : `Someone sent me a gift puzzle 🎁 Make one for your friends: ${location.origin}`
    root.innerHTML = `
      <section class="screen reveal">
        ${brandBar()}
        <div class="card center">
          <div class="reveal-art ${replay ? 'opened' : ''}">${logo(120, 'opening')}</div>
          <p class="eyebrow">${esc(r.from)} got you…</p>
          <h1 class="gift-name">${esc(r.giftName)}</h1>
          ${r.message ? `<p class="message">“${esc(r.message)}”<span>${esc(r.from)}</span></p>` : ''}
          <a class="btn primary big shop" href="${esc(r.shopUrl)}" target="_blank" rel="noopener nofollow">Shop it on ${esc(r.storeLabel)}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>
          </a>

          <div class="compare">
            <figure>
              <img src="${esc(src.image)}" alt="${esc(r.from)}'s drawing"/>
              <figcaption>${esc(r.from)}'s masterpiece</figcaption>
            </figure>
            <dl class="facts">
              ${r.look ? `<div><dt>The AI thought it was</dt><dd>${esc(r.look.guess)}</dd></div>` : ''}
              ${res.guess ? `<div><dt>You guessed</dt><dd>${esc(res.guess)} ${res.verdict?.correct ? '✅' : '❌'}</dd></div>` : ''}
              ${res.timeMs ? `<div><dt>Unwrapped in</dt><dd>${fmtTime(res.timeMs)}${res.attempt > 1 ? ` · try ${res.attempt}` : ''}</dd></div>` : ''}
            </dl>
          </div>
          ${res.verdict?.line ? `<p class="roast">${esc(res.verdict.line)}</p>` : ''}

          <div class="reveal-actions">
            <a class="btn whatsapp" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText)}">Share your time</a>
            <a class="btn ghost" href="/?wrap&to=${encodeURIComponent(demo ? '' : r.from)}&from=${encodeURIComponent(demo ? '' : r.to)}" data-nav>${demo ? 'Wrap a real gift' : `Wrap one for ${esc(r.from)}`}</a>
          </div>
        </div>
      </section>`
    if (!replay) setTimeout(confetti, 450)
  }

  function overlay(html) {
    closeOverlay()
    const el = document.createElement('div')
    el.className = 'overlay'
    el.innerHTML = html
    root.querySelector('.screen').appendChild(el)
  }
  function closeOverlay() {
    root.querySelector('.overlay')?.remove()
  }

  function popReaction(emoji) {
    const host = $('#reactions', root)
    if (!host) return
    const el = document.createElement('span')
    el.className = 'react-pop'
    el.textContent = emoji
    el.style.left = `${10 + Math.random() * 80}%`
    host.appendChild(el)
    setTimeout(() => el.remove(), 2200)
  }

  return () => {
    clearTimeout(timer)
    puzzle?.destroy()
    live?.close()
    document.body.classList.remove('no-scroll')
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
