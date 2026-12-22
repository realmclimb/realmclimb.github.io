// 顯示層的最後一道限制。只跟同一招，姿勢還原與新招採樣交還動作混合器。
export function armRelease(T, root) {
  const list = ['RightArm', 'LeftArm']
    .map((k) => root.getObjectByName('mixamorig' + k))
    .filter(Boolean)
    .map((b) => ({ q: b.quaternion, prev: new T.Quaternion() }))
  let owner,
    parry,
    active = false
  return function follow(dt, c) {
    const third = c?.atk?.code === 2 && c.atk.done
    const guard = c && !c.atk && c.blkT > 0 && c.cwin > 0 && !c.cast
    if (!(third || guard) || c.hurt || c.dodge || c.stun > 0) {
      active = false
      return
    }
    const same = active && parry === guard && owner === c.atk
    const cap = (guard ? 5.4 : 7.5) * dt
    for (let i = 0; i < list.length; i++) {
      const j = list[i]
      if (same) {
        const d = j.prev.angleTo(j.q)
        if (d > cap) j.q.slerp(j.prev, 1 - cap / d).normalize()
      }
      j.prev.copy(j.q)
    }
    parry = guard
    owner = c.atk
    active = true
  }
}
