import { ease, clamp } from './timing.mjs'

// 原地採對角換步。承重時由 meshContacts 保持世界錨點，只有擺動中的腳跟隨新朝向。
export function turnSteps(boar) {
  let last, accumulated, pair, elapsed, duration, active, settle, lead, changed
  const limit = boar ? 0.24 : 0.2
  const clearance = boar ? 0.16 : 0.095
  function reset() {
    last = undefined
    accumulated = elapsed = settle = lead = 0
    pair = -1
    active = false
  }
  reset()
  function advance(h, dt, eligible, spin = false) {
    // 整圈旋身每秒轉二十弧度。一步至少踏 0.055 秒、跨大半步，才看得出四蹄在換步，不會每格抖腳
    const least = spin ? 0.055 : 0,
      reach = spin ? 0.62 : limit
    // 歐拉角可能在 ±π 換號。累積有號短弧，忽略不到約 3° 的來回抖動。
    const delta = last === undefined ? 0 : Math.atan2(Math.sin(h - last), Math.cos(h - last))
    last = h
    changed = false
    if (!eligible) {
      active = false
      accumulated = 0
      pair = -1
      return
    }
    accumulated += delta
    const rate = dt > 0 ? delta / dt : 0
    if (!active) {
      if (Math.abs(accumulated) < 0.055) return
      active = true
      // 正轉先提左前、右後，反轉先提另一對。第一步較短，避免另一側等太久。
      pair = accumulated > 0 ? 0 : 1
      duration = Math.max(least, Math.min(0.14, 0.26 / Math.max(1, Math.abs(rate))))
      elapsed = 0
      settle = 0
      changed = true
    } else if (elapsed >= duration) {
      if (settle >= 2 && Math.abs(rate) <= 0.025) {
        active = false
        pair = -1
        accumulated = 0
        return
      }
      pair = 1 - pair
      duration = Math.max(least, Math.min(0.16, 0.39 / Math.max(1, Math.abs(rate))))
      elapsed = 0
      changed = true
    }
    // 轉速突增時縮短本步，停止後讓兩對掌依序擺回中立位置。
    if (Math.abs(rate) > 0.025) {
      settle = 0
      duration = Math.max(least, Math.min(duration, (boar ? 0.39 : 0.32) / Math.abs(rate)))
    }
    lead = Math.abs(rate) > 0.025 ? Math.max(-reach, Math.min(reach, rate * duration * 0.56)) : 0
    elapsed += dt
    if (elapsed >= duration && !lead) settle++
  }
  function foot(st, i, target, lock, dx, dz, c, s) {
    st.swing = 0
    if (!active && !(st.locked && lock)) return lock
    const a = st.anchor.x - dx,
      b = st.anchor.z - dz
    const x = a * c - b * s,
      z = a * s + b * c
    const side = i % 2 ? -1 : 1
    if (active) target.x = side * Math.max(clearance, side * target.x)
    const lifting = active && (i === 0 || i === 3 ? 0 : 1) === pair
    if (!lifting) {
      // 大角度跳轉或追擊急煞時，不讓過期錨點把腿拉過中線。
      if (st.locked && lock && x * side < (active ? (boar ? 0.15 : 0.078) : 0)) {
        target.y += 0.018
        return false
      }
      return lock
    }
    if (changed) {
      st.startX = st.locked ? x : target.x
      st.startZ = st.locked ? z : target.z
    }
    // 保留旋身踏換、抬爪等原有離地高度與時序。
    if (!lock) return false
    const u = clamp(elapsed / duration),
      w = ease(u)
    // 落掌點領先當前朝向約半步。鎖定後不再旋轉該世界錨點。
    const ca = Math.cos(lead),
      sa = Math.sin(lead)
    const tx = target.x * ca + target.z * sa,
      tz = target.z * ca - target.x * sa
    const arc = Math.sin(Math.PI * u) ** 2
    target.x =
      side * Math.max(clearance, side * (st.startX + (tx - st.startX) * w) + (boar ? 0.024 : 0.014) * arc)
    target.z = st.startZ + (tz - st.startZ) * w
    target.y += (boar ? 0.056 : 0.039) * arc
    st.swing = u
    st.tx = side * Math.max(clearance, tx * side)
    st.tz = tz
    st.remaining = (lead * (1 - u)) / 0.56
    return u === 1
  }
  return {
    advance,
    foot,
    reset,
    get active() {
      return active
    },
  }
}
