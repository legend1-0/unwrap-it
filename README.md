# 🎁 Unwrap It

**Draw the gift. Badly. Your friend has 2 minutes to unwrap it.**

A gifting party game for [Netlify Unwrapped](https://www.netlify.com/unwrapped/) (Week 1: gifting or games).

**Play it:** https://unwrap-it-3dn0.netlify.app · **Try the demo puzzle:** https://unwrap-it-3dn0.netlify.app/?demo

1. **Wrap:** pick the real gift for a friend and where to buy it, then draw it as badly as you like. An AI looks at your drawing, guesses what it is and roasts you.
2. **Send:** share the link (WhatsApp button included).
3. **Unwrap:** your friend gets a **20-piece jigsaw of your drawing** and a **2-minute timer**. Run out of time and the pieces scatter again.
4. **Watch live:** while they play, you see their timer and progress in real time and can throw emoji reactions onto their screen 😂🔥⏰.
5. **Reveal:** they guess the gift, then see the real thing with a **shop link** (Jumia, Konga, Amazon, or your own link), next to your terrible drawing.

## Built on Netlify Server

The backend is a single long-running **Netlify Server** (`netlify/server/index.ts`):

- **WebSockets** power the live watch room: the giver sees the friend's progress and sends reactions to their puzzle. This needs a long-lived server, which is exactly what Netlify Server adds.
- **Server-side timing:** each attempt is timed on the server, so a gift only unwraps if the puzzle was solved inside 2 minutes.
- **Netlify Blobs** stores gifts and drawings.
- **AI Gateway** gives the server Claude access with no API key in the project. If AI is unavailable, the game falls back to built-in jokes, so it never breaks.

## Run locally

```bash
npm install
```

```bash
npm run dev
```

Open the address Vite prints. The same API runs inside the Vite dev server with an in-memory store and real WebSockets. AI roasts use canned lines unless `ANTHROPIC_API_KEY` is set.

```bash
npm test
```

## Deploy

1. In Netlify, **Add new project → Import from Git** and pick this repo. Build settings come from `netlify.toml` (`npm run build`, publish `dist`).
2. Netlify Server is in Early Access: make sure it's enabled for your team.
3. AI Gateway provides `ANTHROPIC_API_KEY` and `ANTHROPIC_BASE_URL` automatically. The default model is `claude-sonnet-5-5`; set `UNWRAP_AI_MODEL` to choose another.
4. Check it: open `/api/health` on your site (the server is running), then `/api/health?ai=1` (one real AI call; `"ai": "works"` means the roasts are live).

## Layout

| Path | What |
|---|---|
| `netlify/server/index.ts` | Netlify Server entry: config (`/api/*`, one instance) and WebSocket upgrade |
| `netlify/server/app.js` | The API: wrap, start, fail, unwrap, status, live |
| `netlify/server/live.js` | Live rooms (giver watches, reactions) |
| `netlify/server/ai.js` | Drawing roast and guess judging, with canned fallback |
| `netlify/server/shop.js` | Shop links |
| `src/puzzle/` | Jigsaw engine: piece shapes (pure, tested) and the canvas game |
| `src/draw.js` | Drawing pad on wrapping-paper background |
| `src/screens/` | Home, wrap flow, unwrap flow, live watch |
