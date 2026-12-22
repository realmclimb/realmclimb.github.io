// 從完整的碰撞資料裁出幾個場地給回歸測試用。node crop.mjs 完整.json.gz 輸出.json.gz x,y,半徑 [x,y,半徑…]
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
const [, , src, dst, ...areas] = process.argv
const A = areas.map((a) => a.split(',').map(Number)), D = JSON.parse(gunzipSync(readFileSync(src))), O = D.objs, root = O[D.r.$]
const near = (x, y, pad) => A.some(([a, b, r]) => Math.hypot(x - a, y - b) < r + pad)
// 地形高度、坡度：場地外填 0
for (const k of ['G', 'SL']) {
  const o = O[root[k].$], f = new Float32Array(new Uint8Array(Buffer.from(o.b, 'base64')).buffer)
  for (let i = 0; i < f.length; i++) if (!near((i % 481) * 2.5, Math.floor(i / 481) * 2.5, 6)) f[i] = 0
  o.b = Buffer.from(f.buffer).toString('base64')
}
for (const [k, c] of [['COLS', 8], ['CVG', 16], ['rockGrid', 16]]) { const o = O[root[k].$]; o.$m = o.$m.filter(([key]) => near((Math.floor(key / 1000) + 0.5) * c, ((key % 1000) + 0.5) * c, c)) }
for (const k of ['WALK', 'PLAZA']) { const i = root[k].$; O[i] = O[i].filter((v) => { const w = O[v.$]; return near(w.x, w.y, w.r ?? Math.hypot(w.hl, w.hw)) }) }
// 丟掉用不到的物件，重新編號
const map = new Map(), out = []
const walk = (v) => {
  if (!v || typeof v !== 'object' || '$n' in v) return v
  if (map.has(v.$)) return { $: map.get(v.$) }
  const id = out.length, o = O[v.$]
  map.set(v.$, id); out.push(null)
  out[id] = o === null || o.$t ? o : o.$m ? { $m: o.$m.map(([k, x]) => [k, walk(x)]) } : Array.isArray(o) ? o.map(walk) : Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)]))
  return { $: id }
}
const r = walk(D.r), z = gzipSync(JSON.stringify({ r, objs: out }), { level: 9 })
writeFileSync(dst, z)
console.log((z.length / 1024).toFixed(0) + ' KB')
