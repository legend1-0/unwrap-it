import { esc, $, $$, api, go, toast, myGifts, pick } from '../lib.js'
import { createPad, COLORS, SIZES } from '../draw.js'
import { brandBar, logo } from '../ui.js'

const STORES = [
  { id: 'jumia', label: 'Jumia' },
  { id: 'konga', label: 'Konga' },
  { id: 'amazon', label: 'Amazon' },
  { id: 'link', label: 'Paste a link' },
]

const IDEAS = ['Perfume', 'Sneakers', 'Earbuds', 'Wristwatch', 'Hoodie', 'Chocolate box', 'Bluetooth speaker', 'Novel']

const DRAW_HINTS = [
  'Big shapes make a better puzzle.',
  'Stick figures are welcome here.',
  'Use the whole page. Go wild.',
  'Bad drawings are the whole point.',
]

const STEP_NAMES = ['Names', 'Gift', 'Draw', 'Send']

/**
 * The giver's flow: names → gift → draw → AI verdict → wrapped.
 * @param {{ to?: string, from?: string }} prefill
 */
export function renderWrap(root, prefill = {}) {
  const state = {
    step: 1,
    from: prefill.from || localStorage.getItem('unwrap:name') || '',
    to: prefill.to || '',
    message: '',
    giftName: '',
    store: 'jumia',
    link: '',
    strokes: null,
    drawing: '',
    look: null,
    result: null,
    busy: false,
  }
  let pad = null

  function shell(inner) {
    const n = Math.min(state.step, 4)
    return `
      <section class="screen wrap">
        ${brandBar({ back: true })}
        <nav class="stepper" aria-label="Step ${n} of 4: ${STEP_NAMES[n - 1]}">
          ${STEP_NAMES.map((name, i) => `<span class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}"><i></i>${name}</span>`).join('')}
        </nav>
        <div class="step-body">${inner}</div>
      </section>`
  }

  function render() {
    if (pad) state.strokes = pad.save()
    pad = null
    if (state.step === 1) stepNames()
    else if (state.step === 2) stepGift()
    else if (state.step === 3) stepDraw()
    else if (state.step === 4) stepVerdict()
    else stepDone()
    $('#back', root)?.addEventListener('click', () => {
      if (state.step === 1 || state.step === 5) go('/')
      else {
        state.step -= 1
        render()
      }
    })
  }

  function stepNames() {
    root.innerHTML = shell(`
      <form class="card form" id="f">
        <h1>Who's the lucky one?</h1>
        <label>Their name<input name="to" maxlength="30" required autocomplete="off" placeholder="e.g. Mum" value="${esc(state.to)}"/></label>
        <label>Your name<input name="from" maxlength="30" required autocomplete="given-name" placeholder="e.g. Jacob" value="${esc(state.from)}"/></label>
        <label>A note for them <span class="opt">(optional)</span><input name="message" maxlength="120" placeholder="Merry Christmas! ❤️" value="${esc(state.message)}"/></label>
        <p class="note">They see your note only after they unwrap it.</p>
        <button class="btn primary big">Next</button>
      </form>`)
    $('#f', root).addEventListener('submit', (e) => {
      e.preventDefault()
      const fd = new FormData(e.target)
      state.to = String(fd.get('to')).trim()
      state.from = String(fd.get('from')).trim()
      state.message = String(fd.get('message')).trim()
      if (!state.to || !state.from) return
      try {
        localStorage.setItem('unwrap:name', state.from)
      } catch {
        /* private mode */
      }
      state.step = 2
      render()
    })
    const first = $(state.to ? 'input[name=from]' : 'input[name=to]', root)
    if (!state.to || !state.from) first.focus()
  }

  function stepGift() {
    root.innerHTML = shell(`
      <form class="card form" id="f">
        <h1>What did you get ${esc(state.to)}?</h1>
        <p class="sub">Shh. It stays secret until they solve the puzzle.</p>
        <label>The gift<input name="giftName" maxlength="60" required autocomplete="off" placeholder="e.g. Oraimo earbuds" value="${esc(state.giftName)}"/></label>
        <div class="ideas" aria-label="Gift ideas">${IDEAS.map((i) => `<button type="button" class="idea">${i}</button>`).join('')}</div>
        <fieldset class="chips">
          <legend>Where can they shop it?</legend>
          ${STORES.map(
            (s) => `<label class="chip"><input type="radio" name="store" value="${s.id}" ${state.store === s.id ? 'checked' : ''}/><span>${s.label}</span></label>`,
          ).join('')}
        </fieldset>
        <label class="link-field ${state.store === 'link' ? '' : 'hidden'}">Product link<input name="link" type="url" inputmode="url" placeholder="https://…" value="${esc(state.link)}"/></label>
        <p class="note" id="storeNote">${storeNote()}</p>
        <button class="btn primary big">Next: draw it</button>
      </form>`)
    const form = $('#f', root)
    const giftInput = $('input[name=giftName]', root)
    $$('.idea', root).forEach((b) =>
      b.addEventListener('click', () => {
        giftInput.value = b.textContent
        giftInput.focus()
      }),
    )
    form.addEventListener('change', () => {
      state.store = String(new FormData(form).get('store'))
      $('.link-field', root).classList.toggle('hidden', state.store !== 'link')
      $('#storeNote', root).textContent = storeNote()
      if (state.store === 'link') $('input[name=link]', root).focus()
    })
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const fd = new FormData(form)
      state.giftName = String(fd.get('giftName')).trim()
      state.store = String(fd.get('store'))
      state.link = String(fd.get('link') || '').trim()
      if (!state.giftName) return
      if (state.store === 'link' && !/^https:\/\//i.test(state.link)) {
        toast('Paste a product link that starts with https://')
        return
      }
      state.step = 3
      render()
    })
    if (!state.giftName) giftInput.focus()
  }

  function storeNote() {
    return state.store === 'link'
      ? 'Paste the exact product page.'
      : `They'll get a ${STORES.find((s) => s.id === state.store)?.label} search for the gift.`
  }

  function stepDraw() {
    root.innerHTML = shell(`
      <div class="draw-wrap">
        <div class="draw-head">
          <h1 class="tight">Draw the ${esc(state.giftName)}</h1>
          <p class="sub">${esc(pick(DRAW_HINTS))}</p>
        </div>
        <div class="pad-frame"><canvas id="pad" aria-label="Drawing pad"></canvas></div>
        <div class="tools" role="toolbar" aria-label="Drawing tools">
          <div class="swatches">${COLORS.map(
            (c, i) => `<button class="swatch ${i === 0 ? 'on' : ''}" data-color="${c}" style="--c:${c}" aria-label="Colour ${i + 1}" aria-pressed="${i === 0}"></button>`,
          ).join('')}</div>
          <div class="tool-row">
            ${SIZES.map(
              (s, i) => `<button class="size ${i === 1 ? 'on' : ''}" data-size="${s}" aria-label="Brush ${['small', 'medium', 'big'][i]}"><i style="--s:${4 + i * 5}px"></i></button>`,
            ).join('')}
            <span class="sep"></span>
            <button class="tool" id="eraser" aria-pressed="false" aria-label="Eraser">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M16 3l5 5-11 11H5l-2-2 13-14z"/><path d="M9 21h12"/></svg>
            </button>
            <button class="tool" id="undo" aria-label="Undo">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg>
            </button>
            <button class="tool" id="clear" aria-label="Clear all">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
            </button>
          </div>
        </div>
        <button class="btn primary big" id="done" disabled>Show the AI</button>
      </div>`)
    const done = $('#done', root)
    pad = createPad($('#pad', root), { onChange: (n) => (done.disabled = n === 0) })
    if (state.strokes) pad.load(state.strokes)
    const eraser = $('#eraser', root)
    const setEraser = (on) => {
      eraser.classList.toggle('on', on)
      eraser.setAttribute('aria-pressed', String(on))
      pad.setEraser(on)
    }
    $$('.swatch', root).forEach((b) =>
      b.addEventListener('click', () => {
        $$('.swatch', root).forEach((x) => {
          x.classList.toggle('on', x === b)
          x.setAttribute('aria-pressed', String(x === b))
        })
        pad.setColor(b.dataset.color)
        setEraser(false)
      }),
    )
    $$('.size', root).forEach((b) =>
      b.addEventListener('click', () => {
        $$('.size', root).forEach((x) => x.classList.toggle('on', x === b))
        pad.setSize(Number(b.dataset.size))
      }),
    )
    eraser.addEventListener('click', () => setEraser(!eraser.classList.contains('on')))
    $('#undo', root).addEventListener('click', () => pad.undo())
    $('#clear', root).addEventListener('click', () => {
      if (pad.inkPoints() > 60 && !confirm('Clear your whole drawing?')) return
      pad.clear()
    })
    done.addEventListener('click', () => {
      if (pad.inkPoints() < 25) {
        toast('Draw a bit more so the puzzle has something to show!')
        return
      }
      state.drawing = $('#pad', root).toDataURL('image/jpeg', 0.86)
      state.strokes = pad.save()
      state.look = null
      state.step = 4
      render()
    })
  }

  async function stepVerdict() {
    root.innerHTML = shell(`
      <div class="card verdict">
        <img class="drawing-thumb" src="${state.drawing}" alt="Your drawing"/>
        <div class="ai-bubble" id="bubble">
          <div class="thinking"><span></span><span></span><span></span></div>
          <p class="muted">The AI is squinting at your drawing…</p>
        </div>
        <div class="row">
          <button class="btn ghost" id="redraw">Redraw</button>
          <button class="btn primary" id="wrapIt" disabled>Wrap it up</button>
        </div>
      </div>`)
    $('#redraw', root).addEventListener('click', () => {
      state.step = 3
      render()
    })
    $('#wrapIt', root).addEventListener('click', wrapIt)

    if (!state.look) {
      try {
        state.look = await api('/api/look', { method: 'POST', body: { giftName: state.giftName, drawing: state.drawing } })
      } catch (err) {
        state.look = { guess: 'something mysterious', roast: 'The AI fainted. Your drawing was too powerful.', score: 5 }
        console.warn(err)
      }
    }
    if (state.step !== 4) return
    const { guess, roast, score } = state.look
    $('#bubble', root).innerHTML = `
      <p class="label">The AI thinks it's…</p>
      <p class="guess">${esc(guess)}</p>
      <p class="roast">“${esc(roast)}”</p>
      <div class="meter" aria-label="How easy to guess: ${score} out of 10"><span style="width:${score * 10}%"></span></div>
      <p class="muted small">${score <= 4 ? 'Nobody will guess this. Perfect 😈' : score >= 8 ? 'Hmm, that might be too easy.' : 'Nicely confusing.'}</p>`
    $('#wrapIt', root).disabled = false
  }

  async function wrapIt() {
    if (state.busy) return
    state.busy = true
    const btn = $('#wrapIt', root)
    btn.disabled = true
    btn.textContent = 'Wrapping…'
    try {
      state.result = await api('/api/gifts', {
        method: 'POST',
        body: {
          from: state.from,
          to: state.to,
          message: state.message,
          giftName: state.giftName,
          store: state.store,
          link: state.link,
          drawing: state.drawing,
          look: state.look,
        },
      })
      myGifts.add({ id: state.result.id, key: state.result.key, giftName: state.giftName, to: state.to, at: Date.now() })
      state.step = 5
      render()
    } catch (err) {
      toast(err.message)
      btn.disabled = false
      btn.textContent = 'Wrap it up'
    } finally {
      state.busy = false
    }
  }

  function stepDone() {
    const { id, key } = state.result
    const link = `${location.origin}/?g=${id}`
    const text = `${state.to}, I got you a gift 🎁 but you have to solve the puzzle in 2 minutes to see it 😂 ${link}`
    root.innerHTML = `
      <section class="screen wrap done">
        ${brandBar({ back: true })}
        <div class="card center">
          <div class="tag-card" aria-hidden="true">
            <div class="tag-art">${logo(84, 'pop-in')}</div>
            <div class="tag-text"><span>To</span><b>${esc(state.to)}</b><span>From</span><b>${esc(state.from)}</b></div>
          </div>
          <h1>Wrapped! 🎉</h1>
          <p class="sub">Send it to ${esc(state.to)}. The 2 minutes start when they press start.</p>
          <a class="btn whatsapp big" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.2-.4.7-1.3a.5.5 0 000-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 001.8-1.2 2.2 2.2 0 00.1-1.3c0-.1-.2-.2-.5-.3z"/></svg>
            Send on WhatsApp
          </a>
          <div class="linkbox"><input readonly value="${esc(link)}" aria-label="Gift link"/><button class="btn small" id="copy">Copy</button></div>
          ${navigator.share ? '<button class="btn ghost big" id="share">More ways to share</button>' : ''}
          <div class="divider"></div>
          <a class="btn primary big" href="/?watch=${id}&key=${key}" data-nav>👀 Watch them unwrap it live</a>
          <p class="note">Lost this page? Find it under “Gifts you wrapped” on the home page.</p>
        </div>
      </section>`
    $('#copy', root).addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(link)
        $('#copy', root).textContent = 'Copied ✓'
        setTimeout(() => ($('#copy', root) ? ($('#copy', root).textContent = 'Copy') : 0), 1800)
      } catch {
        $('.linkbox input', root).select()
      }
    })
    $('#share', root)?.addEventListener('click', () => navigator.share({ title: 'A gift for you 🎁', text, url: link }).catch(() => {}))
  }

  render()
  return () => {}
}
