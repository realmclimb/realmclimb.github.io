import test from 'node:test'
import assert from 'node:assert/strict'
import {
  routine,
  attention,
  poseNumber,
  posePacket,
  living,
} from '../../animation/hero_life.mjs'
import * as T from 'three'
import { createRoom } from '../../../mp/room.js'

test('四個閒置姿勢，六秒前不做，走動、戰鬥和重新站定不延續上一次', () => {
  const a = routine(616),
    b = routine(8631)
  const ids = new Set(),
    seq = []
  for (let i = 0; i < 18000; i++) {
    a.step(1 / 60, true, false, false, false)
    b.step(1 / 60, true, false, false, false)
    if (i < 360) assert.equal(a.id, 0)
    if (a.id) ids.add(a.id)
    if (a.id !== b.id) seq.push(i)
  }
  assert.equal(ids.size, 4)
  assert.ok(seq.length > 4000)
  for (const code of [1, 2, 3, 4, 5, 6]) {
    const t = routine(16)
    t.step(0.016, true, false, code === 5, code === 6, code)
    assert.equal(t.id, code)
    t.step(0.016, false, false, false, false)
    assert.equal(t.id, 0)
  }
  a.step(1, true, true, false, false)
  assert.equal(a.id, 0)
  for (let j = 0; j < 360; j++) a.step(1 / 60, true, false, false, false)
  assert.equal(a.id, 0)
})
test('雨、夜間營火、無效狀態與重送', () => {
  for (const [rain, fire, id] of [
    [true, false, 5],
    [false, true, 6],
  ]) {
    const t = routine(12)
    for (let j = 0; j < 480; j++) t.step(1 / 60, true, false, rain, fire)
    assert.equal(t.id, id)
    const other = routine(44)
    for (let j = 0; j < 300; j++)
      other.step(1 / 60, true, false, rain, fire, id)
    assert.equal(other.id, 0)
  }
  for (const x of [-1, [], {}, '5', NaN, 7, 1.5]) assert.equal(poseNumber(x), 0)
})
test('頭頸看居民、任務點與野獸，鎖定優先，低於 55 度，還原不改軀幹', () => {
  const look = attention(),
    p = { X: 0, Y: 0, head: 0 },
    a = { X: 1, Y: 2 },
    b = { X: -4, Y: 1 }
  assert.ok(look(0.2, p, null, [a], [], NaN, NaN, false).yaw < 0)
  assert.ok(look(0.2, p, null, [], [], -1, 1, false).yaw > 0)
  assert.ok(look(0.2, p, null, [], [a], NaN, NaN, false).yaw < 0)
  assert.equal(
    look(0.2, p, b, [a], [], NaN, NaN, false).yaw,
    (Math.PI * 55) / 180,
  )
  const group = new T.Group(),
    root = new T.Group()
  group.add(root)
  let parent = root
  for (const k of ['Spine', 'Spine2', 'Neck', 'Head']) {
    const o = new T.Bone()
    o.name = 'mixamorig' + k
    parent.add(o)
    parent = o
  }
  // 原片段已有 4 度偏航，不能只限制額外加上的角度。
  const neck = root.getObjectByName('mixamorigNeck')
  neck.rotation.y = (4 * Math.PI) / 180
  const l = living(T, root, 123)
  for (let i = 0; i < 180; i++) {
    l.restore()
    const old = l.yaw
    l.step(
      1 / 60,
      p,
      false,
      false,
      true,
      b,
      [],
      [],
      NaN,
      NaN,
      false,
      false,
      null,
    )
    assert.ok(
      Math.abs(old - l.yaw) < 0.05 && Math.abs(l.yaw) <= (55 * Math.PI) / 180,
    )
    assert.equal(root.children[0].quaternion.w, 1)
  }
  assert.ok(l.yaw > 0.95)
  const total = new T.Euler().setFromQuaternion(
    neck.quaternion.clone().multiply(parent.quaternion),
    'YXZ',
  )
  assert.ok(Math.abs(total.y - (55 * Math.PI) / 180) < 1e-6)
  l.restore()
  assert.ok(Math.abs(neck.rotation.y - (4 * Math.PI) / 180) < 1e-6)
  neck.quaternion.identity()
  root.traverse((o) => assert.equal(o.quaternion.w, 1))
})
test('待機編號只搭乘原快照、位置或心跳，四十秒內每筆時間相同', async () => {
  async function trace(enabled) {
    let now = 10000,
      n = 0
    const queue = new Map(),
      sent = []
    const room = createRoom({
      now: () => now,
      getUid: () => 'a',
      peerId: 'a',
      random: () => 0.2,
      setTimeout(fn, ms) {
        queue.set(++n, [now + ms, fn])
        return n
      },
      clearTimeout(id) {
        queue.delete(id)
      },
      ambientId: enabled ? () => posePacket(4, (now % 3100) / 1000) : undefined,
      transport: () => ({
        name: 'ws',
        start(c) {
          c.status(true)
          c.members([{ peer: 'b' }])
        },
        send(type, payload) {
          sent.push([type, now, payload.d?.ambientId])
          return true
        },
        bye() {},
        destroy() {},
      }),
    })
    await new Promise((resolve) => setImmediate(resolve))
    for (; now < 50000; now += 10) {
      if (now < 17500 && now % 200 === 0) room.presence({ s: [now] })
      for (const [key, [due, fn]] of [...queue])
        if (due <= now && queue.delete(key)) fn()
    }
    room.destroy()
    return sent
  }
  const a = await trace(false),
    b = await trace(true)
  assert.ok(b.some((r) => r[2] > 8) && b.length > 20)
  assert.deepEqual(
    a.map((r) => r.slice(0, 2)),
    b.map((r) => r.slice(0, 2)),
  )
})
test('避開鄰近同伴的待機，不因重送或擋雨而在移動中繼續', () => {
  const t = routine(98)
  for (let j = 0; j < 490; j++)
    t.step(1 / 60, true, false, false, false, null, () => 30)
  assert.equal(t.id, 0)
  for (let j = 0; j < 120; j++)
    t.step(1 / 60, true, false, false, false, null, () => 14)
  assert.equal(t.id, 4)
  t.step(1 / 60, true, true, false, false)
  assert.equal(t.id, 0)
  t.step(1 / 60, true, false, true, false, 5)
  assert.equal(t.id, 5)
  t.step(1 / 60, true, true, true, false, 5)
  assert.equal(t.id, 0)
})

test('營火只在夜間靠近且面向火焰才伸手，環境解除時退回站姿', () => {
  const look = attention()
  for (const [Y, head, night, expected] of [
    [229.5, 0, true, true],
    [228, 0, true, false],
    [229.5, Math.PI, true, false],
    [229.5, 0, false, false],
  ]) {
    assert.equal(
      look(0.2, { X: 558, Y, head }, null, [], [], NaN, NaN, night).fire,
      expected,
    )
  }
  const t = routine(984)
  t.step(8, true, false, false, true)
  assert.equal(t.id, 6)
  t.step(1 / 60, true, false, false, false)
  assert.equal(t.id, 0)
})

test('整理肩帶時起步、拔劍或鎖定，當格解除狀態，軀幹平滑交還原姿勢', () => {
  for (const rate of [30, 60, 120])
    for (const walking of [true, false]) {
      const parent = new T.Group(),
        root = new T.Group()
      parent.add(root)
      let b = root
      for (const k of ['Spine', 'Spine2', 'Neck', 'Head']) {
        const j = new T.Bone()
        j.name = 'mixamorig' + k
        b.add(j)
        b = j
      }
      const pose = living(T, root, 3),
        p = { X: 0, Y: 0, head: 0 }
      function sample(free, walk) {
        pose.restore()
        pose.step(
          1 / rate,
          p,
          free,
          walk,
          true,
          null,
          [],
          [],
          NaN,
          NaN,
          false,
          false,
          4,
        )
        return root
          .getObjectByName('mixamorigSpine2')
          .quaternion.angleTo(new T.Quaternion())
      }
      let previous
      for (let i = 0; i < rate; i++) previous = sample(true, false)
      assert.ok(previous > 0.1)
      for (let i = 0; i < rate * 0.3; i++) {
        const a = sample(walking, walking)
        assert.equal(pose.id, 0)
        assert.ok(a <= previous + 1e-6 && previous - a < 0.04)
        previous = a
      }
      assert.ok(previous < 1e-6)
    }
})
