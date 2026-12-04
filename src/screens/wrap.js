import { esc, $, $$, api, go, toast, myGifts, pick } from '../lib.js'
import { createPad, COLORS, SIZES } from '../draw.js'

const STORES = [
  { id: 'jumia', label: 'Jumia' },
  { id: 'konga', label: 'Konga' },
  { id: 'amazon', label: 'Amazon' },
  { id: 'link', label: 'My own link' },
]

const DRAW_HINTS = [
  "Don't make it too easy 😏",
  'Stick figures are welcome.',
  'Use the whole page. Big shapes = easier puzzle.',
  'Bad drawings are the whole point.',
]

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

  function shell(inner, { back = true, stepNo = state.step } = {}) {
    return `
      <section class="screen wrap">
        <header class="topbar">
          ${back ? '<button class="icon-btn" id="back" aria-label="Back">←</button>' : '<span></span>'}
          <div class="steps" aria-label="Step ${stepNo} of 4">${[1, 2, 3, 4]
            .map((n) => `<i class="${n <= stepNo ? 'on' : ''}"></i>`)
            .join('')}</div>
          <span></span>
        </header>
        ${inner}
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
    const back = $('#back', root)
    back?.addEventListener('click', () => {
      if (state.step === 1) go('/')
      else {
        state.step -= 1
        render()
      }
    })
  }

  function stepNames() {
    root.innerHTML = shell(`
      <form class="card form" id="f">
        <h1>Who's it for?</h1>
        <label>Their name<input name="to" maxlength="30" required autocomplete="off" placeholder="e.g. Mum" value="${esc(state.to)}"/></label>
        <label>Your name<input name="from" maxlength="30" required autocomplete="given-name" placeholder="e.g. Jacob" value="${esc(state.from)}"/></label>
        <label>A short message <span class="opt">(optional)</span><input name="message" maxlength="120" placeholder="Merry Christmas! ❤️" value="${esc(state.message)}"/></label>
        <p class="note">They'll see your message only after they unwrap it.</p>
        <button class="btn primary big">Next</button>
      </form>`)
    $('#f', root).addEventListener('submit', (e) => {
      e.preventDefault()
      const fd = new FormData(e.target)
      state.to = String(fd.get('to')).trim()
      state.from = String(fd.get('from')).trim()
      state.message = String(fd.get('message')).trim()
      if (!state.to || !state.from) return
      localStorage.setItem('unwrap:name', state.from)
      state.step = 2
      render()
    })
    if (!state.to) $('input[name=to]', root).focus()
  }

  function stepGift() {
    root.innerHTML = shell(`
      <form class="card form" id="f">
        <h1>What did you get ${esc(state.to)}?</h1>
        <p class="sub">It stays secret until they solve the puzzle.</p>
        <label>The gift<input name="giftName" maxlength="60" required autocomplete="off" placeholder="e.g. Oraimo earbuds" value="${esc(state.giftName)}"/></label>
        <fieldset class="chips">
          <legend>Where can they shop it?</legend>
          ${STORES.map(
            (s) => `<label class="chip"><input type="radio" name="store" value="${s.id}" ${state.store === s.id ? 'checked' : ''}/><span>${s.label}</span></label>`,
          ).join('')}
        </fieldset>
        <label class="link-field ${state.store === 'link' ? '' : 'hidden'}">Shop link<input name="link" type="url" inputmode="url" placeholder="https://…" value="${esc(state.link)}"/></label>
        <p class="note" id="storeNote">${storeNote()}</p>
        <button class="btn primary big">Next: draw it</button>
      </form>`)
    const form = $('#f', root)
    form.addEventListener('change', () => {
      state.store = new FormData(form).get('store')
      $('.link-field', root).classList.toggle('hidden', state.store !== 'link')
      $('#storeNote', root).textContent = storeNote()
    })
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const fd = new FormData(form)
      state.giftName = String(fd.get('giftName')).trim()
      state.store = String(fd.get('store'))
      state.link = String(fd.get('link') || '').trim()
      if (!state.giftName) return
      if (state.store === 'link' && !/^https:\/\//i.test(state.link)) {
        toast('Paste a shop link that starts with https://')
        return
      }
      state.step = 3
      render()
    })
    $('input[name=giftName]', root).focus()
  }

  function storeNote() {
    return state.store === 'link'
      ? 'Paste the exact product page.'
      : `They'll get a ${STORES.find((s) => s.id === state.store)?.label} search for the gift.`
  }

  function stepDraw() {
    root.innerHTML = shell(`
      <div class="draw-wrap">
        <h1 class="tight">Draw the ${esc(state.giftName)}</h1>
        <p class="sub">${esc(pick(DRAW_HINTS))}</p>
        <div class="pad-frame"><canvas id="pad" aria-label="Drawing pad"></canvas></div>
        <div class="tools" role="toolbar" aria-label="Drawing tools">
          <div class="swatches">${COLORS.map(
            (c, i) => `<button class="swatch ${i === 0 ? 'on' : ''}" data-color="${c}" style="--c:${c}" aria-label="Colour ${i + 1}"></button>`,
          ).join('')}</div>
          <div class="tool-row">
            ${SIZES.map(
              (s, i) => `<button class="size ${i === 1 ? 'on' : ''}" data-size="${s}" aria-label="Brush ${['small', 'medium', 'big'][i]}"><i style="--s:${4 + i * 5}px"></i></button>`,
            ).join('')}
            <button class="btn small ghost" id="undo">Undo</button>
            <button class="btn small ghost" id="clear">Clear</button>
          </div>
        </div>
        <button class="btn primary big" id="done" disabled>Show the AI</button>
      </div>`)
    const done = $('#done', root)
    pad = createPad($('#pad', root), { onChange: (n) => (done.disabled = n === 0) })
    if (state.strokes) pad.load(state.strokes)
    $$('.swatch', root).forEach((b) =>
      b.addEventListener('click', () => {
        $$('.swatch', root).forEach((x) => x.classList.toggle('on', x === b))
        pad.setColor(b.dataset.color)
      }),
    )
    $$('.size', root).forEach((b) =>
      b.addEventListener('click', () => {
        $$('.size', root).forEach((x) => x.classList.toggle('on', x === b))
        pad.setSize(Number(b.dataset.size))
      }),
    )
    $('#undo', root).addEventListener('click', () => pad.undo())
    $('#clear', root).addEventListener('click', () => pad.clear())
    done.addEventListener('click', async () => {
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
          <button class="btn primary" id="wrapIt" disabled>Wrap it 🎁</button>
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
      <div class="meter" aria-label="Recognisable: ${score} out of 10"><span style="width:${score * 10}%"></span></div>
      <p class="muted small">${score <= 4 ? 'Perfect. Nobody will guess it 😈' : score >= 8 ? 'Hmm, that might be too easy.' : 'Nice and confusing.'}</p>`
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
      btn.textContent = 'Wrap it 🎁'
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
        <div class="card center">
          <div class="wrapped-box" aria-hidden="true">🎁</div>
          <h1>Wrapped!</h1>
          <p class="sub">Send this to ${esc(state.to)}. They have 2 minutes once they press start.</p>
          <div class="linkbox"><input readonly value="${esc(link)}" aria-label="Gift link"/><button class="btn small" id="copy">Copy</button></div>
          <div class="share-row">
            <a class="btn whatsapp big" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">Send on WhatsApp</a>
            ${navigator.share ? '<button class="btn ghost big" id="share">Share…</button>' : ''}
          </div>
          <a class="btn primary big" href="/?watch=${id}&key=${key}" id="watch">👀 Watch them unwrap it live</a>
          <p class="note">Keep this page or find it later under “Gifts you wrapped” on the home page.</p>
        </div>
      </section>`
    $('#copy', root).addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(link)
        toast('Link copied')
      } catch {
        $('.linkbox input', root).select()
      }
    })
    $('#share', root)?.addEventListener('click', () => navigator.share({ title: 'A gift for you 🎁', text, url: link }).catch(() => {}))
    $('#watch', root).addEventListener('click', (e) => {
      e.preventDefault()
      go(`/?watch=${id}&key=${key}`)
    })
  }

  render()
  return () => {}
}
