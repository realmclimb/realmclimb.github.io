import test from 'node:test'
import assert from 'node:assert/strict'
import { stage, THREE as T } from './stage.mjs'
import { bossPresence } from '../../animation/boss_presence.mjs'

for (const rich of [false, true])
  test('首領登場還原與連續命中去重 ' + rich, async () => {
    const S = await stage(),
      m = await S.spawn('lynx'),
      c = m.cb
    const scene = new T.Scene(),
      P = { X: m.X, Y: m.Y }
    let impacts = 0
    const fx = bossPresence(T, {
      rich: () => rich,
      scene: () => scene,
      surface: () => 'grass',
      impact: () => impacts++,
    })
    const pos = m.g.position.clone(),
      q = m.g.quaternion.clone()
    m.hide = false
    m.g.visible = true
    c.introT = 2.9
    c.st = 'roam'
    const frame = () => {
      fx.show(m, P, 1 / 60, () => 0)
      fx.tick(1 / 60)
    }
    frame()
    assert.ok(m.g.position.y > pos.y + 1)
    fx.restore()
    assert.ok(m.g.position.equals(pos) && m.g.quaternion.equals(q))
    for (let i = 1; i <= 174; i++) {
      c.introT = Math.max(0, 2.9 - i / 60)
      frame()
      fx.restore()
    }
    assert.equal(scene.children.length, 1)
    c.mv = Object.keys(c.moves)[0]
    for (let i = 0; i < 2; i++) {
      c.st = 'wind'
      frame()
      fx.restore()
      c.st = 'strike'
      c.hitDone = true
      for (let k = 0; k < 10; k++) {
        frame()
        fx.restore()
      }
      assert.equal(impacts, i + 1)
    }
    assert.ok(scene.children[0].count <= 112)
    fx.tick(2)
    assert.equal(scene.children[0].visible, false)
  })

import clips from '../../animation/boss_clips.mjs'
import { motionV2 } from '../../animation/motion_v2.mjs'

test('Blender 登場片段首尾回中，60 Hz 連續取樣，位移與判定不進片段', () => {
  for (const clip of Object.values(clips)) {
    for (const t of T.AnimationClip.parse(clip).tracks) {
      assert.equal(t.ValueTypeName, 'quaternion')
      const sample = t.createInterpolant(),
        q = new T.Quaternion(),
        last = new T.Quaternion()
      for (let i = 0; i <= Math.round(60 * clip.duration); i++) {
        q.fromArray(sample.evaluate(i / 60)).normalize()
        assert.ok(q.angleTo(last) < 0.09, t.name + ' ' + i)
        last.copy(q)
      }
      assert.ok(q.angleTo(new T.Quaternion()) < 0.0001)
    }
  }
})

test('實際夜鉤猞對峙、飛撲逐格開關演出，判定位置與命中時間不變', async () => {
  const S = await stage(),
    m = await S.spawn('lynx'),
    c = m.cb
  const scene = new T.Scene(),
    env = { scene: () => scene, rich: () => true, surface: () => 'grass' }
  const fx = motionV2(T).wildlife
  S.P.X = m.X
  S.P.Y = m.Y + 7
  Object.assign(c, { introT: 2.9, show: 'roar', showT: 0, st: 'roam', agg: false })
  const arm = m.g.getObjectByName('frontLegR_03')
  let change = 0,
    strike = -1
  for (let i = 0; i < 300; i++) {
    if (i === 174) S.start(m, 'tiger_pounce')
    S.tick(1 / 60)
    if (c.st === 'strike' && strike < 0) strike = i
    const pos = m.g.position.clone(),
      rot = arm.quaternion.clone(),
      state = [m.X, m.Y, c.t, c.st, c.hp, c.hitDone]
    fx.show([m], S.P, 1 / 60, S.ground, 8, env)
    change = Math.max(change, rot.angleTo(arm.quaternion))
    fx.restore()
    assert.deepEqual([m.X, m.Y, c.t, c.st, c.hp, c.hitDone], state)
    assert.ok(m.g.position.equals(pos) && rot.equals(arm.quaternion))
  }
  assert.ok(change > 0.25)
  assert.equal(strike, 174 + Math.ceil(60 * c.moves.tiger_pounce.wind) - 1)
})
