// 背景執行緒預抓：抓到的進快取、抓不到或開不起來都要退回一般下載，同一檔不重複抓。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, webcrypto } from 'node:crypto'
import { modelCache } from '../../render/model_cache.mjs'
globalThis.crypto ??= webcrypto
const body = 'mesh', hash = createHash('sha256').update(body).digest('hex').slice(0, 16)
function world() {
  const box = new Map(), net = []
  const store = {
    keys: async () => [], match: async (k) => box.has(k) ? new Response(box.get(k)) : undefined,
    put: async (k, r) => { box.set(k, await r.arrayBuffer()) }, delete: async () => true,
  }
  globalThis.caches = { open: async () => store }
  globalThis.fetch = async (u) => { net.push(String(u)); return new Response(body) }
  return { box, net }
}
for (const mode of ['成功', '抓壞', '開不起來'])
  test('近景預抓' + mode + '，正式請求都拿得到內容', async () => {
    const { box, net } = world()
    let ended = 0
    globalThis.Worker = class {
      constructor() { if (mode === '開不起來') throw Error('blocked') }
      postMessage({ list }) {
        setTimeout(() => {
          for (const [path, key] of list) {
            if (mode === '成功') box.set(key, Buffer.from(body))
            this.onmessage({ data: [path, mode === '成功' ? 4 : 0] })
          }
        }, 5)
      }
      terminate() { ended++ }
    }
    const api = await modelCache({ 'm/a.bin': hash })
    api.prime(['m/a.bin', 'm/a.bin', 'm/unknown.bin'])
    const [a, b] = await Promise.all([api.request('m/a.bin'), api.request('m/a.bin')])
    assert.equal(await a.text(), body); assert.equal(await b.text(), body)
    assert.equal(net.length, mode === '成功' ? 0 : 1)
    assert.equal(ended, mode === '開不起來' ? 0 : 1)
  })

test('動作模組預載清單和實際的靜態相依一致', async () => {
  const { readFileSync } = await import('node:fs')
  const dir = new URL('../../animation/', import.meta.url), seen = new Set()
  const walk = (name) => {
    if (seen.has(name)) return
    seen.add(name)
    for (const m of readFileSync(new URL(name + '.mjs', dir), 'utf8').matchAll(/(?:^|\n)\s*(?:import|export)\s*(?:[^'"()]*?from\s*)?['"]\.\/([^'"]+)\.mjs[^'"]*['"]/g)) walk(m[1])
  }
  walk('motion_v2')
  const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  const list = html.match(/for\(const f of '([^']+)'\.split\(' '\)\)\{\n const to=rcAliases/)[1].split(' ')
  assert.deepEqual([...list].sort(), [...seen].sort())
  for (const f of list) assert.ok(html.includes('"./dev/animation/' + f + '.mjs":'), f)
})
