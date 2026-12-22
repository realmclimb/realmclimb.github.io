export const SHIELD = 0.4
// 演練場內以公尺為單位。右掌為劍柄原點，局部 +Z 向劍尖，+Y 朝掌指。
const clamp = (x) => Math.max(0, Math.min(1, x))
export const smooth = (a, b, x) => {
  let t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function createGripRig(T, model) {
  const { hero, bones: b, gs, sh, sw } = model,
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
    axis = new V(),
    normal = new V(),
    tangent = new V(),
    grip = new V(),
    frame = new Q()
  const world = (bone, pt) => pt.setFromMatrixPosition(bone.matrixWorld)
  // GLTF 的量化縮放保留在子節點，轉軸只做一次。GS1 劍尖在 -Y，SW1 相反。
  function mount(mesh, scale, x, h, d, angle) {
    const obj = new T.Group(),
      offset = new T.Group()
    offset.rotation.x = angle
    offset.scale.setScalar(scale)
    mesh.position.sub(new V(x, h, d))
    mesh.castShadow = true
    offset.add(mesh)
    obj.add(offset)
    hero.add(obj)
    return obj
  }
  // 護手到柄尾約 0.27 m。雙掌隔 0.131 m，留下指節與柄頭的餘隙。
  const great = mount(gs, 1.7 / 1.9, 0, 0.618, 0, -Math.PI / 2),
    blade = mount(sw, 0.497, 0, -0.58, 0, Math.PI / 2)
  const shield = mount(sh, SHIELD / 1.9, -0.2, 0, -0.248, 0)
  let gap = 0.131,
    fitted = false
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
    // 首次求解預留屈肘空間，讓手腕接近臂長上限時逐漸減速。
    function shorten(point, ease = 0) {
      let extra = wrist.distanceTo(shoulder) - (L + H - 0.002) + ease * 0.009
      const width = ease * 0.022
      if (width > 0 && Math.abs(extra) < width) extra = (extra + width) ** 2 / (4 * width)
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
    function solve(weight, close, flare) {
      // 解析兩節骨。先校上臂，再用已轉過的父節點轉回前臂與掌骨空間。
      if (weight > 0) {
        dir.subVectors(wrist, shoulder)
        const r = Math.max(1e-5, dir.length())
        dir.multiplyScalar(1 / r)
        pole
          .set(s * (0.68 + flare), -1, -0.55)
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
      return towards.copy(palm).applyMatrix4(hand.matrixWorld).distanceTo(target)
    }
    return { prepare, shoulder, reach, shorten, solve, error, target, wrist, palm }
  }
  const R = arm('Right', -1),
    L = arm('Left', 1)
  const off = new V(),
    leftQ = new Q(),
    rightQ = new Q(),
    shieldQ = new Q(),
    leftGrip = new V(),
    shieldAngles = new T.Euler(0, 0, 0, 'YXZ')
  const castQ = new Q(),
    palm = new V()
  const metrics = { right: 0, left: 0 }
  function update(p) {
    hero.updateMatrixWorld(true)
    R.prepare()
    L.prepare()
    const dual = p.dual
    great.visible = dual
    blade.visible = shield.visible = !dual
    const sword = dual ? great : blade
    center.lerpVectors(R.shoulder, L.shoulder, 0.5)
    grip.copy(p.point).add(center)
    axis.copy(p.dir).normalize()
    // 前臂繞握把方向讓位。向下斬時保持掌根在上，避免刀尖越過水平就翻腕。
    tangent.set(0, -1, 0).lerp(z, p.front)
    normal.crossVectors(tangent, axis).normalize()
    tangent.crossVectors(axis, normal)
    frame.setFromRotationMatrix(mat.makeBasis(normal, tangent, axis))
    leftQ.copy(frame).multiply(q.setFromAxisAngle(z, p.leftRoll ?? -0.78))
    rightQ.copy(frame).multiply(q.setFromAxisAngle(z, 0.52 + p.twist))
    off.copy(axis).multiplyScalar(-gap)
    const reachBoth = dual && p.left > 0.01 && !p.carry
    for (let i = 0; i < 7; i++) {
      let excess = 0
      if (reachBoth) {
        excess = L.reach(leftGrip.copy(grip).add(off), leftQ)
        if (excess > 0) grip.addScaledVector(v.subVectors(L.shoulder, L.wrist).normalize(), excess * p.left)
      }
      excess = Math.max(excess, R.reach(grip, rightQ))
      if (p.right > 0) R.shorten(grip, i === 0 ? p.reachEase : 0)
      if (excess < 0.00001) break
    }
    R.reach(grip, rightQ)
    R.solve(p.right, p.close, p.flare)
    sword.position.copy(grip)
    sword.quaternion.copy(frame)
    sword.rotateZ(p.edge)
    if (fitted) sword.translateZ(dual ? -0.009 : 0.047)
    if (dual) {
      leftGrip.copy(grip).add(off)
      if (p.carry) {
        // 左掌沿柄尾側面合攏，握牢後才交回雙手劍的發力姿勢。
        const free = p.carry
        leftGrip.addScaledVector(v.set(-1, 0, 0).applyQuaternion(leftQ), 0.095 * (1 - p.curl))
        leftGrip.lerp(p.swing, free)
        leftQ.slerp(p.relax, free)
        L.reach(leftGrip, leftQ)
        L.shorten(leftGrip)
      }
      if (p.cast > 0) {
        // 左掌由柄尾張開，火球離手後沿相反路徑扣回。位置與朝向同時放開。
        palm.set(0.421 - 0.078 * p.throw, -0.09 + 0.083 * p.throw, 0.224 + 0.25 * p.throw).add(center)
        leftGrip.lerp(palm, p.cast)
        castQ.setFromAxisAngle(v.set(1, 0, 0), 1.02 - 0.92 * p.throw)
        leftQ.slerp(castQ, p.cast)
        L.reach(leftGrip, leftQ)
        L.shorten(leftGrip)
      }
      L.reach(leftGrip, leftQ)
      L.solve(p.cast ? 1 : p.left, p.left, 0.08 + (p.outward || 0))
    } else {
      // 盾背 Z 負向為握把，轉盾面時手腕與盾牌共享同一個握點。
      shieldQ.setFromEuler(shieldAngles.set(p.lift, p.turn, p.bank))
      leftGrip.copy(p.shield).add(center)
      leftQ
        .copy(shieldQ)
        .multiply(q.setFromAxisAngle(v.set(1, 0, 0), -Math.PI / 2))
        .multiply(q.setFromAxisAngle(z, Math.PI))
      L.reach(leftGrip, leftQ)
      L.shorten(leftGrip)
      L.reach(leftGrip, leftQ)
      L.solve(1, 1, 0.03)
      shield.position.copy(leftGrip)
      shield.quaternion.copy(shieldQ)
    }
    metrics.right = p.right > 0.999 ? R.error() : 0
    metrics.left = !dual || p.left > 0.999 ? L.error() : 0
    return metrics
  }
  return {
    update,
    fitHands() {
      fitted = true
      gap = 0.148
    },
    R,
    L,
    blade,
    great,
    shield,
    grip,
    axis,
    frame,
    center,
    metrics,
  }
}
