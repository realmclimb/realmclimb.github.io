// 握繩在 gripTick 之後，下一格混合前完整還原。使用各手自己的靜止骨架。
// 左右手相差半週，上行定點抓握，下行在換手間保留制動手。
export function cableHeight(female, up) {
  return (female ? 1.04 : 0.99) - (up ? 0 : 0.036)
}
export const cableStride = 1.94
export const descentStride = 3
// 下降沿繩制動。兩手交接有 6% 週期的重疊，扣住和停止沿繩移動是兩件事。
export const brakeHalf = 0.28
export function brakeDistance(x) {
  const v = Math.abs(x)
  const a = Math.min(1, Math.max(0, (v - 0.05) / 0.012))
  const b = Math.min(1, Math.max(0, (v - 0.062) / 0.438))
  return (
    Math.sign(x) * (descentStride * Math.min(v, 0.05) + 0.036 * (a - 0.5 * a * a)) * (1 - b * b * (3 - 2 * b))
  )
}
const brakeClosed = Math.cos(brakeHalf * 2 * Math.PI)
const hold = 0.076  // 定點段長度。兩手交接的閉指時窗另由 brakeHalf 控制。

export function climbingHands(T, skin) {
  const { bones, boneInverses } = skin.skeleton
  const fingers = []
  const tmp = new T.Quaternion(),
    v = new T.Vector3()
  for (let i = 0; i < bones.length; i++) {
    const bone = bones[i]
    const match = bone.name.match(/(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([123])$/)
    if (!match) continue
    const hand = bones.findIndex((n) => n.name === 'mixamorig' + match[1] + 'Hand')
    const parent = bones.indexOf(bone.parent)
    if (hand < 0 || parent < 0) continue
    const thumb = match[2] === 'Thumb',
      sign = match[1] === 'Left' ? 1 : -1
    const bind = boneInverses[i].clone().invert()
    const base = boneInverses[parent].clone().multiply(bind)
    const rest = new T.Quaternion().setFromRotationMatrix(base).normalize()
    tmp.setFromRotationMatrix(boneInverses[hand].clone().multiply(bind)).normalize().invert()
    const axis = v.set(0, 0, 1).applyQuaternion(tmp).normalize().clone()
    const rad = (thumb ? [1.58, 0.55, 0.25] : [0.25, 0.33, 0.39])[Number(match[3]) - 1] * -sign
    fingers.push({ bone, sign, rest, axis, rad, thumb, save: tmp.clone() })
  }
  let active = false
  function restore() {
    if (!active) return
    for (let i = 0; i < fingers.length; i++) fingers[i].bone.quaternion.copy(fingers[i].save)
    active = false
  }
  function apply(weight, t) {
    if (weight <= 0) return
    active = true
    const swing = Math.sin(t * Math.PI * 2)
    for (let i = 0; i < fingers.length; i++) {
      const { bone, sign, rest, axis, rad, thumb, save } = fingers[i]
      save.copy(bone.quaternion)
      const open = 1 - T.MathUtils.smoothstep(sign * swing, -0.97, brakeClosed)
      tmp.setFromAxisAngle(axis, rad * (1 - (thumb ? 0.17 : 0.73) * open * open)).premultiply(rest)
      bone.quaternion.slerp(tmp, weight)
    }
  }
  return { restore, apply }
}

// Blender 負責整個換手弧線。最後依實際繩長、斜率和本格進度消除取樣殘差。
// 上臂與前臂維持原長度，沿烘焙肘向彎曲。手掌角度不隨肘部校正一起旋轉。
export function ropeLock(T, root, female) {
  const V = () => new T.Vector3()
  const up = V(),
    across = V(),
    forward = V(),
    goal = V(),
    along = V(),
    pole = V()
  const a = V(),
    b = V(),
    c = V(),
    mid = V(),
    diff = V(),
    dest = V()
  const q = new T.Quaternion(),
    r = q.clone(),
    keep = q.clone()
  const hands = ['Left', 'Right'].map((s) => root.getObjectByName('mixamorig' + s + 'Hand'))
  function aim(node, from, to) {
    node.parent.getWorldQuaternion(r).invert()
    q.setFromUnitVectors(from.applyQuaternion(r).normalize(), to.applyQuaternion(r).normalize())
    node.quaternion.premultiply(q).normalize()
  }
  const palm = q.clone(),
    frame = new T.Matrix4(),
    outer = V()
  function place(hand, amount, descending, curved = false) {
    const fore = hand.parent,
      arm = fore.parent
    hand.getWorldQuaternion(keep)
    if (descending) {
      // 由斜繩建立掌心座標，進出繩時也不讓待機混合改掉腕向。
      frame.makeBasis(outer.copy(across).negate(), forward, up)
      keep.slerp(palm.setFromRotationMatrix(frame), amount)
    }
    a.setFromMatrixPosition(arm.matrixWorld)
    b.setFromMatrixPosition(fore.matrixWorld)
    c.set(0, curved ? 0.098 : 0, 0).applyMatrix4(hand.matrixWorld)
    const l = a.distanceTo(b),
      h = b.distanceTo(c)
    dest.lerpVectors(c, goal, amount)
    along.subVectors(dest, a)
    const d = T.MathUtils.clamp(along.length(), Math.abs(l - h) + 0.002, l + h - 0.002)
    along.normalize()
    pole.subVectors(b, a)
    pole.addScaledVector(along, -pole.dot(along))
    if (pole.lengthSq() < 1e-10) return
    const p = (l * l - h * h + d * d) / (2 * d)
    mid
      .copy(a)
      .addScaledVector(along, p)
      .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, l * l - p * p)))
    aim(arm, diff.subVectors(b, a), dest.subVectors(mid, a))
    hand.updateWorldMatrix(true, false)
    c.set(0, curved ? 0.098 : 0, 0).applyMatrix4(hand.matrixWorld)
    aim(fore, diff.subVectors(c, mid), dest.copy(a).addScaledVector(along, d).sub(mid))
    fore.getWorldQuaternion(r)
    if (!curved) hand.quaternion.copy(r.invert().multiply(keep)).normalize()
  }
  // 同一個兩節解算器。曲線以掌心為末端，交接時新手先閉合，舊手再離開。
  const saved = hands.map(() => [q.clone(), q.clone()])
  let applied = false
  function anchor(hand, j, line, climb, offset, weight) {
    if (!hand) return
    const fore = hand.parent, arm = fore.parent
    saved[j][0].copy(arm.quaternion)
    saved[j][1].copy(fore.quaternion)
    a.setFromMatrixPosition(arm.matrixWorld)
    c.set(0, 0.098, 0).applyMatrix4(hand.matrixWorld)
    let best = Infinity
    for (const {v1, v2} of line.curves) {
      diff.subVectors(v2, v1)
      const u = T.MathUtils.clamp(dest.subVectors(c, v1).dot(diff) / diff.lengthSq(), 0, 1)
      diff.multiplyScalar(u).add(v1)
      const d = c.distanceToSquared(diff)
      if (d < best) { best = d; goal.copy(diff) }
    }
    const mount = 1 - T.MathUtils.smoothstep(Math.min(climb.t, climb.dur - climb.t), 0.09, 0.34)
    if (mount) {
      const edges = line.curves
      const edge = goal.y < (edges[0].v1.y + edges.at(-1).v2.y) / 2 ? edges[0] : edges.at(-1)
      diff.subVectors(edge.v2, edge.v1).normalize()
      const u = T.MathUtils.clamp(dest.subVectors(a, edge.v1).dot(diff), 0, edge.getLength())
      goal.lerp(diff.multiplyScalar(u).add(edge.v1), mount)
    }
    const free = T.MathUtils.smoothstep(Math.abs(offset), brakeHalf, 0.47)
    diff.subVectors(a, goal).normalize().multiplyScalar(0.064)
    goal.add(dest.set((j ? 1 : -1) * (0.053 + 0.062 * free), 0, 0).lerp(diff, mount))
    place(hand, weight, false, true)
    applied = true
  }
  function solve(group, climb, phase, weight) {
    if (climb?.cable) {
      for (let j = 0; j < 2; j++) {
        const u = phase - (0.25 + 0.5 * j)
        anchor(hands[j], j, climb.cable.line, climb, u - Math.round(u), weight)
      }
      return
    }
    if (!group || !climb || !(climb.dur > 0) || weight < 0.95) return
    const sign = climb.up ? 1 : -1
    up.set(
      sign * (climb.ex - climb.sx),
      Math.abs(climb.eh - climb.sh) + 1,
      sign * (climb.sy - climb.ey),
    ).normalize()
    if (!(up.y > 0.1)) return
    across.set(up.z, 0, -up.x).normalize()
    forward.crossVectors(across, up)
    const t = climb.t / climb.dur
    const base = climb.up ? t : 1 - t
    for (let j = 0; j < 2; j++) {
      const u = phase - (0.25 + 0.5 * j)
      const offset = u - Math.round(u)
      let blend =
        (1 - T.MathUtils.smoothstep(Math.abs(offset), brakeHalf, 0.45)) *
        T.MathUtils.smoothstep(weight, 0.95, 1)
      if (!climb.up && j === 0) blend *= T.MathUtils.smoothstep(climb.t, 0, 0.16)
      if (!blend) continue
      const pad = female ? (j ? -0.1055 : 0.1105) : j ? -0.1006 : 0.1076
      goal.setFromMatrixPosition(group.matrixWorld)
      goal.y += base
      goal.addScaledVector(
        up,
        (cableHeight(female, climb.up) - base) / up.y -
          (climb.up ? cableStride * T.MathUtils.clamp(offset, -hold, hold) : brakeDistance(offset)),
      )
      goal.addScaledVector(across, pad).addScaledVector(forward, -0.098)
      place(hands[j], blend, !climb.up)
    }
  }
  solve.restore = () => {
    if (!applied) return
    for (let j = 0; j < hands.length; j++) {
      const fore = hands[j]?.parent
      if (!fore) continue
      fore.parent.quaternion.copy(saved[j][0])
      fore.quaternion.copy(saved[j][1])
    }
    applied = false
  }
  return solve
}
