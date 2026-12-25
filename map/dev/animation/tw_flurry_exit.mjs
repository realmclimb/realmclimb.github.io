// 取消當下取一次樣。之後每格在翻滾及武器姿勢更新後、掛刀前套用。
// 只混合局部骨架，不延後翻滾位移、無敵或中斷判定。
export function flurryExit(bones, parts) {
  const pose = parts.map(name => [bones[name], bones[name].quaternion.clone()])
  const start = bones.Hips.position.clone()
  return function apply(elapsed) {
    const t = Math.min(1, elapsed * 10)
    const remaining = (1 - t) * (1 + .48 * t * (1 - t))
    if (!remaining) return false
    for (const [bone, q] of pose) bone.quaternion.slerp(q, remaining)
    bones.Hips.position.lerp(start, remaining)
    return true
  }
}
