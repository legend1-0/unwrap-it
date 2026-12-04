// Shared bits of UI: the logo, the header and the gentle snow.

const PIECE =
  'M0 0L6.48 0C7.2 0 7.38 -1.26 6.84 -2.34C5.94 -4.32 7.02 -5.76 9 -5.76C10.98 -5.76 12.06 -4.32 11.16 -2.34C10.62 -1.26 10.8 0 11.52 0L18 0L18 6.48C18 7.2 19.26 7.38 20.34 6.84C22.32 5.94 23.76 7.02 23.76 9C23.76 10.98 22.32 12.06 20.34 11.16C19.26 10.62 18 10.8 18 11.52L18 18L11.52 18C10.8 18 10.62 16.74 11.16 15.66C12.06 13.68 10.98 12.24 9 12.24C7.02 12.24 5.94 13.68 6.84 15.66C7.38 16.74 7.2 18 6.48 18L0 18L0 11.52C0 10.8 1.26 10.62 2.34 11.16C4.32 12.06 5.76 10.98 5.76 9C5.76 7.02 4.32 5.94 2.34 6.84C1.26 7.38 0 7.2 0 6.48L0 0Z'

/** The gift-box logo. Parts have classes so CSS can animate the lid and piece. */
export function logo(size = 32, cls = '') {
  return `<svg class="logo-mark ${cls}" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <g class="lm-box"><rect x="7" y="31" width="40" height="27" rx="6" fill="#D63A26"/><rect x="24" y="31" width="6" height="27" fill="#F2B705"/></g>
    <g class="lm-lid"><g transform="rotate(-12 4 33)">
      <rect x="3" y="22" width="48" height="11" rx="4" fill="#EC5A45"/><rect x="24" y="22" width="6" height="11" fill="#F7C83A"/>
      <path d="M27 22c-3-7-11-8-10-2 0.5 2.5 5 2.5 10 2zM27 22c3-7 11-8 10-2-0.5 2.5-5 2.5-10 2z" fill="#F2B705"/>
    </g></g>
    <g class="lm-piece"><path transform="translate(44 6) rotate(18) scale(0.78)" d="${PIECE}" fill="#1B8A5A"/></g>
  </svg>`
}

/** A puzzle piece shape on its own, for decoration. */
export function piece(size = 24, color = '#1B8A5A') {
  return `<svg width="${size}" height="${size}" viewBox="-6 -6 30 30" aria-hidden="true"><path d="${PIECE}" fill="${color}"/></svg>`
}

/** Top bar with the logo. Pass `back` for a back button on the left. */
export function brandBar({ back = false, right = '' } = {}) {
  return `<header class="brandbar">
    ${back ? '<button class="icon-btn" id="back" aria-label="Back"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' : ''}
    <a class="brand" href="/" data-nav>${logo(30)}<span>Unwrap&nbsp;It</span></a>
    <div class="brandbar-right">${right}</div>
  </header>`
}

/** A few slow snowflakes. Light touch, and off for reduced motion. */
export function snow(count = 14) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return ''
  let out = '<div class="snow" aria-hidden="true">'
  for (let i = 0; i < count; i++) {
    const left = Math.round(Math.random() * 100)
    const size = 3 + Math.round(Math.random() * 4)
    const dur = 9 + Math.random() * 9
    const delay = -Math.random() * dur
    out += `<i style="left:${left}%;width:${size}px;height:${size}px;animation-duration:${dur.toFixed(1)}s;animation-delay:${delay.toFixed(1)}s"></i>`
  }
  return out + '</div>'
}
