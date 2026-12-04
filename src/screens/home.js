import { esc, myGifts } from '../lib.js'
import { brandBar, logo, piece, snow } from '../ui.js'

export function renderHome(root) {
  const gifts = myGifts.list()
  root.innerHTML = `
    ${snow()}
    <section class="screen home">
      ${brandBar()}

      <div class="hero">
        <div class="hero-art">
          ${logo(168, 'hero-logo')}
          <span class="float f1">${piece(26, '#2F6BFF')}</span>
          <span class="float f2">${piece(20, '#F2B705')}</span>
          <span class="float f3">${piece(16, '#D63A26')}</span>
        </div>
        <h1>Draw the gift.<br/><em>Badly.</em></h1>
        <p class="lead">Your friend gets <b>2 minutes</b> to solve a 20-piece puzzle of your drawing. Win, and they find out what it is and where to buy it.</p>
        <div class="hero-cta">
          <a class="btn primary big" href="/?wrap" data-nav>Wrap a gift</a>
          <a class="btn ghost big" href="/?demo" data-nav>Try a demo puzzle</a>
        </div>
      </div>

      <ol class="steps-3">
        <li><span class="n">1</span><div><b>Draw it</b><p>Pick their gift and draw it. The AI roasts your art.</p></div></li>
        <li><span class="n">2</span><div><b>Send it</b><p>They get 20 pieces and 2 minutes. Watch live and heckle.</p></div></li>
        <li><span class="n">3</span><div><b>Unwrap it</b><p>They see the real gift, with a link to shop it.</p></div></li>
      </ol>

      ${
        gifts.length
          ? `<section class="mine">
              <h2>Gifts you wrapped</h2>
              <ul>${gifts
                .map(
                  (g) => `<li>
                    <span class="mine-icon">${logo(26)}</span>
                    <div><b>${esc(g.giftName)}</b><span>for ${esc(g.to)}</span></div>
                    <a class="btn small" href="/?watch=${esc(g.id)}&key=${esc(g.key)}" data-nav>Watch</a>
                  </li>`,
                )
                .join('')}</ul>
            </section>`
          : ''
      }
      <footer class="foot">Made for Netlify Unwrapped · Happy holidays ✨</footer>
    </section>`
}
