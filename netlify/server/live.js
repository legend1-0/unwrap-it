// Live room per gift, over WebSockets (Netlify Server keeps connections open).
// The recipient ("play") reports progress; the giver ("watch") sees it live and
// can throw reactions that pop up on the recipient's puzzle.
// Rooms live in memory on one instance, so the server config caps scale at 1.

export const REACTIONS = ['😂', '🔥', '😭', '⏰', '👀', '🎁', '💀', '🙏']

export class LiveHub {
  constructor() {
    /** @type {Map<string, Set<{ socket: any, role: 'play' | 'watch' }>>} */
    this.rooms = new Map()
  }

  /**
   * @param {string} giftId
   * @param {'play' | 'watch'} role
   * @param {any} socket  browser-style WebSocket (send, close, addEventListener)
   * @param {object | null} snapshot  sent to watchers on join
   */
  join(giftId, role, socket, snapshot) {
    let room = this.rooms.get(giftId)
    if (!room) this.rooms.set(giftId, (room = new Set()))
    const member = { socket, role, lastReact: 0 }
    room.add(member)

    const onOpen = () => {
      if (snapshot) send(socket, { type: 'hello', status: snapshot, watching: this.count(giftId, 'watch') })
      this.broadcast(giftId, { type: 'presence', watching: this.count(giftId, 'watch'), playing: this.count(giftId, 'play') })
    }
    // Netlify's socket may already be open by the time we get it.
    if (socket.readyState === 1) queueMicrotask(onOpen)
    else socket.addEventListener('open', onOpen)

    socket.addEventListener('message', (event) => {
      let msg
      try {
        msg = JSON.parse(String(event.data))
      } catch {
        return
      }
      if (!msg || typeof msg !== 'object') return
      if (role === 'play') {
        if (msg.type === 'progress') {
          const placed = Math.max(0, Math.min(20, Math.round(Number(msg.placed) || 0)))
          const left = Math.max(0, Math.min(120, Math.round(Number(msg.left) || 0)))
          this.broadcast(giftId, { type: 'progress', placed, left }, 'watch')
        } else if (msg.type === 'opened') {
          this.broadcast(giftId, { type: 'opened' }, 'watch')
        }
      } else if (msg.type === 'react' && REACTIONS.includes(msg.emoji)) {
        const t = Date.now()
        if (t - member.lastReact < 400) return // keep spam down
        member.lastReact = t
        this.broadcast(giftId, { type: 'react', emoji: msg.emoji }, 'play')
      }
    })

    const leave = () => {
      room.delete(member)
      if (room.size === 0) this.rooms.delete(giftId)
      else this.broadcast(giftId, { type: 'presence', watching: this.count(giftId, 'watch'), playing: this.count(giftId, 'play') })
    }
    socket.addEventListener('close', leave)
    socket.addEventListener('error', leave)
  }

  count(giftId, role) {
    let n = 0
    for (const m of this.rooms.get(giftId) || []) if (m.role === role) n++
    return n
  }

  /** @param {'play' | 'watch'} [onlyRole] */
  broadcast(giftId, msg, onlyRole) {
    for (const m of this.rooms.get(giftId) || []) {
      if (!onlyRole || m.role === onlyRole) send(m.socket, msg)
    }
  }
}

function send(socket, msg) {
  try {
    if (socket.readyState === 1) socket.send(JSON.stringify(msg))
  } catch {
    // ignore: the close handler cleans up
  }
}
