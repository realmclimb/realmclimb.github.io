// 第七盞。局部 +z 順岸坡朝河，+x 沿柱身朝斷口；高度仍用世界公尺。
import { Puppet, ease, walkPath, supportPose } from './rescue_motion.mjs'
const sides = [
  ['Left', -1],
  ['Right', 1],
]
const mix = (a, b, k) => a + (b - a) * k
export function rescue09(T, pin, ground, bort, root) {
  const V = (...p) => new T.Vector3(...p)
  const yaw = Math.atan2(pin.down[0], -pin.down[1]),
    quat = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw)
  const origin = V(pin.x - 600, 0, 550 - pin.y).add(V(-1.85, 0, 0).applyQuaternion(quat))
  const matrix = new T.Matrix4().makeRotationFromQuaternion(quat).setPosition(origin),
    stage = { matrix, quat }
  const world = (p) => p.clone().applyMatrix4(matrix)
  const map = (p) => {
    const v = world(p)
    return [v.x + 600, 550 - v.z, v.y]
  }
  const G = (x, z) => ground(...map(V(x, 0, z)))
  const b = new Puppet(T, bort),
    h = new Puppet(T, root, root.scale.x)
  const path = walkPath(
    T,
    [
      [0.18, 1.42],
      [698.7, 653],
      [701, 657],
      [703.5, 662],
      [707.5, 667.5],
    ].map(([x, z], i) => {
      if (!i) return [x, z]
      const p = V(x - 600, 0, 550 - z)
        .sub(origin)
        .applyQuaternion(quat.clone().invert())
      return [p.x, p.z]
    }),
    1.68,
  )
  function trapped(t) {
    const pull = ease(1.15, 2.85, t),
      rise = ease(2.9, 4.12, t),
      sit = ease(0.96, 2, t)
    const z = 0.5483 + 0.87 * pull
    b.begin(0, G(0, z) + 0.306 + 0.26 * rise, z, Math.PI)
    const pitch = [-2.16, -1.74, -1.29, -1.05, -0.37, -0.12].map((a, i) =>
      mix(a + sit * 0.14, [0.08, 0.16, 0.19, 0.24, 0.28, 0.29][i], rise),
    )
    b.spine(pitch, -0.44 * (1 - rise), 0, -0.64 * (1 - rise))
    for (const [s, k] of sides) {
      const x = k * 0.15
      b.turn(s + 'UpLeg', k > 0 ? -2.99 : -1.953, 0, k * 0.06)
        .turn(s + 'Leg', k > 0 ? -2.019 : -1.869)
        .turn(s + 'Foot', k > 0 ? -0.47 : -0.666)
      if (rise) {
        const a = b.pos(s + 'Foot').clone(),
          fz = 1.24 + k * 0.05
        a.lerp(V(x, G(x, fz) + b.height(s + 'Foot'), fz), rise)
        b.ankle(s, a, mix(-0.666, -0.36, rise), Math.PI, V(k * 0.45, 1, -rise))
      }
      const w = b
        .pos(s + 'Arm')
        .clone()
        .add(V(0.19 * k, -0.04, -0.13))
      b.hand(s, w, V(k * 0.2, 0.35, -1).normalize(), V(-k, 0, 0), V(k, -0.25, 0.3))
    }
  }
  // 只讓這一鏡的浪頭漫上坡，材質、泡沫沿用正式河面，不碰潮位或可站高度。
  let wave,
    elapsed = 0,
    base = 0
  function surge(open, choosing, dt, waterMesh, level) {
    if (!open) {
      if (wave?.visible) {
        wave.position.y -= dt * 0.76
        wave.visible = wave.position.y > 0.42
      }
      elapsed = 0
      return
    }
    if (!wave) {
      const pos = [],
        ix = [],
        bank = [],
        flow = []
      for (let j = 0; j <= 20; j++)
        for (let i = 0; i <= 20; i++) {
          const x = (i - 10) * 0.5,
            z = j * 0.4 - 1,
            p = world(V(x, 0, z)),
            k = pos.length / 3
          pos.push(p.x, -1.4 * ease(2, 5, Math.hypot(x, z - 2.8)), p.z)
          bank.push(4, 4, Math.max(0, 4.8 - Math.hypot(x, z - 2.8)))
          flow.push(-0.8, 0.6)
          if (i * j) ix.push(k - 22, k - 1, k, k, k - 21, k - 22)
        }
      wave = waterMesh(pos, ix, bank, flow)
    }
    // 讀完三句才開始主浪，讀得慢也不會錯過漲水。高潮時從當地現有水線起漲。
    if (!wave.visible) base = Math.max(1.14, level)
    wave.visible = true
    if (choosing) elapsed += dt
    wave.position.y = base + (1.995 - base) * ease(0, 3.6, elapsed) + 0.032 * Math.sin(3.7 * elapsed)
  }
  function view(eye, at) {
    return { eye: map(V(...eye)), at: map(V(...at)) }
  }
  function fall(t) {
    const u = ease(0.55, 1.95, t),
      v = ease(2.05, 3.28, t)
    return view(
      [-1.36 - 0.54 * u, 2.72 + 0.39 * u - 0.69 * v, 2.21 + 0.71 * u - 0.94 * v],
      [0.22 + 1.1 * u - 1.32 * v, 2.88 + 1.17 * u - 1.8 * v, 0.42 + 0.27 * v],
    )
  }
  const choice = view([1.54, 3.32, 1.13], [0, 2.04, 1.36])
  function restore() {
    b.restore()
    h.restore()
  }
  function dispose() {
    restore()
    if (wave) {
      if (wave.parent) wave.parent.remove(wave)
      wave.geometry.dispose()
    }
  }
  const grips = []
  // 用腋窩相對肩關節的位置定掌心，再由掌心回推手腕。肘尖向兩旁、向後。
  function grip(s, target, f, n, pole) {
    f.normalize()
    const reach = target.clone().sub(h.pos(s + 'Arm'))
    f.lerp(reach.clone().normalize(), 0.88 * ease(0.33, 0.425, reach.length())).normalize()
    const wrist = target.clone().addScaledVector(f, -0.095 * h.scale)
    h.hand(s, wrist, f, n, pole, 0.42)
    h.curl[s] = 0.56
    grips.push({
      s,
      target,
      point: h
        .pos(s + 'Hand')
        .clone()
        .addScaledVector(f, 0.095 * h.scale),
    })
  }
  const walkStart = 4.28,
    speed = 1.32,
    end = walkStart + path.length / speed + 0.5
  // 縮短上坡步距，兩人同一拍。矮的一方走在坡上，靠內的手托住上臂。
  const steps = { at: (s, out) => path.at(s * 0.59, out) }
  function pose(t) {
    grips.length = 0
    if (t >= walkStart) {
      const a = t - walkStart,
        s = Math.min(path.length, a * speed)
      const c = supportPose(h, b, s / 0.59, steps, G, a, ease(end - 0.9, end, t)),
        sn = Math.sin(c.yaw),
        cs = Math.cos(c.yaw)
      const vec = (x, y, z) => V(cs * x + sn * z, y, cs * z - sn * x)
      // 坡面橫差大時把博特的步寬收窄，避免支撐膝縮到腳踝。用落腳時的方向收，著地點不隨髖旋轉。
      const F = b.F
      for (const [side, k] of sides) {
        const f = F[side]
        f.x += Math.cos(f.yaw) * k * 0.046
        f.z -= Math.sin(f.yaw) * k * 0.046
        f.g = G(f.x, f.z)
      }
      b.at.Hips.y = (F.Left.g + F.Right.g) * 0.5 + 0.552
      b.settle(F)
      for (const [side, k] of sides) {
        const f = F[side]
        b.foot(side, f.x, f.g, f.z, f.yaw - k * 0.09, f.pitch, f.up, vec(-k * 0.2, 0, 1))
      }
      const top = h
        .pos('LeftArm')
        .clone()
        .add(vec(0.018, 0.02, -0.03))
      const f = vec(-0.65, -0.28, 0.7).normalize()
      b.hand('Right', top.clone().addScaledVector(f, -0.09), f, vec(0, -1, 0), vec(0.2, 0.6, -1), 0.6)
      grip(
        'Right',
        b
          .pos('RightHand')
          .clone()
          .add(vec(-0.072, -0.015, 0.08)),
        vec(1, 0.4, -0.18),
        vec(0, 0.1, -1),
        vec(-1, -0.8, 0.3),
      )
      grip(
        'Left',
        b
          .pos('RightArm')
          .clone()
          .add(vec(0.021, -0.084, -0.114)),
        vec(0.76, 0.15, 0.52),
        vec(0, 0.16, 1),
        vec(-0.1, -0.5, -1),
      )
      b.hand(
        'Left',
        b
          .pos('LeftArm')
          .clone()
          .add(vec(0.055, -0.2, 0.12)),
        vec(-0.35, -0.5, 0.7),
        vec(-1, -0.1, 0),
        vec(1, -0.5, -0.4),
      )
      return
    }
    trapped(t)
    const kneel = ease(0.08, 0.87, t),
      pull = ease(1.15, 2.85, t),
      rise = ease(2.9, 4.12, t)
    const go = ease(0.46, 1.08, t),
      z = 1.365 + 0.87 * pull - 0.39 * rise
    const low = kneel * (1 - rise)
    h.begin(-0.067 * low, G(0, z) + h.height('Hips') * (0.95 - 0.35 * low) + 0.046 * pull - 0.09 * rise, z, Math.PI)
    h.spine(
      [0.08, 0.18, 0.25, 0.31, 0.12, 0.3].map((p, i) => p + low * [0.22, 0.25, 0.18, 0.11, -0.65, -0.53][i]),
      -0.03 * low,
      0.15 * low,
      -0.8 * low,
    )
    for (const [s, k] of sides) {
      const start = k < 0 ? 1.32 : 1.58
      let fz = start,
        lift = 0
      for (let i = 0; i < 3; i++) {
        const u = ease(1.1 + i * 0.54 + (k < 0 ? 0.26 : 0), 1.56 + i * 0.54 + (k < 0 ? 0.26 : 0), t)
        fz += 0.29 * u
        lift += 0.094 * Math.sin(Math.PI * u)
      }
      fz -= rise * (k > 0 ? 0.33 : 0.13)
      const x = k * (0.19 + 0.05 * low)
      h.foot(s, x, G(x, fz), fz, Math.PI, -0.36 + low * (k > 0 ? 1.24 : 0.05), lift, V(0.65 * k, -0.1, -1))
      // 右膝先落在坡面，再翻起腳跟。固定大腿長，沿大腿的圓弧找膝蓋下緣碰坡的位置。
      const kneecap = k > 0 ? kneel * (1 - ease(1.17, 1.58, t)) : 0
      if (kneecap) {
        const joint = h.pos(s + 'UpLeg').clone(),
          q = h.D[s + 'UpLeg'],
          leg = h.off[s + 'Leg'].clone().multiplyScalar(h.scale).applyQuaternion(q)
        let lo = -0.45,
          hi = 1.45
        const dir = V()
        for (let i = 0; i < 10; i++) {
          const a = (hi + lo) * 0.5
          dir
            .set(0.77 * Math.cos(a), -Math.sin(a), -0.638 * Math.cos(a))
            .normalize()
            .multiplyScalar(leg.length())
          if (joint.y + dir.y > G(joint.x + dir.x, joint.z + dir.z) + 0.075 * h.scale) lo = a
          else hi = a
        }
        const rot = new T.Quaternion().setFromUnitVectors(leg.normalize(), dir.normalize())
        q.premultiply(new T.Quaternion().slerp(rot, kneecap))
        const sh = h.D[s + 'Leg'],
          shin = h.off[s + 'Foot'].clone().applyQuaternion(sh).normalize()
        rot.setFromUnitVectors(shin, V(0.14, -0.17, 0.98).normalize())
        sh.premultiply(new T.Quaternion().slerp(rot, kneecap))
      }
      const target = b
        .pos(s + 'Arm')
        .clone()
        .add(V(k * 0.012, -0.075, 0.096))
      const rest = h
        .pos(s + 'Arm')
        .clone()
        .add(V(k * 0.11, -0.37, -0.09))
      grip(s, rest.lerp(target, go), V(0.12 * k, -0.23, -1), V(-k, 0.55, 0), V(k, -0.42, 0.65))
    }
  }
  function camera(t) {
    if (t < walkStart) {
      const u = ease(0, 1.25, t),
        p = ease(1.12, 2.9, t),
        q = ease(2.85, 4.1, t)
      return view(
        [1.54 - 3.91 * u, 3.32 - 1.11 * u - 0.54 * p + 0.5 * q, 1.13 + 1.68 * Math.sin(u * Math.PI) + 0.6 * u + 0.8 * p],
        [0, 2.04 + 0.1 * u - 0.6 * p + 0.4 * q, 1.36 - 0.41 * u + 0.84 * p],
      )
    }
    const s = Math.min(path.length, (t - walkStart) * speed),
      c = path.at(s, {}),
      x = c.x,
      z = c.z,
      y = G(x, z)
    const u = ease(0, path.length, s),
      dx = 2.35 * ease(0, 0.32, u) + 0.55,
      dz = 2.9 - 3.6 * ease(0.24, 0.86, u)
    return view([x + dx, Math.max(y + 1.08, G(x + dx, z + dz) + 0.94), z + dz], [x, y + 0.8, z])
  }
  // 高地收鏡：繞主角回到操作鏡頭。直接在前後機位間插值會穿過兩人的頭。
  function handoff(cam, eye, at, player, k) {
    const center = V(player.X - 600, player.y + 0.87, 550 - player.Y)
    const a = cam.position.clone().sub(center),
      b = eye.clone().sub(center)
    const aim = cam.getWorldDirection(V()).multiplyScalar(a.length()).add(cam.position).lerp(at, k)
    const angle = Math.atan2(a.x, a.z)
    const turn = Math.atan2(b.x * a.z - b.z * a.x, a.x * b.x + a.z * b.z)
    const theta = angle + k * turn,
      radius = mix(Math.hypot(a.x, a.z), Math.hypot(b.x, b.z), k)
    const p = cam.position.set(radius * Math.sin(theta), mix(a.y, b.y, k) + 2 * k * (1 - k), radius * Math.cos(theta)).add(center)
    p.y = Math.max(p.y, ground(p.x + 600, 550 - p.z) + 0.7)
    cam.lookAt(aim)
  }
  return { pose, handoff, camera, grips, end, b, h, stage, G, map, world, path, trapped, choice, fall, surge, restore, dispose }
}
