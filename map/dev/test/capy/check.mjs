// NODE_PATH 指向 three r128 的 node_modules。使用正式模型、貼皮與未改的兩個片段。
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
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
import { capyRest } from '../../game/capy_motion.mjs'
const pose = capyRest(T, g, clips.capy_idle),
  { names, vertex } = probe({ g })
const pads = new Set()
let prev = [],
  slip = 0,
  low = 1,
  high = 0
for (let i = 0; i <= 144; i++) {
  pose(i / 30, true)
  g.updateMatrixWorld(true)
  let muzzle = 1
  for (let j = 0; j < names.length; j++) {
    if (names[j] === 'head') muzzle = Math.min(muzzle, vertex(j).y)
    if (!/Foot|Toe|Horselink/.test(names[j])) continue
    const v = vertex(j)
    if (v.y < 0.025) pads.add(names[j].replace(/(Foot|Toe|Horselink).*/, '') + names[j].slice(-1))
    if (prev[j] && v.y < 0.025) slip = Math.max(slip, v.distanceTo(prev[j]))
    prev[j] = v.clone()
  }
  low = Math.min(low, muzzle)
  high = Math.max(high, muzzle)
}
assert.equal(pads.size, 4)
assert(slip <= 0.01 && high - low > 0.15 && low > 0.18)
console.log({ slip, low, high })
