import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import {
  rescueMotion,
  beamBottom,
  rescueTiming as timing,
} from './rescue_motion.mjs'

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)))
const data = json('./rescue.json')
function rig(name) {
  const { nodes, scenes } = json('../../g/npc_' + name + '.json')
  const root = new T.Group()
  function add(i, parent) {
    const x = nodes[i],
      b = new T.Bone()
    parent.add(b)
    b.name = (x.name || '').replace(':', '')
    if (x.rotation) b.quaternion.fromArray(x.rotation)
    if (x.translation) b.position.fromArray(x.translation)
    if (x.scale) b.scale.fromArray(x.scale)
    for (const k of x.children || []) add(k, b)
  }
  for (const i of scenes[0].nodes) add(i, root)
  return root
}
test('試抬不移木，抬高後才脫困，離場步態首尾相連', () => {
  assert.equal(beamBottom(1.56), 0.3)
  assert.ok(beamBottom(timing.crawl) > 0.6)
  assert.equal(beamBottom(5.36), 0.3)
  for (const [name, raw] of Object.entries(data)) {
    const clip = T.AnimationClip.parse(raw)
    assert.ok(clip.validate())
    for (const track of clip.tracks) {
      const q = track.createInterpolant()
      if (name.endsWith('Walk')) {
        const start = [...q.evaluate(0)],
          end = q.evaluate(clip.duration)
        assert.ok(
          start.every((x, i) => Math.abs(x - end[i]) < 0.0001),
          track.name,
        )
      }
      if (!track.name.endsWith('quaternion')) continue
      const prev = new T.Quaternion().fromArray(q.evaluate(0))
      for (let i = 1; i <= Math.ceil(clip.duration * 60); i++) {
        const next = new T.Quaternion().fromArray(q.evaluate(i / 60))
        assert.ok(
          prev.angleTo(next) < (25 * Math.PI) / 180,
          name + track.name + ' ' + i,
        )
        prev.copy(next)
      }
    }
  }
})
test('兩名居民原骨架，平地、緩坡、階梯的支撐踝鎖在原落腳點，結束還原', () => {
  const gavin = rig('gavin'),
    lumi = rig('lumi'),
    m = rig('gavin'),
    beam = new T.Group()
  const pos = gavin.getObjectByName('mixamorigHips').position,
    orig = pos.clone()
  const c = rescueMotion(T, data, { m, gavin, lumi, beam })
  c.play(6.8)
  for (const floor of [
    () => 0,
    (x, z) => z * 0.1,
    (x, z) => Math.floor(z / 0.484) * 0.12,
  ]) {
    const last = {}
    for (let i = 0; i < 180; i++) {
      const d = (i * timing.speed) / 60
      c.walk(d, floor)
      for (const [name, root] of Object.entries({ gavin, lumi }))
        for (const foot of ['Left', 'Right']) {
          const k = name + foot
          if ((d / timing.stride + (foot === 'Left' ? 0.5 : 0)) % 1 > 0.54) {
            delete last[k]
            continue
          }
          const p = root
            .getObjectByName('mixamorig' + foot + 'Foot')
            .getWorldPosition(new T.Vector3())
          assert.ok(
            Math.abs(
              p.y - floor(p.x, p.z) - (name === 'gavin' ? 0.149 : 0.118),
            ) < 0.001,
          )
          if (last[k]) assert.ok(last[k].distanceTo(p) < 0.001, k + ' ' + i)
          else last[k] = p
        }
    }
  }
  c.release()
  assert.ok(orig.equals(pos))
  assert.equal(beam.position.length(), 0)
})
