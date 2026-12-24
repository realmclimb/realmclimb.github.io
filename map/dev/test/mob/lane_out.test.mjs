// 狹長走道掉頭：艾柏水門走道寬不到三公尺、兩邊有實體護欄，夜鉤猞身長四公尺多。
// 原本人站在牠背後時，牠在原地前後蹭二十秒一招都出不了。改成先退到（人堵在後面就跑到前面）寬的地方，轉過來再打。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadMap, compile, build, rng } from './navsim/world.mjs'

const here = (f) => new URL(f, import.meta.url)
const make = compile(readFileSync(process.env.PAGE || here('../../../index.html'), 'utf8')), base = loadMap(here('navsim/pins.json.gz'))
const X = 400, Y = 600, HALF = 1.48
// 平地上兩道護欄，走道沿 x 軸、中心在 (X, Y)、兩端各 half 公尺
function lane(half) {
  const rail = (s) => ({ x: X, y: Y + s * (HALF + 0.785), hl: half, hw: 0.785, c: 1, s: 0, top: 21.05, bot: 18 })
  return { G: base.G.slice().fill(20), SL: base.SL.slice().fill(0), solid: new Set([rail(1), rail(-1)]), COLS: new Map(), CVG: new Map(), rockGrid: new Map(), WALK: [], PLAZA: [], WALKERS: [], caps: base.caps, MOBS: base.MOBS }
}
function run(half, at, px, seconds = 14) {
  const old = Math.random
  Math.random = rng(7)
  try {
    const W = build(make, lane(half), { town: false, steps: 200 }), m = W.spawn('lynx', X + at, Y, Math.PI / 2), out = { first: null, turned: null, clip: 0, spin: 0, back: 0 }
    Object.assign(W.P, { X: X + px, Y, y: 20 })
    let flips = 0, dir = 0
    for (let i = 0; i < seconds * 60; i++) {
      const h = m.head, x = m.X
      W.step(1 / 60)
      const e = Math.atan2(W.P.X - m.X, W.P.Y - m.Y) - m.head, off = Math.abs(Math.atan2(Math.sin(e), Math.cos(e)))
      if (off < 0.5) out.turned ??= i / 60
      if (m.cb.st === 'wind') out.first ??= i / 60
      if (W.mobClipN(m.X, m.Y, m, m.head)) out.clip++
      out.spin = Math.max(out.spin, Math.abs(m.head - h) * 57.3)
      const v = (m.X - x) * 60
      if (out.first === null && Math.abs(v) > 0.4 && Math.sign(v) !== dir) (dir = Math.sign(v)), flips++
    }
    return { ...out, flips }
  } finally { Math.random = old }
}
test('對照：同樣的站位沒有護欄時，兩秒內就轉過來出手', () => {
  const r = run(0.01, 0, -5)
  assert.ok(r.first !== null && r.first < 2.5, JSON.stringify(r))
})
test('後面近處就有出口、人在外面：倒著走出去再轉', () => {
  const r = run(12, -8, -17)
  assert.ok(r.first !== null && r.first < 8, JSON.stringify(r))
  assert.equal(r.clip, 0)
  assert.ok(r.spin < 8 && r.flips <= 6, JSON.stringify(r))
})
test('人堵在背後：往前跑出去，轉過來再回頭', () => {
  const r = run(12, 0, -5)
  assert.ok(r.first !== null && r.first < 12, JSON.stringify(r))
  assert.equal(r.clip, 0)
  assert.ok(r.spin < 8 && r.flips <= 8, JSON.stringify(r))
})
