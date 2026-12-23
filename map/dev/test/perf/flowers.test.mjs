import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { scatter, RANGE, REACH } from '../../render/flowers.mjs'
const root = new URL('../../../', import.meta.url)

test('花叢檔大小與零件表一致，外伸範圍正確', async () => {
  const raw = await readFile(new URL('dev/render/flower.bin', root)), src = await readFile(new URL('dev/render/flowers.mjs', root), 'utf8')
  const parts = JSON.parse(src.match(/const PARTS = (\[.*\])/)[1].replace(/'/g, '"')), verts = +src.match(/const VERTS = (\d+)/)[1], last = parts.at(-1)
  assert.equal(last[1] + last[2], verts)
  assert.equal(raw.length, verts * 20 + (last[3] + last[4]) * 2)
  const xyz = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + verts * 12))
  for (const [n, v0, vn] of parts.slice(0, 3)) { let far = 0; for (let i = v0; i < v0 + vn; i++) far = Math.max(far, Math.hypot(xyz[i * 3], xyz[i * 3 + 2])); assert.ok(far <= REACH['abc'.indexOf(n)] + 0.005, n + far) }
  for (const r of Object.values(RANGE)) assert.ok(r[0] < r[1] && r[1] < r[2])
})
test('花叢點位：每次一樣、不重疊、不種在禁止的地方、城裡不長、成片', () => {
  const o = { width: 400, depth: 400, region: (x) => (x < 100 ? 0 : x < 250 ? 11 : 9), noise: (x, y) => 0.5 + 0.3 * Math.sin(x / 20) * Math.cos(y / 17), place: (x, y) => (y < 80 ? null : 1), extra: [[200, 200], [50, 200]] }
  const a = scatter(o)
  assert.deepEqual(a, scatter(o))
  assert.ok(a.length > 300)
  assert.ok(a.every((p) => p[0] >= 98 - 4 && p[1] >= 80))
  for (let i = 0; i < a.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(a[i][0] - a[j][0], a[i][1] - a[j][1]) >= 0.95)
  assert.ok(new Set(a.map((p) => p[3])).size === 3)
  assert.equal(scatter({ ...o, max: 40 }).length, 40)
})
