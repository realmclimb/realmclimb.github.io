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
    end = 4.35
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
    const u = ease(1.15, 2.94, t)
    return {
      eye: map(V(0.91 + 1.59 * u + 1.1 * Math.sin(Math.PI * u), 1.01 + 0.6 * u, 2.28 - 4.73 * u)),
      at: map(V(0.53 + 0.12 * u, 0.2 + 0.08 * u, 0.12 + 1.03 * u)),
    }
  }
  function dispose() {
    p.rope.remove(wire)
    wire.geometry.dispose()
  }
  return { stage, world, G, pose, grips, camera, lift, end, dispose }
}
