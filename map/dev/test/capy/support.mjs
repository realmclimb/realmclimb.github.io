// 測量實際蒙皮腳掌，不用 IK 的期望落點。靜姿和動畫取相同的足底頂點。
import assert from 'node:assert/strict'
import { T, g, scene, clips } from './fixture.mjs'
import { probe } from '../mob/stage.mjs'
import { capyMotion } from '../../game/capy_motion.mjs'

for (const hz of [30, 60])
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const group = new T.Group()
    group.add(T.SkeletonUtils.clone(scene))
    group.scale.setScalar((g.scale.x * 1.7) / 1.15)
    const rig = capyMotion(T, group, clips)
    const { skin, vertex } = probe({ g: group })
    const legs = []
    for (const front of [true, false])
      for (const left of [true, false]) {
        const joint = group.getObjectByName((front ? 'front' : 'rear') + 'Upr' + (left ? 'L' : 'R'))
        const sole = []
        for (let j = 0; j < skin.geometry.attributes.position.count; j++) {
          const v = vertex(j)
          if (v.y < 0.024 && v.x > 0 === left && v.z > 0 === front) sole.push(j)
        }
        assert(sole.length)
        function measure() {
          let y = Infinity
          const center = new T.Vector3()
          for (const j of sole) {
            const v = vertex(j)
            center.add(v)
            y = Math.min(y, v.y)
          }
          return {
            y,
            d: center.divideScalar(sole.length).distanceTo(joint.getWorldPosition(new T.Vector3())),
          }
        }
        legs.push({ measure, rest: measure().d })
      }
    let min = Infinity,
      max = 0,
      contacts = 4
    for (let i = 0; i <= hz; i++) {
      rig.update(1 / hz, undefined, false, -Infinity, 'heavy', i / hz, yaw)
      let grounded = 0
      for (const { measure, rest } of legs) {
        const { y, d } = measure()
        min = Math.min(min, d / rest)
        max = Math.max(max, d / rest)
        if (Math.abs(y) <= 0.01) grounded++
      }
      contacts = Math.min(contacts, grounded)
    }
    console.log(hz, yaw.toFixed(2), min.toFixed(3), max.toFixed(3), contacts)
    assert(min >= 0.55 && max <= 1.15, '腳掌至肩臀距離異常')
    assert(contacts >= 2, '支撐腳不足')
    assert.equal(contacts, 4, '重擊滑退須四腳貼地')
  }
