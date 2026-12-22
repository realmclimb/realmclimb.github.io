import { stride } from './stride.mjs'
import { brace } from './brace.mjs'
import { harness } from './harness.mjs'
import { createGripRig, smooth as S } from './rig.mjs'
import { heroContacts } from '../animation/hero_contact.mjs'
import { archer } from './archer.mjs'
import { fighter } from './fighter.mjs'
export const names = { bo: '蜜木獵弓', st: '柳枝杖', tw: '獵戶雙刀' }
// 代號、名稱、基底片段、演練秒數、取景半寬、高度與縱深。時間不寫入正式招式表。
export const moves = [
  ['bo-idle', '持弓待機', 'IDLE0', 2.8],
  ['bo-walk', '持弓行走', 'WALK', 3],
  ['bo-run', '持弓奔跑', 'MB_RUN', 2.4],
  ['bo-take', '背後取箭', 'MB_DRAW', 1.53, 1.27, 0.93],
  ['bo-nock', '搭箭拉弦', 'MB_DRAW', 1.43, 1.29, 0.93],
  ['bo-quick', '快射', 'MB_DRAW_Q', 1.87, 1.32, 0.92, 0.19],
  ['bo-charge', '取箭・蓄力・放箭', 'MB_DRAW', 4.67, 1.32, 0.92, 0.19],
  ['bo-loose', '放箭', 'MB_LOOSE', 1.73, 1.32, 0.92, 0.19],
  ['bo-stow', '收弓', 'MB_LOOSE', 1.7],
  ['bo-pierce', '穿甲・重拉', 'MB_DRAW_Q', 2.7, 1.34, 0.89, 0.18],
  ['bo-rain', '箭雨・仰射', 'MB_DRAW_Q', 2.7, 1.46, 1.16, 0.12],
  ['bo-forward', '瞄準前進', 'MB_AIM_F', 2.4, 1.24, 0.93, 0.16],
  ['bo-reverse', '瞄準後退', 'MB_AIM_B', 3, 1.24, 0.93, 0.16],
  ['bo-back', '持弓退步', 'MB_BACK', 3],
  ['bo-scan', '左右索敵', 'MB_SCAN', 3.33, 1.23, 0.93, 0.14],
  ['st-idle', '持杖待機', 'IDLE0', 3],
  ['st-walk', '持杖行走', 'WALK', 3],
  ['st-run', '持杖奔跑', 'RUN', 2.6],
  ['st-bolt', '魔力彈', 'THRUST', 1.68, 1.24, 0.91, 0.12],
  ['st-wave', '震退波', 'BLOCKHIT', 2.08, 1.31, 0.92, 0.12],
  ['st-fire', '火球術', 'HV', 2.57, 1.34, 0.96, 0.13],
  ['st-hit', '持杖受擊', 'HITL', 1.56],
  ['st-roll', '持杖翻滾', 'ROLL', 1.6, 1.23],
  ['st-back', '背杖行走', 'WALK', 3],
  ['tw-idle', '雙刀待機', 'IDLE', 3],
  ['tw-walk', '雙刀行走', 'WALK', 3],
  ['tw-run', '雙刀奔跑', 'RUN', 2.6],
  ['tw-chain', '右斬・左斬・雙刀收尾', 'A1', 2.48, 1.24, 0.86, 0.15],
  ['tw-flank', '繞背快攻', 'THRUST', 2.3, 1.47, 0.95, 0.12],
  ['tw-hit', '雙刀受擊', 'HITL', 1.56],
  ['tw-roll', '雙刀翻滾', 'ROLL', 1.6, 1.28],
  ['tw-back', '腰側收刀行走', 'WALK', 3],
]
const shots = {
  take: [1.44, 0, 0],
  nock: [1.31, 0, 0],
  quick: [0.18 + 12 / 33, 0, 1.1],
  charge: [1.68, 1.85, 1],
  loose: [0, 0.45, 1],
  pierce: [0.18 + 12 / 21, 0.73, 1],
  rain: [0.18 + 12 / 30, 0.81, 1],
}
export function createPlayer(T, model) {
  const { hero, mix, bones, root, actions } = model,
    rig = createGripRig(T, model)
  const settle = groundSupport(T, model),
    foot = heroContacts(T, hero, root, model.sex, null)
  const all = Object.values(actions),
    bind = Object.values(bones).map((o) => [o, o.quaternion.clone(), o.quaternion.clone()])
  const V = T.Vector3,
    focus = new V()
  const ctx = { T, model, rig, focus, curve, S, sample }
  const bow = archer(ctx),
    melee = fighter(ctx)
  const { gear } = rig,
    fasten = harness(T, model, rig)
  let last = '',
    lastT = 0
  function sample(id, phase, weight = 1) {
    if (weight <= 0) return
    const a = actions[id]
    if (!a.isRunning()) a.reset().play()
    a.time = Math.max(0, Math.min(0.999999, phase)) * a.getClip().duration
    a.setEffectiveWeight(weight)
  }
  function body(p) {
    const { id, key, t, u, clip } = p
    const move = shots[key]
    p.ready = 0
    p.pitch = 0
    p.release = -1
    p.hold = 0
    p.heavy = 0
    p.breath = 0
    p.lean = 0
    if (id.startsWith('bo-') && move) {
      const [rise, hold, speed] = move,
        quick = clip === 'MB_DRAW_Q'
      const f = Math.min(1, rise ? t / rise : 1)
      const progress =
        key === 'take'
          ? 0.61 * f
          : key === 'nock'
            ? 0.61 + 0.39 * f
            : quick
              ? 0.73 + 0.27 * S(0.18, rise, t)
              : f
      p.ready = progress
      const into = S(0, 0.18, t)
      const at = rise + hold
      const loose = speed ? S(at - 0.035, at + 0.088, t) : 0
      const back = speed ? S(at + 0.46 / speed, at + 0.84 / speed, t) : 0
      const full = key === 'take' ? 0 : S(0.88, 1, progress)
      const light = quick ? 1 - into : 0
      const frame = quick ? (t - 0.18) / (rise - 0.18) : progress
      if (quick && t < 0.18) sample('IDLE0', 0, light)
      if (!quick || into) sample(quick ? 'MB_DRAW_Q' : 'MB_DRAW', frame, (1 - light) * (1 - full))
      sample('MB_HOLD', (t - rise) / 3.733, full * (1 - loose))
      sample('MB_LOOSE', (t - at) * speed * 1.5, loose * (1 - back))
      sample('IDLE0', u, back)
      p.hold = full * (1 - loose)
      p.breath = Math.sin(t * 5.25) * p.hold
      p.returning = back
      if (speed) p.release = at + 5 / (30 * speed)
      const recoil =
        p.release > 0 ? S(p.release, p.release + 0.093, t) * (1 - S(p.release + 0.1, p.release + 0.34, t)) : 0
      p.lean = key === 'pierce' ? ((14 * full * (1 - back) + 5 * recoil) * Math.PI) / 180 : 0
      p.heavy = key === 'pierce' ? full : 0
      p.pitch = key === 'rain' ? ((Math.PI * 40) / 180) * S(0.05, rise, t) * (1 - back) : 0
      p.quick = quick ? into : 1
      p.recoil = recoil
    } else if (id.startsWith('bo-')) {
      if (key === 'stow') {
        p.ready = 1
        p.returning = S(0.05, 0.93, u)
        sample('MB_LOOSE', 0.44 + 0.56 * u, 1 - p.returning)
        sample('IDLE0', u, p.returning)
      } else if (key === 'scan' || key === 'forward' || key === 'reverse') {
        const scan = key === 'scan'
        p.ready = 1
        p.aim = true
        sample(clip, scan ? u : p.phase)
      } else if (key === 'run') {
        sample(clip, p.phase, 0.63)
        sample('RUN', p.phase, 0.37)
      } else sample(clip, p.phase)
    } else melee.body(p)
  }
  const legs = stride(T, model, curve, S, settle)
  let planted = false
  const braceFeet = brace(T, model, S)
  const state = {}
  function pose(row, t, dt) {
    const [id, , clip, seconds] = row,
      key = id.slice(3),
      u = Math.min(1, t / seconds)
    const isBow = id.startsWith('bo-')
    const p = state
    p.row = row
    p.id = id
    p.key = key
    p.t = t
    p.u = u
    p.clip = clip
    p.seconds = seconds
    p.aim = false
    p.returning = 0
    p.quick = 1
    p.recoil = 0
    p.phase = (u * (key === 'run' ? 4 : clip === 'WALK' ? 3 : 2)) % 1
    // r128 的 PropertyMixer 會省略與上格相同的輸出。先還原上次取樣，再解本格。
    for (const [bone, , sampled] of bind) bone.quaternion.copy(sampled)
    for (const a of all) if (a.isRunning()) a.setEffectiveWeight(0)
    root.position.setScalar(0)
    hero.rotation.y = 0
    hero.position.setScalar(0)
    const plant = id === 'tw-chain'
    if (plant && !planted) {
      sample('IDLE0', 0)
      mix.update(0)
      const soles = [Infinity, Infinity]
      settle(0, soles)
      legs.lock(soles)
      planted = true
      actions.IDLE0.setEffectiveWeight(0)
    }
    body(p)
    mix.update(0)
    for (const [bone, , sampled] of bind) sampled.copy(bone.quaternion)
    // 前臂改由雙骨 IK 控制，消除原片反向骨軸造成的手肘翻轉。
    for (const [bone, rot] of bind) if (/(Arm|Hand)$/.test(bone.name)) bone.quaternion.copy(rot)
    if (isBow) bow.post(p)
    model.X.tick(dt)
    if (clip === 'WALK' || clip === 'RUN') foot.update(dt, 'MH_' + clip, true, false)
    if (plant) legs.apply(u)
    settle(1)
    if (id === 'st-wave') braceFeet(u)
    if (key === 'roll') root.position.y += 0.006
    rig.prepare()
    bow.pose(p)
    melee.pose(p)
    fasten(p)
    hero.updateMatrixWorld(true)
    return p
  }
  const play = (row, t, dt = 1 / 30) => {
    const [id] = row
    if (last !== id || t <= lastT || t - lastT > 0.08) foot.reset()
    for (const k in gear)
      gear[k].visible = id.startsWith('bo-')
        ? k === 'bow' || k === 'bag' || k === 'arrow'
        : id.startsWith('st-')
          ? k === 'staff'
          : k === 'left' || k === 'right'
    if (id.startsWith('bo-') && bow.needs(id)) {
      const shot = shots[id.slice(3)]
      if (shot && shot[2]) {
        pose(row, shot[0] + shot[1] + 5 / (30 * shot[2]), 0)
        bow.capture(id)
      }
    }
    last = id
    lastT = t
    return pose(row, t, dt)
  }
  return { play, rig, focus, state, bow, melee }
}
export function curve(keys, t, out) {
  let i = 1
  while (i < keys.length - 1 && keys[i][0] < t) i++
  const a = keys[i - 1],
    b = keys[i],
    c = keys[i + 1] || b,
    d = keys[i - 2] || a
  const u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))),
    s = u * u * (3 - 2 * u)
  for (let k = 1; k < b.length; k++) {
    const l = d === a ? 0 : ((b[k] - d[k]) * (b[0] - a[0])) / (b[0] - d[0])
    const r = c === b ? 0 : ((c[k] - a[k]) * (b[0] - a[0])) / (c[0] - a[0])
    out[k - 1] = a[k] + (b[k] - a[k]) * s + u * (1 - u) * ((1 - u) * l - u * r)
  }
}
function groundSupport(T, { hero, root }) {
  const mesh = root.getObjectByName('Mesh_0'),
    { bones, boneInverses } = mesh.skeleton
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const points = [],
    mats = bones.map(() => new T.Matrix4()),
    world = new T.Matrix4()
  for (let i = 0; i < position.count; i++) {
    const start = i * 4
    const bone = bones[skinIndex.array[start]]
    if (!/Head|Leg|Foot|Toe|Spine|Hips/.test(bone.name)) continue
    const p = new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix)
    const sole = /Foot|Toe/.test(bone.name) ? (bone.name.includes('Left') ? 0 : 1) : -1
    points.push({ p, start, sole })
  }
  return (fall, soles) => {
    hero.updateMatrixWorld(true)
    world.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse)
    for (let i = 0; i < bones.length; i++)
      mats[i].multiplyMatrices(world, bones[i].matrixWorld).multiply(boneInverses[i])
    let low = Infinity
    for (let i = 0; i < points.length; i++) {
      let y = 0
      const { p, start } = points[i]
      for (let k = start; k < start + 4; k++) {
        const w = skinWeight.array[k]
        if (!w) continue
        const e = mats[skinIndex.array[k]].elements
        y += w * (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13])
      }
      low = Math.min(y, low)
      const sole = points[i].sole
      if (soles && sole >= 0) soles[sole] = Math.min(soles[sole], y)
    }
    // 倒下時留出肩頭和前臂蒙皮的厚度。
    if (soles) return
    const clearance = 0.002 + fall * 0.0015
    root.position.y += (clearance - low) * (low < clearance ? 1 : fall)
  }
}
