import { esc, $, $$, api, fmtTime, go, liveSocket } from '../lib.js'

const REACTIONS = ['😂', '🔥', '😭', '⏰', '👀', '🎁', '💀', '🙏']

/** The giver watches the unwrapping live and throws reactions. */
export function renderWatch(root, id, key) {
  let live = null
  let poll = 0
  let status = null
  const view = { phase: 'waiting', placed: 0, left: 120, attempt: 0, connected: false }

  root.innerHTML = `<section class="screen center-screen"><div class="spinner" aria-label="Loading"></div></section>`

  start()

  async function start() {
    try {
      status = await api(`/api/gifts/${encodeURIComponent(id)}/status?key=${encodeURIComponent(key)}`)
    } catch {
      root.innerHTML = `
        <section class="screen center-screen"><div class="card center">
          <h1>Can't find that gift</h1>
          <p class="sub">This watch link is only for the person who wrapped the gift.</p>
          <button class="btn primary" id="home">Home</button>
        </div></section>`
      $('#home', root).addEventListener('click', () => go('/'))
      return
    }
    view.attempt = status.attempts
    if (status.result) view.phase = 'done'
    paint()
    live = liveSocket(
      `/api/gifts/${encodeURIComponent(id)}/live?role=watch&key=${encodeURIComponent(key)}`,
      onLive,
      (s) => {
        view.connected = s === 'open'
        $('#conn', root)?.classList.toggle('on', view.connected)
      },
    )
    // Backup in case WebSockets are blocked on this network.
    poll = setInterval(async () => {
      try {
        const s = await api(`/api/gifts/${encodeURIComponent(id)}/status?key=${encodeURIComponent(key)}`)
        if (s.result && !status.result) {
          status = s
          view.phase = 'done'
          paint()
        }
      } catch {
        /* ignore */
      }
    }, 8000)
  }

  function onLive(msg) {
    if (msg.type === 'hello') {
      status = msg.status
      if (status.result) view.phase = 'done'
    } else if (msg.type === 'opened' && view.phase === 'waiting') {
      view.phase = 'opened'
    } else if (msg.type === 'started') {
      view.phase = 'playing'
      view.placed = 0
      view.left = msg.seconds
      view.attempt = msg.attempt
    } else if (msg.type === 'progress') {
      view.phase = 'playing'
      view.placed = msg.placed
      view.left = msg.left
    } else if (msg.type === 'failed') {
      view.phase = 'failed'
      status.fails = msg.fails
    } else if (msg.type === 'unwrapped') {
      status.result = msg.result
      view.phase = 'done'
    } else return
    paint()
  }

  function paint() {
    const r = status.result
    const headline = {
      waiting: `Waiting for ${esc(status.to)} to open it…`,
      opened: `${esc(status.to)} opened the gift! 👀`,
      playing: `${esc(status.to)} is solving it!`,
      failed: `${esc(status.to)} ran out of time 😂`,
      done: `${esc(status.to)} unwrapped it! 🎉`,
    }[view.phase]

    root.innerHTML = `
      <section class="screen watch">
        <header class="topbar">
          <button class="icon-btn" id="back" aria-label="Home">←</button>
          <span class="live-tag"><i id="conn" class="${view.connected ? 'on' : ''}"></i> LIVE</span>
          <span></span>
        </header>
        <div class="card center">
          <p class="eyebrow">Your gift: ${esc(status.giftName)}</p>
          <h1>${headline}</h1>
          ${
            view.phase === 'playing'
              ? `<div class="live-stats">
                  <div><b>${fmtTime(view.left * 1000)}</b><span>left</span></div>
                  <div><b>${view.placed}/20</b><span>pieces</span></div>
                  <div><b>${view.attempt || 1}</b><span>try</span></div>
                </div>
                <div class="progress"><span style="width:${(view.placed / 20) * 100}%"></span></div>`
              : ''
          }
          ${
            view.phase === 'done' && r
              ? `<div class="live-stats">
                  <div><b>${fmtTime(r.timeMs)}</b><span>time</span></div>
                  <div><b>${r.attempt}</b><span>tries</span></div>
                </div>
                ${r.guess ? `<p class="sub">They guessed <b>“${esc(r.guess)}”</b> ${r.verdict?.correct ? '✅' : '❌'}</p>` : '<p class="sub">They had no idea what it was 😂</p>'}
                ${r.verdict?.line ? `<p class="roast">🤖 ${esc(r.verdict.line)}</p>` : ''}`
              : ''
          }
          ${view.phase === 'waiting' ? `<p class="sub">Tries so far: ${status.attempts}. Keep this page open.</p>` : ''}
          ${view.phase === 'failed' ? `<p class="sub">Fails so far: ${status.fails}. They can try again.</p>` : ''}
          ${
            view.phase !== 'done'
              ? `<p class="label">Send a reaction to their screen</p>
                 <div class="react-bar">${REACTIONS.map((e) => `<button class="react" data-e="${e}" aria-label="Send ${e}">${e}</button>`).join('')}</div>`
              : ''
          }
          <div class="linkbox"><input readonly value="${esc(`${location.origin}/?g=${id}`)}" aria-label="Gift link"/></div>
        </div>
      </section>`
    $('#back', root).addEventListener('click', () => go('/'))
    $$('.react', root).forEach((b) =>
      b.addEventListener('click', () => {
        live?.send({ type: 'react', emoji: b.dataset.e })
        b.classList.remove('sent')
        void b.offsetWidth
        b.classList.add('sent')
      }),
    )
  }

  return () => {
    live?.close()
    clearInterval(poll)
  }
}
