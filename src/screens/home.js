import { esc, go, myGifts } from '../lib.js'

export function renderHome(root) {
  const gifts = myGifts.list()
  root.innerHTML = `
    <section class="screen home">
      <header class="brand"><span class="logo" aria-hidden="true">🎁</span> Unwrap It</header>

      <div class="hero">
        <div class="hero-box" aria-hidden="true">
          <div class="box-lid"></div><div class="box-body"></div><div class="box-ribbon"></div>
          <span class="piece p1"></span><span class="piece p2"></span><span class="piece p3"></span>
        </div>
        <h1>Draw the gift.<br/><em>Badly.</em></h1>
        <p class="lead">Your friend gets <strong>2 minutes</strong> to solve a 20-piece puzzle of your drawing. Then they find out what it is, and where to buy it.</p>
        <button class="btn primary big" id="start">Wrap a gift</button>
      </div>

      <ol class="how">
        <li><span>✏️</span><div><b>Draw it</b><p>Pick their gift, then draw it as badly as you like. The AI will roast you.</p></div></li>
        <li><span>🧩</span><div><b>Send the puzzle</b><p>They get 20 pieces and a 2-minute timer. Watch them panic live.</p></div></li>
        <li><span>🛍️</span><div><b>Unwrap and shop</b><p>Solve it, guess it, see the real gift with a link to buy it.</p></div></li>
      </ol>

      ${
        gifts.length
          ? `<section class="mine">
              <h2>Gifts you wrapped</h2>
              <ul>${gifts
                .map(
                  (g) => `<li>
                    <div><b>${esc(g.giftName)}</b><span>for ${esc(g.to)}</span></div>
                    <a class="btn small" href="/?watch=${esc(g.id)}&key=${esc(g.key)}" data-nav>Watch</a>
                  </li>`,
                )
                .join('')}</ul>
            </section>`
          : ''
      }
      <footer class="foot">Made for Netlify Unwrapped 2026</footer>
    </section>`

  root.querySelector('#start').addEventListener('click', () => go('/?wrap'))
  root.querySelectorAll('[data-nav]').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault()
      go(a.getAttribute('href'))
    }),
  )
}
