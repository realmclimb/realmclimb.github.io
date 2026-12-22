// 轉身時探測任意方向的階緣，預先算好圓周取樣方向。
const circle = (n) =>
  Array.from({ length: n }, (_, i) => ({
    c: Math.cos((i * 2 * Math.PI) / n),
    s: Math.sin((i * 2 * Math.PI) / n),
  }))
const centerRing = circle(8),
  pawRing = circle(12),
  edgeRing = circle(16)
// 身體用四個支撐區的平均面。掌墊另取當地法線，階緣不可當成斜坡。
export function mobGround(T, boar, model) {
  const tilt = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3()
  const half = boar ? 0.323 : 0.15,
    front = boar ? 0.54 : 0.38,
    back = boar ? -0.51 : -0.304
  let ha,
    x,
    z,
    y,
    cs,
    sn,
    slope = 0,
    bank = 0,
    height = 0,
    fresh = true
  function sample(a, b) {
    return ha(x + cs * a + sn * b, z - sn * a + cs * b)
  }
  // 以掌寬掃描階緣，升階提早抬起、降階延後放低。連續面維持原高。
  function support(a, b) {
    const h = sample(a, b),
      lead = sample(a, b + (boar ? 0.32 : 0.48)),
      trail = sample(a, b - 0.2)
    if (lead - h > 0.19) return lead
    if (trail - h > 0.1) return trail
    return h
  }
  const bound = (v) => Math.max(-0.38, Math.min(0.38, v))
  let pivot, step, top, midHeight, rise
  function setup(fn, world, c, s, dt, scale, slow) {
    // 以先前的切平面預測位移造成的高度改變，只平滑殘差，避免下坡時慢半拍。
    const dy = fresh
      ? 0
      : ((world.x - x) * cs - (world.z - z) * sn) * bank + ((world.x - x) * sn + (world.z - z) * cs) * slope
    ha = fn
    x = world.x
    z = world.z
    y = world.y
    cs = c
    sn = s
    rise = Math.min(0.16, dt * 6.4)
    pivot = slow
    step = false
    if (pivot) {
      let bottom = sample(0, 0)
      top = bottom
      for (const { c, s } of centerRing) {
        const v = sample(c * 0.18, s * 0.18)
        top = Math.max(top, v)
        bottom = Math.min(bottom, v)
      }
      step = top - bottom > 0.16
      midHeight = (top + bottom) / 2
    }
    const a = support(half, front),
      b = support(-half, front),
      d = support(half, back),
      e = support(-half, back)
    const k = fresh ? 1 : 1 - Math.exp(-dt * 18)
    slope += k * (bound(((a + b - d - e) * 0.5) / (front - back)) - slope)
    bank += k * (bound(((a - b + d - e) * 0.25) / half) - bank)
    let avg = (a + b + d + e) * 0.25 - slope * (front + back) * 0.5
    // 橫坡轉身時以胸腹中段為軸，限制側傾，避免上坡側的膝腕穿過中線。
    if (pivot && !boar) avg += Math.abs(bank) * 0.108
    if (step) avg = top - (boar ? 0.025 : 0.053)
    height += dy
    height = fresh ? avg : height + Math.max(-0.32, Math.min(0.32, avg - height)) * k
    fresh = false
    tilt.setFromUnitVectors(
      up,
      normal.set(pivot ? -bank * 0.25 : -bank, 1, step ? -slope * (boar ? 0.4 : 0.65) : -slope).normalize(),
    )
    model.position.applyQuaternion(tilt)
    if (pivot) model.position.x += (bank * 0.25 * (boar ? 0.65 : 0.4)) / scale
    model.position.y += Math.max(-0.32, Math.min(0.32, height - y)) / scale
    model.quaternion.premultiply(tilt)
  }
  // 下階時留小腿空間，僅在新落掌前調整一次，不移動承重錨點。
  function nearTop(a, b, r) {
    for (const { c, s } of pawRing) {
      if (sample(a + r * c, b + r * s) > midHeight) return true
    }
    return false
  }
  function landing(target) {
    if (step) {
      const a = target.x,
        b = target.z
      if (sample(a, b) < midHeight && nearTop(a, b, boar ? 0.25 : 0.18)) {
        let x = 0,
          z = 0
        for (const { c, s } of edgeRing) {
          const val = sample(a + c * 0.29, b + s * 0.29)
          if (val > midHeight) {
            x += c
            z += s
          }
        }
        const len = Math.hypot(x, z)
        if (len > 0) {
          x /= len
          z /= len
          let lo = 0,
            hi = 0.3
          for (let j = 0; j < 6; j++) {
            const mid = (lo + hi) / 2
            if (sample(a + mid * x, b + mid * z) > midHeight) hi = mid
            else lo = mid
          }
          const dist =
            lo < 0.12 && Math.sign(a) * (a + x * (hi + 0.016)) > (boar ? 0.12 : 0.07)
              ? hi + 0.016
              : lo - (boar ? 0.27 : 0.19)
          target.x += x * dist
          target.z += z * dist
        }
      }
      return
    }
    const a = target.x,
      b = target.z,
      h = sample(a, b)
    if (sample(a, b - 0.31) - h > 0.15 && sample(a, b - 0.13) - h < 0.075) {
      let lo = 0.13,
        hi = 0.31
      for (let i = 0; i < 5; i++) {
        const mid = (lo + hi) * 0.5
        if (sample(a, b - mid) - h > 0.1) hi = mid
        else lo = mid
      }
      target.z += 0.31 - lo
    }
  }
  const predicted = new T.Vector3()
  function pad(st, target, lock) {
    let raise = 0
    // 以剩餘轉角預測落掌。上階先提掌，下階先越過立面，最後才放低。
    if (step && !lock && st.swing) {
      const a = Math.cos(st.remaining),
        b = Math.sin(st.remaining)
      predicted.set(a * st.tx + b * st.tz, 0, a * st.tz - b * st.tx)
      landing(predicted)
      const up = sample(predicted.x, predicted.z) > midHeight
      const from = ha(st.anchor.x, st.anchor.z) > midHeight
      const t = st.swing
      // 野豬長腕下階沿原弧線落下，靠掌周取樣保留高度，避免過早前伸擠壓肩頸。
      if (boar ? up && !from : !up || !from) {
        const w = Math.min(1, t * (up ? 1 : 1.55))
        const side = Math.sign(target.x)
        target.x = side * Math.max(boar ? 0.19 : 0.095, side * (target.x + (predicted.x - target.x) * w))
        target.z += (predicted.z - target.z) * w
        if (up !== from) raise = up ? Math.min(1, t * 2.5) : Math.min(1, (1 - t) * 2.5)
      }
    }
    const a = target.x,
      b = target.z,
      h = sample(a, b),
      r = 0.15
    if (step) {
      // 猞猁掌墊跨階時逐點回授。野豬的長腕以整掌所在層解算，避免迭代中跳層。
      st.edge = !boar && lock && h > midHeight
      st.gx = st.gz = st.pitch = 0
      st.tilt.identity()
      st.floor = st.anchor.y = h
      st.allowance = 0.24
      target.y += h - y
      if (!lock && h < midHeight) {
        const safe = boar ? 0.15 : 0.135
        for (let i = 0; i < 4; i++)
          if (nearTop(a, b, safe + i * 0.032)) {
            raise = Math.max(raise, 1 - i / 4)
            break
          }
        target.y += (top - h) * raise
        // 後掌離開下層時逐格提起，貼近立面後優先讓出跨階空間。
        if (!st.f.front && st.bendLimit && !nearTop(a, b, boar ? 0.12 : 0.085))
          target.y = Math.min(target.y, st.padY + rise - y)
      }
      st.padY = target.y + y
      return
    }
    const l = sample(a - r, b),
      u = sample(a + r, b),
      f = sample(a, b + r),
      d = sample(a, b - r)
    const edge = Math.max(Math.abs(l - h), Math.abs(u - h), Math.abs(f - h), Math.abs(d - h)) > 0.075
    st.gx = edge ? 0 : (u - l) / 0.3
    st.gz = edge ? 0 : (f - d) / 0.3
    st.edge = edge
    // 只在高低差附近增加肩髖可滑移範圍，實際補量仍由腿長缺口決定。
    st.allowance =
      edge ||
      Math.abs(height - h) > 0.001 ||
      Math.abs(sample(a, b - 0.38) - h) > 0.16 ||
      Math.abs(sample(a, b + 0.38) - h) > 0.16
        ? 0.24
        : 0
    st.pitch = boar ? Math.min(0, st.gz) * -0.4 : Math.abs(st.gx) * 0.39
    st.tilt.setFromUnitVectors(up, normal.set(pivot ? 0 : -st.gx, 1, -st.gz).normalize())
    st.anchor.y = h
    st.floor = h
    target.y += h - y
    if (!lock) {
      const high = Math.max(l, u, f, d, h, sample(a, b - 0.22), sample(a, b + 0.16))
      if (high - h > 0.1) target.y += high - h
      else if (Math.max(sample(a, b - 0.38), sample(a, b + 0.32)) - h > 0.15) {
        // 擺腿沿前後方向預留過階空間，離邊緣越遠，提掌越少。
        for (let j = 1; j <= 5; j++) {
          const diff = Math.max(sample(a, b - 0.22 - j * 0.032), sample(a, b + 0.16 + j * 0.032)) - h
          if (diff > 0.15) {
            target.y += (diff * (6 - j)) / 6
            break
          }
        }
      }
    }
  }
  function widen(target, side) {
    if (!pivot) return
    const min = boar ? 0.19 + Math.abs(bank) * 0.21 : 0.095 + Math.abs(bank) * 0.095
    if (step || Math.abs(bank) > 0.01) target.x = side * Math.max(min, target.x * side)
  }
  return {
    get onStep() {
      return step
    },
    widen,
    setup,
    landing,
    pad,
    sample,
    reset() {
      fresh = true
    },
  }
}
