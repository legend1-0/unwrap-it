// Vite config. In `npm run dev`, the same API that runs on Netlify Server is
// mounted on the Vite dev server (with an in-memory store and real WebSockets),
// so the whole app runs locally with one command.
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [localApi(), siteUrl()],
  build: { target: 'es2020' },
})

/** Link previews need absolute image URLs. Netlify sets URL during builds. */
function siteUrl() {
  return {
    name: 'unwrap-site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', (process.env.URL || '').replace(/\/$/, '')),
  }
}

function localApi() {
  return {
    name: 'unwrap-local-api',
    async configureServer(server) {
      process.env.UNWRAP_LOCAL_STORE = '1'
      const { createApp } = await import('./netlify/server/app.js')
      const { defaultStore } = await import('./netlify/server/store.js')
      const { WebSocketServer } = await import('ws')
      const wss = new WebSocketServer({ noServer: true })
      const binders = new WeakMap()

      const app = createApp({
        store: defaultStore(),
        upgradeWebSocket: () => {
          const { socket, bind } = bridgeSocket()
          const response = new Response(null, { status: 200 })
          binders.set(response, bind)
          return { socket, response }
        },
      })

      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        try {
          const response = await app.handle(await toRequest(req))
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (err) {
          next(err)
        }
      })

      server.httpServer?.on('upgrade', async (req, sock, head) => {
        if (!req.url?.startsWith('/api/')) return // let Vite's HMR handle its own
        const response = await app.handle(await toRequest(req))
        const bind = binders.get(response)
        if (!bind) {
          sock.end(`HTTP/1.1 ${response.status} No\r\n\r\n`)
          return
        }
        wss.handleUpgrade(req, sock, head, (ws) => bind(ws))
      })
    },
  }
}

async function toRequest(req) {
  const host = req.headers.host || 'localhost'
  const chunks = []
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    for await (const c of req) chunks.push(c)
  }
  return new Request(`http://${host}${req.url}`, {
    method: req.method,
    headers: Object.entries(req.headers).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v ? [[k, v]] : [])),
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  })
}

/** A browser-style socket that is wired to a real `ws` socket once upgraded. */
function bridgeSocket() {
  const target = new EventTarget()
  let real = null
  const socket = {
    get readyState() {
      return real ? real.readyState : 0
    },
    send: (d) => real?.send(d),
    close: (c, r) => real?.close(c, r),
    addEventListener: (t, f) => target.addEventListener(t, f),
  }
  const bind = (ws) => {
    real = ws
    ws.on('message', (data) => target.dispatchEvent(Object.assign(new Event('message'), { data: data.toString() })))
    ws.on('close', () => target.dispatchEvent(new Event('close')))
    ws.on('error', () => target.dispatchEvent(new Event('error')))
    target.dispatchEvent(new Event('open'))
  }
  return { socket, bind }
}
