// Storage for gifts. On Netlify it uses Netlify Blobs. In local dev and tests
// (UNWRAP_LOCAL_STORE=1) it keeps everything in memory.

import { getStore } from '@netlify/blobs'

/**
 * @typedef {object} GiftStore
 * @property {(key: string) => Promise<any | null>} getJSON
 * @property {(key: string, value: any) => Promise<void>} setJSON
 * @property {(key: string) => Promise<Uint8Array | null>} getBytes
 * @property {(key: string, bytes: Uint8Array) => Promise<void>} setBytes
 */

/** @returns {GiftStore} */
export function memoryStore() {
  const map = new Map()
  return {
    async getJSON(key) {
      return map.has(key) ? structuredClone(map.get(key)) : null
    },
    async setJSON(key, value) {
      map.set(key, structuredClone(value))
    },
    async getBytes(key) {
      return map.get(key) ?? null
    },
    async setBytes(key, bytes) {
      map.set(key, bytes)
    },
  }
}

/** @returns {GiftStore} */
export function blobStore() {
  const store = getStore({ name: 'unwrap-it', consistency: 'strong' })
  return {
    async getJSON(key) {
      return (await store.get(key, { type: 'json' })) ?? null
    },
    async setJSON(key, value) {
      await store.setJSON(key, value)
    },
    async getBytes(key) {
      const buf = await store.get(key, { type: 'arrayBuffer' })
      return buf ? new Uint8Array(buf) : null
    },
    async setBytes(key, bytes) {
      await store.set(key, bytes.slice().buffer)
    },
  }
}

/** @type {GiftStore | null} */
let current = null

export function defaultStore() {
  if (!current) current = process.env.UNWRAP_LOCAL_STORE === '1' ? memoryStore() : blobStore()
  return current
}
