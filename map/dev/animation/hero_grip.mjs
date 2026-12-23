// 握繩在 gripTick 之後，下一格混合前完整還原。使用各手自己的靜止骨架。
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
      const open = Math.max(0, -sign * swing)
      tmp.setFromAxisAngle(axis, rad * (1 - (thumb ? 0.17 : 0.73) * open * open)).premultiply(rest)
      bone.quaternion.slerp(tmp, weight)
    }
  }
  return { restore, apply }
}
