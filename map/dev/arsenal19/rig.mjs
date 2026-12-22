const clamp = (x) => Math.max(0, Math.min(1, x))
export const smooth = (a, b, x) => {
  let t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function createGripRig(T, model) {
  const { hero, bones: b } = model,
    V = T.Vector3,
    Q = T.Quaternion
  const y = new V(0, 1, 0),
    z = new V(0, 0, 1),
    v = new V(),
    w = new V(),
    q = new Q(),
    inv = new Q(),
    mat = new T.Matrix4()
  const center = new V(),
    normal = new V(),
    tangent = new V()
  const world = (bone, pt) => pt.setFromMatrixPosition(bone.matrixWorld)
  function arm(side, s) {
    const upper = b[side + 'Arm'],
      lower = b[side + 'ForeArm'],
      hand = b[side + 'Hand']
    const palm = new V(s * 0.033, 0.094, -0.009),
      target = new V(),
      aim = new Q(),
      wrist = new V(),
      shoulder = new V()
    const dir = new V(),
      pole = new V(),
      elbow = new V(),
      towards = new V(),
      a = new V(),
      b0 = new V()
    const joints = []
    hand.getWorldQuaternion(inv).invert()
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
      for (let j = 1; j <= 3; j++) {
        const bone = b[side + 'Hand' + finger + j]
        if (!bone) continue
        const thumb = finger === 'Thumb'
        const ax = (thumb ? y : z)
          .clone()
          .applyQuaternion(bone.getWorldQuaternion(q).premultiply(inv).invert())
        joints.push({
          bone,
          ax,
          base: bone.quaternion.clone(),
          angle: -s * (thumb ? [0.35, 0.45, 0.35] : [1.22, 1.38, 0.96])[j - 1],
        })
      }
    }
    let L, H
    function prepare() {
      world(upper, shoulder)
      L = shoulder.distanceTo(world(lower, v))
      H = v.distanceTo(world(hand, w))
    }
    function reach(point, rot) {
      target.copy(point)
      aim.copy(rot)
      wrist.copy(palm).applyQuaternion(rot).negate().add(point)
      return wrist.distanceTo(shoulder) - (L + H - 0.002)
    }
    function shorten(point) {
      const extra = wrist.distanceTo(shoulder) - (L + H - 0.002)
      if (extra > 0) point.addScaledVector(v.subVectors(shoulder, wrist).normalize(), extra)
    }
    function align(bone, child, end, weight) {
      world(bone, v)
      a.subVectors(world(child, w), v).normalize()
      b0.subVectors(end, v).normalize()
      bone.parent.getWorldQuaternion(inv).invert()
      q.setFromUnitVectors(a.applyQuaternion(inv), b0.applyQuaternion(inv)).multiply(bone.quaternion)
      bone.quaternion.slerp(q, weight)
      bone.updateMatrixWorld(true)
    }
    function solve(weight, close, flare, elbowY = -1) {
      // 解析兩節骨。先校上臂，再用已轉過的父節點轉回前臂與掌骨空間。
      if (weight > 0) {
        dir.subVectors(wrist, shoulder)
        const r = Math.max(1e-5, dir.length())
        dir.multiplyScalar(1 / r)
        pole
          .set(s * (0.68 + flare), elbowY, -0.55)
          .addScaledVector(dir, -pole.dot(dir))
          .normalize()
        const f = (L * L - H * H + r * r) / (2 * r)
        elbow
          .copy(shoulder)
          .addScaledVector(dir, f)
          .addScaledVector(pole, Math.sqrt(Math.max(0, L * L - f * f)))
        align(upper, lower, elbow, weight)
        align(lower, hand, wrist, weight)
        lower.getWorldQuaternion(q).invert().multiply(aim)
        hand.quaternion.slerp(q, s === -1 ? smooth(0.39, 1, weight) : weight)
      }
      for (const j of joints)
        j.bone.quaternion.copy(j.base).multiply(q.setFromAxisAngle(j.ax, close * j.angle))
      hand.updateMatrixWorld(true)
    }
    function error() {
      return towards
        .copy(palm)
        .applyMatrix4(hand.matrixWorld)
        .distanceTo(v.copy(target).applyMatrix4(hero.matrixWorld))
    }
    return { prepare, shoulder, reach, shorten, solve, error, target, wrist, palm }
  }
  const R = arm('Right', -1),
    L = arm('Left', 1)

  // 模型不破壞原有 glTF 量化縮放。握點為群組原點，長軸轉成 +Z。
  function mount(mesh, length, x, h, d, angle, mirror = false) {
    const handle = new T.Group(),
      offset = new T.Group()
    offset.scale.setScalar(length / 1.9)
    if (mirror) offset.scale.x *= -1
    offset.rotation.x = angle
    mesh.position.sub(new V(x, h, d))
    mesh.castShadow = true
    offset.add(mesh)
    handle.add(offset)
    hero.add(handle)
    return handle
  }
  const { bow, bag, arrow, staff, twin } = model
  // 鏡射只在左刀的模型容器。Three r128 依世界矩陣行列式切換正面，法線經 normalMatrix。
  const left = twin.clone()
  const gear = {
    bow: mount(bow, 1.15, -0.148, 0, 0, 0),
    bag: mount(bag, 0.6, 0, 0, 0, 0),
    arrow: mount(arrow, 0.75, 0.949, 0, 0, 0),
    staff: mount(staff, 1.2, -0.002, -0.054, -0.018, Math.PI / 2),
    right: mount(twin, 0.58, -0.036, -0.716, 0, Math.PI / 2),
    left: mount(left, 0.58, -0.036, -0.716, 0, Math.PI / 2, true),
  }
  gear.arrow.children[0].rotation.y = Math.PI / 2
  gear.bow.children[0].rotation.y = Math.PI / 2
  function prepare() {
    hero.updateMatrixWorld(true)
    R.prepare()
    L.prepare()
    center.lerpVectors(R.shoulder, L.shoulder, 0.5)
  }
  // 掌心軸和武器共用座標。固定握點，先把目標投影到手能到達的位置。
  function place(A, point, rot, close = 1, flare = 0.08, elbowY = -1) {
    A.reach(point, rot)
    A.shorten(point)
    A.reach(point, rot)
    A.solve(1, close, flare, elbowY)
  }
  function basis(out, axis, forward, angle = 0) {
    normal.crossVectors(forward, axis).normalize()
    tangent.crossVectors(axis, normal)
    out.setFromRotationMatrix(mat.makeBasis(normal, tangent, axis))
    if (angle) out.multiply(q.setFromAxisAngle(z, angle))
    return out
  }
  return { R, L, gear, center, prepare, place, basis }
}
