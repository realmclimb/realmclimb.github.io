import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { backFit } from '../../animation/weapon_back.mjs'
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
