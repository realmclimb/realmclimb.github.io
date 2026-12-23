// 淺水步態。用實際三角面選落點，腿長決定骨盆可達高度。只動顯示骨架。
export function shorePose(T, skin, floor) {
  if (!floor || !skin.geometry?.attributes?.skinWeight) return
  const { bones, boneInverses } = skin.skeleton
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion()
  const bind = (b) => boneInverses[bones.indexOf(b)].clone().invert()
  const joint = (n) => bones.find((b) => b.name === 'mixamorig' + n)
  const hips = joint('Hips'),
    spine = joint('Spine')
  if (!hips || !spine || !joint('LeftFoot') || !joint('RightFoot')) return
  const legs = ['Left', 'Right'].map((side) => {
    const foot = joint(side + 'Foot'),
      shin = foot.parent,
      thigh = shin.parent
    const ankle = V().setFromMatrixPosition(bind(foot))
    const match = new RegExp(side + '(Foot|Toe)')
    const pads = [],
      { position, skinIndex, skinWeight } = skin.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      let k = i * 4
      for (let j = k + 1; j < i * 4 + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
      if (!bones[skinIndex.array[k]].name.match(match)) continue
      pads.push(V().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).sub(ankle))
    }
    // 載入時沿不同坡向找鞋底支撐點，搜尋落腳處不用反覆掃整雙鞋。
    const hull = new Set()
    for (const grade of [0, 0.4, 1, 2, 4]) {
      for (let k = 0; k < 20; k++) {
        const x = grade * Math.sin((k * Math.PI) / 10),
          z = grade * Math.cos((k * Math.PI) / 10)
        let max = -Infinity,
          key
        for (const p of pads) {
          const h = p.x * x + p.z * z - p.y
          if (h > max) {
            max = h
            key = p
          }
        }
        if (key) hull.add(key)
      }
    }
    return {
      foot,
      shin,
      thigh,
      pads: Array.from(hull),
      q: Q().setFromRotationMatrix(bind(foot)),
      target: V(),
      origin: V(),
      l: shin.position.length(),
      r: foot.position.length(),
    }
  })
  if (legs.some((leg) => !leg.pads.length)) return
  const pose = bones
    .filter((b) => /Hips|Spine|UpLeg|Leg|Foot|Toe/.test(b.name))
    .map((b) => {
      const m = bind(b)
      if (bones.includes(b.parent)) m.premultiply(boneInverses[bones.indexOf(b.parent)])
      return { b, rest: Q().setFromRotationMatrix(m).normalize(), before: Q() }
    })
  const up = V().set(0, 1, 0),
    dir = V(),
    slope = V(),
    normal = V(),
    p = V(),
    axis = V(),
    knee = V(),
    from = V()
  const face = Q(),
    inv = Q(),
    turn = Q()
  const { smoothstep, clamp } = T.MathUtils
  let active = false,
    prev,
    waist,
    px,
    pz,
    phase = 0
  const hipStart = V(),
    vertical = V(),
    parentInverse = new T.Matrix4()
  function restore() {
    if (active) hips.position.copy(hipStart)
    if (active) for (const x of pose) x.b.quaternion.copy(x.before)
    active = false
  }
  function reset() {
    prev = undefined
    phase = 0
  }
  function aim(b, child, goal) {
    b.parent.getWorldQuaternion(inv).invert()
    p.setFromMatrixPosition(b.matrixWorld)
    from.setFromMatrixPosition(child.matrixWorld).sub(p).normalize().applyQuaternion(inv)
    axis.subVectors(goal, p).normalize().applyQuaternion(inv)
    b.quaternion.premultiply(turn.setFromUnitVectors(from, axis)).normalize()
    b.updateWorldMatrix(false, true)
  }
  function place({ thigh, shin, foot, l, r, q, origin, target }, delta) {
    origin.y += delta
    axis.subVectors(target, origin)
    const d = Math.max(0.01, axis.length())
    axis.divideScalar(d)
    const h = (l * l - r * r + d * d) / (2 * d)
    knee
      .copy(dir)
      .addScaledVector(axis, -dir.dot(axis))
      .normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, l * l - h * h)))
      .addScaledVector(axis, h)
      .add(origin)
    aim(thigh, shin, knee)
    aim(shin, foot, target)
    foot.quaternion.copy(shin.getWorldQuaternion(inv).invert()).multiply(face).multiply(q).normalize()
  }
  function solve(dt, group, depth, enabled) {
    if (!enabled || depth <= -1.65 || depth >= 1.82 || !Number.isFinite(depth)) return reset()
    const { x, z } = group.position
    const distance = Math.hypot(x - px, z - pz)
    if (distance > 1) reset()
    if (prev !== undefined) phase += (distance * 2 * Math.PI) / 0.83
    px = x
    pz = z
    // 水深 1.108 m 以內雙腳保留支撐，遲滯區內朝兩個方向走用同一個姿勢。
    const land = smoothstep(depth, -1.65, -1.15),
      swim = smoothstep(depth, 1.11, 1.82),
      blend = land * (1 - swim)
    hipStart.copy(hips.position)
    active = true
    for (const a of pose) {
      a.before.copy(a.b.quaternion)
      a.b.quaternion.slerp(a.rest, /Spine/.test(a.b.name) ? smoothstep(depth, 0.5, 1) : 1)
    }
    group.updateMatrixWorld(true)
    const raw = hips.matrixWorld.elements[13],
      ground = floor(x, z)
    dir.set(0, 0, 1).applyQuaternion(group.quaternion)
    slope
      .set(floor(x + 0.18, z) - floor(x - 0.18, z), 0, floor(x, z + 0.18) - floor(x, z - 0.18))
      .multiplyScalar(1 / 0.36)
    const steep = slope.length()
    normal.copy(slope).multiplyScalar(-0.65).add(up).normalize()
    slope.normalize()
    face.setFromUnitVectors(up, normal).multiply(group.quaternion)
    // 陡岸上坡提早伸腿踩較高處，到坡頂屈膝。下坡先蹲低，再伸腿。
    const facing = dir.dot(slope)
    const bias =
      facing > 0
        ? clamp(0.905 - 0.61 * depth, -0.26, 0.57) *
          smoothstep(depth, -1.05, -0.28) *
          (1 - smoothstep(depth, 1.02, 1.26))
        : clamp(0.45 * depth - 0.055, -0.075, 0.26)
    let y = ground + 0.65 + bias * smoothstep(steep, 0.3, 1.05) * smoothstep(Math.abs(facing), 0.05, 0.65)
    if (prev !== undefined) y = clamp(y, prev - dt * 1.79, prev + dt * 1.79)
    let ceiling = Infinity,
      lower = ground + 0.35
    for (let j = 0; j < 2; j++) {
      const { origin, target, thigh, pads, l, r } = legs[j]
      origin.setFromMatrixPosition(thigh.matrixWorld)
      const step = prev === undefined || dt <= 0 ? 0 : smoothstep(distance / dt, 0, 0.32)
      const wave = phase + j * Math.PI
      const stride = ((step * 0.12) / (1 + steep * 2)) * Math.sin(wave)
      const raise = step * 0.032 * Math.max(0, Math.cos(wave))
      target.copy(origin).addScaledVector(dir, stride - 0.04)
      const reach = l + r - (facing < 0 ? 0.056 : 0.012),
        offset = origin.y - raw
      function bottom(u) {
        let base = -Infinity
        for (const pad of pads) {
          p.copy(pad).applyQuaternion(face)
          base = Math.max(base, floor(target.x + u * slope.x + p.x, target.z + u * slope.z + p.z) - p.y)
        }
        return base + raise
      }
      // 沿坡搜尋，兩腳各取最靠近原步幅、能屈膝的落點。最後一段內插，避免每次跳 2 cm。
      let base = bottom(0),
        shift = 0,
        best = -Infinity,
        last
      for (let n = 0; n <= 22; n++) {
        const u = n * 0.02 * (base > y + offset - 0.2 ? -1 : 1)
        const radius =
          reach * reach - (target.x - origin.x + u * slope.x) ** 2 - (target.z - origin.z + u * slope.z) ** 2
        if (radius <= 0) break
        const h = n ? bottom(u) : base
        const top = h + Math.sqrt(radius) - offset
        const score = Math.min(top - y, y + offset - h - 0.2)
        if (score >= 0 && n) {
          shift = u * (1 - (0.65 * score) / (score - last) / n)
          target.y = bottom(shift)
          break
        }
        last = score
        if (score > best) {
          best = score
          shift = u
          target.y = h
        }
        if (score >= 0) break
      }
      target.addScaledVector(slope, shift)
      const radius = reach * reach - (target.x - origin.x) ** 2 - (target.z - origin.z) ** 2
      ceiling = Math.min(ceiling, target.y + Math.sqrt(Math.max(0, radius)) - offset)
      lower = Math.max(lower, target.y + 0.19 - offset)
    }
    y = clamp(y, lower, ceiling)
    // 逆矩陣的第二欄是世界垂直一公尺在髖父節點內的向量。保留角色群組與特效原點。
    vertical.setFromMatrixColumn(parentInverse.copy(hips.parent.matrixWorld).invert(), 1)
    hips.position.addScaledVector(vertical, y - raw)
    group.updateMatrixWorld(true)
    for (const leg of legs) place(leg, y - raw)
    for (const a of pose) a.b.quaternion.slerp(a.before, 1 - blend)
    spine.updateWorldMatrix(true, false)
    const offset = spine.matrixWorld.elements[13] - y
    let goal = raw + (y - raw) * blend
    if (prev !== undefined) {
      const limit = dt * 1.79
      const limited = clamp(
        goal,
        Math.max(prev, waist - offset) - limit,
        Math.min(prev, waist - offset) + limit,
      )
      // 腿長不足時先顧鞋底，不能讓舊髖高拖走整副骨架。
      goal = blend < 1 ? limited : clamp(limited, goal - 0.003, goal + 0.012)
    }
    hips.position.addScaledVector(vertical, goal - y)
    prev = goal
    waist = goal + offset
  }
  return { solve, restore, reset }
}
