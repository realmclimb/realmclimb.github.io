import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assemble, relief, bounce, rowAt, STONE, trestle, Shape } from '../../render/bridge_base.mjs'

const bump = relief(new Uint8Array(readFileSync(new URL('../../render/bridge_stone.bin', import.meta.url))), 256, 130)
const ground = (x, y) => 10 - Math.max(0, 30 - Math.abs(x - 600)) * 0.5 - (y - 550) * 0.1
const plan = { at: [600, 550, 10], reach: 30, seed: 3, ends: [{ at: [570, 550], dir: [1, 0], len: 4, half: 2.85, top: () => 9.7 }, { at: [630, 550], dir: [-1, 0], len: 4, half: 2.85, top: () => 9.7 }], ramps: [{ at: [570, 550], dir: [-1, 0], len: 5, half: 2.5, top: (s) => 10.2 - s * 0.3 }], piers: [{ at: [590, 550], u: [1, 0], n: [0, 1], under: 9.7, half: 2.6 }, { at: [600, 550], u: [1, 0], n: [0, 1], under: 9.7, half: 2.6 }] }
const wet = (x, y) => (ground(x, y) < 1 ? 1 : -1e9)

test('橋底：近遠兩級的頂點、貼圖座標、索引都有效', () => {
  for (const fine of [true, false]) {
    const p = assemble(plan, bump, { ground, wet, fine })
    for (const s of [p.stone, p.timber]) {
      assert.ok(s.idx.length && s.idx.every((i) => i < s.n))
      assert.ok(s.pos.every(Number.isFinite))
      assert.ok(s.uv.every((v) => v > -0.001 && v < 1.001))
    }
  }
  const a = assemble(plan, bump, { ground, wet, fine: true }), b = assemble(plan, bump, { ground, wet, fine: false })
  assert.ok(b.stone.idx.length < a.stone.idx.length / 5 && b.timber.idx.length < a.timber.idx.length / 6)
})
test('橋底不高過橋面底，樑剛好頂住橋板', () => {
  const p = assemble({ ...plan, ramps: [] }, bump, { ground, wet, fine: true })
  for (const s of [p.stone, p.timber]) { let top = -1e9; for (let i = 1; i < s.pos.length; i += 3) top = Math.max(top, s.pos[i]); assert.ok(top <= 9.7 + 0.04, String(top)); assert.ok(top > 9.55) }
})
test('每一根柱腳都埋進最低的地面，斜坡上不懸空', () => {
  const s = new Shape(), r = new Shape(), steep = (x, y) => 5 - (y - 550) * 1.6
  trestle(s, r, { at: [600, 550], u: [1, 0], n: [0, 1], under: 14, half: 2.6, ground: steep, wet: () => -1e9, fine: true, seed: 1 })
  for (const side of [-1, 1]) {
    let low = 1e9, y = 0
    for (let i = 0; i < s.pos.length; i += 3) { const Y = 550 - s.pos[i + 2]; if (Math.sign(Y - 550) === side && s.pos[i + 1] < low) { low = s.pos[i + 1]; y = Y } }
    assert.ok(low < steep(600, y) - 0.8, `${low} ${steep(600, y)}`)
  }
})
test('石面取樣上下左右都接得起來', () => {
  for (let d = 0; d < 12; d += 0.01) assert.ok(Math.abs(rowAt(d + 0.01) - rowAt(d)) < 2 || d < 2.7)
  for (let x = 0; x < 3000; x += 7) { const q = bounce(x, ...STONE.mid); assert.ok(q >= STONE.mid[0] && q <= STONE.mid[1]) }
})
test('攀繩貼著坡面不穿進地裡，兩端都有木樁', () => {
  const slope = (x, y) => 20 + (y - 884) * 1.4 + Math.sin(y * 0.7) * 1.5
  const p = assemble({ at: [454, 900, 40], reach: 30, seed: 2, ends: [], ramps: [], piers: [], climbs: [{ low: [454, 884], high: [455, 918] }] }, bump, { ground: slope, wet, fine: true })
  let near = 0
  for (let i = 0; i < p.timber.pos.length; i += 3) { const X = p.timber.pos[i] + 600, Y = 550 - p.timber.pos[i + 2], h = p.timber.pos[i + 1]; if (Y > 886 && Y < 916) { assert.ok(h > slope(X, Y) - 0.15); near++ } }
  assert.ok(near > 500)
})
