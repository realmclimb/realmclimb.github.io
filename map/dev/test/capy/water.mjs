import assert from 'node:assert/strict'
import { T, scene, clips, g } from './fixture.mjs'
import { probe } from '../mob/stage.mjs'
import { capyMotion, capyMoves } from '../../game/capy_motion.mjs'
import { stretchGuard } from './stretch.mjs'

function check(action, hz, grade = 0) {
  const group = new T.Group(),
    model = T.SkeletonUtils.clone(scene)
  group.add(model)
  group.scale.setScalar((g.scale.x * 1.7) / 1.15)
  const rig = capyMotion(T, group, clips)
  const { skin, vertex } = probe({ g: group }),
    guard = stretchGuard(T, skin, group.scale.x)
  const p = skin.geometry.attributes.position,
    feet = [],
    body = [],
    jaw = []
  for (let i = 0; i < p.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(p, i).add(model.position).multiplyScalar(g.scale.x)
    if (v.y < 0.024) feet.push(i)
    if (v.x > 0.17 && v.y > 0.25 && v.z < 0.15) body.push(i)
    if (v.z > 0.45 && v.y < 0.48) jaw.push(i)
  }
  const move = capyMoves[action]
  const shore = action === 'shore',
    floor = (x, z) =>
      shore && grade ? -1.22 * Math.sin(Math.PI * Math.min(1, Math.max(0, z / 9.6))) ** 2 : grade * z
  let lift = 0,
    slip = 0,
    chin = Infinity,
    belly = Infinity,
    low = Infinity,
    peak = 0,
    prior
  const prev = [],
    stopped = []
  let lastOpacity = 1,
    headY,
    headStep = 0
  const head = model.getObjectByName('head')
  for (let i = 0; i <= hz * (shore ? 6 : move ? 3 : 2); i++) {
    const t = i / hz,
      z = shore
        ? t * (grade ? 1.6 : 0.85)
        : move?.dash
          ? move.dash * Math.max(0, Math.min(1, (t - move.wind) / move.strike))
          : 0
    group.position.set(0, floor(0, z), z)
    const water = shore ? (grade ? 0 : 1.22 * Math.sin((Math.PI * t) / 6) ** 2) : -Infinity
    rig.update(1 / hz, floor, false, water, action, t)
    guard.sample(i)
    const y = head.getWorldPosition(new T.Vector3()).y
    if (i) headStep = Math.max(headStep, Math.abs(y - headY))
    headY = y
    if (action === 'dead') {
      for (let j = 0; j < p.count; j++) {
        const v = vertex(j)
        low = Math.min(low, v.y - floor(v.x, v.z))
        if (t >= 0.8) {
          if (stopped[j]) assert(stopped[j].distanceTo(v) < 1e-5, '倒地後仍移動')
          else stopped[j] = v
        }
      }
      assert(skin.material.opacity <= lastOpacity)
      assert(!skin.material.transparent && skin.material.depthWrite)
      assert.equal(skin.customDepthMaterial.opacity, skin.material.opacity)
      if (t <= 1.28) assert.equal(skin.material.opacity, 1)
      lastOpacity = skin.material.opacity
      if (t >= 0.8)
        for (const j of jaw) {
          const v = vertex(j)
          chin = Math.min(chin, v.y - floor(v.x, v.z))
        }
      if (t >= 0.8)
        for (const j of body) {
          const v = vertex(j)
          belly = Math.min(belly, v.y - floor(v.x, v.z))
        }
    }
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
  console.log(
    action,
    hz,
    grade,
    ...[guard.max, slip, peak, headStep, ...(action === 'dead' ? [low, belly, chin] : [])].map((x) =>
      x.toFixed(6),
    ),
  )
  if (action === 'dead') {
    assert(low >= 0 && belly <= 0.003 && chin <= 0.003, '穿地或懸空')
    assert(!skin.visible && lastOpacity === 0)
  }
  assert(guard.max <= 1.6 && slip <= 0.01)
  if (shore) assert(headStep < 3 / hz && lift > 0.6 && peak < 1.5 / hz && Math.abs(prior) < 0.001)
}
for (const hz of [30, 60]) {
  for (const name of Object.keys(capyMoves)) check(name, hz)
  for (const action of ['light', 'heavy', 'dead']) check(action, hz)
  check('dead', hz, 0.1)
  check('dead', hz, -0.1)
  check('shore', hz)
  check('shore', hz, 1)
}
