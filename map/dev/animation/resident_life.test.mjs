import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { resident, residentLife } from './resident_life.mjs'
import clips from './resident_clips.mjs'
function body(id) {
  const g = new T.Group()
  const src = JSON.parse(
    readFileSync(new URL('../../g/npc_' + id + '.json', import.meta.url)),
  )
  for (const node of src.nodes) {
    const b = new T.Bone()
    b.name = (node.name || '').replace(':', '')
    if (node.rotation) b.quaternion.fromArray(node.rotation)
    g.add(b)
  }
  return g
}
test('五個職業、七個實際骨架，每個兩段可銜接，不動髖或腳步', () => {
  for (const id of [
    'brock',
    'fishv',
    'vegv',
    'ropev',
    'warden',
    'selene',
    'kyle',
  ]) {
    const g = body(id)
    assert.ok(resident(T, id, g, 'a'))
    const parts = clips[id].map((c) => T.AnimationClip.parse(c))
    assert.equal(parts.length, 2)
    for (const [j, clip] of parts.entries()) {
      assert.ok(clip.validate())
      for (const [i, tr] of clip.tracks.entries()) {
        assert.ok(!/Leg|Hips|Foot/.test(tr.name))
        assert.equal(tr.name, parts[1 - j].tracks[i].name)
        const at = new T.Quaternion().fromArray(tr.values, tr.values.length - 4)
        const from = new T.Quaternion().fromArray(parts[1 - j].tracks[i].values)
        assert.ok(at.normalize().angleTo(from.normalize()) < 0.001)
      }
    }
  }
  assert.equal(resident(T, 'lumi', body('lumi'), 'a'), null)
})
test('同職業錯相，靠近停手看人，離開回接，原待機不漂移', () => {
  const g = body('fishv'),
    h = body('fishv')
  const l = resident(T, 'fishv', g, '1'),
    r = resident(T, 'fishv', h, '2')
  const bone = (a, k) => a.getObjectByName('mixamorig' + k).quaternion
  const arm = bone(g, 'RightArm'),
    original = arm.clone(),
    head = bone(g, 'Head'),
    first = head.clone()
  function tick(n, x) {
    for (let i = 0; i < n; i++) {
      l.restore()
      r.restore()
      assert.deepEqual(arm.toArray(), original.toArray())
      l.step(1 / 60, x, 0, x, false)
      r.step(1 / 60, x, 0, x, false)
    }
  }
  tick(49, 5)
  assert.ok(arm.angleTo(bone(h, 'RightArm')) > 0.005)
  tick(70, 1)
  assert.deepEqual(arm.toArray(), original.toArray())
  assert.ok(first.angleTo(head) > 0.5 && first.angleTo(head) < 0.61)
  tick(65, 6)
  assert.ok(arm.angleTo(original) > 0.05)
  l.restore()
  assert.deepEqual(head.toArray(), first.toArray())
})
test('視錐外、遠距、隱藏不取樣，巡邏對話不接管', () => {
  const g = body('kyle'),
    a = residentLife(T),
    cam = new T.PerspectiveCamera(60, 1, 0.1, 100)
  const n = { lifeId: 'kyle', X: 1, Y: 2, g, route: { cur: 'Walking_A' } }
  const tick = (d = 6, talk = null) => {
    n.life?.restore()
    a.begin(cam)
    a.after(n, 1 / 60, { X: 2, Y: 4 }, d, talk)
  }
  g.position.z = 7
  tick()
  assert.equal(n.life, undefined)
  g.position.z = -7
  tick(50)
  assert.equal(n.life, undefined)
  g.visible = false
  tick()
  assert.equal(n.life, undefined)
  g.visible = true
  const q = g.getObjectByName('mixamorigRightArm').quaternion,
    v = q.clone()
  tick()
  assert.deepEqual(q.toArray(), v.toArray())
  n.route.cur = 'Idle'
  tick(6, n)
  assert.deepEqual(q.toArray(), v.toArray())
  tick()
  assert.notDeepEqual(q.toArray(), v.toArray())
})
