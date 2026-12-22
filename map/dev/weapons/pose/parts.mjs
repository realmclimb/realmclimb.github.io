// 把程式產生的零件（盾帶、弦、箭）換進錄影檔，不必重錄。用法：node parts.mjs 原錄影.json.gz 新錄影.json.gz sh
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { straps } from '../../animation/weapon_strap.mjs'
const T = createRequire(import.meta.url)('three'), [src, out, kind] = process.argv.slice(2), d = JSON.parse(gunzipSync(readFileSync(src)))
export function flatten(root, parent) {
  root.updateMatrixWorld(true)
  const list = []
  root.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry, p = g.attributes.position, c = o.material.color
    list.push({ name: root.name || parent, parent, local: o.matrixWorld.toArray(), pos: Array.from(p.array, (x) => +x.toFixed(6)), col: Array.from({ length: p.count }, () => [c.r ** 2.2, c.g ** 2.2, c.b ** 2.2].map((x) => +x.toFixed(3))).flat(), idx: g.index ? Array.from(g.index.array) : [...Array(p.count).keys()] })
  })
  return list
}
if (kind === 'sh') { d.meshes = d.meshes.filter((m) => m.name !== 'trial-shield' && m.name !== 'shieldStrap'); const s = straps(T); d.meshes.push(...flatten(s, 'trial-shield')) }
writeFileSync(out, gzipSync(JSON.stringify(d), { level: 4 }))
console.log(out, d.meshes.map((m) => m.name + '×' + m.pos.length / 3).join(' '))
