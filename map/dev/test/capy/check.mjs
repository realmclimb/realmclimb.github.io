import { stretchGuard } from './stretch.mjs'
// NODE_PATH 指向 three r128 的 node_modules。使用正式模型、貼皮與未改的兩個片段。
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { capyMotion } from '../../game/capy_motion.mjs'
import { THREE as T, probe } from '../mob/stage.mjs'
const file = (p) => new URL('../../../' + p, import.meta.url)
const read = (p) => JSON.parse(readFileSync(file(p)))
const decoder = createRequire(import.meta.url)(file('cc/meshopt_decoder.js').pathname)
await decoder.ready
const j = read('g/capy.json')
j.buffers[0].uri =
  'data:application/octet-stream;base64,' + readFileSync(file('g/capy.bin')).toString('base64')
for (const k of ['images', 'materials', 'textures']) delete j[k]
delete j.meshes[0].primitives[0].material
const { scene } = await new Promise((ok, no) =>
  new T.GLTFLoader().setMeshoptDecoder(decoder).parse(JSON.stringify(j), '', ok, no),
)
const clips = Object.fromEntries(
  Object.entries(read('c/capy.json')).map(([id, c]) => [id, T.AnimationClip.parse(c)]),
)
const g = new T.Group(),
  box = new T.Box3().setFromObject(scene)
g.scale.setScalar(1.15 / (box.max.z - box.min.z))
scene.position.y = -box.min.y
g.add(scene)
g.updateMatrixWorld(true)
for (const id of ['capy_idle', 'capy_walk']) assert.ok(clips[id]?.duration > 0, id)
const modes = [
  ['吃草', 0, 0],
  ['走', 0.48, 0],
  ['小跑', 1.08, 0],
  ['跑', (5.5 * 1.15) / 1.7, 0],
  ['轉', 0, 1.8],
  ['急轉', 0.75, 3.1],
  ['換速', 0, 0],
  ['待機', 0, 0],
]
function measure([name, speed, turn], scale, hz, old, grade = 0) {
  const group = new T.Group(),
    model = T.SkeletonUtils.clone(scene)
  group.scale.setScalar(g.scale.x * scale)
  group.add(model)
  const rig = !old && capyMotion(T, group, clips),
    mix = new T.AnimationMixer(model)
  if (old) mix.clipAction(clips.capy_walk).play()
  const { names, vertex, skin } = probe({ g: group })
  const guard = !old && stretchGuard(T, skin, group.scale.x)
  const sole = names.flatMap((n, i) =>
    (skin.geometry.attributes.position.getY(i) + model.position.y) * g.scale.x < 0.024 ? [i] : [],
  )
  const { skinWeight } = skin.geometry.attributes
  if (!old)
    for (const j of sole) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += skinWeight.array[j * 4 + k]
      assert.equal(sum, 1, '貼皮權重未正規化')
    }
  const floor = (x, z) => z * grade
  const legs = ['frontL', 'frontR', 'rearL', 'rearR'].map((key) => {
    const name = key.slice(0, -1),
      side = key.at(-1)
    const pos = (id) => model.getObjectByName(name + id + side).getWorldPosition(new T.Vector3())
    return { pos, front: name === 'front' }
  })
  const landings = []
  let planted = false
  const prev = [],
    angles = new Map(),
    pads = new Set()
  let slip = 0,
    low = 1,
    high = 0,
    peak = 0,
    cycle = 0,
    air = 0
  for (let i = 0; i <= hz * 5; i++) {
    const t = i / hz,
      h = turn * (t <= 2 ? t : 4 - t)
    if (name === '換速') speed = Math.max(0, Math.min(t * 2.5, (5.5 * 1.15) / 1.7, (4 - t) * 2.5))
    group.rotation.y = h
    group.position.x += (scale * speed * Math.sin(h)) / hz
    group.position.z += (scale * speed * Math.cos(h)) / hz
    group.position.y = floor(group.position.x, group.position.z)
    if (old) mix.update(1 / hz)
    else cycle = rig.update(1 / hz, floor, name === '吃草')
    group.updateMatrixWorld(true)
    if (guard) guard.sample(i)
    // 膝蓋的折向不得翻面，折彎平面跟隨身體朝向。
    if (!old)
      for (const { pos, front } of legs) {
        const b = pos('Lwr'),
          u = b.clone().sub(pos('Upr')),
          v = pos(front ? 'Horselink' : 'Foot').sub(b)
        const normal = u.cross(v).normalize()
        assert(
          (front ? -1 : 1) * normal.dot(new T.Vector3(Math.cos(h), 0, -Math.sin(h))) > 0.6,
          name + ' 膝蓋折向',
        )
      }
    let muzzle = 1,
      ground = false,
      left = false
    if (name === '吃草')
      for (let j = 0; j < names.length; j++)
        if (names[j] === 'head' && skin.geometry.attributes.position.getZ(j) * g.scale.x > 0.48)
          muzzle = Math.min(muzzle, vertex(j).y)
    low = Math.min(low, muzzle)
    high = Math.max(high, muzzle)
    for (const j of sole) {
      const v = vertex(j)
      v.y -= floor(v.x, v.z)
      if (v.y < 0.012 * scale) {
        ground = true
        if (names[j] === 'frontHorselinkL') left = true
        pads.add(names[j].replace(/(Foot|Toe|Horselink).*/, '') + names[j].slice(-1))
        if (prev[j]?.y < 0.012 * scale) slip = Math.max(slip, Math.hypot(v.x - prev[j].x, v.z - prev[j].z))
      }
      prev[j] = v.clone()
    }
    if (left && !planted && i > hz) landings.push(group.position.z)
    planted = left
    if (!ground) air++
    for (const bone of skin.skeleton.bones)
      if (/Upr|Lwr|Horselink|Foot/.test(bone.name)) {
        if (angles.has(bone)) peak = Math.max(peak, bone.quaternion.angleTo(angles.get(bone)))
        angles.set(bone, bone.quaternion.clone())
      }
  }
  if (!old) {
    console.log(name, guard.max, guard.where, guard.edges)
    assert(guard.max <= 1.6, name + ' 拉伸 ' + guard.max + ' 格與頂點 ' + guard.where)
    assert.equal(pads.size, 4)
    assert(slip <= 0.01, name + ' 腳滑 ' + slip)
    assert((peak * 180) / Math.PI <= (grade ? 2700 : 2100) / hz, name + ' 關節跳動')
    if (name === '吃草') console.log('口鼻', low, high)
    if (name === '吃草') assert(low / scale > 0.02 && low / scale < 0.06 && high / scale > 0.36)
    if (name === '跑') {
      assert(air > 0)
      const distance = (landings.at(-1) - landings[0]) / (landings.length - 1)
      assert(
        Math.abs(distance / scale - 0.98) < 0.01 && Math.abs(((cycle / 5) * distance) / scale - speed) < 0.03,
      )
      console.log('同腳落點距離', distance.toFixed(3), 'm')
    }
  }
  console.log(
    old ? '原片' + name : name,
    grade,
    scale,
    hz,
    (slip * 100).toFixed(3),
    Math.round((peak * 180) / Math.PI),
    air,
    cycle.toFixed(2),
    pads.size,
    low.toFixed(3),
  )
}
for (const mode of modes.slice(1, -1)) measure(mode, 1, 30, true)
for (const scale of [1.7 / 1.15, 1])
  for (const hz of [30, 60]) for (const mode of modes) measure(mode, scale, hz, false)

for (const grade of [-0.1, 0.1])
  for (const mode of modes.slice(1)) measure(mode, 1.7 / 1.15, 60, false, grade)
