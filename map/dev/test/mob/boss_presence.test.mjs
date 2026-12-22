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
