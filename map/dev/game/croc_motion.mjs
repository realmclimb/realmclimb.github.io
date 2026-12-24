// 普通鱷魚，+Z 朝前。位移、碰撞與命中留給呼叫端；動畫不自行推動根節點。
export const bites = {
  croc_lunge: { name: '衝咬', wind: 0.8, strike: 0.35, recover: 0.9 },
  croc_snap: { name: '岸上咬', wind: 0.5, strike: 0.2, recover: 0.7 },
}
const clamp = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => ((x = clamp(x)), x * x * (3 - 2 * x))
const pulse = (t, a, b, c) => ease((t - a) / (b - a)) * ease((c - t) / (c - b))
const angle = (x) => Math.atan2(Math.sin(x), Math.cos(x))

// 封閉的吻端有三角面橫跨上下顎。沿唇線切出兩道唇緣和口腔底，
// 同步內插 UV、法線與最多四個骨權重，避免張口時貼圖被拉成一道牆。
function lips(T, geo) {
  const attr = geo.attributes
  const data = Object.fromEntries(Object.entries(attr).map(([k, v]) => [k, Array.from(v.array)]))
  const { position: p, skinIndex: idx, skinWeight: wt } = data
  const z = (i) => p[3 * i + 2],
    seam = (i) => p[3 * i + 1] + 0.101 + 0.15 * (Math.min(0.86, z(i)) - 0.83)
  let faces = geo.index.array
  for (const level of [-0.005, 0, 0.005]) {
    const next = [],
      cache = new Map()
    function cut(a, b) {
      if (seam(a) > seam(b)) return cut(b, a)
      const key = a * 65536 + b
      if (cache.has(key)) return cache.get(key)
      const j = p.length / 3,
        f = (level - seam(a)) / (seam(b) - seam(a))
      cache.set(key, j)
      const weights = new Map()
      for (const [i, u] of [
        [a, 1 - f],
        [b, f],
      ])
        for (let l = i * 4; l < i * 4 + 4; l++) weights.set(idx[l], (weights.get(idx[l]) || 0) + wt[l] * u)
      const top = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4)
      const sum = top.reduce((s, b) => s + b[1], 0)
      for (let n = 0; n < 4; n++) {
        idx.push(top[n]?.[0] ?? 0)
        wt.push((top[n]?.[1] ?? 0) / sum)
      }
      for (const [name, v] of Object.entries(data)) {
        if (v === wt || v === idx) continue
        const size = attr[name].itemSize
        for (let n = 0; n < size; n++) v.push(v[a * size + n] * (1 - f) + v[b * size + n] * f)
      }
      return j
    }
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i],
        b = faces[i + 1],
        c = faces[i + 2]
      if (Math.max(z(a), z(b), z(c)) < 0.6) {
        next.push(a, b, c)
        continue
      }
      const tri = [a, b, c],
        flag = tri.map((j) => seam(j) > level)
      const lone = flag.findIndex((v, j) => v !== flag[(j + 1) % 3] && v !== flag[(j + 2) % 3])
      if (lone < 0) {
        next.push(a, b, c)
        continue
      }
      const x = tri[lone],
        y = tri[(lone + 1) % 3],
        w = tri[(lone + 2) % 3]
      const u = cut(x, y),
        v = cut(x, w)
      next.push(x, u, v, u, y, w, u, w, v)
    }
    faces = next
  }
  for (const [key, v] of Object.entries(data)) {
    const a = attr[key]
    geo.setAttribute(key, new T.BufferAttribute(new a.array.constructor(v), a.itemSize, a.normalized))
  }
  geo.setIndex(faces)
  return seam
}

// 原網格只有吻骨，沒有下顎。以唇線兩側的相對形變張嘴，保留原骨架、法線、貼圖及 UV。
function mouth(T, skin) {
  const geo = (skin.geometry = skin.geometry.clone())
  const { skinWeight: w } = geo.attributes
  if (w.normalized)
    geo.setAttribute(
      'skinWeight',
      new T.Float32BufferAttribute(
        Float32Array.from(w.array, (x) => x / 255),
        4,
      ),
    )
  const seam = lips(T, geo),
    p = geo.attributes.position
  const delta = [],
    colors = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const lip = seam(i),
      open = ease((z - 0.668) / 0.09)
    const crease = open * clamp(1 - Math.abs(lip) / 0.005)
    const a = open * (0.48 * ease((0.005 - lip) / 0.01) - 0.19)
    const dz = z - 0.673,
      dy = y + 0.09
    delta.push(
      -0.75 * x * crease,
      dy * (Math.cos(a) - 1) - dz * Math.sin(a),
      dy * Math.sin(a) + dz * (Math.cos(a) - 1) - 0.89 * crease * dz,
    )
    const inner = open * ease((0.0055 - Math.abs(lip)) / 0.002)
    colors.push(1 - 0.82 * inner, 1 - 0.985 * inner, 1 - 0.98 * inner)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.morphTargetsRelative = true
  geo.morphAttributes.position = [new T.Float32BufferAttribute(delta, 3)]
  skin.updateMorphTargets()
  skin.material = skin.material.clone()
  skin.material.vertexColors = skin.material.morphTargets = true
}

// 用綁定姿勢量兩根骨長和肘膝朝向。掌底到腕踝維持固定形狀。
function limb(T, skin, front, left, k) {
  const { bones } = skin.skeleton,
    side = left ? 'L' : 'R',
    name = front ? 'front' : 'rear'
  const bone = (id) => bones.find((b) => b.name === name + id + side)
  const upper = bone('Upr'),
    lower = bone('Lwr'),
    end = bone('Horselink')
  const a = lower.position.clone().multiplyScalar(k),
    b = end.position.clone().multiplyScalar(k)
  const A = a.length(),
    B = b.length(),
    pole = new T.Vector3(left ? 0.68 : -0.68, 0, front ? -1 : 1).normalize()
  const axis = new T.Vector3(0, 1, 0),
    inv = new T.Quaternion(),
    lo = new T.Quaternion()
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  let sole = Infinity
  const pad = []
  for (let i = 0; i < position.count; i++) {
    let j = 4 * i
    for (let h = j + 1; h < 4 * i + 4; h++) if (skinWeight.array[h] > skinWeight.array[j]) j = h
    const id = bones[skinIndex.array[j]].name
    if (id.startsWith(name) && id.endsWith(side) && /Foot|Toe|Horselink|Lwr/.test(id)) {
      sole = Math.min(sole, position.getY(i))
      pad.push(i)
    }
  }
  // 接地處依腕踝剛性移動，往小腿方向接回原本的混合權重。
  for (const i of pad) {
    const w = ease((0.052 - (position.getY(i) - sole)) / 0.028)
    if (!w) continue
    let j = 4 * i,
      smallest = j
    for (let h = j; h < j + 4; h++) {
      if (skinIndex.array[h] === bones.indexOf(end)) {
        smallest = h
        break
      }
      if (skinWeight.array[h] < skinWeight.array[smallest]) smallest = h
    }
    let sum = 0
    for (let h = j; h < j + 4; h++) if (h !== smallest) sum += skinWeight.array[h] *= 1 - w
    skinIndex.array[smallest] = bones.indexOf(end)
    skinWeight.array[smallest] = 1 - sum
  }
  const ankle = end.getWorldPosition(new T.Vector3())
  const height = ankle.y - (sole + skin.parent.position.y) * k
  const rest = ankle.clone()
  rest.x *= 0.95
  rest.z += front ? 0 : 0.088
  rest.y = 0
  const unit = new T.Vector3(),
    dir = new T.Vector3(),
    knee = dir.clone(),
    hip = dir.clone(),
    offset = dir.clone()
  const groundQ = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    normal = up.clone()
  function solve(target, yaw, floor, swim) {
    const { x, z } = target
    normal
      .set(floor(x - 0.09, z) - floor(x + 0.09, z), 0.18, floor(x, z - 0.09) - floor(x, z + 0.09))
      .normalize()
      .lerp(up, swim)
      .normalize()
    groundQ.setFromUnitVectors(up, normal)
    upper.parent.getWorldQuaternion(inv).invert()
    dir.copy(target).sub(upper.getWorldPosition(hip)).applyQuaternion(inv)
    const r = Math.max(Math.abs(A - B) + 0.012, Math.min(dir.length(), A + B - 0.016))
    dir.normalize()
    const along = (A * A - B * B + r * r) / (2 * r)
    knee
      .copy(pole)
      .addScaledVector(dir, -pole.dot(dir))
      .normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, A * A - along * along)))
      .addScaledVector(dir, along)
    upper.quaternion.setFromUnitVectors(offset.copy(a).normalize(), unit.copy(knee).normalize())
    lo.setFromUnitVectors(offset.copy(b).normalize(), dir.multiplyScalar(r).sub(knee).normalize())
    lower.quaternion.copy(upper.quaternion).invert().multiply(lo)
    end.quaternion.setFromAxisAngle(axis, yaw).premultiply(groundQ).premultiply(inv).premultiply(lo.invert())
  }
  return {
    solve,
    rest,
    height,
    front,
    left,
    pair: front === left ? 0 : 1,
    from: rest.clone(),
    to: rest.clone(),
    point: rest.clone(),
  }
}

export function crocMotion(T, g, clips) {
  const k = g.scale.y,
    skin = g.getObjectByProperty('isSkinnedMesh', true)
  const bones = Object.fromEntries(skin.skeleton.bones.map((b) => [b.name, b]))
  mouth(T, skin)
  g.updateMatrixWorld(true)
  const legs = [true, false].flatMap((f) => [true, false].map((l) => limb(T, skin, f, l, k)))
  const root = bones.root,
    bind = root.position.clone(),
    axis = new T.Vector3(0, 1, 0)
  const sample = (id) =>
    Object.fromEntries(
      clips[id].tracks
        .filter((t) => /^(tail|spine_|neck|head|hips)/.test(t.name))
        .map((t) => [t.name.split('.')[0], t.createInterpolant()]),
    )
  const idle = sample('croc_idle'),
    walk = sample('croc_walk')
  const rot = new T.Quaternion(),
    e = new T.Euler(),
    temp = new T.Vector3()
  let x,
    z,
    yaw,
    time = 0,
    weight = 0,
    phase = 0,
    step = null,
    pair = 0
  const start = (leg) => {
    leg.point.copy(leg.rest).applyAxisAngle(axis, yaw)
    leg.point.x += x
    leg.point.z += z
    leg.yaw = yaw
  }
  const add = (name, a, b = 0, c = 0) => bones[name].quaternion.multiply(rot.setFromEuler(e.set(a, b, c)))
  function update(dt, floor, water, action = '', t = 0) {
    if (!(dt > 0)) return
    const p = g.position,
      h = g.rotation.y,
      ground = floor(p.x, p.z)
    const fresh =
      x === undefined || dt > 0.12 || Math.hypot(p.x - x, p.z - z) > 0.6 || Math.abs(angle(h - yaw)) > 0.6
    if (fresh) {
      x = p.x
      z = p.z
      yaw = h
      legs.forEach(start)
      step = null
    }
    const dx = (p.x - x) / dt,
      dz = (p.z - z) / dt,
      turn = angle(h - yaw) / dt
    x = p.x
    z = p.z
    yaw = h
    const pace = Math.min(1.55, Math.max(Math.hypot(dx, dz), Math.abs(turn) * 0.92))
    const dead = action === 'dead',
      heavy = action === 'heavy'
    const fall = dead ? ease(t / 0.68) : 0
    const hit = heavy ? pulse(t, 0, 0.14, 0.68) : action === 'light' ? 0.48 * pulse(t, 0, 0.07, 0.34) : 0
    const move = bites[action],
      rush = action === 'croc_lunge'
    const u = move ? (t - move.wind) / move.strike : 0
    const load = move ? pulse(t, 0, move.wind, move.wind + move.strike * 0.52) : 0
    const snap = move ? pulse(u, 0, 0.72, 1 + (move.recover * 0.67) / move.strike) : 0
    const gape = move ? ease(t / move.wind) * (1 - ease((u - 0.25) / 0.54)) : 0
    const depth = Math.max(0, water - ground),
      swim = ease((depth - 0.31) / 0.19)
    const floating = Math.max(0, depth - 0.31)
    p.y = ground + floating
    time += dead ? 0 : dt
    weight += (clamp(pace / 0.4) * (dead ? 0 : 1) - weight) * (1 - Math.exp(-14 * dt))
    const half = Math.max(0.185, Math.min(0.55, 0.232 / Math.max(0.1, pace)))
    phase += (dt * weight * Math.PI) / half
    const sway = Math.sin(phase) * weight
    for (const id in idle) {
      const q = bones[id].quaternion.fromArray(idle[id].evaluate(time % 3)).normalize()
      q.slerp(
        rot.fromArray(walk[id].evaluate(((phase / (2 * Math.PI)) % 1) * 1.15)).normalize(),
        weight * 0.38 * (1 - swim),
      )
      q.slerp(rot.identity(), Math.max(swim, fall))
    }
    root.position.copy(bind)
    root.position.y +=
      (-0.037 -
        0.023 * fall +
        0.005 * Math.sin(time * 3) * (1 - fall) +
        0.014 * weight -
        0.013 * load +
        0.012 * snap) /
      k
    root.position.z += (-0.055 * load + 0.085 * snap - 0.045 * hit) / k
    const tilt = Math.atan2(
      floor(x + Math.sin(h) * 0.8, z + Math.cos(h) * 0.8) - floor(x - Math.sin(h) * 0.8, z - Math.cos(h) * 0.8),
      1.6,
    )
    root.rotation.set(-Math.max(-0.32, Math.min(0.32, tilt)) * (1 - swim), 0.027 * sway, 0.038 * hit)
    add('spine_02', -0.021 * weight + 0.032 * load, 0.04 * sway + 0.08 * hit)
    add(
      'neck1',
      -swim * (0.22 + 0.13 * load + 0.09 * snap) * (1 - fall) - 0.12 * gape - 0.11 * snap + 0.09 * fall - 0.1 * hit,
      0.13 * hit - 0.04 * sway,
    )
    add('head', -swim * 0.052 * (1 - fall) - 0.15 * gape + 0.055 * snap + 0.043 * fall, -0.16 * hit, 0.065 * hit)
    for (let i = 1; i <= 8; i++) {
      const wave = Math.sin(6 * time - 0.72 * i) * (0.1 + 0.033 * i)
      add(
        'tail' + i,
        0,
        (1 - fall) *
          ((1 - swim) * (0.042 * weight * Math.sin(phase - 0.52 * i) + 0.012 * Math.sin(time * 2 - 0.53 * i)) +
            swim * wave -
            0.022 * turn +
            0.04 * hit +
            0.045 * load * Math.sin(i * 0.64)),
      )
    }
    skin.morphTargetInfluences[0] = gape * (rush ? 1 : 0.8) + hit * 0.22 + fall * 0.08
    const opacity = dead ? 1 - ease((t - 1.35) / 0.85) : 1
    if (skin.material.transparent !== opacity < 1) {
      skin.material.transparent = opacity < 1
      skin.material.needsUpdate = true
    }
    skin.material.opacity = opacity
    skin.visible = opacity > 0
    skin.castShadow = opacity > 0.5
    g.updateMatrixWorld(true)
    // 交替對角支撐。離地後才向前送掌，落地前停止平移。轉身以預測朝向落腳。
    if (!step && pace > 0.035 && !dead && swim < 0.99) {
      step = { elapsed: 0, duration: half, pair }
      pair = 1 - pair
      for (const l of legs)
        if (l.pair === step.pair) {
          l.from.copy(l.point)
          l.last = l.yaw
          const lead = half * 1.43
          l.next = h + turn * lead
          l.to.copy(l.rest).applyAxisAngle(axis, l.next)
          l.to.x += x + dx * lead
          l.to.z += z + dz * lead
        }
    }
    if (step) step.elapsed += dt
    for (const l of legs) {
      let lift = 0
      if (l.pair === step?.pair) {
        const v = clamp(step.elapsed / step.duration),
          m = ease((v - 0.126) / 0.748)
        l.point.lerpVectors(l.from, l.to, m)
        l.yaw = l.last + angle(l.next - l.last) * m
        lift = 0.091 * Math.sin(Math.PI * v) ** 2
      }
      if (swim > 0.98) start(l)
      const foot = l.point
      foot.y = floor(foot.x, foot.z) + l.height + 0.002 + lift
      temp.copy(l.rest)
      temp.x *= 0.83
      temp.z -= l.front ? 0.14 : 0.12
      temp.applyAxisAngle(axis, h)
      temp.x += x
      temp.z += z
      temp.y = p.y + l.height + 0.105
      temp.lerpVectors(foot, temp, swim)
      l.solve(temp, l.yaw + angle(h - l.yaw) * swim, floor, swim)
    }
    if (step && step.elapsed >= step.duration) step = null
    g.updateMatrixWorld(true)
  }
  // 共用戰鬥狀態的 t 在每段從零起算，轉為同一支連續動作的時間。
  function drive(dt, floor, water, c) {
    let action = '',
      t = c?.t || 0
    if (c?.st === 'dead') action = 'dead'
    else if (c?.st === 'stag') action = c.stagD >= 0.35 ? 'heavy' : 'light'
    else if (c && bites[c.mv] && ['wind', 'strike', 'recover'].includes(c.st)) {
      action = c.mv
      const move = bites[action]
      if (c.st !== 'wind') t += move.wind
      if (c.st === 'recover') t += move.strike
    }
    update(dt, floor, water, action, t)
  }
  return { update, drive }
}
