// 12-22 野豬奔跑片段烤製：製作人補的 Meshy「牛奔跑」套在野豬身上會前高後低、肚子貼地、後腿甩到背後。
// 修法：後腿三節離開週期平均姿勢的擺幅收到 0.6、前腿 0.85，整隻以左右軸往前壓 20 度，頸再低 8 度，逐格最低蹄貼地。
// 結果直接寫進 c/boar_meshy.json（B_cattle_run），遊戲不再逐格算。用法（在儲存庫根目錄）：
//   node map/dev/animation/boar_bake.mjs boar_new2.json
import { readFileSync, writeFileSync } from 'node:fs'
import { T, make } from '../test/mob/model.mjs'

const src = JSON.parse(readFileSync(process.argv[2], 'utf8')),
  json = src.B_cattle_Frun,
  file = new URL('../../c/boar_meshy.json', import.meta.url)
const { rig } = await make('boar'),
  model = rig.root.children[0],
  bones = rig.skin.skeleton.bones,
  find = (n) => bones.find((b) => b.name === n)
const clip = T.AnimationClip.parse({ ...json, tracks: json.tracks.filter((t) => !t.name.endsWith('.scale')) })
const X = new T.Vector3(1, 0, 0),
  q = new T.Quaternion(),
  mean = new T.Quaternion()
for (const t of clip.tracks) {
  if (!t.name.endsWith('quaternion') || t.values.length < 8) continue
  const k = /^rear(Leg|Lwr|Horselink)/.test(t.name) ? 0.6 : /^(clavicle|frontLwr)/.test(t.name) ? 0.85 : 1
  if (k === 1) continue
  const v = t.values,
    s = [0, 0, 0, 0]
  for (let i = 0; i < v.length; i += 4) {
    const d = v[i] * v[0] + v[i + 1] * v[1] + v[i + 2] * v[2] + v[i + 3] * v[3] < 0 ? -1 : 1
    for (let j = 0; j < 4; j++) s[j] += d * v[i + j]
  }
  mean.fromArray(s).normalize()
  for (let i = 0; i < v.length; i += 4) mean.clone().slerp(q.fromArray(v, i), k).toArray(v, i)
}
const mixer = new T.AnimationMixer(model)
mixer.clipAction(clip).play()
function turn(b, deg) {
  b.parent.updateWorldMatrix(true, false)
  const w = b.parent.getWorldQuaternion(new T.Quaternion()).invert()
  b.quaternion.premultiply(q.setFromAxisAngle(X.clone().applyQuaternion(w), (deg * Math.PI) / 180))
}
const times = Array.from(clip.tracks.find((t) => t.name === 'root.quaternion').times),
  root = find('root'),
  hips = find('hips'),
  rows = new Map(bones.map((b) => [b, []])),
  move = [],
  low = []
let z0
for (const t of times) {
  mixer.setTime(Math.min(t, clip.duration - 1e-4))
  turn(root, 20)
  turn(find('neck1'), 8)
  rig.root.updateMatrixWorld(true)
  // 前後位移交給遊戲，只留起伏
  const p = root.getWorldPosition(new T.Vector3()),
    h = hips.getWorldPosition(new T.Vector3())
  z0 ??= h.z
  low.push(rig.minY())
  move.push([p.x, p.y, p.z - (h.z - z0)])
  for (const b of bones) rows.get(b).push(...b.quaternion.toArray())
}
// 騰空只留三成：野豬重，四蹄不會同時離地太高
const base = Math.min(...low),
  local = []
for (const [i, m] of move.entries()) root.parent.worldToLocal(new T.Vector3(m[0], m[1] - 0.7 * (low[i] - base), m[2])).toArray(local, local.length)
const r = (a, n = 5) => Array.from(a, (x) => +x.toFixed(n))
const out = {
  name: 'B_cattle_run', duration: clip.duration, uuid: 'b0a4c0de-0001-4b0a-9c22-20261222b0a4', blendMode: 2500,
  tracks: [
    { name: 'root.position', type: 'vector', times: r(times), values: r(local) },
    ...bones.map((b) => ({ name: b.name + '.quaternion', type: 'quaternion', times: r(times), values: r(rows.get(b)) })),
  ],
}
const cower = src.B_leopard_sesuo
cower.tracks = cower.tracks
  .filter((t) => t.name === 'root.position' || t.name.endsWith('.quaternion'))
  .map((t) => ({ ...t, times: r(t.times), values: r(t.values) }))
const all = JSON.parse(readFileSync(file, 'utf8'))
Object.assign(all, { B_cattle_run: out, B_leopard_sesuo: cower })
writeFileSync(file, JSON.stringify(all))
console.log('寫入', file.pathname, '奔跑', JSON.stringify(out).length, '縮身', JSON.stringify(cower).length)
