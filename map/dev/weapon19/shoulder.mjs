// 時刻、肩轉、前傾、右握點、劍尖水平角和仰角、刀面滾轉、前臂
const beats = [
  [0, -0.18, 0, -0.06, -0.11, 0.364, -0.56, 0.76, 0.44, 0],
  [0.074, -0.52, -0.04, -0.149, -0.072, 0.292, -1.17, 0.84, 0.02, 0.12],
  [0.133, -0.89, -0.13, -0.224, 0.041, 0.222, -1.89, 0.84, -0.23, 0.27],
  [0.165, -0.72, -0.09, -0.193, 0.062, 0.31, -1.91, 0.73, -0.17, 0.35],
  [0.19, -0.15, 0.03, -0.078, -0.017, 0.405, -1.06, 0.49, 0.29, 0.18],
  [0.218, 0.426, 0.145, 0.045, -0.123, 0.472, 0, 0.105, 0.7, 0],
  [0.26, 0.85, 0.22, 0.222, -0.194, 0.356, 1.05, -0.25, 0.8, -0.2],
  [0.31, 1.02, 0.13, 0.274, -0.187, 0.228, 1.73, -0.32, 0.59, -0.2],
  [0.361, 0.88, 0.022, 0.218, -0.105, 0.244, 1.82, 0.083, 0.13, -0.2],
  [0.4, 0.58, -0.04, 0.17, -0.068, 0.315, 1.69, 0.175, 0.03, -0.18],
  [0.423, 0.132, 0.013, 0.088, -0.07, 0.403, 0.998, 0.13, -0.03, -0.1],
  [0.45, -0.48, 0.08, -0.05, -0.077, 0.463, 0, 0.08, -0.08, 0],
  [0.505, -0.93, 0.17, -0.279, -0.178, 0.285, -1.33, 0.05, -0.15, 0.2],
  [0.554, -0.97, 0.095, -0.278, -0.128, 0.228, -1.84, 0.14, -0.18, 0.35],
  [0.609, -0.71, -0.04, -0.194, 0.001, 0.257, -1.75, 0.715, 0.033, 0.28],
  [0.662, -0.36, -0.165, -0.097, 0.138, 0.32, -1.014, 1.364, 0.885, 0.06],
  [0.695, -0.216, -0.221, -0.046, 0.186, 0.37, -0.529, 1.579, 1.41, 0.0],
  [0.72, 0.037, -0.13, -0.031, 0.152, 0.424, -0.32, 1.255, 1.48, 0],
  [0.752, 0.29, 0.185, -0.016, -0.074, 0.486, 0, 0.02, 1.54, 0],
  [0.79, 0.42, 0.33, -0.01, -0.219, 0.461, 0.14, -0.384, 1.56, -0.08],
  [0.837, 0.389, 0.29, 0.001, -0.22, 0.451, 0.235, -0.39, 1.6, -0.1],
  [0.893, 0.22, 0.13, -0.016, -0.184, 0.417, 0.155, -0.285, 1.55, -0.06],
  [0.957, -0.075, 0, -0.065, -0.129, 0.36, -0.301, 0.452, 0.79, 0],
  [1, -0.18, 0, -0.06, -0.11, 0.364, -0.56, 0.76, 0.44, 0],
]
const hips = [
  [0, -0.35],
  [0.098, -0.71],
  [0.122, -0.65],
  [0.188, 0.019],
  [0.242, 0.51],
  [0.316, 0.578],
  [0.351, 0.56],
  [0.413, -0.049],
  [0.469, -0.63],
  [0.525, -0.76],
  [0.63, -0.52],
  [0.672, -0.375],
  [0.726, 0.066],
  [0.781, 0.235],
  [0.865, 0.15],
  [1, -0.35],
]
// 僅供雙手劍演練。髖部先驅動踏步，再疊加胸肩轉向，最後由兩臂共解握把。
// 從兩種身體的肩面與披肩蒙皮求劍身最低支承位置，按步相存握點相對肩關節的高度（毫米）。
// 前列步行，後列跑步。取樣間留數毫米給披肩曲面與骨骼插值。
const seatHeights = {
  m0: [
    [
      -159.8, -160.0, -160.4, -160.8, -161.2, -161.7, -162.3, -162.7, -162.8, -162.8, -162.8, -162.9, -162.9,
      -162.7, -162.3, -161.9, -161.6, -161.3, -161.2, -161.1, -160.9, -160.6, -160.3, -159.9, -159.6, -159.3,
      -159.2, -159.0, -158.7, -158.5, -158.4, -158.5, -158.5, -158.4, -158.4, -158.5, -158.7, -158.9, -159.2,
      -159.4,
    ],
    [
      -162.5, -162.2, -161.8, -161.5, -161.2, -161.1, -161.0, -160.9, -160.8, -160.7, -160.5, -160.1, -159.9,
      -159.8, -159.9, -160.1, -160.4, -160.9, -161.3, -161.4, -161.5, -161.6, -161.3, -161.2, -161.2, -161.1,
      -161.0, -161.1, -161.1, -161.0, -160.9, -160.8, -160.9, -161.1, -161.4, -161.9, -162.5, -162.9, -163.1,
      -162.8,
    ],
  ],
  m1: [
    [
      -117.0, -117.1, -117.4, -116.3, -114.9, -113.7, -113.3, -113.2, -113.1, -113.1, -113.1, -113.2, -113.4,
      -114.0, -114.7, -115.4, -116.1, -116.6, -117.1, -117.7, -118.3, -119.1, -119.3, -118.7, -119.5, -120.9,
      -120.6, -120.4, -120.4, -120.4, -120.6, -120.8, -121.0, -121.4, -119.8, -118.7, -118.3, -118.0, -117.5,
      -117.1,
    ],
    [
      -113.9, -113.4, -112.8, -112.1, -111.7, -111.6, -111.6, -111.7, -111.9, -112.2, -112.4, -112.6, -112.8,
      -113.0, -113.2, -113.3, -113.3, -113.5, -114.1, -112.4, -111.0, -110.7, -110.8, -111.7, -113.0, -111.3,
      -110.9, -111.6, -113.8, -115.3, -116.3, -117.2, -118.2, -116.6, -114.9, -114.5, -114.5, -114.7, -114.8,
      -114.4,
    ],
  ],
  f0: [
    [
      -136.6, -136.6, -136.8, -136.5, -136.1, -135.9, -135.6, -135.5, -135.5, -135.4, -135.4, -135.4, -135.4,
      -135.6, -135.7, -135.9, -136.1, -136.4, -136.6, -136.6, -136.7, -136.8, -136.8, -136.8, -136.9, -137.1,
      -137.2, -137.0, -136.6, -136.3, -136.2, -136.3, -136.5, -136.5, -136.5, -136.6, -136.7, -136.8, -136.9,
      -136.7,
    ],
    [
      -136.2, -136.0, -135.8, -135.8, -135.6, -135.5, -135.4, -135.4, -135.4, -135.4, -135.6, -135.7, -135.9,
      -136.2, -136.4, -136.4, -136.2, -135.9, -135.6, -135.5, -135.4, -135.3, -135.2, -135.0, -134.9, -134.8,
      -134.9, -135.2, -135.4, -135.9, -136.2, -136.6, -136.8, -136.9, -136.9, -137.0, -137.0, -136.9, -136.8,
      -136.5,
    ],
  ],
  f1: [
    [
      -124.7, -124.7, -124.6, -124.6, -124.6, -124.7, -123.9, -122.6, -122.1, -122.0, -122.4, -123.7, -124.1,
      -123.8, -123.7, -123.7, -123.8, -123.9, -123.9, -124.0, -124.2, -124.5, -124.6, -124.7, -124.7, -124.5,
      -124.3, -124.1, -124.0, -124.0, -124.0, -124.3, -124.6, -124.8, -124.8, -124.8, -124.8, -124.8, -124.7,
      -124.7,
    ],
    [
      -124.3, -123.8, -123.5, -122.7, -122.3, -122.4, -123.0, -123.9, -124.9, -125.6, -125.9, -126.1, -126.3,
      -126.4, -125.6, -123.3, -121.3, -120.7, -121.2, -117.9, -113.8, -112.5, -112.3, -113.0, -116.1, -120.3,
      -119.8, -121.9, -124.9, -124.6, -124.6, -124.9, -125.5, -126.2, -126.9, -127.0, -126.5, -125.9, -125.3,
      -124.9,
    ],
  ],
}
export function shoulderTrial(T, model, curve, S, params, sample, baseRows, rig) {
  const b = model.bones,
    tmp = new T.Vector3(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    side = new T.Vector3(1, 0, 0),
    forward = new T.Vector3(0, 0, 1)
  const a = new Float64Array(9),
    v = new Float64Array(1),
    shoulder = new Float64Array(9)
  function bearing(s) {
    const l = b['Left' + s].matrixWorld.elements,
      r = b['Right' + s].matrixWorld.elements
    return Math.atan2(r[14] - l[14], l[12] - r[12])
  }
  function turn(bone, axis, n) {
    bone.rotateOnAxis(tmp.copy(axis).applyQuaternion(bone.getWorldQuaternion(q).invert()), n)
    bone.updateMatrixWorld(true)
  }
  function pose(id, u, h, p) {
    if (id !== 'walk' && id !== 'run' && id !== 'chain') return
    model.hero.updateMatrixWorld(true)
    const originalYaw = bearing('Arm')
    let yaw,
      lean,
      bank = 0
    if (id !== 'chain') {
      const fast = id !== 'walk'
      yaw = -0.04 - 0.74 * bearing('UpLeg')
      lean = fast ? 0.044 : 0.008
      bank = 0.105
      const cape = !!model.root.userData.cloak
      const x = female ? (cape ? -0.24 : -0.22) : cape ? -0.205 : -0.21,
        y = female ? (cape ? 0.44 : 0.438) : 0.5
      p.dir.set(x, y, -Math.sqrt(1 - x * x - y * y))
      p.fast = fast
      p.phase = h / (Math.PI * 2)
      p.twist = 1.96
      p.leftRoll = 1.89
      p.front = 0.02
      p.edge = female ? (cape ? -0.45 : -0.38) : cape ? -0.45 : -0.35
      p.flare = -0.37
      p.outward = -0.55
      p.carry = 1
      p.curl = 0
      p.swing = swing
      p.relax = relax
    } else {
      curve(beats, u, a)
      // 第二刀把轉髖和轉肩分開提前，劍尖仍按原本的命中節拍。
      const shoulderTime = u + 0.014 * Math.exp(-((u - 0.43) ** 2) / 0.0035)
      curve(beats, shoulderTime, shoulder)
      yaw = shoulder[0] * 0.84
      lean = a[1] * 0.41
      bank = 0.085 * Math.sin(4 * Math.PI * u)
      const x = a[2],
        y = a[3],
        z = a[4],
        az = a[5],
        roll = a[7],
        tw = a[8]
      let el = a[6]
      const mid = S(0.177, 0.218, u) * (1 - S(0.25, 0.29, u))
      const hit2 = S(0.398, 0.433, u) * (1 - S(0.466, 0.521, u))
      const lift = S(0.57, 0.65, u) * (1 - S(0.7, 0.742, u))
      const last = S(0.74, 0.785, u) * (1 - S(0.86, 0.94, u))
      p.point.set(
        x * 0.94 - 0.04 * mid + 0.084 * hit2 - 0.074 * lift - 0.03 * last,
        y + 0.044 * last - 0.052 * lift,
        z + 0.013 * mid + 0.036 * hit2 + 0.043 * lift + 0.012 * last,
      )
      el -= 0.358 * lift - 0.1 * last
      el += 0.36 * S(0.45, 0.498, u) * (1 - S(0.525, 0.606, u))
      yaw += 0.105 * S(0.415, 0.463, u) * (1 - S(0.495, 0.57, u))
      p.dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
      p.front = 0.556 + 0.25 * S(0.68, 1.31, el)
      const impact =
        S(0.179, 0.206, u) * (1 - S(0.245, 0.302, u)) +
        S(0.385, 0.427, u) * (1 - S(0.474, 0.52, u)) +
        S(0.693, 0.727, u) * (1 - S(0.958, 0.997, u))
      p.leftRoll = 0.39 - 1.06 * impact
      p.twist = tw - 0.52 + 0.34 * impact
      // 回掃壓低握點，抬劍時手往右偏以避開頭髮。
      const draw2 = S(0.39, 0.44, u) * (1 - S(0.476, 0.514, u)),
        finish = S(0.732, 0.775, u) * (1 - S(0.878, 0.944, u))
      p.point.y -= 0.156 * draw2 + 0.129 * finish
      p.point.x -= 0.144 * draw2 - 0.062 * finish
      const low = S(0.18, 0.228, u) * (1 - S(0.254, 0.296, u))
      p.point.y -= 0.08 * low
      p.outward =
        -0.24 +
        1.7 * S(0.16, 0.19, u) * (1 - S(0.217, 0.268, u)) +
        1.6 * S(0.4, 0.449, u) * (1 - S(0.475, 0.54, u))
      const trail = S(0.425, 0.47, u) * (1 - S(0.51, 0.563, u))
      p.leftRoll += 0.25 * trail
      p.point.y -= 0.063 * trail
      p.point.x += 0.035 * trail

      p.reachEase = 1 - 0.8 * S(0.726, 0.784, u) + 0.8 * S(0.886, 0.96, u)
      const windup = S(0.59, 0.68, u) * (1 - S(0.694, 0.746, u))
      p.point.z -= 0.066 * windup
      p.point.x -= 0.071 * windup
      p.point.y -= 0.019 * windup
      p.edge = roll
      p.flare = -0.25
    }
    const diff = yaw - originalYaw
    turn(b.Spine, up, 0.52 * diff)
    turn(b.Spine1, up, 0.48 * diff)
    turn(b.Spine, forward, bank)
    turn(b.Spine1, side, lean)
    turn(b.Neck, up, -diff * 0.8 - 0.18 * originalYaw)
    turn(b.Neck, side, -lean * 0.53)
    if (id !== 'chain') turn(b.Neck, forward, female ? (model.root.userData.cloak ? -0.21 : -0.3) : -0.105)
  }
  const female = model.sex === 'f'
  const swing = new T.Vector3(),
    relax = new T.Quaternion(),
    center = new T.Vector3(),
    foot = new T.Vector3()
  const down = new T.Vector3(0, -1, 0),
    left = new T.Vector3()
  function seat(p) {
    const shoulder = tmp.setFromMatrixPosition(b.RightArm.matrixWorld)
    left.setFromMatrixPosition(b.LeftArm.matrixWorld)
    center.lerpVectors(shoulder, left, 0.5)
    foot.setFromMatrixPosition(b.RightFoot.matrixWorld)
    const reach = T.MathUtils.clamp(
      (foot.z - center.z) * (p.fast ? 1.17 : 0.78),
      p.fast ? -0.33 : -0.23,
      p.fast ? 0.34 : 0.24,
    )
    swing.copy(left).add(tmp.set(0.1, -0.445 + reach * reach * 1.14, reach + 0.048))
    relax.setFromUnitVectors(up, down).multiply(q.setFromAxisAngle(up, 0.37))
    relax.premultiply(q.setFromAxisAngle(side, -reach * 1.75))
    shoulder.setFromMatrixPosition(b.RightArm.matrixWorld)
    const cape = !!model.root.userData.cloak
    const row = seatHeights[model.sex + (cape ? '1' : '0')][p.fast ? 1 : 0]
    const step = p.phase * row.length,
      i = Math.floor(step)
    const height = T.MathUtils.lerp(row[i], row[(i + 1) % row.length], step - i)
    const x = female ? (cape ? -0.049 : 0.012) : cape ? -0.024 : 0.008
    p.point
      .copy(shoulder)
      .sub(center)
      .add(tmp.set(x, height / 1000, 0.38))
  }

  // 0.891 弧度抵消原片起手時的骨盆偏航。
  const hip = (u) => {
    curve(hips, u + 0.023 * Math.exp(-((u - 0.429) ** 2) / 0.0049), v)
    return v[0] + 0.891
  }

  // 走速依步幅換算。另做一段連續演練，不改三連斬本身的時間軸。
  const clip = model.actions.WALK.getClip()
  const period = (clip.duration * clip.stepRate * model.root.scale.y) / 3.05
  const walk = baseRows.find((r) => r[0] === 'walk').slice(),
    chain = baseRows.find((r) => r[0] === 'chain')
  walk[3] = period * walk[4]
  const lead = period * 2,
    end = chain[3],
    returnAt = end + 0.2
  const rows = baseRows.map((r) => {
    if (r[0] === 'walk') return walk
    if (r[0] !== 'run') return r
    const paced = r.slice()
    paced[3] = model.actions.RUN.getClip().duration * paced[4]
    return paced
  })
  rows.push(['link', '扛肩步行 → 三連斬 → 回扛肩', 'WALK', lead + returnAt + lead])
  // 混合握點和劍軸，再解雙手，避免分別混合手和劍造成滑脫。
  const joints = [model.root, ...Object.values(b)].map((bone) => ({
    bone,
    pos: bone.position.clone(),
    rot: bone.quaternion.clone(),
  }))
  const keys = ['front', 'edge', 'twist', 'leftRoll', 'outward', 'flare', 'reachEase']
  const values = new Float64Array(keys.length),
    point = new T.Vector3(),
    axis = new T.Vector3()
  let phase = 0
  function play(row, dual, t, dt) {
    if (row[0] !== 'link') return sample(row, dual, t, dt)
    const time = t - lead,
      entering = time < end / 2
    // 0.36 秒接入蓄力，第三刀帶過後在 2.84～3.40 秒回肩。
    const wt = entering ? S(0, 0.36, time) : 1 - S(2.84, returnAt, time)
    const step = entering ? t + phase * period : time - returnAt + period
    if (wt === 1) return sample(chain, true, time, dt)
    if (wt === 0) return sample(walk, true, step % walk[3], dt)
    sample(walk, true, step % walk[3], dt, true)
    for (const j of joints) {
      j.pos.copy(j.bone.position)
      j.rot.copy(j.bone.quaternion)
    }
    point.copy(params.point)
    axis.copy(params.dir).normalize()
    for (let i = 0; i < keys.length; i++) values[i] = params[keys[i]]
    sample(chain, true, Math.min(time, end), 0, true)
    const back = 1 - wt
    for (const j of joints) {
      j.bone.position.lerp(j.pos, back)
      j.bone.quaternion.slerp(j.rot, back)
    }
    params.point.lerp(point, back)
    const lift = 4 * wt * back
    params.point.x -= 0.112 * lift
    params.point.y += 0.047 * lift
    // 女角回肩時先從髮尾外側抬起，在劍軸越過右耳後才落回肩面。
    if (!entering && female) params.point.x -= 0.074 * S(3.08, 3.235, time) * (1 - S(3.275, 3.395, time))
    params.dir.normalize().lerp(axis, back).normalize()
    for (let i = 0; i < keys.length; i++) params[keys[i]] += back * (values[i] - params[keys[i]])
    const grasp = entering ? S(0.04, 0.275, time) : 1 - S(2.91, 3.23, time)
    params.carry = 1 - grasp
    params.curl = entering ? S(0.246, 0.352, time) : 1 - S(2.864, 2.96, time)
    params.carry = Math.max(params.carry, (1 - params.curl) * 0.001)

    // 劍柄橫過胸前時左肘先讓開，避免柄尾掃到前臂。
    if (!entering) params.outward += 1.55 * S(2.89, 2.98, time) * (1 - S(3.04, 3.15, time))
    rig.update(params)
    return rig.metrics
  }
  return {
    play,
    pose,
    hip,
    rows,
    seat,
    setPhase(n) {
      phase = n % 1
    },
  }
}
