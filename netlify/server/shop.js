// Shop links. Search links always work and need no store account, so they are
// the default. A giver can also paste their own https link.

/** @typedef {'jumia' | 'konga' | 'amazon' | 'link'} StoreId */

export const STORES = {
  jumia: { label: 'Jumia', search: (q) => `https://www.jumia.com.ng/catalog/?q=${encodeURIComponent(q)}` },
  konga: { label: 'Konga', search: (q) => `https://www.konga.com/search?search=${encodeURIComponent(q)}` },
  amazon: { label: 'Amazon', search: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}` },
}

/**
 * Builds the shop link for a gift.
 * @param {{ giftName: string, store: StoreId, link?: string }} input
 * @returns {{ url: string, storeLabel: string } | { error: string }}
 */
export function shopLink({ giftName, store, link }) {
  if (store === 'link') {
    let url
    try {
      url = new URL(String(link || '').trim())
    } catch {
      return { error: 'That shop link does not look like a web address.' }
    }
    if (url.protocol !== 'https:') return { error: 'Shop links must start with https://' }
    if (url.href.length > 600) return { error: 'That shop link is too long.' }
    return { url: url.href, storeLabel: url.hostname.replace(/^www\./, '') }
  }
  const s = STORES[store]
  if (!s) return { error: 'Pick a store.' }
  return { url: s.search(giftName), storeLabel: s.label }
}
