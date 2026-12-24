// 纜繩過木樁折向主角。局部原點是樁上的結，+z 朝燈柱，+x 沿收繩方向。
import { ease } from './rescue_motion.mjs'
import { contact, plant } from './rescue_contact.mjs'
export function haul09(T, h, ground, p) {
  const V = (...a) => new T.Vector3(...a)
  const [X, Y, Z] = p.pp.knot,
    origin = V(X - 600, Z, 550 - Y)
  const quat = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), p.pp.rot)
  const stage = { matrix: new T.Matrix4().makeRotationFromQuaternion(quat).setPosition(origin), quat }
  const world = (v) => v.clone().applyMatrix4(stage.matrix)
  const map = (v) => {
    const w = world(v)
    return [w.x + 600, 550 - w.z, w.y]
  }
  const G = (x, z) => ground(...map(V(x, 0, z))) - Z
  const points = Array.from({ length: 19 }, () => V())
  const wire = new T.Mesh(new T.TubeGeometry(new T.LineCurve3(V(), V(1, 0, 0)), 18, 0.044, 6), p.rope.material)
  wire.position.copy(origin)
  wire.quaternion.copy(quat)
  wire.castShadow = true
  p.rope.add(wire)
  const grips = []
  function rope() {
    const { position, normal } = wire.geometry.attributes,
      axis = V(),
      r = V(),
      u = V(),
      n = V(),
      up = V(0, 1, 0)
    points.forEach((pt, i) => {
      axis.subVectors(points[Math.min(i + 1, 18)], points[Math.max(0, i - 1)]).normalize()
      r.crossVectors(axis, up).normalize()
      u.crossVectors(axis, r)
      for (let j = 0; j <= 6; j++) {
        const a = (j * Math.PI) / 3,
          k = i * 7 + j
        n.copy(r).multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a))
        normal.setXYZ(k, n.x, n.y, n.z)
        n.multiplyScalar(0.044).add(pt)
        position.setXYZ(k, n.x, n.y, n.z)
      }
    })
    position.needsUpdate = normal.needsUpdate = true
    wire.geometry.computeBoundingSphere()
  }
  const lift = 1.82,
    cut = 2.23,
    end = cut + 2.7
  function pose(t) {
    const grab = ease(0.12, 0.78, t),
      strain = ease(0.86, lift, t),
      release = ease(3.66, 4.23, t)
    const pull = strain * (1 - release),
      bend = 0.67 * grab - 0.99 * pull - 0.55 * release
    const x = 0.78 - 0.055 * grab + 0.18 * pull,
      yaw = -Math.PI / 2
    h.begin(x, G(x, 0.12) + h.height('Hips') * (0.935 - 0.205 * grab + 0.08 * pull + 0.16 * release), 0.12, yaw)
    h.spine([bend * 0.45, bend * 0.74, bend, bend, 0.2 - 0.56 * pull, 0.36 - 0.86 * pull], 0, -0.12, 0.26 * pull)
    plant(h, [contact(h, 'Left', G, 0.6, 0.27, yaw, -0.35, -0.32), contact(h, 'Right', G, 1.02, -0.03, yaw, -0.35, -0.36)])
    const mid = V(0.3 + 0.46 * strain, 0.07 + 0.22 * strain, 0.13),
      d = mid.clone().normalize()
    for (let i = 0; i <= 18; i++) {
      const v = points[i],
        k = i / 10
      if (i <= 10) {
        v.copy(mid).multiplyScalar(k)
        v.y -= 0.39 * k * (1 - k) * (1 - strain)
      } else {
        const u = (i - 10) / 8
        v.copy(mid).addScaledVector(d, 0.38 * u)
        v.z += 0.4 * u * u
        v.y -= 0.5 * u * u
      }
    }
    rope()
    grips.length = 0
    for (const [s, k, i] of [
      ['Left', 1, 8],
      ['Right', -1, 10],
    ]) {
      const target = points[i],
        arm = h.pos(s + 'Arm').clone(),
        f = target.clone().sub(arm).normalize()
      const wrist = target
        .clone()
        .addScaledVector(f, -0.091 * h.scale)
        .lerp(arm.clone().add(V(-0.07, -0.32, k * 0.08)), 1 - grab * (1 - release))
      h.hand(s, wrist, f, V(0.1, -0.6, -k), V(0.54, -0.68, k), 0.45)
      h.curl[s] = 0.95 * grab * (1 - release)
      grips.push(
        h
          .pos(s + 'Hand')
          .clone()
          .addScaledVector(f, 0.091 * h.scale)
          .distanceTo(target),
      )
    }
  }
  function camera(t) {
    if (t >= cut) {
      const u = ease(0.58, 2.32, t - cut),
        v = ease(0, 2.32, t - cut),
        d = p.director
      return { eye: d.map(V(1.48 + 0.22 * v, 3.09 + 0.18 * u, 1.72 + 0.22 * v)), at: d.map(V(0, 2.19 + 0.29 * u, 0.6 + 0.08 * v)) }
    }
    const u = ease(0.95, 2.19, t)
    return {
      eye: map(V(0.91 + 1.59 * u + 1.1 * Math.sin(Math.PI * u), 1.01 + 0.6 * u, 2.28 - 4.73 * u)),
      at: map(V(0.53 + 0.12 * u, 0.2 + 0.08 * u, 0.12 + 1.03 * u)),
    }
  }
  function dispose() {
    p.rope.remove(wire)
    wire.geometry.dispose()
  }
  return { stage, world, G, pose, grips, camera, lift, cut, end, dispose, release: (t) => unpin(p.director, t - cut) }
}

// 主纜繃緊後切到倒柱下方。以壓定的骨架為第一格，手先撐住，柱子有淨空才收腿。
export function unpin(d, t) {
  const { b, G } = d,
    V = (...a) => new b.T.Vector3(...a)
  d.trapped(0)
  if (t <= 0) return
  const sides = [
    ['Left', -1],
    ['Right', 1],
  ]
  const pinned = sides.map(([s]) => b.pos(s + 'Foot').clone())
  const old = {}
  for (const [s] of sides)
    for (const k of ['UpLeg', 'Leg', 'Foot', 'Shoulder', 'Arm', 'ForeArm', 'Hand']) old[s + k] = b.delta(s + k).clone()
  const push = ease(0, 0.37, t),
    pull = ease(0.36, 1.06, t),
    kneel = ease(0.78, 1.32, t),
    up = ease(1.46, 2.21, t)
  const z = 0.5483 + 0.155 * pull - 0.151 * up
  b.begin(-0.054 * kneel * (1 - up), G(0, z) + 0.309 - 0.058 * push + 0.177 * pull - 0.022 * kneel + 0.126 * up, z, Math.PI)
  const pose = [-2.16, -1.74, -1.29, -1.05, -0.37, -0.12].map((a, i) => {
    const sit = [-0.7, -0.46, -0.38, -0.34, 0.05, 0.28][i]
    const lean = [0.25, 0.52, 0.67, 0.76, 0.7, 0.73][i]
    return a + (sit - a) * ease(0.6, 1.09, t) + (lean - sit) * kneel + ([0.08, 0.13, 0.19, 0.23, 0.25, 0.32][i] - lean) * up
  })
  b.spine(pose, -0.44 * (1 - ease(0.58, 1.04, t)) + 0.13 * kneel * (1 - up), 0, -0.64 * (1 - pull))
  const step = ease(1.48, 1.94, t)
  const feet = sides.map(([s, k]) => {
    const back = k > 0 ? 1 - step : 0
    const f = contact(
      b,
      s,
      G,
      k * 0.131,
      0.47 + (k > 0 ? 0.19 : 0) + 0.244 * back,
      Math.PI,
      -0.54 + 1.96 * back,
      -0.34,
      k > 0 ? 0.055 * Math.sin(step * Math.PI) + 0.009 * back : 0,
    )
    if (t < 1.1) {
      const u = ease(0.36, 1.1, t)
      f.at.lerp(pinned[k > 0 ? 1 : 0], 1 - u)
      f.at.y += (k > 0 ? 0.101 : 0.059) * Math.sin(u * Math.PI)
      if (k > 0) f.at.x += 0.13 * Math.sin(u * Math.PI)
      f.q.slerp(old[s + 'Foot'], 1 - u)
    }
    f.pole = V(k * (0.42 + 0.96 * Math.sin(pull * Math.PI)), 1.12 * (1 - pull) - 0.56 * back * pull, -1)
    return f
  })
  const hip = b.at.Hips.y
  plant(b, feet)
  b.at.Hips.y += (hip - b.at.Hips.y) * (1 - pull)
  for (const [s, k] of sides) {
    for (const part of ['UpLeg', 'Leg']) b.D[s + part].slerp(old[s + part], 1 - ease(0.36, 0.5, t))
    const x = k > 0 ? 0.276 : -0.304,
      zp = k > 0 ? 0.75 : 0.61
    const w = V(x, G(x, zp) + (k > 0 ? 0.173 : 0.136), zp)
    const f = V(k * 0.92, k > 0 ? 0.19 : 0.04, -0.33),
      n = V(0, -1, 0)
    const help = ease(k > 0 ? 0.78 : 0.64, 1.29, t)
    w.lerp(
      b
        .pos(s + 'Leg')
        .clone()
        .add(V(0.035 * k, 0.175, -0.055)),
      help,
    )
    f.lerp(V(k * 0.12, -0.56, -0.84), help)
    const relax = ease(1.51, 2.29, t) * (k > 0 ? 0.92 : 1)
    w.lerp(
      b
        .pos(s + 'Arm')
        .clone()
        .add(V(0.07 * k, -0.34, -0.08)),
      relax,
    )
    // 收回後腳時先抬掌，避免手指跟著膝蓋掃進上坡。
    if (k > 0) w.y += 0.043 * ease(1.58, 1.8, t) * (1 - ease(1.84, 2.04, t))
    f.lerp(V(0, -1, 0), relax)
    n.lerp(V(-k, 0, 0), help)
    b.hand(s, w, f.normalize(), n, V(k, -0.25, 0.42), 0.45)
    for (const part of ['Shoulder', 'Arm', 'ForeArm', 'Hand']) b.D[s + part].slerp(old[s + part], 1 - push)
  }
}
