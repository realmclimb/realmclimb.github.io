// 三連與重斬的支撐腳以起手架式為基準。前腳先落、骨盆才過去，
// 後腳補位時前腳留在原地。手腕與胸椎沿用 strike 的出手節拍。
const combo = [
  // 時間、骨盆前移、下壓、左右移重、髖部轉角
  [0, 0, 0, 0, 0],
  [0.085, -0.028, 0.051, -0.046, -0.29],
  [0.14, 0.018, 0.062, -0.024, -0.39],
  [0.222, 0.141, 0.107, 0.051, 0.09],
  [0.298, 0.153, 0.083, 0.058, 0.36],
  [0.361, 0.146, 0.068, 0.014, 0.47],
  [0.463, 0.133, 0.091, -0.045, -0.12],
  [0.545, 0.098, 0.106, -0.049, -0.46],
  [0.657, 0.118, 0.049, -0.03, -0.25],
  [0.711, 0.182, 0.085, 0.008, -0.15],
  [0.778, 0.282, 0.163, 0.066, 0.105],
  [0.826, 0.295, 0.172, 0.072, 0.125],
  [0.902, 0.26, 0.097, 0.035, 0.084],
  [1, 0.241, 0, 0, 0],
]
const cleave = [
  [0, 0, 0, 0, 0],
  [0.18, -0.044, 0.069, -0.059, -0.42],
  [0.317, -0.021, 0.034, -0.044, -0.54],
  [0.456, 0.112, 0.089, 0.025, -0.26],
  [0.566, 0.215, 0.165, 0.067, 0.261],
  [0.658, 0.215, 0.157, 0.064, 0.44],
  [0.736, 0.194, 0.128, 0.05, 0.42],
  [0.868, 0.188, 0.065, 0.024, 0.21],
  [1, 0.18, 0, 0, 0],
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
    function place(t, combo, origin) {
      const front = side > 0
      goal.copy(start)
      goal.z += origin
      function step(from, to, length, h, x) {
        const w = Math.max(0, Math.min(1, (t - from) / (to - from)))
        goal.z += length * S(0, 1, w)
        goal.x += x * S(0, 1, w)
        goal.y += h * Math.sin(Math.PI * w) ** 2
      }
      if (combo) {
        if (front) {
          step(0.061, 0.196, 0.171, 0.103, 0.042)
          step(0.59, 0.735, 0.07, 0.064, -0.042)
        } else {
          step(0.244, 0.374, 0.137, 0.069, -0.038)
          step(0.831, 0.971, 0.104, 0.065, 0.038)
        }
      } else if (front) step(0.262, 0.494, 0.18, 0.13, 0)
      else step(0.693, 0.917, 0.18, 0.077, 0)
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
  function apply(id, u, trial) {
    const triple = id === 'chain',
      origin = triple ? -0.16 : -0.112
    curve(triple ? combo : cleave, u, buf)
    const [advance, sink, weight, baseTurn] = buf
    const turn = triple && trial ? trial.hip(u) : baseTurn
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
    root.position.y -= Math.max(left.place(u, triple, origin), right.place(u, triple, origin))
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
