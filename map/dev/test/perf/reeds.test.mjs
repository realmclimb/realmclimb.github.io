import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import T from 'three'
import { choose, RANGE, REACH, createReeds } from '../../render/reeds.mjs'
const root = new URL('../../../', import.meta.url)

test('蘆葦點位：每次一樣、不超過上限、不種在禁止的地方、彼此不重疊', () => {
  const pts = []
  for (let x = 0; x < 80; x += 2.3) for (let y = 0; y < 80; y += 2.9) pts.push([x, y, 0.2])
  const place = (x, y) => (x < 30 ? null : 0.2), ok = pts.filter((p) => place(p[0], p[1]) !== null), noise = (x) => (x > 50 ? 0.65 : 0.45)
  const a = choose(ok, noise, place), b = choose(ok, noise, place)
  assert.deepEqual(a, b)
  assert.ok(a.length > 100 && a.every((p) => p[0] >= 30))
  assert.ok(a.filter((p) => p[0] > 50).length > a.filter((p) => p[0] <= 50).length * 4, '雜訊高的地方要成片')
  for (let i = 0; i < a.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(a[i][0] - a[j][0], a[i][1] - a[j][1]) >= 0.8)
  assert.equal(choose(ok, () => 0.9, place, 50).length, 50, '不能超過上限')
  const far = choose(ok, noise, place, 2600, (x, y, r) => Math.hypot(x - 60, y - 40) >= r + 0.2)
  assert.ok(far.length > 100 && far.every((p) => Math.hypot(p[0] - 60, p[1] - 40) >= REACH[p[3]] * p[4] + 0.2), '莖葉不能伸進柱子')
})
test('模型檔大小與零件表一致，三級距離由近到遠', async () => {
  const raw = await readFile(new URL('dev/render/reed.bin', root)), src = await readFile(new URL('dev/render/reeds.mjs', root), 'utf8')
  const parts = JSON.parse(src.match(/const PARTS = (\[.*\])/)[1].replace(/'/g, '"')), verts = +src.match(/const VERTS = (\d+)/)[1], last = parts.at(-1)
  assert.equal(last[1] + last[2], verts)
  assert.equal(raw.length, verts * 20 + (last[3] + last[4]) * 2)
  const idx = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), verts * 20)
  for (const [n, , vn, i0, c] of parts) for (let i = i0; i < i0 + c; i++) assert.ok(idx[i] < vn, n)
  assert.doesNotMatch(src, /cameraPosition(?!、|。| )[,)]/, 'MeshLambert 拿不到 cameraPosition')
  const xyz = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + verts * 12))
  for (const [n, v0, vn] of parts.slice(0, 6)) {
    let far = 0
    for (let i = v0; i < v0 + vn; i++) far = Math.max(far, Math.hypot(xyz[i * 3], xyz[i * 3 + 2]))
    assert.ok(far <= REACH['abc'.indexOf(n[0])], n + ' 外伸 ' + far)
  }
  for (const r of Object.values(RANGE)) assert.ok(r[0] < r[1] && r[1] < r[2])
})

async function make(points) {
  const raw = await readFile(new URL('dev/render/reed.bin', root)), keep = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) })
  class Loader { async loadAsync() { return new T.Texture() } }
  const cam = new T.PerspectiveCamera(55, 16 / 9, 0.1, 2000)
  const look = (x, z, tx, tz) => { cam.position.set(x, 3, z); cam.lookAt(tx, 1, tz); cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert() }
  try { return { fx: await createReeds({ ...T, TextureLoader: Loader }, new T.Scene(), cam, points), cam, look } } finally { globalThis.fetch = keep }
}
const row = []
for (let i = 0; i < 40; i++) for (let j = 0; j < 20; j++) row.push([600 + (i - 20) * 6, 550 + j * 9, 0, (i + j) % 3, 1, 0])
const level = (fx, k) => fx.stats().slice(k * 3, k * 3 + 3).reduce((a, b) => a + b, 0)

test('關霧時眼前仍是近景模型；全圖俯瞰只排一次遠景，離開後立刻恢復', async () => {
  const { fx, look } = await make(row)
  look(0, 8, 0, -100)
  fx.update(null, false, true)
  assert.ok(level(fx, 0) > 0 && level(fx, 1) > 0 && level(fx, 2) > 0)
  const far = level(fx, 2)
  fx.update(null, false, false)
  fx.update(null, false, true)
  assert.equal(level(fx, 2), far)
  fx.quality('low'); fx.update(null, false, false)
  const near = level(fx, 2)
  fx.update(null, false, true)
  assert.ok(level(fx, 2) > near, '鏡頭不動時切換霧效也要重算')
  fx.quality('high')
  let calls = 0
  for (const m of fx.batches) { const f = m.setMatrixAt; m.setMatrixAt = function (...a) { calls++; return f.apply(this, a) } }
  fx.update(null, true, true)
  assert.deepEqual([level(fx, 0), level(fx, 1), level(fx, 2)], [0, 0, row.length])
  assert.equal(calls, row.length)
  for (let i = 0; i < 5; i++) { look(i * 50, 8, 0, -100); fx.update(null, true, true) }
  assert.equal(calls, row.length, '俯瞰時每幀重排')
  look(0, 8, 0, -100)
  fx.update(null, false, false)
  assert.ok(level(fx, 0) > 0)
})
test('直式切橫式要重算；換級區兩級都畫，淡入淡出範圍前後相接', async () => {
  const { fx, cam, look } = await make(row)
  cam.aspect = 9 / 16; cam.updateProjectionMatrix(); look(0, 8, 0, -100); fx.update(null)
  const a = fx.stats().reduce((x, y) => x + y, 0)
  cam.aspect = 16 / 9; cam.updateProjectionMatrix(); fx.update(null)
  assert.ok(fx.stats().reduce((x, y) => x + y, 0) > a * 1.3, '兩側漏畫')
  for (const q of Object.keys(RANGE)) {
    fx.quality(q); fx.update(null)
    const f = fx.materials.map((m) => m.userData.fade.value)
    assert.deepEqual([f[0].z, f[0].w, f[1].z, f[1].w], [f[1].x, f[1].y, f[2].x, f[2].y])
    // 視野正中央每一叢在自己的距離至少有一級完整或兩級互補，不能兩級都沒畫
    const seen = new Set()
    for (let i = 0; i < 9; i++) for (let k = 0, v = new T.Vector3(), m = new T.Matrix4(); k < fx.batches[i].count; k++) { fx.batches[i].getMatrixAt(k, m); v.setFromMatrixPosition(m); seen.add(((i / 3) | 0) + '|' + v.x + '|' + v.z) }
    for (const it of fx.items) {
      const d = cam.position.distanceTo(it.sphere.center), c = it.sphere.center
      if (Math.abs(c.x) > 6 || d > RANGE[q][2] || c.z > 0) continue
      for (let l = 0; l < 3; l++) if (d > f[l].x && d < f[l].w) assert.ok(seen.has(l + '|' + c.x + '|' + c.z), q + ' ' + l + ' ' + d)
    }
  }
})
