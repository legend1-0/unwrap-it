import './styles.css'
import { renderHome } from './screens/home.js'
import { renderWrap } from './screens/wrap.js'
import { renderUnwrap } from './screens/unwrap.js'
import { renderWatch } from './screens/watch.js'
import { go } from './lib.js'

const app = document.getElementById('app')
let cleanup = null

function route() {
  cleanup?.()
  cleanup = null
  app.innerHTML = ''
  window.scrollTo(0, 0)
  const q = new URLSearchParams(location.search)
  if (q.get('g')) cleanup = renderUnwrap(app, q.get('g'))
  else if (q.has('demo')) cleanup = renderUnwrap(app, 'demo', { demo: true })
  else if (q.get('watch')) cleanup = renderWatch(app, q.get('watch'), q.get('key') || '')
  else if (q.has('wrap')) cleanup = renderWrap(app, { to: q.get('to') || '', from: q.get('from') || '' })
  else cleanup = renderHome(app)
}

// In-app links: <a data-nav href="..."> navigate without a page reload.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[data-nav]')
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return
  e.preventDefault()
  go(a.getAttribute('href'))
})

window.addEventListener('popstate', route)
window.addEventListener('app:navigate', route)
route()
