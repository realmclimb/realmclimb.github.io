import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { prepareBase } from '../../animation/hero_action.mjs'
import { armRelease } from '../../animation/hero_release.mjs'
import { channels, catchm, catchf } from '../../animation/hero_rework_keys.mjs'
import { femaleMeshyParser } from '../../animation/hero_retarget.mjs'

const read = (p) => JSON.parse(readFileSync(new URL('../../../' + p, import.meta.url)))
const src = read('c/hero_meshy.json').MH_RUN
const parse = femaleMeshyParser(T, read('cc/base_m.json'), read('cc/base_f.json'))
const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
const prepareRun = Function(
  'THREE',
  'return (' + html.match(/function prepareRun\(clip\)\{[\s\S]*?\n\}/)[0] + ')',
)(T)
for (const sex of ['m', 'f']) {
  test(sex + ' 跑步實際行程必須在同一相位，左右腳各自保留原始承重軌', () => {
    const clip = sex === 'f' ? parse(src) : T.AnimationClip.parse(structuredClone(src))
    const old = clip.clone()
    prepareRun(clip)
    prepareBase(T, clip, sex)
    const speed = Number(html.match(/RUN_RATE=([.\d]+)/)[1])
    assert.ok(Math.abs(clip.duration * speed - old.duration * 4.08) < 1e-6)
    for (let i = 0; i < clip.tracks.length; i++) {
      const tr = clip.tracks[i],
        x = tr.createInterpolant(),
        y = old.tracks[i].createInterpolant()
      if (!/(Leg|Foot|Hips|ToeBase)\./.test(tr.name)) continue
      for (let j = 0; j < 120; j++) {
        const d = (old.duration * 4.08 * j) / 120
        const a = x.evaluate(d / speed),
          b = y.evaluate(d / 4.08)
        for (let k = 0; k < a.length; k++) assert.ok(Math.abs(a[k] - b[k]) < 0.00001, tr.name + ' ' + j)
      }
    }
    const once = clip.duration
    prepareBase(T, clip, sex)
    assert.equal(clip.duration, once)
  })
  test(sex + ' 翻滾烘焙不越過閃避結束，兩種裝備的接點都回到原片段', () => {
    for (const rows of sex === 'f' ? catchf : catchm) {
      assert.equal(rows.length, 34)
      for (const row of rows) {
        assert.equal(row.length, 1 + 4 * channels.length)
        for (let j = 1; j < row.length; j += 4) {
          const q = new T.Quaternion().fromArray(row, j)
          assert.ok(Math.abs(q.length() - 10000) < 1)
          if (row === rows.at(-1)) assert.ok(q.normalize().angleTo(new T.Quaternion()) < 0.01)
        }
      }
      assert.equal(rows.at(-1)[0], 0)
    }
  })
}
test('第一刀命中腕姿不變，回正限制按秒換算，新招不繼承上一刀', () => {
  const root = new T.Group(),
    hand = new T.Bone()
  hand.name = 'mixamorigRightHand'
  root.add(hand)
  const mix = armRelease(T, root),
    c = { atk: { code: 0, done: true } },
    axis = new T.Vector3(0, 1, 0)
  hand.quaternion.setFromAxisAngle(axis, 1)
  const atHit = hand.quaternion.clone()
  mix(1 / 60, c)
  assert.deepEqual(hand.quaternion.toArray(), atHit.toArray())
  hand.quaternion.identity()
  mix(1 / 60, c)
  assert.ok(hand.quaternion.angleTo(atHit) <= 19 / 60 + 1e-6)
  hand.quaternion.identity()
  mix(1 / 60, { atk: { ...c.atk } })
  assert.equal(hand.quaternion.w, 1)
})

import { baseAction } from '../../animation/hero_action.mjs'
import { parts } from '../../animation/hero_action_keys.mjs'
import { climbingHands } from '../../animation/hero_grip.mjs'
for (const sex of ['m', 'f']) {
  test(sex + ' 只有倒下接傳送後待機才重生，起身隨時可被出招打斷', () => {
    const root = new T.Group(),
      bones = parts.map((name) => {
        const b = new T.Bone()
        b.name = 'mixamorig' + name
        root.add(b)
        return b
      })
    const skeleton = new T.Skeleton(bones)
    const height = sex === 'm' ? 0.727 : 0.796
    skeleton.boneInverses[0].makeTranslation(0, -height, 0)
    const act = baseAction(T, root, { skeleton })
    bones[0].position.y = height
    const step = (c = {}, n = 'MH_IDLE0') => act.sample(1 / 60, { onG: true }, c, n, true)
    act.reset()
    step()
    assert.equal(bones[0].position.y, height)
    for (const interrupt of [true, false]) {
      step({ dead: true }, 'MH_DEAD')
      act.reset()
      let prev
      for (let i = 0; i <= 61; i++) {
        if (interrupt && i === 25) {
          step({ atk: { code: 0 } }, 'MH_A1')
          assert.equal(bones[0].position.y, height)
          step()
          assert.equal(bones[0].position.y, height)
          break
        }
        step()
        const y = bones[0].position.y
        if (i === 0) assert.ok(y < 0.21)
        if (i === 18) assert.ok(y < 0.27)
        if (i === 33) assert.ok(y > 0.29 && y < 0.5)
        if (i === 61) assert.equal(y, height)
        if (prev) assert.ok(Math.abs(prev - y) < 0.035)
        prev = y
        act.restore()
        assert.equal(bones[0].position.y, height)
      }
    }
  })
}
test('攀繩在握劍之後獨立曲指，左右手交替放鬆，離繩完整還原', () => {
  const bones = []
  for (const side of ['Left', 'Right']) {
    const hand = new T.Bone()
    hand.name = 'mixamorig' + side + 'Hand'
    const finger = new T.Bone()
    finger.name = hand.name + 'Middle1'
    hand.add(finger)
    bones.push(hand, finger)
  }
  const f = climbingHands(T, { skeleton: new T.Skeleton(bones) })
  for (const phase of [0.25, 0.75]) {
    const zero = new T.Quaternion()
    f.apply(1, phase)
    const angle = (i) => bones[i].quaternion.angleTo(zero)
    assert.ok(angle(1) > 0 && angle(3) > 0)
    assert.equal(angle(1) > angle(3), phase === 0.25)
    f.restore()
    assert.equal(angle(1) + angle(3), 0)
  }
})
