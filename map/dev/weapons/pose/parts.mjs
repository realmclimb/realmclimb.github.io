// 把程式產生的零件（盾帶、弦、箭）換進錄影檔，不必重錄。用法：node parts.mjs 原錄影.json.gz 新錄影.json.gz sh
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { handle } from '../../animation/weapon_grip.mjs'
import { arrow } from '../../animation/weapon_bow.mjs'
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
// 握柄收細（與 weapon_gear.mjs 相同）
export function slim(name, ...range) {
  const m = d.meshes.find((x) => x.name === name), root = new T.Group(), mid = new T.Group(), g = new T.BufferGeometry(), mesh = new T.Mesh(g)
  g.setAttribute('position', new T.Float32BufferAttribute(m.pos, 3))
  new T.Matrix4().fromArray(m.local).decompose(mesh.position, mesh.quaternion, mesh.scale)
  root.add(mid); mid.add(mesh); handle(T, root, ...range)
  m.pos = Array.from(mesh.geometry.attributes.position.array, (x) => +x.toFixed(6))
}
if (kind === 'sh') { slim('SW1', 0.02, -0.098, 0.052)
  d.meshes = d.meshes.filter((m) => m.name !== 'trial-shield' && m.name !== 'shieldStrap'); const s = straps(T); d.meshes.push(...flatten(s, 'trial-shield')) }
if (kind === 'bo') { d.meshes = d.meshes.filter((m) => m.name !== 'trial-bow' && m.name !== 'arrow'); d.meshes.push(...flatten(arrow(T), 'trial-arrow').map((m) => ({ ...m, name: 'arrow' }))) }
if (kind === 'st') slim('ST1', 0.02, -0.126, 0.36)
writeFileSync(out, gzipSync(JSON.stringify(d), { level: 4 }))
console.log(out, d.meshes.map((m) => m.name + '×' + m.pos.length / 3).join(' '))
