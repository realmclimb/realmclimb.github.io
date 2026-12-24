export { haul09 } from './haul09.mjs'
import { contact, plant } from './rescue_contact.mjs'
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
    }
    if (t > 0) {
      b.turn('Neck', mix(-0.37, 0.2, rise), -0.4, mix(-0.44, -0.67, ease(0, 1, t))).turn(
        'Head',
        mix(-0.12, 0.38, rise),
        -0.64,
        mix(-0.44, -0.54, ease(0, 1, t)),
      )
    }
    // 抽出柱底後先收痛腳，再把兩腳踏實才站起。
    const free = ease(2.05, 2.87, t),
      brace = ease(2.68, 3.48, t)
    if (free) {
      const feet = sides.map(([s, k]) => {
        const f = contact(b, s, G, k * 0.121, 1.35 + k * 0.057, Math.PI, -0.54, -0.34)
        const u = k > 0 ? free : brace
        f.at.lerp(b.pos(s + 'Foot').clone(), 1 - u)
        f.at.y += 0.08 * Math.sin(u * Math.PI)
        f.q.slerp(b.D[s + 'Foot'], 1 - u)
        f.pole = V(k * 0.58, 1 - rise, -0.28 - rise)
        return f
      })
      plant(b, feet)
    }
    for (const [s, k] of sides) {
      const shoulder = b.pos(s + 'Arm').clone()
      const w = shoulder.clone().add(V(0.19 * k, -0.04, -0.13))
      const f = V(k * 0.2, 0.35, -1),
        n = V(-k, 0, 0),
        pole = V(k, -0.25, 0.3)
      if (k > 0) {
        const push = ease(0.46, 1.05, t) * (1 - ease(1.94, 2.42, t))
        const x = 0.276,
          zp = 0.75 + 0.87 * pull
        w.lerp(V(x, G(x, zp) + 0.173 - 0.075 * ease(1.1, 1.9, t), zp), push)
        f.lerp(V(0.92, 0.19 - 0.21 * ease(1, 1.9, t), -0.33), push)
        n.lerp(V(0, -1, 0), push)
      }
      w.lerp(
        b
          .pos(s + 'Leg')
          .clone()
          .add(V(k * 0.04, 0.115, 0.046)),
        free * (1 - rise),
      )
      b.hand(s, w, f.normalize(), n, pole)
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
    if (!wave.visible || !base) base = Math.max(1.14, level)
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
    cut = walkStart + 4,
    end = cut + 0.45
  // 縮短上坡步距，兩人同一拍。矮的一方走在坡上，靠內的手托住上臂。
  const distance = (t) => (t >= cut ? path.length : (t - walkStart) * speed)
  const fade = (t) => ease(cut - 0.36, cut - 0.06, t) * (1 - ease(cut + 0.1, end, t))
  const steps = { at: (s, out) => path.at(s * 0.59, out) }
  function pose(t) {
    grips.length = 0
    if (t >= walkStart) {
      const a = t - walkStart,
        s = distance(t)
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
      for (const p of [h, b]) {
        const feet = sides.map(([s, k]) => {
          const f = p.F[s],
            yaw = f.yaw - k * 0.08
          const dx = (G(f.x + 0.12, f.z) - G(f.x - 0.12, f.z)) / 0.24,
            dz = (G(f.x, f.z + 0.12) - G(f.x, f.z - 0.12)) / 0.24
          const pitch = -Math.atan(dx * Math.sin(yaw) + dz * Math.cos(yaw))
          const roll = Math.atan(dx * Math.cos(yaw) - dz * Math.sin(yaw))
          return contact(p, s, G, f.x, f.z, yaw, pitch + f.pitch * 0.4, roll, f.up)
        })
        p.at.Hips.y = (feet[0].at.y + feet[1].at.y) * 0.5 + p.height('Hips') * 0.9 - p.height('LeftFoot')
        plant(p, feet)
      }
      h.turn('Neck', 0.1, -0.22, 0.61).turn('Head', 0.16, -0.22, 0.55)
      b.turn('Neck', 0.18, 0.18, -0.61).turn('Head', 0.29, 0.24, -0.54)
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
      z = 1.365 + 0.87 * pull - 0.49 * rise
    const low = kneel * (1 - rise)
    h.begin(
      0.076 + 0.034 * (1 - rise) - 0.119 * low + 0.035 * Math.sin(rise * Math.PI),
      G(0, z) +
        h.height('Hips') * (0.95 - (0.375 + 0.021 * ease(0.74, 0.79, h.height('Hips') / h.scale)) * low) +
        0.046 * pull -
        0.09 * rise,
      z,
      Math.PI,
    )
    h.spine(
      [0.08, 0.18, 0.25, 0.31, 0.12, 0.3].map((p, i) => p + low * [0.22, 0.25, 0.18, 0.11, -0.65, -0.53][i]),
      0.24,
      0.04 * low - 0.34 * rise,
      -0.8 * low,
    )
    h.turn('Neck', -0.27 - 0.26 * low, 0.18, 0.8).turn('Head', -0.04 - 0.1 * low, 0.33, 0.45)
    const feet = sides.map(([s, k]) => {
      const rear = k > 0
      let fz = rear ? 1.51 : 1.24,
        lift = 0
      for (let i = 0; i < 3; i++) {
        const u = ease(1.16 + i * 0.54 + (rear ? 0 : 0.26), 1.59 + i * 0.54 + (rear ? 0 : 0.26), t)
        fz += 0.29 * u
        lift += 0.089 * Math.sin(Math.PI * u)
      }
      const step = ease(rear ? 2.97 : 3.48, rear ? 3.44 : 3.97, t)
      fz -= step * (rear ? 0.48 : 0.32)
      const f = contact(
        h,
        s,
        G,
        rear ? 0.22 : -0.218,
        fz,
        Math.PI,
        rear ? -0.54 + 1.76 * kneel * (1 - ease(1.19, 1.66, t)) : -0.55,
        -0.33,
        lift + 0.079 * Math.sin(step * Math.PI),
      )
      f.pole = V(0.64 * k, rear ? -0.85 * low : 0, -1)
      return f
    })
    plant(h, feet)
    for (const [s, k] of sides) {
      const target = b
        .pos(s + 'Arm')
        .clone()
        .add(V(k * 0.012, -0.075, 0.123))
      const rest = h
        .pos(s + 'Arm')
        .clone()
        .add(V(k * 0.11, -0.37, -0.09))
      grip(s, rest.lerp(target, go), V(0.12 * k, -0.23, -1), V(-k, 0.55, 0), V(k, -0.42, 0.65))
    }
    const support = ease(3.38, 4.12, t)
    if (support) {
      const target = h
        .pos('LeftArm')
        .clone()
        .add(V(-0.02, 0.05, -0.045))
      const wrist = b.pos('LeftHand').clone().lerp(target, support)
      b.hand('Left', wrist, V(0, -0.32, 1).normalize(), V(0, -1, 0), V(-1, 0.45, 0.4))
    }
  }
  function camera(t) {
    if (t < walkStart) {
      const u = ease(0, 1.25, t),
        p = ease(1.12, 2.9, t),
        q = ease(2.85, 4.1, t)
      return view(
        [1.54 - 3.49 * u, 3.32 - 0.66 * u - 0.19 * p + 0.39 * q, 1.13 + 1.68 * Math.sin(u * Math.PI) + 0.37 * u + 0.65 * p],
        [0, 2.04 + 0.1 * u - 0.6 * p + 0.4 * q, 1.36 - 0.41 * u + 0.84 * p],
      )
    }
    const s = distance(t),
      c = path.at(s, {}),
      x = c.x,
      z = c.z,
      y = G(x, z)
    const u = ease(0, path.length, s),
      dx = 2.35 * ease(0, 0.32, u) + 0.55,
      dz = 2.9 - 3.6 * ease(0.24, 0.86, u)
    return view([x + dx, Math.max(2.43, y + 1.08, G(x + dx, z + dz) + 0.94), z + dz], [x, y + 0.8, z])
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
  return {
    fade,
    cut,
    pose,
    handoff,
    camera,
    grips,
    end,
    b,
    h,
    stage,
    G,
    map,
    world,
    path,
    trapped,
    choice,
    fall,
    surge,
    restore,
    dispose,
  }
}
