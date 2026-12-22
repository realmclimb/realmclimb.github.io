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
      l.step(1 / 60, { X: x, Y: 0 }, { X: 0, Y: 0 }, x, false)
      r.step(1 / 60, { X: x, Y: 0 }, { X: 0, Y: 0 }, x, false)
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
  const n = {
    mx: { update() {} },
    lifeId: 'kyle',
    X: 1,
    Y: 2,
    g,
    route: { cur: 'Walking_A' },
  }
  a.prepare(n)
  const tick = (d = 6, talk = null) => {
    a.begin(cam)
    a.update(n, 1 / 60, { X: 2, Y: 4 }, d, talk)
  }
  const q = g.getObjectByName('mixamorigRightArm').quaternion,
    v = q.clone()
  g.position.z = 7
  tick()
  assert.deepEqual(q.toArray(), v.toArray())
  g.position.z = -7
  tick(50)
  assert.deepEqual(q.toArray(), v.toArray())
  g.visible = false
  tick()
  assert.deepEqual(q.toArray(), v.toArray())
  g.visible = true
  tick()
  assert.deepEqual(q.toArray(), v.toArray())
  n.route.cur = 'Idle'
  tick(6, n)
  assert.deepEqual(q.toArray(), v.toArray())
  tick()
  assert.notDeepEqual(q.toArray(), v.toArray())
})

test('80 人全可見：遠景每格 20 人、中景 40 人、近景 80 人。跳過時不退回 Idle', () => {
  const a = residentLife(T),
    cam = new T.PerspectiveCamera(65, 1, 0.1, 120),
    player = { X: 0, Y: 0 }
  let calls = 0
  const ns = Array.from({ length: 80 }, (_, i) => {
    const g = body('fishv')
    g.position.z = -7
    const n = {
      lifeId: 'fishv',
      X: i,
      Y: 1,
      g,
      time: 0,
      mx: {
        update(dt) {
          ++calls
          n.time += dt
        },
      },
    }
    a.prepare(n)
    return n
  })
  const tick = (dist, talk, dt = 1 / 60) => {
    a.begin(cam)
    calls = 0
    for (const n of ns) a.update(n, dt, player, dist, talk)
    return calls
  }
  for (let i = 0; i < 48; i++) assert.equal(tick(29), 20)
  const q = ns[0].g.getObjectByName('mixamorigRightArm').quaternion
  const before = q.clone()
  assert.equal(tick(29), 20)
  assert.deepEqual(q.toArray(), before.toArray())
  for (let i = 0; i < 8; i++) assert.equal(tick(12), 40)
  for (let i = 0; i < 8; i++) assert.equal(tick(6), 80)
  for (const n of ns) assert.ok(Math.abs(n.time - 65 / 60) < 1e-10)
  for (let i = 0; i < 12; i++) assert.equal(tick(29, null, 1 / 40), 40)
  assert.equal(tick(6), 80)
  for (const n of ns) assert.ok(Math.abs(n.time - 66 / 60 - 12 / 40) < 1e-10)
  tick(29, ns[0])
  assert.deepEqual(
    q.toArray(),
    body('fishv').getObjectByName('mixamorigRightArm').quaternion.toArray(),
  )
})
test('同款貨物共用模型，不會把範本從攤位拔走，隱藏時收回', async () => {
  const g = body('fishv'),
    scene = new T.Scene(),
    cam = new T.PerspectiveCamera(60, 1, 0.1, 80)
  scene.add(g)
  const model = new T.Group(),
    geo = new T.BoxGeometry(0.2, 0.3, 0.2)
  model.add(new T.Mesh(geo))
  model.userData.bb = new T.Box3().setFromObject(model)
  const a = residentLife(T, async (k) => {
    assert.equal(k, 'P15')
    return model
  })
  const n = { lifeId: 'fishv', g, X: 0, Y: 0, mx: { update() {} } }
  const tick = () => {
    a.begin(cam)
    a.update(n, 1 / 60, { X: 5, Y: 0 }, 5, null)
    scene.updateMatrixWorld(true)
  }
  g.position.z = -5
  a.prepare(n)
  await Promise.resolve()
  tick()
  const h = n.life.held
  assert.equal(h.visible, true)
  assert.equal(model.children.length, 1)
  assert.equal(h.children[0].children[0].geometry, geo)
  const wrist = g.getObjectByName('mixamorigLeftHand')
  const point = new T.Vector3().setFromMatrixPosition(h.matrixWorld)
  assert.ok(
    Math.abs(
      point.distanceTo(wrist.getWorldPosition(new T.Vector3())) -
        Math.hypot(0.012, 0.201, 0.038),
    ) < 1e-6,
  )
  g.visible = false
  tick()
  assert.equal(h.visible, false)
})

test('提桶看人時左手保持提貨，右手收回，對話和離開視野交還原姿勢', async () => {
  const g = body('fishv'), cam = new T.PerspectiveCamera(70, 1, .1, 60)
  const source = new T.Group()
  source.add(new T.Mesh(new T.BoxGeometry(.2, .4, .2)))
  source.userData.bb = new T.Box3().setFromObject(source)
  const manager = residentLife(T, async () => source)
  const n = { lifeId: 'fishv', g, X: 2, Y: 0, mx: { update() {} } }
  const left = g.getObjectByName('mixamorigLeftArm').quaternion
  const right = g.getObjectByName('mixamorigRightArm').quaternion
  const l0 = left.clone(), r0 = right.clone()
  g.position.z = -5
  manager.prepare(n)
  await Promise.resolve()
  const step = (d, talk = null) => {
    manager.begin(cam)
    manager.update(n, 1 / 60, { X: d + 2, Y: 0 }, d, talk)
    g.updateMatrixWorld(true)
  }
  for (let i = 0; i < 60; i++) step(5)
  for (let i = 0; i < 60; i++) step(2)
  const track = clips.fishv[0].tracks.find(t => t.name === 'mixamorigLeftArm.quaternion')
  assert.ok(left.clone().normalize().angleTo(new T.Quaternion().fromArray(track.values).normalize()) < 1e-4)
  assert.deepEqual(right.toArray(), r0.toArray())
  assert.ok(n.life.held.visible)
  step(2, n)
  assert.ok(!n.life.held.visible)
  assert.deepEqual(left.toArray(), l0.toArray())
  step(4)
  g.position.z = 6
  step(4)
  assert.ok(!n.life.held.visible)
  assert.deepEqual(left.toArray(), l0.toArray())
})

test('提貨道具隨手水平移動，轉身與縮放後子網格變換仍正確', async () => {
  const g = body('ropev')
  const mesh = new T.Mesh(new T.BoxGeometry(.12, .11, .15))
  mesh.position.set(.013, .04, .008)
  const template = new T.Group()
  template.add(mesh)
  template.userData.bb = new T.Box3().setFromObject(template)
  const a = residentLife(T, async () => template)
  const n = { lifeId: 'ropev', g, X: 0, Y: 0, mx: { update() {} } }
  const cam = new T.PerspectiveCamera(60, 1, .1, 80)
  g.position.z = -5
  a.prepare(n)
  await Promise.resolve()
  for (let i=0; i<120; ++i) {
    if (i===50) g.rotation.y = 1.1
    if (i===80) g.scale.setScalar(.96)
    a.begin(cam)
    a.update(n, 1/60, { X: 5, Y: 0 }, 5, null)
    g.updateMatrixWorld(true)
    const rack = n.life.held
    assert.ok(rack.visible)
    const model = rack.children[0], child = model.children[0]
    const expected = rack.matrixWorld.clone().multiply(model.matrix).multiply(child.matrix)
    assert.ok(child.matrixWorld.elements.every((v,j) => Math.abs(v - expected.elements[j]) < 1e-9))
  }
})

test('更新迴圈不建立骨架或載入道具，未準備時只走原混合器', () => {
  const a = residentLife(T)
  let calls = 0
  const n = { lifeId: 'fishv', g: body('fishv'), X: 0, Y: 0, mx: { update() { calls++ } } }
  a.begin(new T.PerspectiveCamera())
  a.update(n, 1 / 60, { X: 0, Y: 0 }, 5, null)
  assert.equal(calls, 1)
  assert.equal(n.life, undefined)
  a.prepare(n)
  const life = n.life
  assert.ok(life)
  a.prepare(n)
  assert.equal(n.life, life)
})

test('居民裁切與 Three 的球體視錐判斷一致，含移動、變焦及裁切面兩側', () => {
  const manager = residentLife(T)
  const camera = new T.PerspectiveCamera(65, 1.6, .3, 25)
  const frustum = new T.Frustum(), sphere = new T.Sphere(new T.Vector3(), 1.38)
  let sampled
  const n = { g: new T.Group(), X: 0, Y: 0, mx: { update() {} },
    life: { clock: new Float64Array(4), restore() {}, step() { sampled = true } } }
  for (let k = 0; k < 10; ++k) {
    camera.position.set(k, 2, -k)
    camera.rotation.set(.1 * k, .41 * k, -.03 * k)
    camera.zoom = .5 + .15 * k
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    manager.begin(camera)
    frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (let j = 0; j < 360; j++) {
      const p = n.g.position.set(18 * Math.sin(j), (j % 11) - 5, 29 * Math.cos(j * .4))
      sphere.center.set(p.x, p.y + 1, p.z)
      sampled = false
      manager.update(n, 1 / 60, { X: 0, Y: 0 }, 6, null)
      assert.equal(sampled, frustum.intersectsSphere(sphere))
    }
  }
})
