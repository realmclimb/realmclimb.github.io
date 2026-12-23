import { test } from 'node:test'
import assert from 'node:assert/strict'
import { walkPlane } from '../../animation/motion_v2.mjs'

const p = { X: 600, Y: 550, y: 8, onG: true }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

test('A13 雙向、轉角及斜橋按各自方向計算靴底高度', () => {
  const sample = walkPlane()
  for (const yaw of [0, Math.PI / 2, Math.atan2(-.8, .6)]) {
    const x = Math.sin(yaw), y = Math.cos(yaw)
    const top = (X, Y) => p.y + .85 * ((X - p.X) * x + (Y - p.Y) * y)
    for (const facing of [yaw, yaw + Math.PI]) {
      const plane = sample(p, top, facing)
      for (const d of [-.42, -.23, .36]) near(plane(x*d, -y*d), p.y + .85*d)
    }
  }
})

test('斜橋 #170 與高台重疊，不把平台硬套到前腳', () => {
  const plane = walkPlane()(p, (_, Y) => Y > 550 ? 8.5 : 8 + (Y-550)*.36, 0)
  near(plane(0, -.4), 8.144)
})

test('地面、平板、騰空、游泳及另一層橋面不啟動坡面 IK', () => {
  const sample = walkPlane()
  assert.equal(sample(p, () => 8, 0), undefined)
  assert.equal(sample(p, () => 8, 0, () => 8), undefined)
  for (const player of [{ ...p, onG: false }, { ...p, swim: true }, { ...p, y: 5 }])
    assert.equal(sample(player, (_, Y) => 8 + (Y-550)*.6, 0), undefined)
})
