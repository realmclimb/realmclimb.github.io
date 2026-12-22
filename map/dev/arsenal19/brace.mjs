// 震退波砸杖時髖部跟著下壓，維持兩腳原本的著地點和朝向。
export function brace(T, { hero, root, bones: b }, S) {
  const V = T.Vector3,
    Q = T.Quaternion
  const a = new V(),
    d = new V(),
    v = new V(),
    dir = new V(),
    q = new Q(),
    r = new Q(),
    knee = new V(),
    pole = new V()
  const world = (bone, out) => out.setFromMatrixPosition(bone.matrixWorld)
  function rotate(bone, child, pt) {
    world(bone, v)
    a.subVectors(world(child, d), v).normalize()
    d.subVectors(pt, v).normalize()
    bone.parent.getWorldQuaternion(r).invert()
    q.setFromUnitVectors(a.applyQuaternion(r), d.applyQuaternion(r))
    bone.quaternion.premultiply(q)
    bone.updateMatrixWorld(true)
  }
  function foot(name, side) {
    const upper = b[name + 'UpLeg'],
      shin = b[name + 'Leg'],
      end = b[name + 'Foot']
    const goal = new V(),
      top = new V(),
      flat = new Q(),
      axis = new V()
    let thigh, calf
    function lock() {
      world(end, goal)
      end.getWorldQuaternion(flat)
      thigh = world(upper, top).distanceTo(world(shin, v))
      calf = v.distanceTo(goal)
      dir.subVectors(goal, top).normalize()
      axis.subVectors(v, top).addScaledVector(dir, -dir.dot(axis))
      if (axis.lengthSq() < 0.0001) axis.set(side * 0.39, 0, 1)
      axis.normalize()
    }
    function solve() {
      dir.subVectors(goal, world(upper, top))
      const len = Math.max(1e-6, dir.length())
      dir.multiplyScalar(1 / len)
      pole.copy(axis).addScaledVector(dir, -pole.dot(dir)).normalize()
      const along = (thigh ** 2 - calf ** 2 + len ** 2) / (2 * len)
      knee
        .copy(top)
        .addScaledVector(dir, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, thigh ** 2 - along ** 2)))
      rotate(upper, shin, knee)
      rotate(shin, end, goal)
      end.quaternion.copy(shin.getWorldQuaternion(q).invert()).multiply(flat)
      end.updateMatrixWorld(true)
    }
    return { lock, solve }
  }
  const left = foot('Left', 1),
    right = foot('Right', -1)
  return (u) => {
    const w = S(0.36, 0.525, u) * (1 - S(0.65, 0.885, u))
    if (!w) return
    hero.updateMatrixWorld(true)
    left.lock()
    right.lock()
    root.position.y -= 0.233 * w
    hero.updateMatrixWorld(true)
    left.solve()
    right.solve()
  }
}
