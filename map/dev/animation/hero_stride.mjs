// 原待機右臂首尾差約 7.4 度，中段也有數格跳動。只在載入時跨接縫平滑兩臂，保留呼吸。
export function smoothRest(T, clip, sex) {
  for (const tr of clip.tracks) {
    // 男身靜止時靴底仍高出平面 8～10 mm，女身轉接後已貼地。
    if (sex === 'm' && clip.name === 'MH_IDLE0' && tr.name === 'mixamorigHips.position')
      for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= 0.007
    if (!/(Shoulder|Arm|Hand)\.quaternion$/.test(tr.name)) continue
    const n = tr.times.length - 1
    if (n < 2) continue
    const v = tr.values,
      src = v.slice(),
      q = new T.Quaternion()
    for (let i = 0; i < n; i++) {
      let x = 0,
        y = 0,
        z = 0,
        w = 0
      for (let j = -11; j <= 11; j++) {
        const k = ((((i + j) % n) + n) % n) * 4
        // 同一個旋轉有兩個符號，全部對齊到第一格。
        const f =
          Math.exp((-j * j) / (clip.name === 'MH_IDLE0' ? 32 : 9)) *
          (src[k] * src[0] + src[k + 1] * src[1] + src[k + 2] * src[2] + src[k + 3] * src[3] < 0
            ? -1
            : 1)
        x += src[k] * f
        y += src[k + 1] * f
        z += src[k + 2] * f
        w += src[k + 3] * f
      }
      q.set(x, y, z, w)
        .normalize()
        .toArray(v, i * 4)
    }
    v.copyWithin(n * 4, 0, 4)
  }
}

// 只在本機創角角色建立片段時執行。用靜止骨架和鞋底支撐點解兩節腿，
// 保留原片的上身、骨盆旋轉與左右換重心，產生一般旋轉軌，播放時不做 IK。
export function bakeStride(T, root, clip) {
  const body = root.getObjectByName('Mesh_0')
  if (!body?.isSkinnedMesh) return
  const V = T.Vector3,
    Q = T.Quaternion
  const { bones, boneInverses } = body.skeleton
  const { position, skinIndex, skinWeight } = body.geometry.attributes
  const back = clip.name === 'Walking_Backwards'
  const lateral = clip.name === 'Running_Strafe_Left' ? 1 : clip.name === 'Running_Strafe_Right' ? -1 : 0
  const cycles = back || lateral ? 2 : 1,
    N = 96 * cycles
  const track = (name) => clip.tracks.find((t) => t.name === 'mixamorig' + name)
  const bind = (name) =>
    boneInverses[bones.findIndex((b) => b.name === 'mixamorig' + name)].clone().invert()
  const hip = bind('Hips'),
    height = hip.elements[13]
  // 兩身體大腿加小腿長約 56 cm。選擇雙腳交接時仍能屈膝的步幅，播放倍率另外乘身高。
  const stride = lateral ? 0.9 : back ? 1.42 : 1.84
  const hp = track('Hips.position'),
    rot = track('Hips.quaternion').createInterpolant()
  const times = Float32Array.from({ length: N + 1 }, (_, i) => (clip.duration * i) / N)
  const xyz = new Float32Array(times.length * 3),
    output = new Map()
  const axis = new V(1, 0, 0)
  const clamp = (x) => Math.max(0, Math.min(1, x))
  const ease = (x) => x * x * (3 - 2 * x)
  const legs = ['Left', 'Right'].map((side, f) => {
    const frames = ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((part) => bind(side + part))
    const [a, b, c] = frames.map((m) => new V().setFromMatrixPosition(m))
    const q = frames.map((m) => new Q().setFromRotationMatrix(m).normalize())
    const upper = b.clone().sub(a),
      lower = c.clone().sub(b)
    const l = upper.length(),
      r = lower.length()
    upper.normalize()
    lower.normalize()
    const base = a.clone().applyMatrix4(hip.clone().invert())
    const toe = q[2].clone().invert().multiply(q[3])
    const tracks = ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((part) => {
      const values = new Float32Array(times.length * 4)
      output.set(track(side + part + '.quaternion'), values)
      return values
    })
    // 由實際靴子算出腳跟至腳尖滾動時的踝高。無滑動時 dZ = 踝高 × dθ。
    const sole = [],
      pt = new V()
    for (let i = 0; i < position.count; i++) {
      let k = 4 * i
      for (let j = k + 1; j < 4 * i + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
      const n = bones[skinIndex.array[k]].name
      if (!n.includes(side + 'Foot') && !n.includes(side + 'Toe')) continue
      pt.fromBufferAttribute(position, i).applyMatrix4(body.bindMatrix).sub(c)
      if (pt.y < -0.04) sole.push(pt.clone())
    }
    const y = new Float32Array(97),
      z = new Float32Array(97)
    for (let i = 0; i < y.length; i++) {
      const t = (i - 36) / 50,
        sn = Math.sin(t),
        cs = Math.cos(t)
      for (const p of sole) y[i] = Math.max(y[i], p.z * sn - p.y * cs)
      if (i) z[i] = z[i - 1] + 0.01 * (y[i - 1] + y[i])
    }
    const start = new V(),
      end = new V()
    let anklePitch = 0
    function place(i, pelvis, center) {
      if (lateral) {
        // 世界右方是角色的局部 −X。領腳先跨，後腳收攏，不交換左右腳。
        const phase = lateral === (f ? -1 : 1) ? 0.22 : 0.72
        let u = i / N * cycles - phase
        u -= Math.floor(u + .14)
        const swing = clamp((u - .14) / .72)
        // 保留 6% 的橫移餘量，換腳時避免兩靴相撞。
        const travel = .94 * (u - ease(swing))
        const sign = f ? -1 : 1
        const dx = sign * lateral * stride * travel
        const lift = .126 * Math.sin(Math.PI * swing) ** 2
        start.copy(base).applyQuaternion(pelvis).add(center)
        end.set(sign * (.233 - dx + .008 * ease(clamp((dx - .125) / .035))), y[36] + .002 + lift, -.025 + sign * lateral * .042)
        anklePitch = 0
        const span = (l + r - .021) ** 2 - (start.x - end.x) ** 2 - (start.z - end.z) ** 2
        return end.y + Math.sqrt(Math.max(0, span)) - start.y
      }
      const phase = back ? (f ? 0.79 : 0.29) : f ? 0.03 : 0.53
      let u = (i / N) * cycles - phase
      if (back) u = -u
      u -= Math.floor(u + 0.25)
      // 承重半週期等速後移。擺腿以同一速度離地及觸地，縮膝越過支撐腳。
      const swing = clamp((u - 0.25) * 2)
      const t = u - ease(swing)
      const pitch =
        (back ? 0.78 : 1) *
        (1.1 * ease(clamp((u - 0.055) / 0.195)) -
          0.62 * ease(clamp((0.08 - u) / 0.17)) -
          1.72 * ease(swing))
      const j = Math.min(95, Math.max(0, 36 + pitch * 50)),
        k = Math.floor(j),
        w = j - k
      const arc = Math.sin(Math.PI * swing) ** 2
      start.copy(base).applyQuaternion(pelvis).add(center)
      end.set(
        (f ? -1 : 1) * (0.107 + 0.025 * arc),
        y[k] * (1 - w) + y[k + 1] * w + 0.001 + 0.125 * arc,
        -stride * t + z[k] * (1 - w) + z[k + 1] * w - z[36] - (back ? 0.05 : 0.085),
      )
      anklePitch = pitch
      const span = (l + r - 0.002) ** 2 - (start.x - end.x) ** 2 - (start.z - end.z) ** 2
      return end.y + Math.sqrt(Math.max(0, span)) - start.y
    }
    function solve(i, pelvis, h) {
      start.y += h
      const dir = end.clone().sub(start),
        d = Math.max(0.001, dir.length())
      dir.normalize()
      const along = (l * l - r * r + d * d) / (2 * d),
        high = Math.sqrt(Math.max(0, l * l - along * along))
      const knee = new V(0, 0, 1)
        .addScaledVector(dir, -dir.z)
        .normalize()
        .multiplyScalar(high)
        .addScaledVector(dir, along)
        .add(start)
      const thigh = new Q().setFromUnitVectors(upper, knee.clone().sub(start).normalize()).multiply(q[0])
      const shin = new Q().setFromUnitVectors(lower, end.clone().sub(knee).normalize()).multiply(q[1])
      const ankle = new Q().setFromAxisAngle(axis, anklePitch).multiply(q[2])
      pelvis
        .clone()
        .invert()
        .multiply(thigh)
        .toArray(tracks[0], 4 * i)
      thigh
        .invert()
        .multiply(shin)
        .toArray(tracks[1], 4 * i)
      shin
        .invert()
        .multiply(ankle)
        .toArray(tracks[2], 4 * i)
      toe.toArray(tracks[3], 4 * i)
    }
    return { place, solve }
  })
  if (output.has(undefined)) return false
  const pos = hp.createInterpolant(),
    center = new V(),
    pelvis = new Q()
  for (let i = 0; i < N; i++) {
    pelvis.fromArray(rot.evaluate(times[i])).normalize()
    center.fromArray(pos.evaluate(times[i]))
    if (lateral) center.x = 0
    center.y = 0
    center.z = 0
    const h = Math.min(
      height - (back ? 0.036 : 0.048),
      legs[0].place(i, pelvis, center),
      legs[1].place(i, pelvis, center),
    )
    for (const leg of legs) leg.solve(i, pelvis, h)
    center.y = h
    center.toArray(xyz, i * 3)
  }
  output.set(hp, xyz)
  for (const [tr, values] of output) {
    values.copyWithin(N * (tr === hp ? 3 : 4), 0, tr === hp ? 3 : 4)
    tr.times = times
    tr.values = values
  }
  if (!back && !lateral) smoothRest(T, clip)
  if (lateral) {
    // 整身側步原本將刀刃帶到鼻梁前。手肘外旋與腕部伸展分擔轉角，
    // 只烘在側步原片；格擋與蓄力的上半身來自各自的片段。
    const hand = track('RightHand.quaternion')
    const forearm = track('RightForeArm.quaternion')
    if (hand && forearm) {
      const turn = new Q(-.39, .33, -.04, .855).normalize()
      const twist = new Q().setFromAxisAngle(new V(0, 1, 0), .37)
      const undo = twist.clone().invert()
      const q = new Q()
      for (let i = 0; i < forearm.values.length; i += 4)
        q.fromArray(forearm.values, i).multiply(twist).toArray(forearm.values, i)
      for (let i = 0; i < hand.values.length; i += 4)
        q.fromArray(hand.values, i).premultiply(undo).multiply(turn).toArray(hand.values, i)
    }
    // 以既有 SIDE_RATE 換算整段時間，鎖定、分身上下半身及遠端共用。
    const duration = stride * cycles * root.scale.y / 4
    for (const tr of clip.tracks) tr.times = tr.times.map(t => t * duration / clip.duration)
    clip.duration = duration
  }
  clip.stepRate = (stride * cycles) / clip.duration
  return true
}
