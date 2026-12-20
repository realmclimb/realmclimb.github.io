import { replant } from './replant_v2.mjs'
import { support } from './support_v2.mjs'
import { skinGap } from './mob_surface.mjs'

const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v))
const arc = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const ease = (a) => (a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a))
const decay = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt)

// 保留混合器原值和上一格顯示值。中斷動作時限制第一段角速度，限速隨時窗結束解除。
// 不重設動作，不改片段時間，命中格採用原始姿勢。
function joints(T, skin, pattern) {
  const list = skin.skeleton.bones
    .filter((b) => pattern.test(b.name))
    .map((b) => ({
      q: b.quaternion,
      base: new T.Quaternion(),
      last: new T.Quaternion(),
    }))
  const delta = new T.Quaternion(),
    angles = new T.Euler()
  function mix(dt, influence, cap, hold = false) {
    for (let i = 0; i < list.length; i++) {
      const j = list[i]
      j.base.copy(j.q)
      if (hold) j.q.copy(j.last)
      else if (influence > 0) {
        const d = j.q.angleTo(j.last)
        if (d > cap * dt) j.q.slerp(j.last, influence * (1 - (cap * dt) / d))
      }
      j.last.copy(j.q)
    }
  }
  function add(bone, pitch, yaw, roll) {
    if (bone) bone.quaternion.multiply(delta.setFromEuler(angles.set(pitch, yaw, roll, 'YXZ')))
  }
  function restore() {
    for (let i = 0; i < list.length; i++) list[i].q.copy(list[i].base)
  }
  function fadeOut(weight) {
    for (let i = 0; i < list.length; i++) list[i].q.slerp(list[i].base, weight)
  }
  return { mix, add, restore, fadeOut }
}

// 腿在起步後立刻承重。避免整段走跑交接期間，站姿仍占一半權重。
const moving = (n) =>
  n === 'MH_WALK' ||
  n === 'MH_RUN' ||
  n === 'Walking_Backwards' ||
  n === 'Running_Strafe_Left' ||
  n === 'Running_Strafe_Right'
function fade(from, to) {
  if (moving(to)) return moving(from) ? 0.095 : 0.068
  if (moving(from) && (to === 'Idle' || to === 'Sword_Idle')) return 0.125
  return 0.18
}

function player(T, root, skin, floor) {
  const spine = root.getObjectByName('mixamorigSpine')
  const upper = root.getObjectByName('mixamorigSpine2')
  const head = root.getObjectByName('mixamorigHead')
  const pose = joints(T, skin, /Spine|Head$|Shoulder$|Arm$|Hand$|Hips$/)
  const feet = support(T, skin, true)
  const rollGap = skinGap(T, skin)
  const base = new T.Vector3()
  let x,
    y,
    yaw,
    prev,
    age,
    speed = 0,
    lean = 0,
    bank = 0,
    breath = 0
  let lastStrike,
    reaction = 0,
    direction = 0,
    applied = false,
    planted = false,
    rolling = false,
    height
  const plane = () => height
  function reset() {
    restore()
    prev = x = undefined
    lastStrike = null
    reaction = lean = bank = speed = 0
    feet.reset()
  }
  function restore() {
    if (!applied) return
    pose.restore()
    root.position.copy(base)
    applied = false
  }
  function sample(dt, P, c, name, v, enabled) {
    if (!enabled || c.dead || P.swim || P.climb || !P.onG || c.hop) {
      reset()
      return
    }
    const fresh = x === undefined || Math.hypot(P.X - x, P.Y - y) > 2
    if (fresh) {
      reset()
      yaw = P.head
      speed = v
    }
    x = P.X
    y = P.Y
    applied = true
    base.copy(root.position)
    const atk = c.atk,
      cast = c.cast,
      roll = c.dodge?.kind === 'roll'
    const guard = c.guard || c.charge
    const key = atk || cast || c.dodge || c.hurt || c.charge || name
    if (key !== prev) age = fresh ? 1 : 0
    prev = key
    age += dt
    const hit = atk ? atk.hit - atk.t : cast ? cast.S.at - cast.t : 1
    const window = roll ? 0.08 : c.hurt || c.blkT > 0 ? 0.09 : 0.145
    const weight = (1 - ease((age / window - 0.71) / 0.29)) * (atk || cast ? ease(hit / 0.065) : 1)
    // 命中當格採原片段，停頓內鎖住上身。放開後回到遊戲時鐘，絕不補算位移。
    const hold = !!(atk && atk.done && c.hs > 0 && lastStrike === atk)
    pose.mix(dt, weight, roll ? 23 : atk ? 26 : 20, hold)
    lastStrike = atk?.done ? atk : null

    // 一般轉身走最短弧，先轉頭再帶動胸口。出刀時在命中前對準，翻滾直接依蹬地方向。
    const err = arc(P.head - yaw)
    const dash = roll && c.dodge.t < 0.085
    const turn = clamp(err, dt * (dash ? 38 : atk || cast ? 26 : 11))
    yaw += turn
    if ((roll && !dash) || c.hurt || guard || hit <= 0.065) yaw = P.head
    const lag = arc(P.head - yaw)
    const free = !atk && !cast && !c.dodge && !guard && !c.hurt && !c.stun
    const accel = clamp((v - speed) * 0.022, 0.135)
    speed = decay(speed, v, 14, dt)
    lean = decay(lean, free ? accel : 0, 23, dt)
    bank = decay(bank, free ? clamp((turn / Math.max(0.001, dt)) * v * 0.0022, 0.1) : 0, 17, dt)
    breath += dt * 2.65
    const idle = name === 'MH_IDLE' || name === 'MH_IDLE0'
    const inhale = idle && free ? Math.sin(breath) * 0.011 : 0
    const anticipation = free ? clamp(lag, 0.48) : 0
    const brace = guard ? 0.038 : 0
    const land = roll ? 0.095 * Math.sin(Math.PI * ease((c.dodge.t / c.dodge.G.dur - 0.74) / 0.26)) : 0
    // 起刀時略收肩，接近命中回到原姿勢。多段技能由原片段處理後續各擊。
    const t = atk ? atk.t : cast ? cast.t : 0
    const wind = hit > 0 && t > 0 ? Math.sin((Math.PI * t) / (t + hit)) : 0
    const coil = wind * (atk?.A.heavy ? 0.093 : cast ? 0.074 : 0.048)
    pose.add(spine, lean + brace + land - coil, -0.42 * anticipation, bank)
    pose.add(upper, inhale, -0.24 * anticipation, 0)
    pose.add(head, -0.55 * (lean + inhale), -0.32 * anticipation, -0.42 * bank)
    rolling = roll
    planted = !c.dodge && !atk && !cast && !c.hurt && !c.stun && !c.blkT
  }
  function orient(group, P) {
    if (applied) group.rotation.y += arc(P.head - yaw)
  }
  function ground(dt, group, P, terrain) {
    if (!applied) return
    height = P.y
    const surface = terrain ? floor : plane
    let low = Infinity
    if (rolling) {
      group.updateMatrixWorld(true)
      low = rollGap(surface)
    }
    feet.solve(group, root, dt, surface, height, planted, low)
  }
  // 野獸在主角取樣後才判定命中。直接在同一格壓肩，下一格由受擊片段接手。
  function react(dt, c, P, incoming) {
    if (!applied || c.dead) return
    if (incoming) {
      reaction = c.hurt ? (c.hurt.lock > 0.4 ? 0.19 : 0.135) : c.stun ? 0.21 : 0.065
      direction = clamp(c.kick.x * Math.cos(P.head) + c.kick.z * Math.sin(P.head), 0.2)
    }
    if (reaction < 0.001) return
    pose.add(upper, -reaction, reaction * direction * 2, -reaction * direction * 3)
    pose.add(head, reaction * 0.45, 0, reaction * direction)
    reaction *= Math.exp(-dt * 20)
  }
  return { root, sample, orient, ground, restore, reset, react }
}

// 拔收劍共用握柄時刻。減緩起手與入鞘末端，在兩段內各自歸還時間。
function blade(p, grip) {
  const a = p < grip ? 0 : grip,
    b = p < grip ? grip : 1
  return p + 0.11 * (a + (b - a) * ease((p - a) / (b - a)) - p)
}

// 只在原有步態、撲擊、落點解算和受擊反作用力之後疊姿勢。下一格量碰撞膠囊前還原。
function animal(T, m, skin) {
  const pose = joints(T, skin, /^(chest|neck1|neck_01|neck2|head|tail1|tail2|tail3|tail4)$/)
  const bone = (name) => m.g.getObjectByName(name)
  const neck = bone('neck_01') || bone('neck1'),
    head = bone('head')
  const tail = bone('tail1') || bone('tail3'),
    chest = bone('chest')
  const feet = support(T, skin, false)
  const model = m.g.children[0],
    base = new T.Vector3()
  const boar = m.sp === 'boar',
    lynx = m.sp === 'lynx',
    deer = m.sp === 'deer'
  const legs = boar || m.sp === 'wolf' ? replant(T, skin, boar ? 9 : 7) : null
  const agility = boar ? 0.6 : lynx ? 1.16 : deer ? 0.92 : 1
  let prev, age, heading, bend, drag, speed, x, y, stamp
  function restore() {
    legs?.restore()
    model.position.copy(base)
    pose.restore()
  }
  function show(dt, floor, frame, fade) {
    const c = m.cb,
      st = c.st,
      M = c.moves[c.mv]
    const newPose = stamp !== frame - 1 || Math.hypot(m.X - x, m.Y - y) > 2
    if (newPose) {
      bend = drag = 0
      heading = m.head
      speed = m.va || 0
      feet.reset()
    }
    stamp = frame
    x = m.X
    y = m.Y
    base.copy(model.position)
    const key = st === 'wind' || st === 'strike' || st === 'recover' ? M : st
    if (newPose || prev !== key) age = newPose ? 1 : 0
    age += dt
    prev = key
    pose.mix(dt, 1 - ease(age / (boar ? 0.15 : 0.105)), boar ? 5 : 8)
    const rate = arc(m.head - heading) / Math.max(dt, 0.001)
    heading = m.head
    const v = m.va || 0
    const braking = clamp((speed - v) * 0.023, 0.12)
    speed = decay(speed, v, 9, dt)
    bend = decay(bend, clamp(rate * 0.054, 0.32), 14 * agility, dt)
    drag = decay(drag, bend, 7, dt)
    const wind = st === 'wind' && c.wind ? ease(c.t / c.wind) : 0
    const u = st === 'strike' && M ? c.t / M.strike : 0
    const thrust = st === 'strike' ? Math.sin(Math.PI * ease(u)) : 0
    const crouch = wind + (st === 'strike' ? 1 - ease(u * 3) : 0)
    const land = st === 'recover' && c.rec ? Math.sin(Math.PI * ease(c.t / Math.min(0.32, c.rec))) : 0
    const kick = M?.behind && key === M
    const headDown = (boar ? 0.2 : deer ? 0.14 : 0.115) * crouch
    const reach = (kick ? 0.13 : boar ? -0.15 : -0.19) * thrust
    const pitch = headDown + reach + (lynx ? 0.16 : 0.1) * land + braking
    const side = c.mv === 'tiger_swipe' && st === 'strike' ? 0.17 * Math.sin(2 * Math.PI * u) : 0
    const recoil = Math.min(1, c.rcP || 0)
    // 前半身略向彎內探，尾巴延後回正。受擊讓胸廓跟著頸部收回。
    pose.add(neck, pitch * 0.72, side - bend * 0.66, 0.18 * bend)
    pose.add(head, pitch * 0.28 - 0.6 * braking, -0.31 * bend, -0.22 * bend)
    pose.add(tail, (thrust - land) * 0.14, drag * agility, 0)
    pose.add(chest, -0.075 * recoil, 0.035 * recoil, 0.06 * bend)
    legs?.step(dt, !newPose && st === 'chase' && v > 0.3 && !recoil, fade)
    // 夜鉤猞低頭時下顎可能先著地，野豬切回追擊的第一格也需檢查全身。
    let low = Infinity
    if (!c.lift && (lynx || (boar && st === 'chase' && age <= dt))) {
      m.g.updateMatrixWorld(true)
      low = m.rig.gap(m.rig.floor)
    }
    const grounded = !c.lift && st !== 'strike' && st !== 'stag' && !recoil
    feet.solve(
      m.g,
      model,
      dt,
      Math.abs(m.y - floor(m.g.position.x, m.g.position.z)) < 0.04 ? floor : null,
      m.y,
      grounded,
      low,
    )
    if (fade > 0) {
      model.position.lerp(base, fade)
      pose.fadeOut(fade)
    }
  }
  return { show, restore }
}

function wildlife(T) {
  const rigs = new WeakMap(),
    active = []
  let stamp = 0
  function restore() {
    for (let i = 0; i < active.length; i++) active[i].restore()
    active.length = 0
    stamp++
  }
  function show(mobs, P, dt, floor) {
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]
      if (!m.g.visible || !m.cb || m.cb.st === 'dead' || (!m.rig?.on && m.sp !== 'deer')) continue
      // 野鹿逃跑距離較長。最後四公尺連續退回原本的遠景姿勢。
      const distance = Math.hypot(m.X - P.X, m.Y - P.Y)
      const edge = m.sp === 'deer' ? 32 : 24
      if (distance >= edge) continue
      let rig = rigs.get(m)
      if (!rig) {
        const skin = m.g.getObjectByProperty('isSkinnedMesh', true)
        if (!skin) continue
        rig = animal(T, m, skin)
        rigs.set(m, rig)
      }
      rig.show(dt, floor, stamp, ease(1 + (distance - edge) / 4))
      active.push(rig)
    }
  }
  return { show, restore }
}

export function motionV2(T) {
  let hero,
    hurtCount = 0,
    previousHold = 0,
    age = 1
  const origin = new T.Vector3(),
    force = new T.Vector3()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  // 沿用原本的命中強度與停頓秒數。保留第一拍，壓低高頻震動，回彈依真實時間衰減。
  function camera(dt, view, first, P, c, shake) {
    const incoming = c.hurtCount !== hurtCount
    if (incoming || c.hs > previousHold) {
      age = 0
      force.copy(c.kick).multiplyScalar(first ? 0.18 : 0.72)
    }
    hurtCount = c.hurtCount
    previousHold = c.hs
    hero?.react(dt, c, P, incoming)
    origin.copy(view.position)
    shake(dt)
    if (reduced.matches) view.position.lerp(origin, 0.88)
    else if (age < 0.29) {
      view.position.lerp(origin, 0.18 + 0.48 * Math.sin((Math.PI * age) / 0.29))
      view.position.addScaledVector(force, -0.19 * Math.sin(age * 31) * Math.exp(-age * 10))
    }
    age += dt
  }
  function bind(root, floor) {
    hero?.reset()
    const skin = root.getObjectByName('Mesh_0')
    hero = skin?.isSkinnedMesh ? player(T, root, skin, floor) : null
  }
  return {
    bind,
    blade,
    fade,
    camera,
    wildlife: wildlife(T),
    get hero() {
      return hero
    },
  }
}
