import test from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe, THREE as T } from './stage.mjs'
import { poseFinish } from '../../animation/pose_finish.mjs'
import curves from '../../animation/pose_clips.mjs'

test('烘焙片段每條軌跡首尾歸零、四元數連續、沒有根位移', () => {
  for (const [key, clip] of Object.entries(curves))
    for (const [name, a] of Object.entries(clip)) {
      assert.match(name, /^(head|neck|ear)/)
      assert.equal(a.length, 132, key)
      for (const j of [0, 128]) assert.deepEqual(a.slice(j, j + 4), [0, 0, 0, 10000])
      const q = new T.Quaternion()
      for (let i = 0; i < a.length; i += 4) {
        const r = new T.Quaternion().fromArray(a, i)
        assert.ok(Math.abs(r.length() - 10000) < 2, key)
        assert.ok(q.angleTo(r.normalize()) < 0.16, key)
        q.copy(r)
      }
    }
})

test('聞地時頭低於原姿勢；切段後還原玩家命中檢查所讀的整副骨架', async () => {
  const S = await stage()
  for (const sp of ['wolf', 'boar']) {
    const m = await S.spawn(sp),
      p = probe(m)
    Object.assign(m, { restSide: 1, t: 1, restFor: 2 })
    const fx = poseFinish(T, m, p.skin),
      q = p.bones.map((b) => b.quaternion.clone())
    m.g.updateMatrixWorld(true)
    const y = p.read().at.snout.y
    fx.show(1 / 60, 5, 1)
    m.g.updateMatrixWorld(true)
    assert.ok(p.read().at.snout.y < y - 0.04, sp)
    fx.restore()
    p.bones.forEach((b, i) => assert.ok(b.quaternion.equals(q[i])))
  }
})

test('灰狼倒下頸部不突折，野豬左右側倒尾尖自然下垂', async () => {
  const S = await stage(),
    random = Math.random
  try {
    for (const sp of ['wolf', 'boar'])
      for (const side of [0.1, 0.9]) {
        const m = await S.spawn(sp),
          p = probe(m)
        S.env.window.RC_SAFE = true
        S.P.X = m.X
        S.P.Y = m.Y + 6
        for (let i = 0; i < 5; i++) S.tick()
        Math.random = () => side
        S.mobDie(m, 0)
        Math.random = random
        let last = p.bone('neck1').quaternion.clone(),
          peak = 0
        const neck = p.bone('neck1'),
          n2 = p.bone('neck2')
        let prev = n2?.quaternion.clone()
        for (let i = 0; i < 95; i++) {
          S.tick()
          if (i < 20) peak = Math.max(peak, last.angleTo(neck.quaternion))
          if (n2 && i < 20) {
            peak = Math.max(peak, prev.angleTo(n2.quaternion))
            prev.copy(n2.quaternion)
          }
          last.copy(neck.quaternion)
        }
        if (sp === 'boar') {
          const y = p.bone('tail_07').getWorldPosition(new T.Vector3()).y
          assert.ok(y >= 0 && y < 0.28, String(y))
        } else assert.ok(peak < 0.21, String(peak))
      }
  } finally {
    Math.random = random
  }
})
