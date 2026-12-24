// 把遊戲裡真正的手（張開、握緊兩份頂點）存進錄影檔，touch.py 才能照每一格的握緊程度算出手的表面。
// 錄影檔的手只有錄下那一刻的形狀，而且指骨沒跟著彎，拿來量握柄會多出約 1 公分的假穿插。
// 用法：node palms.mjs 錄影.json.gz … （檔名是 shm、bof 這種，直接改寫原檔）
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { createRequire } from 'node:module'
globalThis.document ??= {}; globalThis.window ??= {}
const { hands } = await import('../../animation/weapon_trial.mjs')
const need = createRequire(import.meta.url), T = need('three'), D = need('../../../cc/meshopt_decoder.js'); await D.ready
const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
function base(sex) {
  const dir = new URL('../../../cc/', import.meta.url), g = JSON.parse(readFileSync(new URL(`base_${sex}.json`, dir))), raw = readFileSync(new URL(g.buffers[0].uri?.startsWith('data:') || !g.buffers[0].uri ? `base_${sex}.bin` : g.buffers[0].uri.split('?')[0], dir))
  return (n) => {
    const a = g.accessors[n], v = g.bufferViews[a.bufferView], e = v.extensions?.EXT_meshopt_compression, C = TYPES[a.componentType], k = WIDE[a.type], step = v.byteStride || k * C.BYTES_PER_ELEMENT
    let b = raw.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)
    if (e) { const o = new Uint8Array(e.count * e.byteStride); D.decodeGltfBuffer(o, e.count, e.byteStride, new Uint8Array(raw.subarray(e.byteOffset || 0, (e.byteOffset || 0) + e.byteLength)), e.mode, e.filter); b = o }
    const out = new C(a.count * k), w = new DataView(b.buffer, b.byteOffset, b.byteLength), get = { 1: 'getUint8', 2: 'getUint16', 4: C === Float32Array ? 'getFloat32' : 'getUint32' }[C.BYTES_PER_ELEMENT], S = C.BYTES_PER_ELEMENT
    for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) out[i * k + j] = w[get]((a.byteOffset || 0) + i * step + j * S, true)
    return out
  }
}
for (const file of process.argv.slice(2)) {
  const name = basename(file).slice(0, 3), d = JSON.parse(gunzipSync(readFileSync(file))), m = d.meshes.find((x) => x.name === 'Mesh_0'), sex = name[2]
  const read = base(sex), g = JSON.parse(readFileSync(new URL(`../../../cc/base_${sex}.json`, import.meta.url))), at = g.meshes[0].primitives[0].attributes, geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(read(at.POSITION), 3)); geo.setAttribute('normal', new T.BufferAttribute(read(at.NORMAL), 3)); geo.setAttribute('skinIndex', new T.BufferAttribute(Uint16Array.from(read(at.JOINTS_0)), 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(read(at.WEIGHTS_0), 4)); geo.setIndex(m.idx)
  const M = (a) => new T.Matrix4().fromArray(a), inv = m.inv.map(M), bones = m.bones.map((n) => Object.assign(new T.Bone(), { name: n })), of = Object.fromEntries(m.bones.map((n, i) => [n, i])), root = new T.Group(), short = {}
  m.bones.forEach((n, i) => { const up = of[d.parents[d.bones.indexOf(n)]], w = inv[i].clone().invert(); (up === undefined ? root : bones[up]).add(bones[i]); (up === undefined ? w : inv[up].clone().multiply(w)).decompose(bones[i].position, bones[i].quaternion, bones[i].scale); short[n.replace('mixamorig', '')] = bones[i] })
  const body = new T.SkinnedMesh(geo); body.name = 'Mesh_0'; root.add(body); body.bind(new T.Skeleton(bones, inv), M(m.bind)); root.updateMatrixWorld(true)
  const grip = hands(T, root, short, sex, name.slice(0, 2), body), pos = body.geometry.attributes.position.array, take = (t) => { for (const h of grip) h(t); return Float32Array.from(pos) }
  const open = take(0), shut = take(1), si = body.geometry.attributes.skinIndex.array, sw = body.geometry.attributes.skinWeight.array
  // 身體其他部分照錄影（脖子有臉型微調）；手沒重算錯的話，握緊時要和錄影完全相同
  const hand = Array.from({ length: pos.length / 3 }, (_, i) => { const n = m.bones[si[4 * i]]; return /Hand/.test(n) ? (n.includes('Left') ? 1 : 2) : 0 }), round = (x) => +x.toFixed(6), old = m.pos
  // 錄影那一刻的手停在張開與握緊之間的某一處：求出是哪一處，沒重算錯的話每個頂點都要落在上面
  const say = [1, 2].map((side) => { let up = 0, low = 0, far = 0
    const each = (f) => { for (let i = 0; i < pos.length; i++) if (hand[(i / 3) | 0] === side) f(old[i] - open[i], shut[i] - open[i]) }
    each((a, b) => { up += a * b; low += b * b }); each((a, b) => { far = Math.max(far, Math.abs(a - (up / low) * b)) })
    if (far > 2e-5) throw Error(name + ' 的手與錄影差 ' + far + ' 公尺，不能用')
    return `${side === 1 ? '左' : '右'}手錄影時握緊 ${(up / low).toFixed(2)}` })
  const keep = (list) => Array.from(list, (x, i) => (hand[(i / 3) | 0] ? round(x) : old[i]))
  Object.assign(m, { open: keep(open), pos: keep(shut), hand, si: Array.from(si), sw: Array.from(sw, (x) => +x.toFixed(4)) })
  writeFileSync(file, gzipSync(JSON.stringify(d), { level: 4 })); console.log(name, say.join('、'), '（逐點吻合）')
}
