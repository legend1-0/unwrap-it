import { esc, $, api, fmtTime, pick, toast, go, liveSocket } from '../lib.js'
import { createPuzzle } from '../puzzle/game.js'
import { confetti } from '../confetti.js'

const FAIL_LINES = [
  'Your gift is now in the bin 😭 Just kidding. Try again.',
  'So close! The gift is still wrapped.',
  'Time up! The pieces are laughing at you.',
  'Na wa o. Two minutes finished just like that.',
]

/** The recipient's flow: intro → 2-minute puzzle → guess → reveal. */
export function renderUnwrap(root, id) {
  let gift = null
  let puzzle = null
  let image = null
  let timer = 0
  let attempt = null
  let deadline = 0
  let live = null
  let lastSent = 0

  root.innerHTML = `<section class="screen center-screen"><div class="spinner" aria-label="Loading"></div></section>`

  load()

  async function load() {
    try {
      gift = await api(`/api/gifts/${encodeURIComponent(id)}`)
    } catch (err) {
      root.innerHTML = `
        <section class="screen center-screen">
          <div class="card center">
            <h1>Gift not found 🤔</h1>
            <p class="sub">${esc(err.status === 404 ? 'Check the link, or ask them to send it again.' : err.message)}</p>
            <button class="btn primary" id="home">Wrap your own gift</button>
          </div>
        </section>`
      $('#home', root).addEventListener('click', () => go('/'))
      return
    }
    if (gift.reveal) return showReveal(gift.reveal, { replay: true })
    image = new Image()
    image.src = `/api/gifts/${encodeURIComponent(id)}/drawing`
    live = liveSocket(`/api/gifts/${encodeURIComponent(id)}/live?role=play`, onLive)
    showIntro()
  }

  function onLive(msg) {
    if (msg.type === 'react') popReaction(msg.emoji)
    if (msg.type === 'presence') {
      const el = $('#watching', root)
      if (el) el.textContent = msg.watching ? `👀 ${gift.from} is watching` : ''
    }
  }

  function showIntro() {
    root.innerHTML = `
      <section class="screen intro">
        <div class="card center">
          <div class="gift-wobble" aria-hidden="true">🎁</div>
          <p class="eyebrow">For ${esc(gift.to)}</p>
          <h1>${esc(gift.from)} got you a gift!</h1>
          <p class="sub">But first: solve the <b>20-piece puzzle</b> of their drawing in <b>2 minutes</b> to unwrap it.</p>
          <ul class="rules">
            <li>Drag pieces onto the board. They snap when close.</li>
            <li>Run out of time? You can try again.</li>
          </ul>
          <button class="btn primary big" id="go">I'm ready. Start the clock!</button>
          <p class="muted small" id="watching"></p>
        </div>
      </section>`
    $('#go', root).addEventListener('click', startAttempt)
    live?.send({ type: 'opened' })
  }

  async function startAttempt() {
    const btn = $('#go', root) || $('#again', root)
    if (btn) {
      btn.disabled = true
      btn.textContent = 'Shuffling…'
    }
    try {
      await imageReady()
      attempt = await api(`/api/gifts/${encodeURIComponent(id)}/start`, { method: 'POST' })
    } catch (err) {
      toast(err.message)
      if (btn) {
        btn.disabled = false
        btn.textContent = 'Try again'
      }
      return
    }
    showPuzzle()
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
          <div class="count"><b id="placed">0</b>/20</div>
          <div class="who">from ${esc(gift.from)} <span id="watching"></span></div>
        </header>
        <div class="stage" id="stage"></div>
        <div class="reactions" id="reactions" aria-hidden="true"></div>
      </section>`
    document.body.classList.add('no-scroll')
    puzzle?.destroy()
    puzzle = createPuzzle($('#stage', root), image, {
      seed: id,
      onPlace: (n) => {
        $('#placed', root).textContent = String(n)
        sendProgress(n, true)
      },
      onSolved: solved,
    })
    window.__unwrap = puzzle // handy for automated tests
    deadline = performance.now() + attempt.seconds * 1000
    tick()
  }

  function tick() {
    const left = deadline - performance.now()
    const clock = $('#clock', root)
    if (!clock) return
    clock.textContent = fmtTime(left)
    clock.classList.toggle('hurry', left < 15_000)
    sendProgress(puzzle.placed(), false)
    if (left <= 0) return timeUp()
    timer = setTimeout(tick, 250)
  }

  function sendProgress(placed, force) {
    const t = performance.now()
    if (!force && t - lastSent < 1000) return
    lastSent = t
    live?.send({ type: 'progress', placed, left: Math.max(0, Math.round((deadline - t) / 1000)) })
  }

  function timeUp() {
    clearTimeout(timer)
    puzzle.lock()
    navigator.vibrate?.([40, 60, 40])
    api(`/api/gifts/${encodeURIComponent(id)}/fail`, { method: 'POST', body: { attemptId: attempt.attemptId, placed: puzzle.placed() } }).catch(() => {})
    overlay(`
      <div class="sheet">
        <div class="big-emoji" aria-hidden="true">⏰</div>
        <h2>Time's up!</h2>
        <p class="sub">${esc(pick(FAIL_LINES))}</p>
        <p class="muted">You placed ${puzzle.placed()} of 20.</p>
        <button class="btn primary big" id="again">Try again</button>
      </div>`)
    $('#again', root).addEventListener('click', async () => {
      $('#again', root).disabled = true
      try {
        attempt = await api(`/api/gifts/${encodeURIComponent(id)}/start`, { method: 'POST' })
      } catch (err) {
        toast(err.message)
        $('#again', root).disabled = false
        return
      }
      closeOverlay()
      $('#placed', root).textContent = '0'
      puzzle.reset()
      deadline = performance.now() + attempt.seconds * 1000
      tick()
    })
  }

  function solved() {
    clearTimeout(timer)
    const timeMs = attempt.seconds * 1000 - (deadline - performance.now())
    navigator.vibrate?.([20, 40, 20, 40, 60])
    setTimeout(() => {
      overlay(`
        <form class="sheet" id="guessForm">
          <div class="big-emoji" aria-hidden="true">🧩</div>
          <h2>Solved in ${fmtTime(timeMs)}!</h2>
          <p class="sub">One last thing. Looking at that drawing… what do you think ${esc(gift.from)} got you?</p>
          <input name="guess" maxlength="60" autocomplete="off" placeholder="My guess is…" aria-label="Your guess" required/>
          <button class="btn primary big">Unwrap it! 🎁</button>
          <button class="btn link" type="button" id="skip">No idea, just show me</button>
        </form>`)
      const form = $('#guessForm', root)
      form.guess.focus()
      form.addEventListener('submit', (e) => {
        e.preventDefault()
        unwrap(String(new FormData(form).get('guess') || ''))
      })
      $('#skip', root).addEventListener('click', () => unwrap(''))
    }, 500)
  }

  async function unwrap(guess) {
    const btn = $('#guessForm button', root)
    if (btn) {
      btn.disabled = true
      btn.textContent = 'Unwrapping…'
    }
    try {
      const reveal = await api(`/api/gifts/${encodeURIComponent(id)}/unwrap`, {
        method: 'POST',
        body: { attemptId: attempt.attemptId, guess },
      })
      showReveal(reveal)
    } catch (err) {
      if (err.data?.timeUp) {
        closeOverlay()
        timeUp()
        return
      }
      toast(err.message)
      if (btn) {
        btn.disabled = false
        btn.textContent = 'Unwrap it! 🎁'
      }
    }
  }

  function showReveal(r, { replay = false } = {}) {
    document.body.classList.remove('no-scroll')
    puzzle?.destroy()
    puzzle = null
    const res = r.result || {}
    root.innerHTML = `
      <section class="screen reveal">
        <div class="card center">
          <p class="eyebrow">${esc(r.from)} got you…</p>
          <h1 class="gift-name">${esc(r.giftName)}</h1>
          ${r.message ? `<p class="message">“${esc(r.message)}”<span>— ${esc(r.from)}</span></p>` : ''}
          <a class="btn primary big shop" href="${esc(r.shopUrl)}" target="_blank" rel="noopener nofollow">Shop it on ${esc(r.storeLabel)} →</a>

          <div class="compare">
            <figure>
              <img src="/api/gifts/${encodeURIComponent(id)}/drawing" alt="${esc(r.from)}'s drawing"/>
              <figcaption>${esc(r.from)}'s masterpiece</figcaption>
            </figure>
            <div class="facts">
              ${r.look ? `<p><span class="label">The AI thought it was</span><b>${esc(r.look.guess)}</b></p>` : ''}
              ${res.guess ? `<p><span class="label">You guessed</span><b>${esc(res.guess)} ${res.verdict?.correct ? '✅' : '❌'}</b></p>` : ''}
              ${res.timeMs ? `<p><span class="label">Unwrapped in</span><b>${fmtTime(res.timeMs)}${res.attempt > 1 ? ` · try ${res.attempt}` : ''}</b></p>` : ''}
            </div>
          </div>
          ${res.verdict?.line ? `<p class="roast">🤖 ${esc(res.verdict.line)}</p>` : ''}
          ${r.look?.roast ? `<p class="muted small">On the drawing: “${esc(r.look.roast)}”</p>` : ''}

          <button class="btn ghost big" id="back">Wrap one back for ${esc(r.from)} 🎁</button>
        </div>
      </section>`
    $('#back', root).addEventListener('click', () => go(`/?wrap&to=${encodeURIComponent(r.from)}&from=${encodeURIComponent(r.to)}`))
    if (!replay) confetti()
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
