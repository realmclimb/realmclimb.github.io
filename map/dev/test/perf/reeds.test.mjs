import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { choose, RANGE } from '../../render/reeds.mjs'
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
  assert.ok(choose(ok, () => 0.9, place, 50).length < 60)
})
test('模型檔大小與零件表一致，三級距離由近到遠', async () => {
  const raw = await readFile(new URL('dev/render/reed.bin', root)), src = await readFile(new URL('dev/render/reeds.mjs', root), 'utf8')
  const parts = JSON.parse(src.match(/const PARTS = (\[.*\])/)[1].replace(/'/g, '"')), verts = +src.match(/const VERTS = (\d+)/)[1], last = parts.at(-1)
  assert.equal(last[1] + last[2], verts)
  assert.equal(raw.length, verts * 20 + (last[3] + last[4]) * 2)
  const idx = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), verts * 20)
  for (const [n, , vn, i0, c] of parts) for (let i = i0; i < i0 + c; i++) assert.ok(idx[i] < vn, n)
  for (const r of Object.values(RANGE)) assert.ok(r[0] < r[1] && r[1] < r[2])
})
