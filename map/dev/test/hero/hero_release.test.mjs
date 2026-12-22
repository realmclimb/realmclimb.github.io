import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { armRelease } from '../../animation/hero_release.mjs'

test('只限制同一次第三刀判定後或精準格擋的收招，受傷和新動作立即交還控制', () => {
  const root = new T.Group()
  const bones = ['Left', 'Right'].map((side) => {
    const b = new T.Bone()
    b.name = 'mixamorig' + side + 'Arm'
    root.add(b)
    return b
  })
  const sample = armRelease(T, root)
  function frame(c, angle, rate = 60) {
    for (const b of bones) b.rotation.z = angle
    sample(1 / rate, c)
    return bones.map((b) => b.rotation.z)
  }
  for (const rate of [30, 60, 120]) {
    for (const c of [
      { atk: { code: 2, done: true } },
      { blkT: 0.1, cwin: 1 },
    ]) {
      sample(0, null)
      const cap = (c.atk ? 7.5 : 5.4) / rate
      frame(c, 0, rate)
      for (const r of frame(c, 0.5, rate)) assert.ok(Math.abs(r - cap) < 1e-6)
      for (const r of frame({ ...c, hurt: {} }, 0.65, rate))
        assert.ok(Math.abs(r - 0.65) < 1e-6)
      frame(c, 0, rate)
      for (const r of frame({ atk: { code: 2, done: true } }, 0.5, rate))
        assert.ok(Math.abs(r - 0.5) < 1e-6)
    }
  }
  const ordinary = { blkT: 0.2, cwin: 0 }
  frame(ordinary, 0)
  for (const r of frame(ordinary, 0.5)) assert.ok(Math.abs(r - 0.5) < 1e-6)
  for (const atk of [
    { code: 2, done: false },
    { code: 1, done: true },
  ]) {
    frame({ atk }, 0)
    for (const r of frame({ atk }, 0.5)) assert.ok(Math.abs(r - 0.5) < 1e-6)
  }
})
