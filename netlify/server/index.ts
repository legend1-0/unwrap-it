// Netlify Server entry. Netlify runs this as a long-lived Node server, which
// is what lets the giver watch the unwrapping live over a WebSocket.
import type { Config } from '@netlify/server'
import { upgradeWebSocket, getContext } from '@netlify/server'
import { createApp } from './app.js'
import { defaultStore } from './store.js'

const app = createApp({
  store: defaultStore(),
  upgradeWebSocket: (req: Request) => upgradeWebSocket(req, { idleTimeout: 60 }),
  clientIp: (req: Request) => {
    try {
      return getContext().ip || 'unknown'
    } catch {
      return req.headers.get('x-nf-client-connection-ip') || 'unknown'
    }
  },
})

export default (req: Request) => app.handle(req)

export const config: Config = {
  path: '/api/*',
  // Live rooms are kept in memory, so one instance keeps everyone together.
  scale: { max: 1 },
}
