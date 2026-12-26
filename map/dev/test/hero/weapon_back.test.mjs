import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { backFit } from '../../animation/weapon_back.mjs'
import { twinBack } from '../../animation/twin_back.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { grabAt } from '../../animation/weapon_play.mjs'
const T = createRequire(import.meta.url)('three')
for (const kind of ['gs', 'bo', 'st', 'sh'])
  for (const sex of 'mf') {
    test(kind + sex + ' 收回不累加，握上前還原到原軌跡，換動作連續', () => {
      const clip = tracks[kind + sex],
        grip = grabAt(clip)
      const parts = clip.gear.map((name) => Object.assign(new T.Group(), { name: 'trial-' + name }))
      for (const [i, o] of parts.entries()) o.position.fromArray(clip.stow[i])
      const reset = parts.map((o) => o.position.clone())
      const root = new T.Group(),
        rack = backFit(T, kind, sex, parts, root, grip)
      const last = parts.map((o) => o.quaternion.clone())
      for (let i = 0; i < 160; i++) {
        rack.restore()
        for (const [j, o] of parts.entries()) assert.ok(o.position.equals(reset[j]))
        root.userData.cloak = i > 75
        const p = i < 120 ? 0 : Math.min(grip, (i - 120) / 28)
        rack.update(1 / 60, p, i < 40 ? 'Idle' : 'MH_WALK', !i)
        for (const [j, o] of parts.entries()) {
          if (i) assert.ok(last[j].angleTo(o.quaternion) < (35 * Math.PI) / 180)
          if (p === grip) assert.ok(o.position.equals(reset[j]))
          last[j].copy(o.quaternion)
        }
      }
    })
  }

test('垂背長髮把法杖和弓往外推，短髮不動，箭袋不動', () => {
  for (const [kind, id, push] of [['st', 201, 0.2], ['st', 14, 0.156], ['bo', 201, 0.157], ['st', 2, 0]]) {
    const clip = tracks[kind + 'f']
    const at = (hair) => {
      const parts = clip.gear.map((name) => Object.assign(new T.Group(), { name: 'trial-' + name }))
      for (const [i, o] of parts.entries()) { o.position.fromArray(clip.stow[i]); o.quaternion.fromArray(clip.stow[i], 3) }
      const root = new T.Group(), head = Object.assign(new T.Bone(), { name: 'mixamorigHead' }), mesh = new T.Mesh()
      mesh.userData.hair = hair
      root.add(head.add(mesh))
      backFit(T, kind, 'f', parts, root, grabAt(clip)).update(1 / 60, 0, 'Idle', true)
      return parts
    }
    const a = at(0), b = at(id)
    for (const [i, o] of a.entries()) {
      const main = /staff|bow/.test(o.name)
      assert.ok(Math.abs(o.position.z - b[i].position.z - (main ? push : 0)) < 1e-6, kind + id + o.name)
    }
  }
})
for (const sex of 'mf')
  test('雙刀背放：刀貼在骨盆後面、收拔交接不跳動、握滿後不動刀與手臂 ' + sex, () => {
    const clip = tracks['tw' + sex], grab = grabAt(clip), bones = {}
    const rig = { Hips: [null, 0, 0.55, 0], Spine2: ['Hips', 0, 0.27, 0] }
    for (const [s, k] of [['Left', 1], ['Right', -1]]) Object.assign(rig, { [s + 'UpLeg']: ['Hips', k * 0.09, -0.05, 0], [s + 'Leg']: [s + 'UpLeg', 0, -0.2, 0], [s + 'Shoulder']: ['Spine2', k * 0.05, 0.1, 0], [s + 'Arm']: [s + 'Shoulder', k * 0.1, 0, 0], [s + 'ForeArm']: [s + 'Arm', k * 0.02, -0.17, 0], [s + 'Hand']: [s + 'ForeArm', k * 0.02, -0.16, 0] })
    for (const [name, [up, ...at]] of Object.entries(rig)) { bones[name] = new T.Bone(); bones[name].position.set(...at); if (up) bones[up].add(bones[name]) }
    const parts = clip.gear.map(() => new T.Group()); parts.forEach((o) => bones.Spine2.add(o))
    let on = false
    const rack = twinBack(T, sex, clip, bones, parts, () => on, grab), rest = Object.values(bones).map((b) => b.quaternion.clone())
    const run = (p, name, first) => {
      Object.values(bones).forEach((b, i) => b.quaternion.copy(rest[i])); on = p >= grab
      parts.forEach((o, i) => { o.position.fromArray(clip.stow[i]); o.quaternion.fromArray(clip.stow[i], 3) }); bones.Hips.updateMatrixWorld(true)
      rack.update(1 / 60, p, name, first); return parts.map((o) => ({ p: o.position.clone(), q: o.quaternion.clone() }))
    }
    let old = run(0, 'Idle', true)
    old.forEach(({ p }, i) => { const h = p.clone().add(bones.Spine2.position); assert.ok(h.z < -0.08 && h.z > -0.26 && Math.sign(h.x) === (i ? 1 : -1), String(h.toArray())) })
    // 站、走、跑、翻滾、游泳之間換位置，單格不跳
    for (const name of ['MH_WALK', 'MH_RUN', 'Dodge_Forward', 'Idle', 'Swim_Forward', 'Idle']) for (let i = 0; i < 40; i++) {
      const now = run(0, name); now.forEach((n, j) => { assert.ok(n.p.distanceTo(old[j].p) < 0.03, name); assert.ok(n.q.angleTo(old[j].q) < 0.35, name) }); old = now
    }
    // 手握上去的前後兩格，刀在同一個地方
    const a = run(grab - 1e-4, 'Sword_Idle'), b = run(grab + 1e-4, 'Sword_Idle')
    a.forEach((n, j) => { assert.ok(n.p.distanceTo(b[j].p) < 0.002); assert.ok(n.q.angleTo(b[j].q) < 0.02) })
    const full = run(1, 'Sword_Idle'); full.forEach((n, j) => assert.ok(n.p.equals(new T.Vector3().fromArray(clip.stow[j]))))
    Object.values(bones).forEach((o, i) => assert.ok(o.quaternion.equals(rest[i])))
  })
