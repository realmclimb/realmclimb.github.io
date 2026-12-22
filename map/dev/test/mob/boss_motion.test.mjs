import test from 'node:test'
import assert from 'node:assert/strict'
import { stage, THREE as T } from './stage.mjs'
import { bossPresence } from '../../animation/boss_presence.mjs'
import { bossMotion } from '../../animation/boss_motion.mjs'
import data from '../../animation/lynx_sculpt.mjs'

test('顯示層不改共享骨架、材質權重、移動或戰鬥時鐘，離開可見範圍會重置', async () => {
  const S = await stage(),
    m = await S.spawn('lynx'),
    c = m.cb
  const scene = new T.Scene(),
    p = { X: m.X, Y: m.Y },
    fx = bossPresence(T, { scene: () => scene, rich: () => true, surface: () => 'grass' })
  const mesh = m.g.getObjectByProperty('isSkinnedMesh', true)
  const { bones } = mesh.skeleton,
    geo = mesh.geometry
  const original = bones.map((b) => b.quaternion.clone())
  assert.equal(bossMotion(T, { sp: 'wolf' }, mesh), null)
  assert.equal(bossMotion(T, { sp: 'marsh' }, mesh), null)
  assert.equal(bossMotion(T, m, null), null)
  Object.assign(c, { st: 'roam', introT: 0 })
  m.g.visible = true
  m.hide = false
  const pos = m.g.position.clone(),
    clock = [m.X, m.Y, m.y, m.head, c.t, c.hp]
  for (let j = 0; j < 170; j++) {
    const hidden = j >= 80 && j < 85
    p.X = m.X + (hidden ? 62 : 1)
    fx.show(m, p, 1 / 60, () => 0)
    assert.equal(mesh.geometry === geo, hidden)
    assert.ok(Number.isFinite(m.g.position.y))
    if (!j) {
      const w = mesh.geometry.attributes.skinWeight.array
      for (let i = 0; i < w.length; i += 4)
        assert.ok(Math.abs(w[i] + w[i + 1] + w[i + 2] + w[i + 3] - 1) < 1e-5)
      assert.notEqual(w, geo.attributes.skinWeight.array)
      assert.deepEqual(
        bones.map((b) => b.name),
        data.names,
      )
    }
    if (j === 75) assert.ok(bones.some((b, i) => b.quaternion.angleTo(original[i]) > 0.01))
    fx.restore()
    assert.equal(mesh.geometry, geo)
    assert.ok(m.g.position.equals(pos))
    assert.deepEqual([m.X, m.Y, m.y, m.head, c.t, c.hp], clock)
    bones.forEach((b, i) => assert.ok(b.quaternion.equals(original[i])))
  }
})
