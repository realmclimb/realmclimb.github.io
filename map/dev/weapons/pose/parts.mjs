// 把程式產生的零件（盾帶、弦、箭）換進錄影檔，不必重錄。用法：node parts.mjs 原錄影.json.gz 新錄影.json.gz sh；法杖換模型：… st STA｜ST2｜ST3
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { handle } from '../../animation/weapon_grip.mjs'
import { arrow } from '../../animation/weapon_bow.mjs'
import { HANG, STAFF } from '../../animation/weapon_staff.mjs'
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
if (kind === 'sh') { slim('SW1', 0.02, -0.098, 0.062)
  d.meshes = d.meshes.filter((m) => m.name !== 'trial-shield' && m.name !== 'shieldStrap'); const s = straps(T); d.meshes.push(...flatten(s, 'trial-shield')) }
if (kind === 'bo') { d.meshes = d.meshes.filter((m) => m.name !== 'trial-bow' && m.name !== 'arrow'); d.meshes.push(...flatten(arrow(T), 'trial-arrow').map((m) => ({ ...m, name: 'arrow' }))) }
// 有的模型用 meshopt 壓縮（STA 就是）：先解開，照原本的位移排回同一塊
async function unpack(g) {
  const raw = Buffer.from(g.buffers[0].uri.split(',')[1], 'base64'), pack = 'EXT_meshopt_compression'
  if (!g.bufferViews.some((v) => v.extensions?.[pack])) return raw
  const D = createRequire(import.meta.url)('../../../cc/meshopt_decoder.js'), all = Buffer.alloc(Math.max(...g.bufferViews.map((v) => (v.byteOffset || 0) + v.byteLength))); await D.ready
  for (const v of g.bufferViews) { const e = v.extensions[pack], o = new Uint8Array(e.count * e.byteStride); D.decodeGltfBuffer(o, e.count, e.byteStride, new Uint8Array(raw.subarray(e.byteOffset || 0, (e.byteOffset || 0) + e.byteLength)), e.mode, e.filter); all.set(o, v.byteOffset || 0) }
  return all
}
// 讀 weapons/m 的量化 glTF，擺法與 weapon_gear.mjs 的 st 相同
async function staff(id) {
  const g = JSON.parse(readFileSync(new URL('../m/' + id + '.json', import.meta.url))), bin = await unpack(g), root = new T.Group(), mid = new T.Group()
  const get = (n) => { const a = g.accessors[n], v = g.bufferViews[a.bufferView], C = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType], k = { SCALAR: 1, VEC3: 3 }[a.type], w = C.BYTES_PER_ELEMENT, step = v.byteStride || k * w, max = a.normalized ? { 1: 127, 2: 32767 }[w] : 1, out = []
    for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) { const at = (v.byteOffset || 0) + (a.byteOffset || 0) + i * step + j * w; out.push(new C(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + w))[0] / max) }
    return out }
  root.name = id; mid.scale.setScalar(STAFF.length / 1.9); mid.rotation.x = Math.PI / 2; root.add(mid)
  for (const n of g.nodes) if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
    const b = new T.BufferGeometry(), m = new T.Mesh(b, new T.MeshBasicMaterial({ color: 0x9a7a50 })); b.setAttribute('position', new T.Float32BufferAttribute(get(p.attributes.POSITION), 3)); b.setIndex(get(p.indices))
    m.position.fromArray(n.translation || [0, 0, 0]); m.quaternion.fromArray(n.rotation || [0, 0, 0, 1]); m.scale.fromArray(n.scale || [1, 1, 1]); m.position.y -= STAFF.foot * (1.9 / STAFF.length) - 0.95; if (n !== g.nodes[0]) { b.computeBoundingBox(); const top = b.boundingBox.max.y; m.position.y += (top - top * HANG) * m.scale.y; m.scale.y *= HANG } // 布條、羽毛，和 weapon_gear.mjs 一樣
    mid.add(m)
  }
  handle(T, root, 0.02, -0.126, 0.36)
  return root
}
const id = process.argv[5]
if (kind === 'st' && id) { d.meshes = d.meshes.filter((m) => m.parent !== 'trial-staff'); d.meshes.push(...flatten(await staff(id), 'trial-staff')) }
else if (kind === 'st') slim('ST1', 0.02, -0.126, 0.36)
writeFileSync(out, gzipSync(JSON.stringify(d), { level: 4 }))
console.log(out, d.meshes.map((m) => m.name + '×' + m.pos.length / 3).join(' '))
