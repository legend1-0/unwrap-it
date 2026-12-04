// Small shared helpers for the UI.

/** Escapes text for safe use inside HTML templates. */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

export const $ = (sel, root = document) => root.querySelector(sel)
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

/** Calls the API and returns JSON, or throws an Error with a friendly message. */
export async function api(path, { method = 'GET', body, timeout = 25_000 } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeout)
  try {
    const res = await fetch(path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    })
    let data = {}
    try {
      data = await res.json()
    } catch {
      /* not JSON */
    }
    if (!res.ok) {
      const err = new Error(data.error || 'Something went wrong. Try again.')
      Object.assign(err, { status: res.status, data })
      throw err
    }
    return data
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('The network is slow. Try again.')
    if (err instanceof TypeError) throw new Error('No connection. Check your data and try again.')
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export function fmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length)]
}

export function toast(text) {
  let el = document.querySelector('.toast')
  if (!el) {
    el = document.createElement('div')
    el.className = 'toast'
    el.setAttribute('role', 'status')
    document.body.appendChild(el)
  }
  el.textContent = text
  el.classList.add('show')
  clearTimeout(el._t)
  el._t = setTimeout(() => el.classList.remove('show'), 2600)
}

/** Gifts this browser wrapped, so the giver can find their watch links again. */
export const myGifts = {
  list() {
    try {
      return JSON.parse(localStorage.getItem('unwrap:gifts') || '[]')
    } catch {
      return []
    }
  },
  add(g) {
    const list = [g, ...myGifts.list().filter((x) => x.id !== g.id)].slice(0, 20)
    try {
      localStorage.setItem('unwrap:gifts', JSON.stringify(list))
    } catch {
      /* private mode */
    }
  },
}

export function go(url) {
  history.pushState(null, '', url)
  window.dispatchEvent(new Event('app:navigate'))
}

/** Opens a WebSocket that reconnects, for live watching. */
export function liveSocket(path, onMessage, onState) {
  let ws = null
  let closed = false
  let retry = 0
  let timer = 0
  let queue = [] // messages sent before the socket opened
  const open = () => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    ws = new WebSocket(`${proto}://${location.host}${path}`)
    ws.onopen = () => {
      retry = 0
      onState?.('open')
      for (const m of queue) ws.send(m)
      queue = []
    }
    ws.onmessage = (e) => {
      try {
        onMessage(JSON.parse(e.data))
      } catch {
        /* ignore */
      }
    }
    ws.onclose = () => {
      onState?.('closed')
      if (closed) return
      timer = setTimeout(open, Math.min(8000, 600 * 2 ** retry++))
    }
  }
  open()
  return {
    send(msg) {
      const text = JSON.stringify(msg)
      if (ws?.readyState === 1) ws.send(text)
      else queue = [...queue, text].slice(-10)
    },
    close() {
      closed = true
      clearTimeout(timer)
      ws?.close()
    },
  }
}
