import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import * as life from '../../animation/hero_life.mjs'

// 直接跑頁面的遠端接線，避免只覆蓋姿勢函式卻漏掉傳入值。
const html = readFileSync(
  new URL('../../../index.html', import.meta.url),
  'utf8',
)
const remote = Function(
  'NPCMIX',
  'MOBS',
  'WX',
  'window',
  html.match(/function remoteLife\([^]*?\n}/)[0] + '; return remoteLife',
)([{ X: -4, Y: 1 }], [], null, {})
function actor() {
  const group = new T.Group(),
    root = new T.Group()
  group.add(root)
  let p = root
  const joints = ['Spine', 'Spine2', 'Neck', 'Head'].map((k) => {
    const o = new T.Bone()
    o.name = 'mixamorig' + k
    p.add(o)
    p = o
    return o
  })
  const a = life.living(T, root, 1)
  const r = {
    ambientActor: a,
    ambientPoint: {},
    x: 0,
    y: 0,
    f: Math.PI,
    anim: { n: 'Idle', blade: 0 },
    acc: 1 / 60,
    ambientId: 0,
  }
  return { a, r, joints }
}
for (const clip of [
  'Death_A',
  'MH_DEAD',
  'MH_HITL',
  'MH_HITH',
  'MH_ROLL',
  'Hit_Light',
  'Hit_Heavy',
  'Swim_Idle',
  'Climb',
  '1H_Melee_Attack_Stab',
  'MH_RUN',
]) {
  test('遠端進入 ' + clip + ' 時清除注視及待機，不改原骨架', () => {
    const { a, r, joints } = actor()
    r.ambientId = 3
    for (let i = 0; i < 95; i++) {
      a.restore()
      remote(r)
    }
    assert.ok(a.yaw > 0.94)
    r.anim.n = clip
    for (let i = 0; i < 95; i++) {
      a.restore()
      joints[2].rotation.x = 0.15 * Math.sin(i)
      const before = joints.map((b) => b.quaternion.clone())
      remote(r)
      assert.equal(a.yaw, 0)
      assert.equal(a.id, 0)
      joints.forEach((b, j) => assert.ok(b.quaternion.equals(before[j])))
    }
  })
}
test('遠端等心跳 2.5 秒，從對應姿勢開始，不延長或重播', () => {
  const { a, r } = actor()
  r.ambientId = 2
  r.ambientAge = 2.5
  remote(r)
  assert.ok(Math.abs(a.age - 2.5) < 0.011)
  for (let i = 0; i < 60; i++) {
    a.restore()
    remote(r)
  }
  assert.equal(a.id, 0)
})
test('量化進度與編號共用欄位，舊編號、重送與重建角色不退回開頭', () => {
  const r = {}
  for (let id = 1; id <= 6; id++) {
    life.receivePose(r, id, 0)
    assert.equal(r.ambientId, id)
    assert.equal(r.ambientAt, 0)
    for (let ms = 10; ms < 3000; ms += 23) {
      const packed = life.posePacket(id, ms / 1000)
      life.receivePose(r, packed, ms)
      assert.equal(r.ambientId, id)
      assert.ok(Math.abs(r.ambientAt) <= 10)
      const anchor = r.ambientAt
      life.receivePose(r, packed, ms + 135)
      assert.equal(r.ambientAt, anchor)
    }
  }
  for (const n of [-1, {}, null, NaN, 1.1, 1767]) {
    life.receivePose(r, n, 0)
    assert.equal(r.ambientId, 0)
  }
})
test('遠端攀繩借用 Idle，當格還原。普通走路仍看人，拔出武器停用', () => {
  const { r, a, joints } = actor()
  r.anim.n = 'MH_WALK'
  for (let i = 0; i < 60; i++) {
    a.restore()
    remote(r)
  }
  assert.ok(a.yaw > 0.94)
  r.anim.n = 'Idle'
  life.receivePose(r, 7, 0)
  remote(r)
  assert.equal(a.yaw, 0)
  joints.forEach((b) => assert.equal(b.quaternion.w, 1))
  life.receivePose(r, 0, 0)
  r.anim.blade = 1000
  remote(r)
  assert.equal(a.yaw, 0)
})
