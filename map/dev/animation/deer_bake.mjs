// 12-22 野鹿死亡、重受擊、嗅聞與岩羊嗅聞烤製：製作人補的 Meshy 片段 → c/deer_combat.json（deer_deathL／R、deer_cower、deer_graze）、c/ibex.json（ibex_graze）。
// 野鹿近景遠景都直接播片段，沒有逐腳修正，所以貼地要先在這裡逐格量好。
//   死亡：0.54～0.72 秒「前身揚起→側倒」翻得太快，拉長成 0.3 秒；右倒由 fall_clip.mjs 鏡射。
//   嗅聞：來源已修成「低到腿前就停、嘴朝前」（製作人退過頭折到前腿下的原片），頸部照播，這裡只把蹄放回地面。
// 用法（在儲存庫根目錄）：node map/dev/animation/deer_bake.mjs deer_new3.json ibex_new2.json
import { readFileSync, writeFileSync } from 'node:fs'
import { stage, probe, THREE as T } from '../test/mob/stage.mjs'
import { fallClip } from './fall_clip.mjs'
import { skinGap } from './mob_surface.mjs'

const load = (f) => JSON.parse(readFileSync(f, 'utf8')),
  file = (n) => new URL('../../c/' + n + '.json', import.meta.url)
const S = await stage()
// 一種動物的烤製台。stance＝前蹄要踩回去的站姿片段
async function bench(sp, stance) {
  const m = await S.spawn(sp),
    p = probe(m),
    model = m.g.children[0],
    { bones, skin, names } = p,
    gap = skinGap(T, skin)
  m.mix.stopAllAction()
  m.g.position.set(0, 0, 0)
  m.g.rotation.set(0, 0, 0)
  const horn = names.map((n, i) => (/head|ear|neck/.test(n) ? i : -1)).filter((i) => i >= 0)
  const low = (list) => list.reduce((y, i) => Math.min(y, p.vertex(i).y), Infinity)
  const round = (a) => Array.from(a, (x) => +x.toFixed(5))
  const clean = (j) => ({ ...j, tracks: j.tracks.filter((t) => t.name === 'root.position' || t.name.endsWith('.quaternion')) })
  // 前蹄放回地面：由下往上逐節轉（蹄腕、前臂、肩胛），把趾帶到目標點。只用在吃草
  function plant(side, goal) {
    const chain = ['frontHorselink', 'frontLwr', bones.some((b) => b.name === 'frontUprL') ? 'frontUpr' : 'clavicle'].map((n) => bones.find((b) => b.name === n + side)),
      end = bones.find((b) => b.name === 'frontToe' + side),
      a = new T.Vector3(),
      b = new T.Vector3(),
      o = new T.Vector3(),
      q = new T.Quaternion(),
      w = new T.Quaternion(),
      one = new T.Quaternion()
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
  // 原片前半身抬得太高、前蹄搆不到地時，把前半身往下壓到剛好搆得到；頸根反轉同樣角度，頭頸維持原片的姿勢
  function crouch([low, neck], y) {
    const get = (n) => bones.find((b) => b.name === n),
      w = new T.Quaternion(),
      turn = new T.Quaternion(),
      x = new T.Vector3(1, 0, 0),
      a = new T.Vector3(),
      b = new T.Vector3()
    const tilt = (bone, r) => {
      bone.parent.getWorldQuaternion(w)
      bone.quaternion.premultiply(w.clone().invert().multiply(turn.setFromAxisAngle(x, r)).multiply(w))
      bone.updateMatrixWorld(true)
    }
    const gapOf = (s) => {
      let long = 0
      const line = ['frontUpr', 'frontLwr', 'frontHorselink', 'frontToe'].map((n) => get(n + s).getWorldPosition(new T.Vector3()))
      for (let k = 1; k < line.length; k++) long += line[k].distanceTo(line[k - 1])
      b.copy(spot.get(s))
      b.y += y
      return a.copy(line[0]).distanceTo(b) - 0.985 * long
    }
    for (let k = 0; k < 60 && Math.max(gapOf('L'), gapOf('R')) > 0; k++) {
      tilt(get(low), 0.01)
      tilt(get(neck), -0.01)
    }
    // 吻端一定留在前蹄前面，頭不會伸到前腿底下
    const nose = () => p.vertex(snout).z,
      ahead = Math.max(spot.get('L').z, spot.get('R').z) + 0.15
    for (let k = 0; k < 90 && nose() < ahead; k++) tilt(get(neck), -0.01)
  }
  function bake(json, name, { warp = (t) => t, floor = () => gap(() => 0), feet = false, trunk = null } = {}) {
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
      m.g.updateMatrixWorld(true)
      let y = floor()
      if (feet) {
        // 後蹄著地為準，前蹄踩在站姿的位置
        y = low(hind)
        if (trunk) crouch(trunk, y)
        for (const s of ['L', 'R']) {
          const g = spot.get(s).clone()
          g.y += y
          plant(s, g)
        }
      }
      y = Math.min(y, gap(() => 0))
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
        name,
        duration: at.at(-1),
        uuid: T.MathUtils.generateUUID(),
        blendMode: 2500,
        tracks: [
          { name: 'root.position', type: 'vector', times: at, values: round(move) },
          ...bones.map((b) => ({ name: b.name + '.quaternion', type: 'quaternion', times: at, values: round(rows.get(b)) })),
        ],
      },
    }
  }
  const hind = names.map((n, i) => (/^rear(Toe|Foot|Horselink)/.test(n) ? i : -1)).filter((i) => i >= 0),
    spot = new Map()
  let snout = 0
  {
    const clip = T.AnimationClip.parse(clean(stance)),
      mixer = new T.AnimationMixer(model)
    mixer.clipAction(clip).play()
    mixer.setTime(0)
    m.g.updateMatrixWorld(true)
    for (const s of ['L', 'R']) {
      const v = bones.find((b) => b.name === 'frontToe' + s).getWorldPosition(new T.Vector3())
      // 站姿片段的前蹄可能懸空，一律放到蹄底貼地的高度
      v.y -= low(names.map((n, i) => (new RegExp('^front(Toe|Foot|Horselink)' + s).test(n) ? i : -1)).filter((i) => i >= 0))
      spot.set(s, v)
    }
    snout = horn.reduce((b, j) => (p.vertex(j).z > p.vertex(b).z ? j : b))
  mixer.stopAllAction()
    mixer.uncacheRoot(model)
  }
  return { bake, model, skin, clean }
}
const slow = (t) => (t < 0.54 ? t : t < 0.72 ? 0.54 + ((t - 0.54) * 0.3) / 0.18 : t + 0.12)
const src = load(process.argv[2]),
  out = load(file('deer_combat')),
  { bake, model, skin, clean } = await bench('deer', src.D_fawn_idle01)
for (const [name, side] of [
  ['deer_deathL', 1],
  ['deer_deathR', -1],
]) {
  // fallClip 以站姿為基準鏡射
  skin.skeleton.pose()
  const c = fallClip(T, model, clean(src.D_wolf_dead), side)
  out[name] = bake(c, name, { warp: slow }).clip
}
out.deer_cower = bake(src.D_leopard_sesuo, 'deer_cower').clip
const graze = bake(src.D_fawn_idle01, 'deer_graze', { feet: true })
out.deer_graze = graze.clip
console.log('嗅聞最低點離地', graze.tip.toFixed(3))
writeFileSync(file('deer_combat'), JSON.stringify(out))
const goats = load(file('ibex')),
  goat = (await bench('ibex', goats.I_fawn_idle)).bake(load(process.argv[3]).I_fawn_idle01, 'ibex_graze', { feet: true, trunk: ['spine_02', 'neck1'] })
goats.ibex_graze = goat.clip
console.log('岩羊嗅聞最低點離地', goat.tip.toFixed(3))
writeFileSync(file('ibex'), JSON.stringify(goats))
