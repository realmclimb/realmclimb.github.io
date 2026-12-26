import test from 'node:test'
import assert from 'node:assert/strict'
import { EDGE, edgeTurn } from '../../animation/blade_edge.mjs'
const DEG = 180 / Math.PI
for (const kind of Object.keys(EDGE)) test(kind + ' 自轉有上限（單手劍一格 20 度，雙刀 60 度），揮動本身已經很快時少轉，收招後轉回原位', () => {
  for (const name of new Set(Object.keys(EDGE[kind]).map((k) => k.split('@')[0]))) for (const fps of [30, 60, 120]) for (const swing of [0, 0.4, 0.9]) {
    const turn = edgeTurn(kind), flip = /TW_(CROSS|FLURRY)/.test(name), twin = kind !== 'sword'; let last = turn('', 0, 1 / fps, true, () => 0)
    for (let i = 0; i < 3 * fps; i++) {
      const busy = i < 1.5 * fps, from = last
      last = turn(busy ? name : '', busy ? i / fps : 0, 1 / fps, false, (a) => swing + Math.abs(a - from))
      assert.ok(Number.isFinite(last), name)
      const turned = Math.abs((((last - from) * DEG + 540) % 360 + 360) % 360 - 180) // 差整圈是同一個姿勢
      assert.ok(turned <= (twin ? 3600 : 1200) / fps + 1e-6, `${name} 一格轉 ${turned.toFixed(1)} 度`)
      assert.ok(swing + turned / DEG <= Math.max(((flip && busy ? 1.05 : twin ? 0.8 : 0.602) * 60) / fps, swing + 0.175) + 1e-6, name + ' 單格總轉角')
    }
    const rest = Math.abs(last * DEG) % (kind === 'sword' ? 180 : 360) // 單手劍兩刃一樣，差半圈看不出來
    assert.ok(Math.min(rest, 180 - rest + (kind === 'sword' ? 0 : 180)) < 1e-6, `${name} 收招後停在 ${(last * DEG).toFixed(1)} 度`)
  }
})
