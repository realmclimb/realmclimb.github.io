// 只保存可重算的公開資料。每個槽位覆寫舊版，讀寫失敗一律回原算法。
const base = new URL('../../', import.meta.url)
async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2,'0')).join('')
}

export function derived(name, storage = globalThis) {
  const db = (async () => {
    try { return await storage.caches.open('rc-derived:' + base.pathname + name) } catch { return null }
  })()
  const url = key => new URL('.derived/' + key, base).href
  return {
    async get(key, version) {
      try {
        const cache = await db
        if (!cache) return
        const hit = await cache.match(url(key))
        if (!hit || hit.headers.get('x-source') !== version) return
        const bytes = new Uint8Array(await hit.arrayBuffer())
        if (await digest(bytes) === hit.headers.get('x-check')) return bytes
      } catch {}
    },
    async put(key, version, bytes) {
      try {
        const cache = await db
        if (!cache) return
        const headers = { 'x-source':version, 'x-check':await digest(bytes) }
        await cache.put(url(key), new Response(bytes, { headers }))
      } catch {}
    },
  }
}

const view = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
const size = arrays => arrays.reduce((n,a) => n+a.byteLength, 0)
export function pack(arrays) {
  const bytes = new Uint8Array(size(arrays))
  let offset = 0
  for (const a of arrays) {
    bytes.set(view(a), offset)
    offset += a.byteLength
  }
  return bytes
}

export function restore(bytes, arrays) {
  if (!bytes || bytes.length !== size(arrays)) return false
  let offset = 0
  for (const a of arrays) {
    view(a).set(bytes.subarray(offset, offset+a.byteLength))
    offset += a.byteLength
  }
  return true
}
