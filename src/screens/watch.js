import { esc, $, $$, api, fmtTime, liveSocket } from '../lib.js'
import { brandBar } from '../ui.js'

const REACTIONS = ['😂', '🔥', '😭', '⏰', '👀', '🎁', '💀', '🙏']

/** The giver watches the unwrapping live and throws reactions. */
export function renderWatch(root, id, key) {
  let live = null
  let poll = 0
  let status = null
  const view = { phase: 'waiting', placed: 0, left: 120, attempt: 0, connected: false }
  const statusUrl = `/api/gifts/${encodeURIComponent(id)}/status?key=${encodeURIComponent(key)}`

  root.innerHTML = `<section class="screen center-screen"><div class="spinner" aria-label="Loading"></div></section>`
  start()

  async function start() {
    try {
      status = await api(statusUrl)
    } catch {
      root.innerHTML = `
        <section class="screen">
          ${brandBar()}
          <div class="card center">
            <h1>Can't find that gift</h1>
            <p class="sub">This watch link only works for the person who wrapped the gift.</p>
            <a class="btn primary big" href="/" data-nav>Go home</a>
          </div>
        </section>`
      return
    }
    view.attempt = status.attempts
    if (status.result) view.phase = 'done'
    paint()
    live = liveSocket(`/api/gifts/${encodeURIComponent(id)}/live?role=watch&key=${encodeURIComponent(key)}`, onLive, (s) => {
      view.connected = s === 'open'
      $('#conn', root)?.classList.toggle('on', view.connected)
    })
    // Backup in case WebSockets are blocked on this network.
    poll = setInterval(async () => {
      try {
        const s = await api(statusUrl)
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
      // Update in place so the reaction buttons don't jump around.
      if ($('#stats', root)) return updateStats()
    } else if (msg.type === 'failed') {
      view.phase = 'failed'
      status.fails = msg.fails
    } else if (msg.type === 'unwrapped') {
      status.result = msg.result
      view.phase = 'done'
    } else return
    paint()
  }

  function updateStats() {
    $('#left', root).textContent = fmtTime(view.left * 1000)
    $('#left', root).classList.toggle('hurry', view.left <= 15)
    $('#pcs', root).textContent = `${view.placed}/20`
    $('#bar', root).style.width = `${(view.placed / 20) * 100}%`
  }

  function paint() {
    const r = status.result
    const to = esc(status.to)
    const head = {
      waiting: ['📨', `Waiting for ${to} to open it`, 'Keep this page open. You will see everything live.'],
      opened: ['👀', `${to} opened the gift!`, 'They are reading the rules…'],
      playing: ['🧩', `${to} is solving it!`, ''],
      failed: ['😂', `${to} ran out of time`, `Fails so far: ${status.fails}. They can try again.`],
      done: ['🎉', `${to} unwrapped it!`, ''],
    }[view.phase]

    root.innerHTML = `
      <section class="screen watch">
        ${brandBar({ back: true, right: `<span class="live-tag"><i id="conn" class="${view.connected ? 'on' : ''}"></i>LIVE</span>` })}
        <div class="card center">
          <p class="eyebrow">Your gift · ${esc(status.giftName)}</p>
          <div class="watch-emoji" aria-hidden="true">${head[0]}</div>
          <h1>${head[1]}</h1>
          ${head[2] ? `<p class="sub">${head[2]}</p>` : ''}
          ${
            view.phase === 'playing'
              ? `<div class="live-stats" id="stats">
                  <div><b id="left">${fmtTime(view.left * 1000)}</b><span>left</span></div>
                  <div><b id="pcs">${view.placed}/20</b><span>pieces</span></div>
                  <div><b>${view.attempt || 1}</b><span>try</span></div>
                </div>
                <div class="bar big"><span id="bar" style="width:${(view.placed / 20) * 100}%"></span></div>`
              : ''
          }
          ${
            view.phase === 'done' && r
              ? `<div class="live-stats">
                  <div><b>${fmtTime(r.timeMs)}</b><span>time</span></div>
                  <div><b>${r.attempt}</b><span>${r.attempt === 1 ? 'try' : 'tries'}</span></div>
                </div>
                ${r.guess ? `<p class="sub">They guessed <b>“${esc(r.guess)}”</b> ${r.verdict?.correct ? '✅' : '❌'}</p>` : '<p class="sub">They had no idea what it was 😂</p>'}
                ${r.verdict?.line ? `<p class="roast">${esc(r.verdict.line)}</p>` : ''}
                <a class="btn primary big" href="/?wrap" data-nav>Wrap another gift</a>`
              : ''
          }
          ${
            view.phase !== 'done'
              ? `<p class="label">Heckle them: tap to send to their screen</p>
                 <div class="react-bar">${REACTIONS.map((e) => `<button class="react" data-e="${e}" aria-label="Send ${e}">${e}</button>`).join('')}</div>`
              : ''
          }
        </div>
        <div class="linkbox standalone"><input readonly value="${esc(`${location.origin}/?g=${id}`)}" aria-label="Gift link"/></div>
      </section>`
    $('#back', root)?.addEventListener('click', () => history.length > 1 ? history.back() : (location.href = '/'))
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
