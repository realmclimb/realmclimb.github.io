import { ease } from './timing.mjs'
// 換段接續層。攻擊、受擊、死亡、走跑各由不同的解算器擺姿勢，換手那一格四蹄曾經瞬移 40～60 公分、吻端 30 公分。
// 這裡記住上一格真正的姿勢（骨頭局部轉角＋根骨相對身體的位置朝向），換手後用很短的時間混過去。
// 只在骨頭上疊加，下一格取樣前完整還原，不回授給鎖腳、混合器與判定。
export function handoff(T, root, skin, base) {
  const bones = skin.skeleton.bones,
    up = new T.Vector3(0, 1, 0)
  const rows = bones.map((b) => ({ b, q: new T.Quaternion(), from: new T.Quaternion(), last: new T.Quaternion() }))
  const p0 = new T.Vector3(),
    // 根骨相對身體：位置（面向 +Z、以站面為零）與朝向
    at = new T.Vector3(), rot = new T.Quaternion(), fromAt = new T.Vector3(), fromRot = new T.Quaternion(),
    lastAt = new T.Vector3(), lastRot = new T.Quaternion()
  const yaw = new T.Quaternion(), inv = new T.Quaternion(), parent = new T.Quaternion(), origin = new T.Vector3()
  let key, age = 1, time = 0, seen = false, applied = false
  function restore() {
    if (!applied) return
    for (let i = 0; i < rows.length; i++) rows[i].b.quaternion.copy(rows[i].q)
    base.position.copy(p0)
    applied = false
  }
  function reset() {
    restore()
    seen = false
    age = 1
    key = undefined
  }
  // x、z 是身體中心的渲染座標，y 是站面高度，heading 是 root.rotation.y。回傳這一格是否正在接續
  function step(next, dt, x, y, z, heading, seconds) {
    root.updateMatrixWorld(true)
    origin.set(x, y, z)
    yaw.setFromAxisAngle(up, heading)
    inv.copy(yaw).invert()
    base.getWorldPosition(at).sub(origin).applyQuaternion(inv)
    base.getWorldQuaternion(rot).premultiply(inv)
    if (next !== key) {
      if (seen) {
        for (let i = 0; i < rows.length; i++) rows[i].from.copy(rows[i].last)
        fromAt.copy(lastAt)
        fromRot.copy(lastRot)
        age = 0
        time = seconds
      }
      key = next
    }
    age += dt
    const on = seen && age < time
    if (on) {
      const w = 1 - ease(age / time)
      p0.copy(base.position)
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]
        r.q.copy(r.b.quaternion)
        if (r.b !== base) r.b.quaternion.slerp(r.from, w)
      }
      at.lerp(fromAt, w)
      rot.slerp(fromRot, w)
      base.parent.getWorldQuaternion(parent).invert()
      base.quaternion.copy(parent).multiply(yaw).multiply(rot)
      base.position.copy(at).applyQuaternion(yaw).add(origin)
      base.parent.worldToLocal(base.position)
      applied = true
      root.updateMatrixWorld(true)
    }
    for (let i = 0; i < rows.length; i++) rows[i].last.copy(rows[i].b.quaternion)
    lastAt.copy(at)
    lastRot.copy(rot)
    seen = true
    return on
  }
  return { restore, reset, step }
}
