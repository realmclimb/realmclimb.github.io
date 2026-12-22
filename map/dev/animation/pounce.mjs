import { contacts } from './contacts.mjs'
import { Motion, leapProgress, leapHeight } from './root_motion.mjs'
import { clamp, ease, crossed } from './timing.mjs'
import { bone, wolf } from './species.mjs'

// 動作表獨立於步態校正。頸鏈及待機沿用 rig.species，局部根骨用模型單位，外層高度用公尺。
export const wolfPounce = {
  bite: 'M_leopard_skill_feipu',
  start: 'M_wolf_jump_start',
  loop: 'M_wolf_jump_loop',
  end: 'M_wolf_jump_end',
  jaw: ['jaw_01', 'jaw'],
  root: 'root',
  y: 0.115,
  z: 0.064,
  height: 0.77,
  press: 0.04,
  arc: 0.22,
  // 撲咬判傷時口鼻要在主角胸口。原片後腳站著先仰起，吻端會高過主角頭頂；空中把軀幹繞髖部壓回這個頭高（公尺）
  biteHead: 1.18,
  landHead: 0.92,
  // 豹撲擊原片的脖子在狼身上會往後折到 86 度，喉嚨與胸毛被拉成三倍長（製作人：「撲擊怎麼變那麼詭異」）。
  // 胸、頸根、頸中、頭相對站姿各自最多轉這麼多（弧度），超過的部分漸漸收住
  bend: { chest: 0.14, neck1: 0.14, neck2: 0.12, head: 0.2 },
  wrec: 0.3,
  // 騰空時身體往上抬多少（公尺，照出招進度平均分段）
  rise: {
    line: [0, 0.03, 0.055, 0.075, 0.09, 0.095, 0.095, 0.09, 0.09, 0.09, 0.09, 0.09, 0.09, 0.1, 0.114, 0.127, 0.135, 0.128, 0.11, 0.05, 0.01],
    leap: [0, 0.015, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.025, 0.03, 0.04, 0.055, 0.075, 0.095, 0.115, 0.13, 0.135, 0.13],
  },
}
export const lynxPounce = {
  bite: 'L_leopard_skill_feipu',
  start: 'L_leopard_jump_start',
  loop: 'L_leopard_jump_loop',
  end: 'L_leopard_jump_end',
  jaw: ['jaw_01', 'jaw'],
  root: 'root',
  y: 0.04,
  z: -0.23447,
  height: 0.39,
  press: 0.03,
  arc: 0.16,
  wrec: 0.1,
  // 掌面偏移為公尺，蹬伸與落地修正為局部根骨單位。
  timing: {
    foreOffset: -0.045,
    padLift: 0.0025,
    extension: 0.3,
    impact: 0.075,
    // 以下為原片時間（秒）。起跳前先完成蹲伏，落掌後保留吸震段。
    takeoff: 0.39,
    biteLand: 0.56,
    jumpLand: 0.39,
  },
}
// 每次起手以 play 啟動。水平位移只有 sweep 能寫入。命中交給遊戲，接觸結果決定合口與落空。
export function pounce(T, rig, actor, sweep, config = rig.species?.pounce ?? wolfPounce) {
  const pads = contacts(T, rig),
    motion = new Motion(actor, sweep)
  const species = rig.species ?? wolf
  const { idle } = species.clips
  const { bite, start, loop, end, timing } = config
  const root = bone(rig.root, config.root)
  const parts = [...species.neck, ...config.jaw, ...(config.bend ? ['chest'] : [])].map((name) => bone(rig.root, name))
  const [neck, throat, head, jaw, chin] = parts,
    saved = parts.map(() => new T.Quaternion()),
    base = new T.Vector3(),
    baseTurn = new T.Quaternion()
  let M,
    line,
    length,
    t,
    hitTime,
    miss,
    edited = false,
    planted = false,
    landed = false
  // 站姿的胸頸轉角，當彎折上限的基準
  const curb = Object.entries(config.bend || {}).map(([name, cap]) => ({ q: bone(rig.root, name).quaternion, cap, rest: new T.Quaternion() }))
  if (config.bend) {
    rig.sample(idle, 0)
    for (const o of curb) o.rest.copy(o.q)
    for (const k in rig.actions) rig.actions[k].stop()
  }
  function straighten(weight) {
    for (let i = 0; i < curb.length; i++) {
      const { q, cap, rest } = curb[i],
        a = q.angleTo(rest),
        free = 0.6 * cap
      // 六成以內不動，之後越接近上限收得越多，不會撞到上限突然停住
      if (a > free) q.slerp(rest, weight * (1 - (free + (cap - free) * Math.tanh((a - free) / (cap - free))) / a))
    }
    root.updateMatrixWorld(true)
  }
  const progress = (time) => (line ? clamp(time / M.strike) : leapProgress(time / M.strike))
  function restore() {
    pads.restore()
    if (!edited) return
    root.position.copy(base)
    root.quaternion.copy(baseTurn)
    for (let i = 0; i < parts.length; i++) parts[i].quaternion.copy(saved[i])
    edited = false
  }
  function play(move, distance) {
    restore()
    pads.reset()
    motion.reset()
    M = move
    line = M.shape === 'line'
    length = line ? M.dash : Math.max(M.min, Math.min(M.max, distance))
    t = -M.wind
    hitTime = null
    planted = miss = landed = false
  }
  function contact() {
    if (hitTime === null) hitTime = t
  }
  function step(dt) {
    const prev = t
    t += dt
    if (t < 0 || prev >= M.strike + 0.6) return
    if (!landed && prev < M.strike) {
      motion.advance(progress(prev), progress(t), length, actor.head, dt)
      if (crossed(prev, t + 1e-10, M.strike)) {
        landed = true
        planted = false
        t = Math.max(t, M.strike)
      }
    } else if (miss && t - M.strike < 0.6) {
      // 同 js/game.js 的 WHIFF，落地後約 0.75 m，仍走同一條碰撞路徑。
      const d = 0.75 * 7 * Math.exp(-7 * (t - M.strike)) * dt
      motion.move(Math.sin(actor.head) * d, Math.cos(actor.head) * d, dt, actor.head)
    }
  }
  // 以出招進度對齊兩次交疊。落掌固定在 u=1，收招依實際長度播放剩餘原片。
  function timedSample(u, recovery) {
    if (t < 0) {
      const w = (t + M.wind) / M.wind
      rig.sample(idle, t + M.wind, line ? bite : start, line ? 0 : timing.takeoff * w, ease(w))
    } else if (recovery >= 0) {
      const clip = line ? bite : end
      const land = line ? timing.biteLand : timing.jumpLand
      const v = clamp(recovery / M.recover)
      rig.sample(clip, land + (rig.duration(clip) - land) * v, idle, recovery, ease((v - 0.45) / 0.55))
    } else if (line) {
      rig.sample(bite, timing.biteLand * u)
    } else {
      const loopTime = clamp((u - 0.18) / 0.48) * rig.duration(loop)
      if (u < 0.44) {
        const a = timing.takeoff
        rig.sample(
          start,
          a + (rig.duration(start) - a) * clamp(u / 0.44),
          loop,
          loopTime,
          ease((u - 0.18) / 0.26),
        )
      } else {
        rig.sample(loop, loopTime, end, (timing.jumpLand * (u - 0.44)) / 0.56, ease((u - 0.44) / 0.22))
      }
    }
  }
  function sample() {
    const u = clamp(t / M.strike),
      recovery = t - M.strike
    if (timing) {
      timedSample(u, recovery)
      return u
    }
    const launch = line ? bite : start
    if (t < 0) {
      const w = ease((t + M.wind) / M.wind)
      rig.sample(idle, t + M.wind, launch, 0, w)
    } else if (line) {
      // 豹撲擊02 的第一次前掌落地約在原片 0.48 秒，後段留給受力與收勢。
      // 原片蹬地那兩格前掌抽回太快（一格半公尺），整段微微由慢到快，落地對回原本的時間（12-23：原本只壓前三成，第三成反而要用兩倍速追回來，前掌單格 27 公分）
      const source = 0.48 * (u - 0.35 * u * (1 - u) ** 2) + Math.max(0, recovery)
      rig.sample(
        bite,
        Math.min(source, rig.duration(bite)),
        idle,
        Math.max(0, recovery),
        ease((recovery - 0.4) / 0.32),
      )
    } else if (t < 0.25) {
      rig.sample(start, t, loop, Math.max(0, t - 0.14), ease((t - 0.14) / 0.11))
    } else if (t < 0.5) {
      rig.sample(loop, t - 0.14, end, Math.max(0, t - 0.44), ease((t - 0.35) / 0.15))
    } else {
      rig.sample(
        end,
        Math.min(0.06 + recovery, rig.duration(end)),
        idle,
        recovery,
        ease((recovery - 0.44) / 0.4),
      )
    }
    return u
  }
  const hips = root.getObjectByName('hips'),
    tip = new T.Vector3(),
    hub = new T.Vector3(),
    side = new T.Vector3(),
    tilt = new T.Quaternion(),
    outer = new T.Quaternion()
  // 繞髖部轉整條軀幹，讓頭骨落在指定高度。頸、下顎與四肢維持原片
  function level(goal, weight, up = false) {
    if (weight <= 0) return
    hips.getWorldPosition(hub)
    head.getWorldPosition(tip).sub(hub)
    const flat = Math.hypot(tip.x, tip.z)
    if (flat < 0.05) return
    const reach = Math.hypot(flat, tip.y)
    const over = Math.atan2(tip.y, flat) - Math.asin(Math.max(-0.9, Math.min(0.9, (goal - hub.y) / reach)))
    // 上下限都做成圓角：原本頭一降到上限以下就突然放手，單格往下掉 15 公分
    const drop = up ? (over - Math.sqrt(over * over + 0.02)) / 2 : (over + Math.sqrt(over * over + 0.02)) / 2
    side.set(tip.z, 0, -tip.x).normalize()
    root.parent.getWorldQuaternion(outer)
    tilt.setFromAxisAngle(side, drop * weight)
    // 換到根骨的父座標：先轉朝向，再把髖部放回原位
    tilt.premultiply(outer.clone().invert()).multiply(outer)
    root.quaternion.premultiply(tilt)
    root.updateMatrixWorld(true)
    hips.getWorldPosition(tip)
    root.parent.worldToLocal(tip)
    root.parent.worldToLocal(hub)
    root.position.add(hub.sub(tip))
    root.updateMatrixWorld(true)
  }
  const stance =
    timing &&
    pads.states.map((s) => {
      const p = s.basis.clone()
      if (s.f.front) p.z += timing.foreOffset
      return p
    })
  let ground, clearance
  const airFloor = (x, z) => ground(x, z) + clearance
  // 低撲原片落地時兩前腳前後相距半公尺，直接鎖住會超出肘部可達距離。
  // 空中逐漸收至可承重的落點。撲空滑行時跟隨碰撞後實移，煞停後再鎖世界座標。
  function timedPads(u, recovery, heightAt, h) {
    const air = t > 0 && !landed
    const sliding = miss && recovery < 0.6
    if (air || sliding || !planted) {
      for (let i = 0; i < pads.states.length; i++) {
        const s = pads.states[i]
        s.anchor.copy(stance[i]).applyQuaternion(rig.root.quaternion).add(rig.root.position)
        s.locked = true
      }
      planted = !air && !sliding
    }
    ground = heightAt
    clearance = timing.padLift + Math.min(0.055, h * 0.3)
    const weight = air ? 1 - ease(u / 0.18) + ease((u - 0.7) / 0.3) : 1
    pads.apply(null, 0, 1, airFloor, weight)
  }
  // 正式地圖使用 E(X,Y) 的座標轉換。攝影棚令 X、Y 直接映射到 x、z。
  function pose(heightAt, mapSpace = true) {
    restore()
    const u = sample()
    base.copy(root.position)
    baseTurn.copy(root.quaternion)
    for (let i = 0; i < parts.length; i++) saved[i].copy(parts[i].quaternion)
    edited = true
    const recovery = Math.max(0, t - M.strike)
    const load = t < 0 ? ease((t + M.wind) / M.wind) : 1 - ease(u / 0.3)
    const airborne = t > 0 && t < M.strike
    const settle = ease(recovery / (timing ? M.recover : 0.15))
    // 去掉素材位移，保留四肢、胸背及落地吸震。只有一條垂直飛行曲線。
    const influence = t < 0 ? ease((t + M.wind) / M.wind) : 1 - settle
    root.position.z = config.z
    root.position.y += influence * (config.y - root.position.y)
    if (timing) {
      // 蹬伸與落地屈肘只改局部身姿，外層仍由遊戲的單一拋物線定位。
      const landing = ease((u - 0.8) / 0.2)
      root.position.y +=
        timing.extension * ease(u / 0.35) * (1 - landing) + timing.impact * landing * (1 - settle)
    }
    const closing = hitTime ?? (line ? 0.72 * M.strike : M.strike)
    const gape = ease((t + 0.12) / 0.19) * (1 - ease((t - closing + 0.065) / 0.08))
    const nod = ease((t - closing + 0.105) / 0.11) * (1 - ease((t - closing) / 0.22))
    neck.rotateX(0.32 * load + 0.07 * nod - 0.06 * gape)
    throat.rotateX(0.06 * nod - 0.15 * gape)
    head.rotateX((line ? 0.11 : -0.07) * nod - 0.13 * gape)
    jaw.quaternion.slerp(identity, ease((t + 0.25) / 0.2) * (1 - ease((recovery - 0.13) / 0.23)))
    jaw.rotateX(0.54 * gape)
    chin.rotateX(0.18 * gape)
    if (miss && recovery > 0) neck.rotateX(0.21 * Math.sin(Math.PI * clamp(recovery / 0.56)))
    if (config.bend) straighten(ease((t + M.wind) / 0.12))
    // 離地前最後兩、三格先蹬腿把身體往前上推，不從壓低的姿勢一格內就全速彈起
    if (!timing) root.position.y += 0.09 * (t < 0 ? clamp((t + 0.1) / 0.1) ** 2 : 1 - ease(u / 0.5))
    const x = mapSpace ? actor.X - 600 : actor.X,
      z = mapSpace ? 550 - actor.Y : actor.Y
    const floor = heightAt(x, z)
    const h = line ? config.arc * 4 * u * (1 - u) : leapHeight(u, length)
    rig.root.rotation.set(0, mapSpace ? Math.PI - actor.head : actor.head, 0)
    rig.root.position.set(x, floor + config.height - config.press * load + h, z)
    rig.root.updateMatrixWorld(true)
    if (timing) return timedPads(u, recovery, heightAt, h)
    if (line && config.biteHead && airborne) level(floor + config.biteHead, ease(u / 0.24) * (1 - ease((u - 0.72) / 0.28)))
    // 咬完落地時原片整個前身往下砸，頭六格掉 80 公分再彈回來：頭最低收在肩高，前掌也跟著少捅進地裡
    if (line && config.landHead && t > 0) level(floor + config.landHead, ease((u - 0.5) / 0.22) * (1 - ease(recovery / 0.14)), true)
    if (airborne) {
      // 騰空時腳掌不能穿地。原本每格照最低的那隻腳把整隻墊高，腳一擺身體就跟著上下跳（一格 10 公分），
      // 撲到尾端還被頂到比起跳高 30 公分再摔下來。改成身體走一條平滑弧線（config.rise），伸得比弧線低的那隻腳自己收
      rig.root.position.y += riseAt(u)
      rig.root.updateMatrixWorld(true)
      pads.apply(null, 0, 1, heightAt, 0)
    } else {
      // 預備、落地與停步保留換腳動作，穩定後才全權鎖定。
      const weight = t < 0 ? 1 - ease((t + 0.34) / 0.34) : ease((recovery - 0.38) / 0.31)
      if (t > 0) rig.root.position.y += riseAt(1) * (1 - ease(recovery / (config.fade ?? 0.2)))
      pads.apply(null, 0, 1, heightAt, weight)
    }
  }
  function riseAt(u) {
    const list = config.rise?.[line ? 'line' : 'leap']
    if (!list) return 0
    const x = clamp(u) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(x))
    return list[i] + (list[i + 1] - list[i]) * (x - i)
  }
  const identity = new T.Quaternion()
  return {
    play,
    step,
    pose,
    contact,
    restore,
    motion,
    get time() {
      return t
    },
    get landed() {
      return landed
    },
    get hit() {
      return hitTime !== null
    },
    get recovery() {
      return M.recover + (miss ? (M.wrec ?? config.wrec) : 0)
    },
    finish() {
      miss = hitTime === null
    },
  }
}
