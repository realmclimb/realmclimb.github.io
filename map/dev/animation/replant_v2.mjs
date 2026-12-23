import { ease } from './timing.mjs'
// 追擊時若承重腳在一格跨越大半步，以短弧接回新落點。只轉肩髖和肘膝，保持掌朝向。
// straight＝腿幾乎伸直的動物（野鹿、岩羊）。伸直時蹄子只要近一公分，膝蓋就得折二十度，一格一格抖；
// 靠近伸直就漸進地縮、伸，差的那幾公釐讓蹄子讓一點，肉眼看不到
export function replant(T, skin, speed, group, straight = false) {
  const legs = []
  for (const end of skin.skeleton.bones) {
    if (!/Horselink[LR]$/.test(end.name)) continue
    const knee = end.parent,
      hip = knee?.parent
    const toe = end.children[0]?.children[0] || end.children[0]
    if (!hip || !toe) continue
    legs.push({
      front: end.name.startsWith('front'),
      left: end.name.endsWith('L'),
      hip,
      knee,
      end,
      toe,
      h: new T.Quaternion(),
      k: new T.Quaternion(),
      q: new T.Quaternion(),
      anchor: new T.Vector3(),
      origin: new T.Vector3(),
      world: new T.Quaternion(),
      foot: new T.Vector3(),
      side: new T.Vector3(),
      active: false,
    })
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    t = new T.Vector3()
  const dir = new T.Vector3(),
    pole = new T.Vector3(),
    v = new T.Vector3(),
    w = new T.Vector3()
  const saved = new T.Quaternion(),
    parent = new T.Quaternion(),
    rotation = new T.Quaternion()
  let valid = false
  function restore() {
    for (let j = 0; j < legs.length; j++) {
      const f = legs[j]
      if (!f.active) continue
      f.hip.quaternion.copy(f.h)
      f.knee.quaternion.copy(f.k)
      f.end.quaternion.copy(f.q)
      f.active = false
    }
  }
  function aim(o, from, to) {
    o.parent.getWorldQuaternion(parent).invert()
    rotation.setFromUnitVectors(
      from.applyQuaternion(parent).normalize(),
      to.applyQuaternion(parent).normalize(),
    )
    o.quaternion.premultiply(rotation)
    o.updateMatrixWorld(true)
  }
  // 先保存軀幹彎曲前的掌心與腕節。壓肩時以肘膝吸收高度，掌墊留在原位。
  // 踩住與放開都用 0.1 秒漸變。原本預備→出手→收招換手時腳掌整排跳 30～50 公分。
  let anchored = false,
    hold = 0
  function capture(on, dt = 1, reset = false, move = null, hop = 0, pivot = null) {
    hold = reset ? (on ? 1 : 0) : Math.max(0, Math.min(1, hold + (on ? dt : -dt) * 10))
    anchored = hold > 0.001
    if (reset) for (const f of legs) f.side.setScalar(0)
    if (!anchored) return
    for (let j = 0; j < legs.length; j++) {
      const f = legs[j]
      f.end.getWorldPosition(f.origin)
      f.end.getWorldQuaternion(f.world)
      f.toe.getWorldPosition(f.foot)
      // 近身招的踏步：四掌跟著身體一起小跳過去，對角兩腳先後離地
      if (move) {
        f.origin.add(move)
        f.foot.add(move)
        f.origin.y += hop * (f.front === f.left ? 1 : 0.55)
      }
    }
    pivot?.(legs)
  }
  function step(dt, moving, fade, paw = 0, forward = 0, flight = 0, kick = 0, pounce = 0, pace = 0, upright = true) {
    if (!moving && !anchored) {
      valid = false
      for (let j = 0; j < legs.length; j++) legs[j].lag = false
      return
    }
    for (let j = 0; j < legs.length; j++) {
      const f = legs[j]
      const { hip, knee, end, toe, anchor } = f
      toe.getWorldPosition(t)
      if (anchored) t.lerp(f.foot, hold)
      const du = anchor.x - t.x,
        dv = anchor.z - t.z,
        d = Math.hypot(du, dv)
      // 停頓內保留五公分容差。傳送或超出可信步幅的位移直接重設。
      // 奔跑時擺腿本來就比身體快一倍多。上限不跟著跑速放寬，每次擺腿都會被當成瞬移，拖住又墊高 6 公分。
      // 小跑擺腿是身體速度的四倍（承重佔半圈，腳要在另外半圈走完一整步）
      const max = Math.max(0.05, dt * Math.max(speed, pace * 2.6, Math.min(12, pace * 4.2)))
      // 追擊時拖在後面的腳，換成出招的那一格也要繼續追完，不能直接彈到新位置
      const replant = (moving || f.lag) && valid && d > max
      f.lag = replant
      if (anchored || replant) {
        const blend = replant ? (1 - max / d) * (1 - fade) : 0
        const lift = Math.min(0.064, blend * 0.105)
        f.h.copy(hip.quaternion)
        f.k.copy(knee.quaternion)
        f.q.copy(end.quaternion)
        f.active = true
        hip.getWorldPosition(a)
        knee.getWorldPosition(b)
        end.getWorldPosition(c)
        end.getWorldQuaternion(saved)
        if (anchored) saved.slerp(f.world, hold)
        // 由當前骨長和膝彎平面解兩節反向運動學，避免拉長四肢。
        const l = a.distanceTo(b),
          m = b.distanceTo(c)
        if (l < 0.001 || m < 0.001) continue
        dir.subVectors(anchored ? v.copy(c).lerp(f.origin, hold) : c, a)
        dir.x += du * blend
        dir.z += dv * blend
        dir.y += lift
        // 蓄勢交替刨地，騰空先伸前腿再收後腿，後蹬只抬後蹄。目標受兩節實際長度限制。
        if (anchored && (paw || flight || kick)) {
          const foot = Math.max(0, f.left ? paw : -paw)
          const z = f.front ? foot * forward + flight * 0.36 : -flight * 0.23 - kick * 0.21
          const up = f.front ? foot * 0.128 + flight * 0.12 : flight * 0.19 + kick * 0.18
          v.set(0, up, z).applyQuaternion(group.quaternion)
          dir.add(v)
          if (pounce) {
            // 騰空相位以肩到腕的實際長度做標準。前肢先後探出，後肢蹬直後提早收回。
            const u = pounce + (f.left ? 0.033 : -0.033)
            const amount =
              ease(u / (f.front ? 0.36 : 0.28)) *
              (1 - ease((u - (f.front ? 0.64 : 0.46)) / (f.front ? 0.32 : 0.43)))
            const down = f.front ? -0.09 - 0.45 * ease((u - 0.42) / 0.47) : -0.22
            v.set((f.left ? 1 : -1) * 0.055, down, f.front ? 0.97 : -0.86)
              .applyQuaternion(group.quaternion)
              .clampLength(0, 0.98)
              .multiplyScalar(l + m)
            dir.lerp(v, amount * (1 - fade))
          }
        }
        let want = dir.length()
        if (straight) {
          const now = Math.min(l + m - 0.0002, c.distanceTo(a)), soft = 0.022 * (l + m) * ease((now / (l + m) - 0.93) / 0.05)
          const d = now - want, room = Math.max(0.0005, 0.99 * (l + m) - now) // 拉不到全直，留一點彎，收回來時膝蓋才不會一格折四十度
          if (soft > 0) want = d > 0 ? now - (d * d) / (d + soft) : now + room * (1 - Math.exp(d / room))
        }
        const len = Math.max(Math.abs(l - m) + 0.0001, Math.min(l + m - 0.0001, want))
        dir.normalize()
        pole.subVectors(b, a)
        v.subVectors(c, a).normalize()
        pole.addScaledVector(v, -pole.dot(v))
        pole.addScaledVector(dir, -pole.dot(dir))
        if (!upright) f.side.setScalar(0)
        else if (straight) {
          // 腿快伸直時「膝蓋往哪邊彎」只剩幾公釐，一格就可能翻面，整條腿轉一百多度。記住這條腿平常的彎向（身體座標），彎得越明顯才改得越快
          const bent = Math.min(1, pole.length() / (0.12 * l))
          rotation.copy(group.quaternion).invert()
          v.copy(pole).applyQuaternion(rotation).normalize()
          // 在同一半球內追蹤膝彎，不能穿過零向量再從另一面伸出。
          if (v.dot(f.side) < 0) v.negate()
          if (!f.side.lengthSq()) f.side.copy(v)
          else if (bent > 0.02) f.side.lerp(v, Math.min(1, dt * 14 * bent * bent)).normalize()
          pole.copy(f.side).applyQuaternion(group.quaternion)
          pole.addScaledVector(dir, -pole.dot(dir))
        }
        if (pole.lengthSq() < 1e-10) continue
        const x = (l * l - m * m + len * len) / (2 * len)
        pole.setLength(Math.sqrt(Math.max(0, l * l - x * x))).addScaledVector(dir, x)
        aim(hip, v.subVectors(b, a), w.copy(pole))
        knee.getWorldPosition(b)
        end.getWorldPosition(c)
        aim(knee, v.subVectors(c, b), w.copy(dir).multiplyScalar(len).sub(pole))
        end.quaternion.copy(knee.getWorldQuaternion(parent).invert()).multiply(saved)
        end.updateMatrixWorld(true)
        toe.getWorldPosition(t)
      }
      // 儲存本層結果，不把下一層掌墊補償回授到這裡。
      anchor.copy(t)
    }
    valid = moving || legs.some((f) => f.lag)
    anchored = false
  }
  return { step, restore, capture }
}
