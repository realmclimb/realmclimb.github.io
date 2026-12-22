// 突進斬共用刺擊片段，但前 105 ms 便播到刺出的姿勢。
// 在骨盆以上按胸口的合成角分攤追幀量，腿、根位移和手掌掛點不變。
export function dashChest(T, root) {
  const hips = root.getObjectByName('mixamorigHips')
  const spine = ['Spine', 'Spine1', 'Spine2'].map(n => root.getObjectByName('mixamorig' + n))
  if (!hips || spine.some(b => !b)) return () => {}
  const previous = new T.Quaternion(), raw = previous.clone(), delta = raw.clone()
  const parent = raw.clone(), turn = raw.clone(), axis = raw.clone(), identity = raw.clone()
  const shares = [0.46, 0.32, 0.22]
  let valid = false
  return function sample(dt, dash) {
    if (!dash) { valid = false; return }
    raw.copy(hips.quaternion)
    for (const bone of spine) raw.multiply(bone.quaternion)
    if (!valid) {
      valid = true
      previous.copy(raw)
      return
    }
    const theta = previous.angleTo(raw)
    if (theta < 1e-5) return
    // 60 Hz 每格最多 21 度。回正也連續取樣，避免把剩餘角差推到最後一格。
    const w = Math.min(1 - Math.exp(-dt / .019), 22 * dt / theta)
    previous.slerp(raw, w).normalize()
    delta.copy(previous).multiply(raw.invert())
    parent.copy(hips.quaternion)
    for (let i = 0; i < spine.length; i++) {
      turn.copy(identity).slerp(delta, shares[i])
      axis.copy(parent).invert().multiply(turn).multiply(parent)
      const q = spine[i].quaternion
      q.premultiply(axis).normalize()
      parent.multiply(q)
    }
  }
}
