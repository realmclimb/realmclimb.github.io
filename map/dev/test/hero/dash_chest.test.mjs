import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { dashChest } from '../../animation/hero_dash.mjs'

test('突進斬的髖與胸椎合成轉角受限，退回原片段不殘留', () => {
  const root = new T.Group()
  let p = root
  const bones = ['Hips', 'Spine', 'Spine1', 'Spine2'].map(n => {
    const b = new T.Bone()
    b.name = 'mixamorig' + n
    p.add(b)
    p = b
    return b
  })
  const apply = dashChest(T, root)
  const q = new T.Quaternion(), last = q.clone()
  const target = q.clone(), hip = q.clone()
  for (let i = 0; i < 19; i++) {
    const f = i === 0 ? 0 : i === 1 ? .59 : 1
    for (let j = 0; j < bones.length; j++) bones[j].rotation.set(.01*j, f*(j === 0 ? .61 : .27), .02*j)
    hip.copy(bones[0].quaternion)
    p.getWorldQuaternion(target)
    apply(1/60, true)
    p.getWorldQuaternion(q)
    assert.ok(hip.equals(bones[0].quaternion))
    assert.ok(q.angleTo(last) < 25 * Math.PI / 180)
    last.copy(q)
  }
  assert.ok(q.angleTo(target) < .001)
  apply(0, false)
  for (const b of bones) b.quaternion.identity()
  apply(1/60, true)
  assert.ok(p.getWorldQuaternion(q).angleTo(new T.Quaternion()) < 1e-6)
})
