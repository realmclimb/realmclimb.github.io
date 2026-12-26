// 非戰鬥細動作。姿勢每格在原骨架上疊一次，下一格混合前先還原。
// 1 環視、2 舒肩、3 換重心、4 整理肩帶、5 擋雨、6 烤火。
const rad = Math.PI / 180
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
function smooth(t) {
  t = clamp(t, 0, 1)
  return t * t * (3 - 2 * t)
}
export const poseNumber = (n) =>
  Number.isInteger(n) && n >= 1 && n <= 6 ? n : 0

// 只在原本送出的封包取樣。低三位為編號，其餘以 20 ms 記已播放時間。
// 0 與舊版 1～6 原樣保留，7 表示攀繩等借用 Idle 片段的非待機狀態。
export function posePacket(id, age) {
  return poseNumber(id) ? id + 8 * Math.round(clamp(age, 0, 4.4) * 50) : 0
}
export function receivePose(r, packet, now) {
  if (!Number.isInteger(packet) || packet < 0 || packet > 220 * 8 + 6)
    packet = 0
  if (r.ambientPacket === packet) return
  r.ambientPacket = packet
  r.ambientBlocked = packet === 7
  r.ambientId = poseNumber(packet & 7)
  r.ambientAt = now - (packet >> 3) * 20
}
function allows(name, blade) {
  return (
    !blade && (name === 'Idle' || name === 'MH_IDLE0' || name === 'MH_WALK')
  )
}

// 與戰鬥擲骰分開。每人只在站定或一段動作結束時抽下一次。
export function routine(seed) {
  let n = seed >>> 0 || 1,
    still = 0,
    age = 0,
    last = 0,
    current = 0,
    wait = 6
  function random() {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
  wait += random() * 1.7
  const spans = [0, 3.65, 3.05, 3.85, 3.15, 3.3, 4.4]
  function stop() {
    current = age = still = 0
    wait = 6 + random() * 1.7
  }
  return {
    get id() {
      return current
    },
    get age() {
      return age
    },
    get length() {
      return spans[current]
    },
    step(dt, free, walking, rain, fire, remote, busy, elapsed = 0) {
      if (!free || walking) {
        if (remote != null) last = 0
        if (still || current) stop()
        return
      }
      if (remote != null) {
        const code = poseNumber(remote)
        if (code !== last) {
          last = current = code
          age = code ? elapsed : 0
        } else if (current) age = Math.max(age + dt, elapsed)
        if (current && age >= spans[current]) current = 0
        return
      }
      still += dt
      if (current) {
        age += dt
        if (
          age >= spans[current] ||
          (current === 6 && !fire) ||
          (current === 5 && !rain)
        ) {
          current = age = still = 0
          wait = 6 + random() * 7
        }
        return
      }
      if (still < wait) return
      // 同伴已在做的動作優先避開。所有候選都忙碌時，延後一小段再選。
      const mask = busy?.() || 0
      let pick = 1 + Math.floor(random() * 4)
      for (let i = 0; i < 4 && (pick === last || mask & (1 << pick)); i++)
        pick = (pick % 4) + 1
      const chosen = fire ? 6 : rain ? 5 : pick
      if (mask & (1 << chosen)) {
        wait = still + 0.6 + random() * 1.2
        return
      }
      current = chosen
      last = current
      age = 0
    },
  }
}

// 目標挑選降到每秒 7 次。已鎖定的野獸每格取座標，視線不改碰撞或朝向。
export function attention() {
  let target = null,
    scan = 0,
    yaw = 0,
    quest = { X: 0, Y: 0 }
  const state = { yaw: 0, focus: false, fire: false }
  let px, py, heading, best, next
  function consider(o, range, bias) {
    if (!o || (o.g && !o.g.visible) || o.hide || o.cb?.st === 'dead') return
    const x = o.X - px,
      y = o.Y - py,
      r2 = x * x + y * y
    if (!(r2 > 0.16 && r2 < range * range)) return
    const a = Math.atan2(x, y) - heading
    if (Math.cos(a) < 0.23) return
    const score = r2 * bias * (o === target ? 0.55 : 1)
    if (score < best) {
      best = score
      next = o
    }
  }
  return function look(dt, p, lock, residents, beasts, qx, qy, night) {
    px = p.X
    py = p.Y
    heading = p.head
    // 艾柏城廣場有燃燒中的營火，巡守哨只有柴堆。
    const x = 558 - px,
      y = 232 - py
    const fire =
      night &&
      x * x + y * y < 13 &&
      x * Math.sin(heading) + y * Math.cos(heading) > 0.72 * Math.hypot(x, y)
    state.fire = !!fire
    scan -= dt
    if (scan <= 0) {
      scan = 0.14
      best = Infinity
      next = null
      quest.X = qx
      quest.Y = qy
      consider(quest, 5.2, 0.7)
      for (let i = 0; i < residents.length; i++) consider(residents[i], 4.6, 1)
      for (let i = 0; i < beasts.length; i++) consider(beasts[i], 6.2, 1.2)
      target = next
    }
    const t = lock || target
    const live =
      t &&
      (!t.g || t.g.visible) &&
      !t.hide &&
      t.cb?.st !== 'dead' &&
      Number.isFinite(t.X + t.Y)
    state.focus = !!(live || fire)
    if (state.focus) {
      const a =
        heading -
        (lock || !fire ? Math.atan2(t.X - px, t.Y - py) : Math.atan2(x, y))
      yaw = Math.atan2(Math.sin(a), Math.cos(a))
      if (!lock && Math.abs(yaw) > 2.85) yaw = 0
    } else yaw = 0
    state.yaw = clamp(yaw, -55 * rad, 55 * rad)
    return state
  }
}

export function living(T, root, seed) {
  const bone = (k) => root.getObjectByName('mixamorig' + k)
  const low = bone('Spine'),
    chest = bone('Spine2'),
    neck = bone('Neck'),
    head = bone('Head')
  if (!low || !chest || !neck || !head) return null
  const arms = ['Right', 'Left'].map((side) =>
    ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bone(side + k)),
  )
  const joints = [low, chest, neck, head, ...arms.flat()].filter(Boolean)
  const cache = joints.map(() => new T.Quaternion())
  const rhythm = routine(seed),
    look = attention()
  let applied = false,
    yaw = 0,
    bow = 0,
    pose = 0,
    phase = 0,
    strength = 0,
    leaving = 0,
    releaseFrom = 0
  const q = new T.Quaternion(),
    rel = q.clone(),
    orient = q.clone(),
    axis = q.clone()
  const rot = new T.Euler(),
    u = new T.Vector3(),
    v = u.clone(),
    up = u.clone().set(0, 1, 0)
  function restore() {
    if (!applied) return
    for (let i = 0; i < joints.length; i++) joints[i].quaternion.copy(cache[i])
    applied = false
  }
  function add(b, x, y, z) {
    b.quaternion.multiply(q.setFromEuler(rot.set(x, y, z, 'YXZ')))
  }
  // 在角色座標內指定骨段方向，再換回父骨局部旋轉。保留原長度和手腕扭轉。
  function reach(b, x, y, z, k) {
    b.parent.getWorldQuaternion(rel).invert().multiply(orient)
    v.set(x, y, z).normalize().applyQuaternion(rel)
    u.copy(up).applyQuaternion(b.quaternion)
    axis.setFromUnitVectors(u, v)
    axis.multiply(b.quaternion)
    b.quaternion.slerp(axis, k)
  }
  function gesture(id, k, t) {
    const wave = Math.sin(t * Math.PI * 2)
    if (id === 1) add(chest, 0.018 * k, 0.085 * k * wave, 0.03 * k)
    if (id === 2) add(chest, -0.092 * k, 0, 0.035 * k * wave)
    if (id === 3) {
      add(low, 0.018 * k, 0.042 * k, -0.235 * k)
      add(chest, -0.03 * k, -0.07 * k, 0.15 * k)
    }
    if (id === 4) add(chest, 0.06 * k, 0.085 * k, 0.045 * k)
    if (id === 5) add(chest, 0.16 * k, 0, -0.056 * k)
    if (id === 6) add(chest, 0.135 * k, 0, 0.02 * k * wave)
    if (id >= 4) root.parent.getWorldQuaternion(orient)
    for (let i = 0; i < 2; i++) {
      const a = arms[i],
        s = i ? 1 : -1
      if (!a[0] || !a[1] || !a[2] || !a[3]) continue
      if (id === 2) {
        add(a[0], 0, 0.2 * k * wave, -s * 0.34 * k)
        add(a[1], 0.08 * k, 0.04 * k, s * 0.22 * k)
      }
      if (id === 3) add(a[1], 0, 0, -0.13 * k)
      if (id === 4 && i === 0) {
        reach(a[1], -0.62, -0.52, 0.66, k)
        reach(a[2], 0.78, 0.65, -0.02, k)
        reach(a[3], 0.85, 0.3, -0.32, k)
      }
      if (id === 5 && i === 0) {
        reach(a[0], -0.36, 0.62, 0.76, k)
        reach(a[1], -0.28, 0.31, 0.91, k)
        reach(a[2], 0.23, 0.72, 0.72, k)
        reach(a[3], 0.87, 0.25, 0.5, k)
      }
      if (id === 6) {
        reach(a[1], s * 0.18, -0.71, 0.7, k)
        reach(a[2], -s * 0.52, 0.19 + 0.17 * s * wave, 0.91, k)
        reach(a[3], -s * 0.23, 0.63 + 0.19 * s * wave, 0.72, k)
      }
    }
  }
  const api = {
    restore,
    allows,
    get age() {
      return rhythm.age
    },
    get packet() {
      return posePacket(rhythm.id, rhythm.age)
    },
    get id() {
      return rhythm.id
    },
    get yaw() {
      return yaw
    },
    step(
      dt,
      P,
      free,
      walk,
      enabled,
      lock,
      residents,
      beasts,
      qx,
      qy,
      rain,
      night,
      remote,
      busy,
      elapsed,
    ) {
      if (!enabled) {
        restore()
        rhythm.step(0, false, false, false, false, remote)
        strength = yaw = bow = leaving = phase = pose = 0
        return
      }
      const focus = look(dt, P, lock, residents, beasts, qx, qy, night)
      rhythm.step(dt, free, walk, rain, focus.fire, remote, busy, elapsed)
      const id = rhythm.id
      if (id) {
        pose = id
        phase = rhythm.age / rhythm.length
        strength =
          smooth(rhythm.age / 0.66) *
          smooth((rhythm.length - rhythm.age) / 0.73)
        leaving = 0
      } else if (strength) {
        const time = free ? 0.22 : 0.16
        if (!leaving) releaseFrom = strength
        leaving += dt
        strength = releaseFrom * (1 - smooth(leaving / time))
      }
      const extra =
        pose === 1
          ? Math.sin(phase * Math.PI * 2) * 0.64
          : pose === 4
            ? -0.27
            : 0
      const goal = focus.focus
        ? focus.yaw * (pose === 5 && !lock ? 1 - strength : 1)
        : extra * strength
      yaw += clamp((goal - yaw) * (1 - Math.exp(-dt * 8)), -dt * 2.8, dt * 2.8)
      const down =
        (free && rain ? 0.15 : 0) +
        (pose === 6 ? 0.19 : pose === 4 ? 0.18 : pose === 3 ? 0.04 : 0) *
          strength
      bow += (down - bow) * (1 - Math.exp(-dt * 7))
      if (Math.abs(yaw) + Math.abs(bow) + strength < 0.0001) return
      for (let i = 0; i < joints.length; i++)
        cache[i].copy(joints[i].quaternion)
      applied = true
      if (strength) gesture(pose, strength, phase)
      add(neck, bow * 0.42, yaw * 0.39, 0)
      add(head, bow * 0.58, yaw * 0.61, 0)
      // 原片段也會轉頭。以胸椎為基準限制頸、頭兩段的合成偏航。
      const total = rot.setFromQuaternion(
        rel.copy(neck.quaternion).multiply(head.quaternion),
        'YXZ',
      ).y
      const adjust = clamp(total, -55 * rad, 55 * rad) - total
      if (adjust) neck.quaternion.premultiply(q.setFromAxisAngle(up, adjust))
      chest.userData.reseat?.() // 背上的雙刀跟骨盆走，不跟胸口歪
    },
  }
  return api
}
