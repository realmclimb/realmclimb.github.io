// 握繩在 gripTick 之後，下一格混合前完整還原。使用各手自己的靜止骨架。
// 左右手相差半週，握指完全閉合的區間必須與鎖點一致。
export const cableStride = 1.94
const hold = 0.076
const closed = Math.cos(hold * 2 * Math.PI)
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
      const open = 1 - T.MathUtils.smoothstep(sign * swing, 0.15, closed)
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
  function place(hand, amount) {
    const fore = hand.parent,
      arm = fore.parent
    hand.getWorldQuaternion(keep)
    a.setFromMatrixPosition(arm.matrixWorld)
    b.setFromMatrixPosition(fore.matrixWorld)
    c.setFromMatrixPosition(hand.matrixWorld)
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
    c.setFromMatrixPosition(hand.matrixWorld)
    aim(fore, diff.subVectors(c, mid), dest.copy(a).addScaledVector(along, d).sub(mid))
    fore.getWorldQuaternion(r)
    hand.quaternion.copy(r.invert().multiply(keep)).normalize()
  }
  return (group, climb, phase, weight) => {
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
      const blend =
        (1 - T.MathUtils.smoothstep(Math.abs(offset), hold, 0.155)) * T.MathUtils.smoothstep(weight, 0.95, 1)
      if (!blend) continue
      const pad = female ? (j ? -0.1055 : 0.1105) : j ? -0.1006 : 0.1076
      goal.setFromMatrixPosition(group.matrixWorld)
      goal.y += base
      goal.addScaledVector(
        up,
        ((female ? 1.04 : 0.99) - base) / up.y - cableStride * T.MathUtils.clamp(offset, -hold, hold),
      )
      goal.addScaledVector(across, pad).addScaledVector(forward, -0.098)
      place(hands[j], blend)
    }
  }
}
