// 手臂收斂：手腕折、前臂擰、手肘翻都超過人能做到的範圍時，把它收回來，手上那一點留在原位。
// 沒有超過就完全不動，命中前後的姿勢不受影響。右手先鏡射成左手再算，兩邊共用同一組角度。
const DEG = Math.PI / 180
const HINGE = 34 * DEG, ELBOW = 72 * DEG, STEP = 32 * DEG

export function armEase(T, [arm, fore, hand], right, wristMost = 45, twistMost = 108) {
  const WRIST = wristMost * DEG
  const Q = () => new T.Quaternion(), V = () => new T.Vector3()
  const up = V().set(0, 1, 0), dir = V(), swing = Q(), roll = Q(), q = Q(), par = Q(), turn = Q()
  const S = V(), E = V(), H = V(), P = V(), A = V(), B = V(), n = V(), e = V(), near = V()
  const last = [arm, fore, hand].map(() => Q())
  let total = 0, known = false, busy = false
  const flip = (x) => (right ? x.set(x.x, -x.y, -x.z, x.w) : x)
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  function split(bone) {
    flip(q.copy(bone.quaternion))
    dir.copy(up).applyQuaternion(q)
    swing.setFromUnitVectors(up, dir)
    roll.copy(swing).invert().multiply(q)
    return { bend: Math.acos(T.MathUtils.clamp(dir.y, -1, 1)), way: Math.atan2(dir.x, dir.z), roll: wrap(2 * Math.atan2(roll.y, roll.w)) }
  }
  function join(bone, { bend, way, roll: r }) {
    dir.set(Math.sin(bend) * Math.sin(way), Math.cos(bend), Math.sin(bend) * Math.cos(way))
    bone.quaternion.copy(flip(swing.setFromUnitVectors(up, dir).multiply(roll.setFromAxisAngle(up, r))))
  }
  function point(bone, a, b) { // 整段骨頭轉過去，讓 a 方向變成 b 方向（世界座標）
    turn.setFromUnitVectors(a.normalize(), b.normalize())
    bone.getWorldQuaternion(q).premultiply(turn)
    bone.quaternion.copy(bone.parent.getWorldQuaternion(par).invert().multiply(q))
    bone.updateWorldMatrix(false, true)
  }
  // 手腕角度固定，肩與肘重解一次，讓握點回到 to
  function hold(grip, to) {
    S.setFromMatrixPosition(arm.matrixWorld); E.setFromMatrixPosition(fore.matrixWorld); H.copy(grip).applyMatrix4(hand.matrixWorld)
    const a = S.distanceTo(E), b = E.distanceTo(H)
    n.subVectors(to, S)
    const d = T.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.998)
    n.normalize()
    e.subVectors(E, S).addScaledVector(n, -e.dot(n))
    if (e.lengthSq() < 1e-10) return
    e.normalize()
    const c = T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)
    P.copy(S).addScaledVector(n, a * c).addScaledVector(e, a * Math.sqrt(1 - c * c))
    point(arm, A.subVectors(E, S), B.subVectors(P, S))
    E.setFromMatrixPosition(fore.matrixWorld); H.copy(grip).applyMatrix4(hand.matrixWorld)
    point(fore, A.subVectors(H, E), B.copy(S).addScaledVector(n, d).sub(E))
  }
  function elbow() { // 只換上臂與前臂之間的分工，手肘與手的位置都不變
    const f = split(fore), off = wrap(f.way - HINGE), d = off - T.MathUtils.clamp(off, -ELBOW, ELBOW)
    if (f.bend < 8 * DEG || !d) return false
    const s = right ? -1 : 1
    arm.quaternion.multiply(turn.setFromAxisAngle(up, s * d))
    fore.quaternion.premultiply(turn.setFromAxisAngle(up, -s * d))
    arm.updateWorldMatrix(false, true)
    return true
  }
  // push：只在伸手搭弦時給，回傳手要離開身體多少；沒給就只記錄、不介入
  // cap：這一段的扭轉上限，沒給就用預設
  // along：握柄的方向（世界座標），限速時掌心可以沿著它滑幾公分
  // free：手已經放開武器，不必守住握點，只把擰過頭的部分收回來
  function play(dt, grip, push, free = 0, cap = twistMost, along = null) {
    const f = split(fore), h = split(hand), sum = f.roll + h.roll
    total = known ? total + wrap(sum - total) : wrap(sum) // 接著上一格算，過了 180 度也不跳到另一側
    const most = (free || cap) * DEG, over = total - T.MathUtils.clamp(total, -most, most)
    const out = push?.(), hit = free ? over && known : push && (out.length() > 0.002 || over || h.bend > WRIST || (f.bend > 25 * DEG && Math.abs(wrap(f.way - HINGE)) > ELBOW))
    if (hit && known) {
      busy = true
      near.copy(grip).applyMatrix4(hand.matrixWorld)
      if (out) near.add(out)
      f.roll -= over * 0.5
      h.roll -= over * 0.5
      h.bend = Math.min(h.bend, WRIST)
      join(fore, f)
      join(hand, h)
      fore.updateWorldMatrix(false, true)
      if (!free) {
        hold(grip, near)
        if (elbow()) hold(grip, near)
        if (push().length() > 0.002) hold(grip, near.add(out))
      }
    }
    const used = busy
    if (busy) {
      const step = STEP * dt * 60
      let late = false
      // 法杖左手：整條手臂各自退回一截，掌心會飛離杖身一格。退回後再把掌心貼回去，仍在上限內才用
      const bones = [arm, fore, hand], most = () => Math.max(...bones.map((b, j) => b.quaternion.angleTo(last[j]))), whole = most()
      if (!right && push && !free && whole > step) {
        const goal = bones.map((b) => b.quaternion.clone()), to = V().copy(grip).applyMatrix4(hand.matrixWorld)
        let least = 9, best = null
        for (const slide of along ? [0, 0.02, -0.02, 0.04, -0.04, 0.07, -0.07] : [0]) {
          if (least <= step) break
          if (along) near.copy(to).addScaledVector(along, slide); else near.copy(to)
          for (let f = 1; f > -0.01; f -= 0.05) {
            bones.forEach((b, j) => b.quaternion.slerpQuaternions(last[j], goal[j], Math.max(0, f))); arm.updateWorldMatrix(false, true); hold(grip, near)
            const m = most(); if (m < least) { least = m; best = bones.map((b) => b.quaternion.clone()) }
            if (m <= step) break
          }
        }
        if (least <= step * 1.08) { bones.forEach((b, j) => b.quaternion.copy(best[j])); late = true }
        else bones.forEach((b, j) => b.quaternion.copy(goal[j]))
      }
      if (!late) bones.forEach((b, j) => {
        const d = b.quaternion.angleTo(last[j])
        if (d <= step) return
        late = true
        b.quaternion.slerp(last[j], 1 - step / d)
      })
      arm.updateWorldMatrix(false, true)
      if (!hit && !late) busy = false
    }
    ;[arm, fore, hand].forEach((b, j) => last[j].copy(b.quaternion))
    known = true
    return used
  }
  return { play, reset() { known = busy = false } }
}
