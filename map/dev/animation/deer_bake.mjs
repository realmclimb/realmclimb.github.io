// 12-22 野鹿死亡、重受擊、吃草烤製：製作人補的 Meshy 片段 → c/deer_combat.json（deer_deathL／R、deer_cower、deer_graze）。
// 野鹿近景遠景都直接播片段，沒有逐腳修正，所以貼地要先在這裡逐格量好。
//   死亡：0.54～0.72 秒「前身揚起→側倒」翻得太快，拉長成 0.3 秒；右倒由 fall_clip.mjs 鏡射。
//   吃草：原片低到最底時鹿角插進地裡，頸部離開站姿的幅度逐步收小，直到吻端與角尖都不進地面。
// 用法（在儲存庫根目錄）：node map/dev/animation/deer_bake.mjs deer_new3.json
import { readFileSync, writeFileSync } from 'node:fs'
import { stage, probe, THREE as T } from '../test/mob/stage.mjs'
import { fallClip } from './fall_clip.mjs'
import { skinGap } from './mob_surface.mjs'

const src = JSON.parse(readFileSync(process.argv[2], 'utf8')),
  file = new URL('../../c/deer_combat.json', import.meta.url)
const S = await stage(),
  m = await S.spawn('deer'),
  p = probe(m),
  model = m.g.children[0],
  { bones, skin, names } = p,
  gap = skinGap(T, skin)
m.mix.stopAllAction()
m.g.position.set(0, 0, 0)
m.g.rotation.set(0, 0, 0)
const horn = names.map((n, i) => (/head|ear|neck/.test(n) ? i : -1)).filter((i) => i >= 0),
  body = names.map((n, i) => (/head|ear|neck/.test(n) ? -1 : i)).filter((i) => i >= 0)
const low = (list) => list.reduce((y, i) => Math.min(y, p.vertex(i).y), Infinity)
// 這副骨架的前腿接在頸根上，動到腿的上層骨頭前蹄會跟著翹起來。只調沒有帶腿的頸骨與頭
const toe = bones.find((b) => b.name === 'frontToeL')
const carries = (b) => {
  for (let o = toe; o; o = o.parent) if (o === b) return true
  return false
}
const bendable = (b) => /^neck|^head$/.test(b.name) && !carries(b)
const round = (a) => Array.from(a, (x) => +x.toFixed(5))
const clean = (j) => ({ ...j, tracks: j.tracks.filter((t) => t.name === 'root.position' || t.name.endsWith('.quaternion')) })
// 前蹄放回地面：由下往上逐節轉（蹄腕、前臂、肩胛），把趾帶到目標點。只用在吃草
function plant(side, goal) {
  const chain = ['frontHorselink', 'frontLwr', 'clavicle'].map((n) => bones.find((b) => b.name === n + side)),
    end = bones.find((b) => b.name === 'frontToe' + side),
    a = new T.Vector3(), b = new T.Vector3(), o = new T.Vector3(), q = new T.Quaternion(), w = new T.Quaternion(), one = new T.Quaternion()
  for (let k = 0; k < 24; k++)
    for (const [i, bone] of chain.entries()) {
      bone.getWorldPosition(o)
      end.getWorldPosition(a).sub(o).normalize()
      b.copy(goal).sub(o).normalize()
      q.setFromUnitVectors(a, b).slerp(one, i === 0 ? 0.75 : 0.35)
      bone.parent.getWorldQuaternion(w)
      bone.quaternion.premultiply(w.clone().invert().multiply(q).multiply(w))
      bone.updateMatrixWorld(true)
    }
}
function bake(json, name, { warp = (t) => t, floor = () => gap(() => 0), neck = 1, feet = false } = {}) {
  const clip = T.AnimationClip.parse(clean(json)),
    mixer = new T.AnimationMixer(model),
    root = bones.find((b) => b.name === 'root')
  mixer.clipAction(clip).play()
  const times = Array.from(clip.tracks.find((t) => t.name === 'root.quaternion').times)
  const rows = new Map(bones.map((b) => [b, []])),
    move = []
  let tip = Infinity
  for (const t of times) {
    mixer.setTime(Math.min(t, clip.duration - 1e-4))
    const bent = bones.filter((b) => /^neck|^head$|^chest$|^spine/.test(b.name))
    for (const b of bent) b.quaternion.copy(stand.get(b).clone().slerp(b.quaternion, neck))
    m.g.updateMatrixWorld(true)
    let y = floor()
    if (feet) {
      // 後蹄著地為準，前蹄踩在站姿的位置
      y = low(hind)
      for (const s of ['L', 'R']) {
        const g = spot.get(s).clone()
        g.y += y
        plant(s, g)
      }
    }
    const w = root.getWorldPosition(new T.Vector3())
    w.y -= y
    root.parent.worldToLocal(w)
    move.push(...w.toArray())
    tip = Math.min(tip, low(horn) - y)
    for (const b of bones) {
      const v = rows.get(b),
        q = b.quaternion.toArray(),
        n = v.length
      if (n && q[0] * v[n - 4] + q[1] * v[n - 3] + q[2] * v[n - 2] + q[3] * v[n - 1] < 0) for (let i = 0; i < 4; i++) q[i] *= -1
      v.push(...q)
    }
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(model)
  const at = round(times.map(warp))
  return {
    tip,
    clip: {
      name, duration: at.at(-1), uuid: T.MathUtils.generateUUID(), blendMode: 2500,
      tracks: [
        { name: 'root.position', type: 'vector', times: at, values: round(move) },
        ...bones.map((b) => ({ name: b.name + '.quaternion', type: 'quaternion', times: at, values: round(rows.get(b)) })),
      ],
    },
  }
}
// 站姿的頸部：取平常待機第一格
const stand = new Map()
{
  const idle = JSON.parse(readFileSync(new URL('../../c/deer_meshy.json', import.meta.url), 'utf8')).D_fawn_idle02,
    mixer = new T.AnimationMixer(model)
  mixer.clipAction(T.AnimationClip.parse(clean(idle))).play()
  mixer.setTime(0)
  for (const b of bones) if (/^neck|^head$|^chest$|^spine/.test(b.name)) stand.set(b, b.quaternion.clone())
  mixer.stopAllAction()
  mixer.uncacheRoot(model)
}
const hind = names.map((n, i) => (/^rear(Toe|Foot|Horselink)/.test(n) ? i : -1)).filter((i) => i >= 0),
  spot = new Map()
{
  const clip = T.AnimationClip.parse(clean(src.D_fawn_idle01)),
    mixer = new T.AnimationMixer(model)
  mixer.clipAction(clip).play()
  mixer.setTime(0)
  m.g.updateMatrixWorld(true)
  for (const s of ['L', 'R']) {
    const v = bones.find((b) => b.name === 'frontToe' + s).getWorldPosition(new T.Vector3())
    v.y -= low(hind)
    spot.set(s, v)
  }
  // 原片第一格左前蹄懸空，兩蹄都踩到同一個高度
  spot.get('L').y = spot.get('R').y = Math.min(spot.get('L').y, spot.get('R').y)
  mixer.stopAllAction()
  mixer.uncacheRoot(model)
}
const slow = (t) => (t < 0.54 ? t : t < 0.72 ? 0.54 + ((t - 0.54) * 0.3) / 0.18 : t + 0.12)
const out = JSON.parse(readFileSync(file, 'utf8'))
for (const [name, side] of [['deer_deathL', 1], ['deer_deathR', -1]]) {
  // fallClip 以站姿為基準鏡射
  skin.skeleton.pose()
  const c = fallClip(T, model, clean(src.D_wolf_dead), side)
  out[name] = bake(c, name, { warp: slow }).clip
}
out.deer_cower = bake(src.D_leopard_sesuo, 'deer_cower').clip
let neck = +(process.env.NECK || 1), graze
do graze = bake(src.D_fawn_idle01, 'deer_graze', { neck, feet: true })
while (!process.env.NECK && graze.tip < 0.01 && (neck -= 0.02) > 0.4)
out.deer_graze = graze.clip
console.log('吃草頸部留', neck.toFixed(3), '角尖離地', graze.tip.toFixed(3))
writeFileSync(file, JSON.stringify(out))
