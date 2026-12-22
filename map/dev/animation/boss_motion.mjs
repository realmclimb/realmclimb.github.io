// 只在首領顯示層使用。幀首先退回原骨架與原始權重，碰撞及膠囊量測看不到此層。
import lynx from './lynx_sculpt.mjs'

const meshCache = new WeakMap()
const sat = (x) => Math.min(1, Math.max(0, x))
function surface(T, geo, data) {
  if (meshCache.has(geo)) return meshCache.get(geo)
  const raw = atob(data.patch),
    a = geo.attributes
  const index = a.skinIndex.clone(),
    weight = new T.Float32BufferAttribute(new Float32Array(data.count * 4), 4)
  const scale = a.skinWeight.normalized ? (a.skinWeight.array instanceof Uint8Array ? 255 : 65535) : 1
  for (let j = 0; j < weight.array.length; j++) weight.array[j] = a.skinWeight.array[j] / scale
  for (let i = 0; i < raw.length; i += 14) {
    const k = 4 * (raw.charCodeAt(i) + 256 * raw.charCodeAt(i + 1))
    for (let j = 0; j < 4; j++) {
      index.array[k + j] = raw.charCodeAt(i + 2 + j)
      weight.array[k + j] = (raw.charCodeAt(i + 6 + j * 2) + 256 * raw.charCodeAt(i + 7 + j * 2)) / 65535
    }
  }
  // 頂點位置、UV、材質與 morph 均不變，獨立權重不寫回共用幾何。
  const view = new T.BufferGeometry()
  view.index = geo.index
  view.attributes = { ...a, skinIndex: index, skinWeight: weight }
  view.morphAttributes = geo.morphAttributes
  view.morphTargetsRelative = geo.morphTargetsRelative
  view.groups = geo.groups
  view.boundingSphere = geo.boundingSphere
  view.boundingBox = geo.boundingBox
  meshCache.set(geo, view)
  return view
}

export function bossMotion(T, m, skin) {
  const cat = m.sp === 'lynx',
    data = cat ? lynx : null
  if (!data || !skin || skin.geometry.attributes.position.count !== data.count) return null
  const bones = skin.skeleton.bones
  if (bones.length !== data.names.length || bones.some((b, i) => b.name !== data.names[i])) return null
  const original = skin.geometry,
    view = surface(T, original, data)
  const Q = () => new T.Quaternion(),
    V = () => new T.Vector3()
  const q = Q(),
    r = Q(),
    hips = bones[1],
    chest = bones[data.names.indexOf('chest')],
    neck = bones[data.names.indexOf('neck1')],
    g = m.g
  const joints = bones
    .slice(1)
    .map((b) => ({ b, raw: Q(), a: Q(), end: Q(), leg: /^front|^rear/.test(b.name) }))
  const tracks = {}
  for (const [name, take] of Object.entries(data.clips))
    tracks[name] = Object.entries(take).map(([n, a]) => [bones[data.names.indexOf(n)], a])
  let rush = 0,
    stride = 0,
    drive = 0,
    look = 0,
    lastYaw = 0,
    brake = 1,
    fresh = true,
    timer = 0,
    alert = 0,
    priorX = 0,
    priorY = 0,
    bodyY = 0,
    velocity = 0
  const palette = bones.map(() => new T.Matrix4()),
    pt = V(),
    sum = V(),
    tmp = V()
  const ids = data.pads.flat(),
    attr = view.attributes,
    weights = attr.skinWeight.array,
    si = attr.skinIndex.array
  const morph = view.morphAttributes.position
  // 記錄上格真正著地的趾墊。繞行時以肩/髖牽引同一頂點，放腳後立刻解除。
  const feet = data.pads.slice(0, 4).map((pad, i) => {
    const end = bones[data.names.indexOf((i < 2 ? 'front' : 'rear') + 'Horselink' + (i % 2 ? 'R' : 'L'))]
    return {
      end,
      upper: end.parent.parent,
      id: -1,
      anchor: V(),
      next: V(),
      pending: V(),
      h: 0,
      anchorPending: -1,
    }
  })
  const pivot = V(),
    from = V(),
    to = V(),
    axis = Q(),
    base = Q(),
    tmpMatrix = new T.Matrix4()
  function stick(reset, dead, dt, floor) {
    let changed = false
    for (let i = 0; i < 4; i++) {
      const f = feet[i]
      if (reset || dead || f.id < 0 || f.h > 0.036) continue
      const old = f.next,
        target = f.anchor
      const dx = target.x - old.x,
        dz = target.z - old.z
      const dist = Math.hypot(dx, dz)
      const w =
        sat((0.036 - f.h) / 0.016) *
        sat((0.042 - (old.y - floor(old.x, old.z))) / 0.022) *
        sat((dt * 9 - dist) / (dt * 5))
      if (w === 0 || dist < 0.002) continue
      const b = f.upper
      pivot.setFromMatrixPosition(b.matrixWorld)
      from.copy(old).sub(pivot)
      to.copy(from)
      to.x += dx * w
      to.z += dz * w
      axis.setFromUnitVectors(from.normalize(), to.normalize())
      base.setFromRotationMatrix(tmpMatrix.extractRotation(b.parent.matrixWorld))
      axis.multiply(base).premultiply(base.invert())
      q.identity().rotateTowards(axis, 0.072 * w)
      b.quaternion.premultiply(q)
      changed = true
    }
    return changed
  }
  function clearance(floor, mode) {
    if (mode) for (let j = 0; j < 4; j++) feet[j].h = Infinity
    let paw = 0,
      limit = data.pads[0].length
    g.updateMatrixWorld(true)
    for (let i = 0; i < bones.length; i++)
      palette[i].multiplyMatrices(bones[i].matrixWorld, skin.skeleton.boneInverses[i])
    let min = Infinity
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]
      pt.fromBufferAttribute(attr.position, id)
      if (morph && skin.morphTargetInfluences[0])
        pt.addScaledVector(tmp.fromBufferAttribute(morph[0], id), skin.morphTargetInfluences[0])
      sum.set(0, 0, 0)
      for (let j = id * 4; j < id * 4 + 4; j++)
        if (weights[j]) sum.addScaledVector(tmp.copy(pt).applyMatrix4(palette[si[j]]), weights[j])
      const h = sum.y - floor(sum.x, sum.z)
      if (i === limit) limit += data.pads[++paw].length
      if (mode && paw < 4) {
        const f = feet[paw]
        if (mode === 1 && f.id === id) f.next.copy(sum)
        if (h < f.h) {
          f.h = h
          f.anchorPending = id
          f.pending.copy(sum)
        }
      }
      min = Math.min(min, h)
    }
    return min
  }
  function play(label, time, w) {
    const clip = tracks[label]
    if (!clip || time <= 0 || time >= 1 || !w) return
    const f = time * 20,
      k = Math.floor(f)
    for (let i = 0; i < clip.length; i++) {
      const a = clip[i][1]
      q.fromArray(a, k * 4)
        .normalize()
        .slerp(r.fromArray(a, k * 4 + 4).normalize(), f - k)
      clip[i][0].quaternion.multiply(r.identity().slerp(w < 0 ? q.invert() : q, Math.abs(w)))
    }
  }
  function restore() {
    skin.geometry = original
    for (let i = 0; i < joints.length; i++) joints[i].b.quaternion.copy(joints[i].raw)
  }
  function show(dt, floor, discontinuous) {
    const c = m.cb,
      M = c.moves?.[c.mv],
      dead = c.st === 'dead'
    const attack = M && (c.st === 'wind' || c.st === 'strike' || c.st === 'recover')
    const travel = Math.hypot(priorX - m.X, priorY - m.Y)
    const reset = fresh || discontinuous || dt > 0.1 || travel > 1.4
    priorX = m.X
    priorY = m.Y
    skin.geometry = view
    for (let i = 0; i < joints.length; i++) joints[i].raw.copy(joints[i].b.quaternion)
    const gap = clearance(floor)
    const speedM = reset ? 0 : travel / Math.max(0.001, dt)
    const yaw = m.head - lastYaw
    lastYaw = m.head
    if (reset) {
      drive = look = 0
      brake = 1
      alert = 0
    }
    const moving = !dead && !attack && !c.introT && c.st !== 'stag'
    const blend = 1 - Math.exp(-dt * 12)
    if (moving && drive > 0.7 && speedM < 1.4 && brake === 1) brake = 0
    brake = sat(brake + dt / 0.43)
    stride = (stride + dt * (0.62 + Math.min(1.8, speedM * 0.22))) % 1
    drive += ((moving ? sat(speedM / 4) : 0) - drive) * blend
    look +=
      ((moving && !reset ? sat(0.5 + Math.sin(yaw) / Math.max(0.001, dt * 5)) * 2 - 1 : 0) - look) * blend
    play('stride', stride, drive)
    play('pivot', 0.85, look)
    if (moving) play('brake', brake, 1)
    const waiting = !dead && !attack && !c.introT && c.st !== 'stag' && travel < dt * 0.3
    timer = (timer + dt) % 3.8
    alert += ((waiting ? 1 : 0) - alert) * (1 - Math.exp(-dt * 8))
    play('alert', timer / 3.8, alert)
    if (c.introT > 0) play('intro', 1 - c.introT / (cat ? 2.9 : 1.6), 1)
    else if (attack) {
      const t =
        c.st === 'wind'
          ? (c.t / (c.wind || M.wind)) * M.wind
          : c.st === 'strike'
            ? M.wind + c.t
            : M.wind + M.strike + c.t
      play(c.mv, t / (M.wind + M.strike + M.recover), 1)
    } else if (c.st === 'stag') play(c.stagD > 0.32 ? 'stagger' : 'hit', c.t / (c.stagD || 0.2), 1)
    else if (dead) play('fall', c.t / 1.65, 1)
    // 兩段短弧跟隨只作用於骨骼。出手加快跟隨，保留命中拍，移動途中限制突然折返。
    const fast = attack && c.st === 'strike'
    const a = 1 - Math.exp(-dt * (fast ? 115 : 77)),
      b = 1 - Math.exp(-dt * (fast ? 155 : 95))
    for (let i = 0; i < joints.length; i++) {
      const j = joints[i],
        rot = j.b.quaternion
      if (reset) {
        j.a.copy(rot)
        j.end.copy(rot)
        continue
      }
      const grounded = gap < 0.08 && !dead && !c.introT
      const speed = j.end.angleTo(rot) / Math.max(0.001, dt)
      const preserve = grounded ? sat(1 - (speed - 12) / 13) : 0
      const u = a + (1 - a) * preserve
      if (speedM > 7 && !attack && j.leg) {
        j.a.copy(rot)
        j.end.slerp(rot, 1 - Math.exp(-dt * 60))
        rot.copy(j.end)
        continue
      }
      j.a.slerp(rot, u)
      const d = j.end.angleTo(j.a)
      j.end.slerp(j.a, Math.min(b + (1 - b) * preserve, (dt * (j.leg ? 24 : 18)) / Math.max(1e-5, d)))
      rot.copy(j.end)
    }
    let h = clearance(floor, 1)
    const y =
      hips.matrixWorld.elements[13] * 0.4 +
      chest.matrixWorld.elements[13] * 0.43 +
      neck.matrixWorld.elements[13] * 0.17
    if (reset) {
      bodyY = y
      velocity = 0
    }
    if (stick(reset, dead, dt, floor)) h = clearance(floor, 2)
    const air = sat((gap - 0.005) / 0.12)
    const err = y - bodyY
    const k = 1 - Math.exp(-dt * 38)
    velocity += (err / Math.max(0.001, dt) - velocity) * k
    const smooth = Math.max(-0.05, Math.min(0.05, (velocity * dt - err) * 0.46)) * air
    const settle = (Math.max(0.002, gap) - h) * (1 - air)
    const correction = Math.min(0.35, Math.max(-0.35, settle + smooth))
    rush = reset ? 0 : Math.max(speedM > 7 && !attack ? 0.15 : 0, rush - dt)
    const cap = !attack && rush > 0 ? 4.6 : 12.6
    const dy = Math.max(0.002 - h, Math.max(-dt * cap - err, Math.min(dt * 12.6 - err, correction)))
    g.position.y += dy
    bodyY = y + dy
    for (let j = 0; j < 4; j++) {
      const f = feet[j]
      f.id = f.h + dy < 0.033 ? f.anchorPending : -1
      f.anchor.copy(f.pending)
      f.anchor.y += dy
    }
    fresh = false
  }
  return { show, restore }
}
