import assert from 'node:assert/strict'
import { T, scene, clips, g } from './fixture.mjs'
import { probe } from '../mob/stage.mjs'
import { capyMotion } from '../../game/capy_motion.mjs'
import { stretchGuard } from './stretch.mjs'

function check(action, hz, grade = 0) {
  const group = new T.Group(),
    model = T.SkeletonUtils.clone(scene)
  group.add(model)
  group.scale.setScalar((g.scale.x * 1.7) / 1.15)
  const rig = capyMotion(T, group, clips)
  const { skin, vertex, names } = probe({ g: group }),
    guard = stretchGuard(T, skin, group.scale.x)
  const p = skin.geometry.attributes.position,
    feet = [],
    body = []
  for (let i = 0; i < p.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(p, i).add(model.position).multiplyScalar(g.scale.x)
    if (v.y < 0.024) feet.push(i)
    if (v.y < 0.28 && Math.abs(v.x) < 0.065 && Math.abs(v.z) < 0.14) body.push(i)
  }
  const shore = action === 'shore',
    floor = (x, z) =>
      shore && grade ? -1.22 * Math.sin(Math.PI * Math.min(1, Math.max(0, z / 9.6))) ** 2 : grade * z
  let lift = 0,
    slip = 0,
    belly = Infinity,
    low = Infinity,
    peak = 0,
    prior
  const prev = []
  for (let i = 0; i <= hz * (shore ? 6 : 2); i++) {
    const t = i / hz,
      z = shore ? t * (grade ? 1.6 : 0.85) : 0
    group.position.set(0, floor(0, z), z)
    const water = shore ? (grade ? 0 : 1.22 * Math.sin((Math.PI * t) / 6) ** 2) : -Infinity
    rig.update(1 / hz, floor, false, water, action, t)
    guard.sample(i)
    if (i) peak = Math.max(peak, Math.abs(group.position.y - prior))
    prior = group.position.y
    lift = Math.max(lift, prior - floor(0, z))
    for (const j of feet) {
      const v = vertex(j)
      v.y -= floor(v.x, v.z)
      if (v.y < 0.018 && prev[j]?.y < 0.018)
        slip = Math.max(slip, Math.hypot(v.x - prev[j].x, v.z - prev[j].z))
      prev[j] = v
    }
  }
  console.log(action, hz, grade, { stretch: guard.max, slip, peak, lift })
  assert(guard.max <= 1.6 && slip <= 0.01)
  if (shore) assert(lift > 0.6 && peak < 1.5 / hz && Math.abs(prior) < 0.001)
}
for (const hz of [30, 60]) {
  check('shore', hz)
  check('shore', hz, 1)
}
