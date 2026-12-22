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

test('岩羊嗅聞的頸骨原片沒有孤立翻折，時間鍵和軌道長度保持一致', async () => {
  const { readFileSync } = await import('node:fs')
  const clip = JSON.parse(readFileSync(new URL('../../../c/ibex.json',import.meta.url), 'utf8')).ibex_graze
  assert.equal(clip.duration, 3.688)
  const { times, values } = clip.tracks.find((t) => t.name === 'neck1.quaternion')
  assert.equal(times.length, 112)
  assert.equal(values.length, 448)
  const q = new T.Quaternion().fromArray(values).normalize()
  for (let i = 1; i < times.length; i++) {
    const r = new T.Quaternion().fromArray(values, 4 * i).normalize()
    assert.ok(q.angleTo(r) < 0.21, '頸根 ' + i)
    q.copy(r)
  }
})
test('野鹿與岩羊失衡接倒地，尾根和末端不在切換時彈回', async () => {
  const S = await stage()
  for (const sp of ['deer', 'ibex']) {
    const m = await S.spawn(sp),
      p = probe(m)
    S.P.X = m.X
    S.P.Y = m.Y + 8
    S.env.window.RC_SAFE = true
    for (let i = 0; i < 12; i++) S.tick()
    const tail = p.bones.filter((b) => /^tail/.test(b.name))
    const prev = tail.map((b) => b.quaternion.clone())
    S.mobStagger(m, 0.65)
    for (let i = 0; i < 42; i++) {
      if (i === 18) S.mobDie(m, 0)
      S.tick()
      for (const [j, b] of tail.entries()) {
        if (i < 37) assert.ok(prev[j].angleTo(b.quaternion) < 0.18, sp + ' ' + b.name + ' ' + i)
        prev[j].copy(b.quaternion)
      }
    }
  }
})

test('夜鉤猞短爪收招嘴端不猛甩，命中只結算一次', async () => {
  const S = await stage(),
    m = await S.spawn('lynx'),
    p = probe(m)
  S.env.window.RC_SAFE = false
  Object.assign(m.cb, { agg: true, st: 'chase', cd: 99, t: 0, show: null })
  for (let i = 0; i < 24; i++) {
    S.P.X = m.X + 3.4 * Math.sin(m.head)
    S.P.Y = m.Y + 3.4 * Math.cos(m.head)
    S.tick()
  }
  S.P.X = m.X + 3.1 * Math.sin(m.head)
  S.P.Y = m.Y + 3.1 * Math.cos(m.head)
  S.start(m, 'tiger_swipe')
  let before = null,
    velocity = null,
    peak = 0,
    hit = 0,
    frames = 0
  for (let i = 0; i < 140 && ['wind', 'strike', 'recover'].includes(m.cb.st); i++) {
    const had = m.cb.hitDone
    S.tick()
    if (m.cb.hitDone && !had) hit++
    const tip = p.read().at.snout.sub(m.g.position).applyQuaternion(m.g.quaternion.clone().invert())
    if (before) {
      const v = tip.clone().sub(before)
      if (velocity && m.cb.st === 'recover') {
        peak = Math.max(peak, v.distanceTo(velocity))
        frames++
      }
      velocity = v
    }
    before = tip
  }
  assert.equal(hit, 1)
  assert.ok(frames >= 20)
  assert.ok(peak < 0.15, '收招相鄰位移差 ' + peak)
})
