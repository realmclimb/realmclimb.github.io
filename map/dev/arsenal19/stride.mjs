// 右手先斬，左腳領步。第二刀換右腳承重，收尾兩刃分開時再沉髖。
// 時間、向前、下壓、左右移重、髖部轉角。每刀在腕部最快前先落腳。
const combo = [
  [0, 0, 0, 0, 0],
  [0.071, -0.032, 0.058, -0.063, -0.285],
  [0.122, 0.042, 0.069, -0.015, -0.153],
  [0.197, 0.136, 0.127, 0.071, 0.269],
  [0.264, 0.158, 0.105, 0.063, 0.361],
  [0.362, 0.143, 0.066, 0.052, 0.303],
  [0.417, 0.184, 0.084, 0.007, 0.096],
  [0.492, 0.234, 0.122, -0.071, -0.276],
  [0.561, 0.239, 0.097, -0.063, -0.38],
  [0.665, 0.227, 0.054, -0.059, -0.264],
  [0.754, 0.257, 0.067, -0.016, -0.143],
  [0.839, 0.335, 0.164, 0.051, 0.097],
  [0.9, 0.328, 0.12, 0.038, 0.137],
  [1, 0.304, 0, 0, 0],
]
export function stride(T, model, curve, S, measure) {
  const { bones: b, hero, root } = model,
    V = T.Vector3,
    Q = T.Quaternion
  const a = new V(),
    d = new V(),
    v = new V(),
    dir = new V(),
    q = new Q(),
    r = new Q(),
    knee = new V(),
    pole = new V()
  const hip = b.Hips,
    pelvis = new V(),
    base = new Q(),
    buf = []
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
      toe = b[name + 'ToeBase'],
      end = b[name + 'Foot']
    const start = new V(),
      goal = new V(),
      top = new V(),
      flat = new Q(),
      toes = new Q()
    let thigh, calf
    function lock(low) {
      world(end, start)
      end.getWorldQuaternion(flat)
      if (toe) toes.copy(toe.quaternion)
      thigh = world(upper, top).distanceTo(world(shin, v))
      calf = v.distanceTo(start)
      start.y += 0.0035 - low
    }
    function place(t, origin) {
      const front = side > 0
      goal.copy(start)
      goal.z += origin
      function step(from, to, length, h, x) {
        const w = Math.max(0, Math.min(1, (t - from) / (to - from)))
        goal.z += length * S(0, 1, w)
        goal.x += x * S(0, 1, w)
        goal.y += h * Math.sin(Math.PI * w) ** 2
      }
      if (front) {
        step(0.031, 0.155, 0.162, 0.095, 0.029)
        step(0.66, 0.795, 0.142, 0.09, -0.029)
      } else {
        step(0.307, 0.438, 0.235, 0.116, -0.038)
        step(0.86, 0.973, 0.069, 0.05, 0.038)
      }
      world(upper, top)
      const x = top.x - goal.x,
        z = top.z - goal.z
      return Math.max(0, top.y - goal.y - Math.sqrt(Math.max(0, (thigh + calf - 0.006) ** 2 - x * x - z * z)))
    }
    function solve() {
      dir.subVectors(goal, world(upper, top))
      const len = Math.max(1e-6, dir.length())
      dir.multiplyScalar(1 / len)
      pole
        .set(side * 0.39, 0, 1)
        .addScaledVector(dir, -pole.dot(dir))
        .normalize()
      const along = (thigh ** 2 - calf ** 2 + len ** 2) / (2 * len)
      knee
        .copy(top)
        .addScaledVector(dir, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, thigh ** 2 - along ** 2)))
      rotate(upper, shin, knee)
      rotate(shin, end, goal)
      end.quaternion.copy(shin.getWorldQuaternion(q).invert()).multiply(flat)
      if (toe) toe.quaternion.copy(toes)
      end.updateMatrixWorld(true)
    }
    function correct(height) {
      goal.y += 0.0035 + goal.y - start.y - height
      solve()
    }
    return { lock, place, solve, correct }
  }
  const heights = [0, 0]
  const left = foot('Left', 1),
    right = foot('Right', -1)
  function lock(soles) {
    hero.updateMatrixWorld(true)
    world(hip, pelvis)
    hip.getWorldQuaternion(base)
    left.lock(soles[0])
    right.lock(soles[1])
  }
  function apply(u) {
    const origin = -0.152
    curve(combo, u, buf)
    const [advance, sink, weight, turn] = buf
    hip.quaternion
      .copy(hip.parent.getWorldQuaternion(q).invert())
      .multiply(r.setFromAxisAngle(v.set(0, 1, 0), turn))
      .multiply(base)
    hero.updateMatrixWorld(true)
    root.position
      .copy(pelvis)
      .sub(world(hip, a))
      .add(v.set(weight, -sink, advance + origin))
    hero.updateMatrixWorld(true)
    root.position.y -= Math.max(left.place(u, origin), right.place(u, origin))
    hero.updateMatrixWorld(true)
    left.solve()
    right.solve()
    // 小腿與鞋口共同加權的頂點會隨膝角改變最低點。按兩腳的實際鞋底各補一次。
    heights.fill(Infinity)
    measure(0, heights)
    left.correct(heights[0])
    right.correct(heights[1])
  }
  return { lock, apply }
}
