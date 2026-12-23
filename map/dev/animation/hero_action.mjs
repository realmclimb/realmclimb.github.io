import { approach, reach, closeGrip, stopArm } from './hero_mount_keys.mjs'
function atFrame(keys, time) {
  const t = Math.min(keys.length - 1, time * 60)
  const i = Math.floor(t)
  return keys[i] + (keys[Math.min(i + 1, keys.length - 1)] - keys[i]) * (t - i)
}
import { brakef, brakem } from './hero_descent_keys.mjs'
import { apex, unwind } from './hero_four_keys.mjs'
import { cableHeight, descentStride, cableStride, climbingHands, ropeLock } from './hero_grip.mjs'
import { upm, upf, graspm, graspf } from './hero_getup_keys.mjs'
import { times, stride } from './hero_stride_keys.mjs'
import { parts, minem, minef, rollm, rollf } from './hero_action_keys.mjs'

// 建立片段時用同一條烘焙曲線處理在地與遠端角色。保留 alignRoll 在收腳時加的提髖量。
export function prepareBase(T, clip, sex) {
  const roll = clip.name === 'MH_ROLL'
  if (!roll) {
    // prepareRun 的 121 鍵版把腳掌的相位和髖部分開拉快，右腳還在前擺就觸地。
    // 用各自的反綁定重建雙腿，再將整身時間一起換算到播放端 v/5.4 的時基。
    // 4.08 × 0.6333 公尺一周期。相位、遊戲座標和速度都由原控制器驅動。
    if (
      clip.name !== 'MH_RUN' ||
      !stride[sex] ||
      !clip.tracks.some((t) => t.name === 'mixamorigLeftLeg.quaternion' && t.times.length === 121)
    )
      return
    const k = 4.08 / 5.4
    for (const tr of clip.tracks) {
      const keys = stride[sex][tr.name.slice(9, -11)]
      if (keys && tr.name.endsWith('.quaternion')) tr.values = Float32Array.from(keys)
      tr.times = Float32Array.from(keys ? times : tr.times, (t) => t * k)
    }
    clip.duration *= k
    return
  }
  const track = clip.tracks.find((t) => t.name === 'mixamorigHips.position')
  if (!track) return
  const v = track.values,
    rollY = sex === 'f' ? rollf : rollm
  if (v.length !== 3 * rollY.length) return
  const scale = v[1] / rollY[0]
  for (let i = 1; i < 24; i++) v[i * 3 + 1] = rollY[i] * scale
}

// Blender 的局部四元數用預先配置的暫存向量解碼，播放期間不建立暫存物件。
export function baseAction(T, root, skin) {
  const hips = root.getObjectByName('mixamorigHips')
  const hipIndex = skin.skeleton.bones.indexOf(hips)
  if (!hips || hipIndex < 0) return null
  // 兩套 CC 反綁定矩陣的髖高約 0.732、0.796；不讀目前姿勢或角色外觀。
  const female = -skin.skeleton.boneInverses[hipIndex].elements[13] > 0.765
  const mine = female ? minef : minem,
    rope = female ? graspf : graspm,
    rise = female ? upf : upm
  const brake = female ? brakef : brakem
  const lock = ropeLock(T, root, female)
  const fingers = climbingHands(T, skin)
  const vertical = new T.Vector3(0, 1, 0)
  const lateral = new T.Vector3(0, 0, 1)
  const armR = root.getObjectByName('mixamorigRightArm')
  const armL = root.getObjectByName('mixamorigLeftArm')
  function spread(arm, amount, axis = lateral) {
    if (!amount) return
    a.copy(arm.parent.quaternion)
    b.setFromAxisAngle(axis, amount)
    arm.quaternion.premultiply(b.multiply(a).premultiply(a.invert()))
  }
  let stopping = 1,
    grip = 0,
    wasDead = false,
    getting = -1,
    hitAge = 9
  const nodes = parts.map((n) => root.getObjectByName('mixamorig' + n))
  if (nodes.some((n) => !n)) return null
  const legs = parts.map((name) => /Leg|Foot/.test(name))
  const raw = nodes.map((o) => o.quaternion.clone()),
    prev = nodes.map((o) => o.quaternion.clone())
  const start = hips.position.clone(),
    last = start.clone(),
    v = start.clone(),
    w = v.clone(),
    a = new T.Quaternion(),
    b = a.clone()
  const transition = nodes.map((n) => n.quaternion.clone())
  const palm = root.getObjectByName('mixamorigRightHand')
  const held = new T.Quaternion(),
    hinge = new T.Vector3(1, 0, 0)
  let wasSliding = false,
    stepOff = 0,
    apexTime = -1,
    deathAge = 0,
    offsetHand = false
  let active = false,
    mode = '',
    age = 0,
    t = 0,
    leaving = 0,
    recorded = false,
    catching = false
  function restore() {
    lock.restore()
    fingers.restore()
    if (offsetHand) palm.quaternion.copy(held)
    offsetHand = false
    if (!active) return
    for (let j = 0; j < nodes.length; j++) nodes[j].quaternion.copy(raw[j])
    hips.position.copy(start)
    active = false
  }
  function reset() {
    restore()
    mode = ''
    stopping = 1
    stepOff = 0
    wasSliding = false
    apexTime = -1
    getting = -1
    grip = 0
    leaving = 0
    recorded = catching = false
  }
  function sample(dt, P, c, n, enabled) {
    const climb = Number.isFinite(P.climb?.t) && P.climb.dur > 0 ? P.climb : null
    const mining = n === '1H_Melee_Attack_Chop' && !c.atk && !c.cast && !c.hurt
    const jump = n === 'MH_JUMP_START' || n === 'MH_JUMP_AIR' || n === 'MH_JUMP_LAND'
    grip = 0
    if (wasDead && !c.dead && n === 'MH_IDLE0' && P.onG) getting = 0
    deathAge = c.dead && wasDead ? deathAge + dt : 0
    wasDead = !!c.dead
    if (n !== 'MH_IDLE0' || climb || P.swim) getting = -1
    hitAge = c.hurt ? 0 : hitAge + dt
    const next = getting >= 0 ? 'rise' : climb ? 'rope' : mining ? 'mine' : jump ? 'jump' : ''
    if (
      !enabled ||
      c.dead ||
      P.swim ||
      c.atk ||
      c.cast ||
      c.hurt ||
      c.dodge ||
      c.guard ||
      c.charge ||
      c.stun > 0 ||
      c.hop
    ) {
      reset()
      // 死亡片段由控制器播放，右手沿原本持柄軸鬆轉，不改握點或掛點。
      if (
        enabled &&
        c.dead &&
        female &&
        !c.weaponFX &&
        palm &&
        c.sword?.parent === palm &&
        deathAge < (unwind.length - 1) / 60
      ) {
        held.copy(palm.quaternion)
        offsetHand = true
        const f = deathAge * 60,
          i = Math.floor(f)
        palm.quaternion.multiply(a.setFromAxisAngle(hinge, T.MathUtils.lerp(unwind[i], unwind[i + 1], f - i)))
      }
      return
    }
    if (P.onG && !female && (n === 'MH_WALK' || n === 'MH_RUN')) spread(armR, -0.094)
    if (P.onG && !female && hitAge < 0.22 && n === 'MH_IDLE0')
      spread(armL, 0.17 * (1 - T.MathUtils.smoothstep(hitAge, 0, 0.22)))
    // 跑停混到空手待機時，兩臂沿大腿外側收回。
    if (n === 'MH_WALK' || n === 'MH_RUN') stopping = 0
    else if (n === 'MH_IDLE0' && !female && !c.weaponFX && c.sword?.parent !== palm && stopping < 16 / 60) {
      stopping += dt
      const space = atFrame(stopArm, stopping)
      spread(armL, space)
      spread(armR, -space)
    } else stopping = 1
    if (wasSliding && !next) stepOff = 0.24
    if (next) stepOff = 0
    wasSliding = !!climb && !climb.up
    if (next !== mode) {
      leaving = !next && mode === 'mine' ? 0.36 : 0
      mode = next
      age = t = 0
    }
    age += dt
    const writing = next || stepOff > 0 || leaving > 0 || catching
    catching = false
    if (writing) {
      active = true
      start.copy(hips.position)
      for (let j = 0; j < nodes.length; j++) raw[j].copy(nodes[j].quaternion)
    }
    if (next === 'rise') {
      const at = Math.min(60, getting * 60),
        i = at | 0
      const l = rise[i],
        r = rise[Math.min(60, i + 1)],
        f = at - i
      const weight = 1 - T.MathUtils.smoothstep(at, 44, 60)
      hips.position.lerp(v.fromArray(l).lerp(w.fromArray(r), f).multiplyScalar(0.0001), weight)
      for (let j = 0; j < nodes.length; j++) {
        a.fromArray(l, 3 + 4 * j).normalize()
        b.fromArray(r, 3 + 4 * j).normalize()
        nodes[j].quaternion.slerp(a.slerp(b, f), weight)
      }
      if (!female) {
        const lift = 0.157 * T.MathUtils.smoothstep(at, 32, 45) * (1 - T.MathUtils.smoothstep(at, 50, 60))
        spread(armL, lift)
        spread(armR, -lift)
      }
      getting = at >= 60 ? -1 : getting + dt
    } else if (next === 'rope' || next === 'mine') {
      const rows = climb ? (climb.up ? rope : brake) : mine
      const mn = globalThis.__mine?.MN
      // 攀繩的高度路徑比繩子短一公尺。相位取手掌沿實際斜繩的行程。
      t = climb ? cablePhase(climb) : mn?.on ? mn.t : t + dt
      const phase = (t - Math.floor(t)) * rows.length,
        i = phase | 0,
        f = phase - i
      const l = rows[i],
        r = rows[(i + 1) % rows.length]
      const weight = wasSliding
        ? 1
        : T.MathUtils.smoothstep(age, 0, climb ? 0.46 : 0.155) *
          (climb ? T.MathUtils.smoothstep(climb.dur - climb.t, 0, 0.48) : 1)
      hips.position.lerp(v.fromArray(l).lerp(w.fromArray(r), f).multiplyScalar(0.0001), weight)
      if (climb) {
        const run = Math.hypot(climb.ex - climb.sx, climb.ey - climb.sy)
        const slope = run / (Math.abs(climb.eh - climb.sh) + 1)
        const progress = T.MathUtils.clamp(climb.t / climb.dur, 0, 1)
        const base = climb.up ? progress : 1 - progress

        if (Number.isFinite(slope)) {
          // 繩索上端在站立點上方一公尺，角色路徑本身仍沿兩個地面端點。
          hips.position.x += 0.209 * weight
          hips.position.z +=
            ((cableHeight(female, climb.up) - base) * slope - (female ? 0.301 : 0.318)) * weight
        }
        // 腳一離地便切換高度基準，轉肩較晚完成。新換底模或首次取樣時沒有前一格可依賴。
        const hipY = (l[1] + (r[1] - l[1]) * f) * 0.0001
        hips.position.y = T.MathUtils.lerp(
          start.y,
          hipY,
          climb.up
            ? T.MathUtils.smoothstep(age, 0, 0.28) * T.MathUtils.smoothstep(climb.dur - climb.t, 0, 0.48)
            : 1,
        )
        if (recorded && Math.abs(hips.position.y - last.y) < 0.02)
          hips.position.y = last.y + T.MathUtils.clamp(hips.position.y - last.y, -dt * 0.011, dt * 0.011)
        grip = weight
      }
      for (let j = 0; j < nodes.length; j++) {
        const offset = 3 + j * 4
        a.fromArray(l, offset).normalize()
        b.fromArray(r, offset).normalize()
        const easeIn = wasSliding && (legs[j] || parts[j] === 'Neck' || parts[j] === 'Head')
        nodes[j].quaternion.slerp(a.slerp(b, f), easeIn ? T.MathUtils.smoothstep(age, 0, 0.19) : weight)
      }
    } else if (stepOff > 0) {
      // 手鬆開後才從上一格離繩姿勢接回站立，連同髖部水平偏量一起歸零。
      stepOff = Math.max(0, stepOff - dt)
      const k = stepOff / (stepOff + dt)
      hips.position.lerp(last, k)
      for (let j = 0; j < nodes.length; j++) nodes[j].quaternion.slerp(prev[j], k)
    } else if (leaving > 0) {
      leaving = Math.max(0, leaving - dt)
      const k = leaving / (leaving + dt)
      for (let j = 1; j < nodes.length; j++) if (!legs[j]) nodes[j].quaternion.slerp(prev[j], k)
    }
    if (climb) {
      // 扶上繩與鬆手時兩肘繞開大腿，越靠近握點越收回。
      const open = (1 - grip) * T.MathUtils.smoothstep(grip, 0, 0.12)
      spread(armR, -0.36 * open)
      spread(armL, 0.24 * open)
    }
    if (jump) {
      const armed = !c.weaponFX && c.sword?.parent?.name === 'mixamorigRightHand'
      spread(armR, armed && n !== 'MH_JUMP_START' ? 0.12 : 0.235)
    }
    if (!jump || n !== 'MH_JUMP_AIR') apexTime = -1
    else if (recorded) {
      // 下降時查到的落腳面會改變剩餘滯空時間。僅在片段跳過整段抬膝時補回中間關節姿勢。
      if (apexTime < 0 && nodes.some((node, j) => legs[j] && node.quaternion.angleTo(prev[j]) > 0.72)) {
        for (let j = 0; j < nodes.length; j++) if (legs[j]) transition[j].copy(prev[j])
        apexTime = 0
      }
      if (apexTime >= 0) {
        apexTime += dt * 60
        const i = Math.floor(apexTime)
        if (i >= apex.length - 1) apexTime = -1
        else {
          const f = T.MathUtils.lerp(apex[i], apex[i + 1], apexTime - i)
          for (let j = 0; j < nodes.length; j++) if (legs[j]) nodes[j].quaternion.slerp(transition[j], 1 - f)
        }
      }
    }
    if (recorded && writing && !wasSliding && next !== 'rise') {
      for (let j = 0; j < nodes.length; j++) {
        if (leaving > 0 && legs[j]) continue
        const q = nodes[j].quaternion,
          d = q.angleTo(prev[j])
        const limit =
          (jump ? (legs[j] ? 36 : 22) : climb ? (grip > 0.98 ? 60 : 14) : leaving > 0 ? 11 : 16) * dt
        if (d > limit) {
          q.slerp(prev[j], 1 - limit / d)
          catching = true
        }
      }
    }
    for (let j = 0; j < nodes.length; j++) prev[j].copy(nodes[j].quaternion)
    last.copy(hips.position)
    recorded = true
  }
  function face(group, P) {
    const r = P.climb
    if (mode !== 'rope' || !r || !Number.isFinite(r.ex - r.sx + r.ey - r.sy)) return
    const dir = Math.atan2(r.ex - r.sx, r.ey - r.sy) + (r.up ? 0 : Math.PI)
    const yaw = P.head - dir
    const w = !r.up ? 1 : T.MathUtils.smoothstep(r.t, 0, 0.36) * T.MathUtils.smoothstep(r.dur - r.t, 0, 0.36)
    group.rotation.y += Math.atan2(Math.sin(yaw), Math.cos(yaw)) * w
  }
  function applyGrip(group, P) {
    const mount = wasSliding && age < 8 / 60
    fingers.apply(mount ? atFrame(closeGrip, age) : grip, t)
    if (grip && !P?.climb?.cable) lock(group, P?.climb, t, grip)
    // 先解出抓點再從混合器的站姿接入，避免在兩個姿勢間重算肘向造成翻面。
    if (mount) {
      const remaining = 1 - atFrame(reach, age)
      for (let j = 0; j < nodes.length; j++) {
        if (!legs[j]) nodes[j].quaternion.slerp(raw[j], remaining)
      }
      hips.position.lerp(start, remaining)
      // 右掌從繩外側繞入，在閉指前留出拇指空間。
      spread(armR, atFrame(approach, age), vertical)
    }
    if (wasSliding) for (let j = 0; j < nodes.length; j++) prev[j].copy(nodes[j].quaternion)
  }
  return { sample, restore, reset, face, female, grip: applyGrip, anchor: (group, c, fade) => lock(group, c, t, fade) }
}

export function cablePhase(c) {
  const rise = Math.abs(c.eh - c.sh)
  const path = (Math.hypot(c.ex - c.sx, c.ey - c.sy, rise + 1) * rise) / (rise + 1)
  return Number.isFinite(path) && c.dur > 0
    ? ((c.up ? 1 : -1) * path * c.t) / ((c.up ? cableStride : descentStride) * c.dur)
    : 0
}
