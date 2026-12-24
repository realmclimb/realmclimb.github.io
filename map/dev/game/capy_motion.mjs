import { ease } from '../animation/timing.mjs'
// 只取原片的頸部、頭和耳朵，軀幹與腳另解。
function upperBody(T, g, idle) {
  const tracks = idle.tracks
    .filter((t) => /^(neck|head|ear)/.test(t.name))
    .map((t) => ({
      bone: g.getObjectByName(t.name.split('.')[0]),
      sample: t.createInterpolant(),
    }))
  const neck = g.getObjectByName('neck1'),
    nape = g.getObjectByName('neck2'),
    head = g.getObjectByName('head')
  const rest = new T.Quaternion()
  return function pose(t, graze = false) {
    const down = graze ? graze * ease((t - 0.4) / 0.9) * ease((4.3 - t) / 0.8) : 0
    for (const { bone, sample } of tracks)
      bone.quaternion.fromArray(sample.evaluate(t % idle.duration)).slerp(rest, down * 0.85)
    neck.rotateX(0.42 * down)
    nape.rotateX(0.32 * down)
    head.rotateX(down * (0.03 + 0.055 * Math.sin(12 * t)))
    return down
  }
}

// 只修此版左前腿的 UV 島尖端。只讓背光面寫入陰影圖，避免雙面材質在背甲上自遮蔽。
export function capySurface(T, g) {
  g.traverse((o) => {
    if (!o.isSkinnedMesh) return
    o.material.shadowSide = T.BackSide
    const uv = o.geometry.attributes.uv
    if (
      uv.count === 11662 &&
      Math.round(uv.getX(4071) * 1024) === 86 &&
      Math.round(uv.getY(4071) * 1024) === 851
    ) {
      uv.setX(4071, 60 / 1024)
      uv.setX(4109, 52 / 1024)
      uv.needsUpdate = true
    }
  })
}

// 原模腿鏈中間有輔助骨。用世界座標量實際兩段長度，保留原始骨軸與輔助骨。
// 以腕、後腳掌為末端；膝蓋只向身體前後折，不向左右打開。
function limb(T, skin, front, left, k, size) {
  const { bones } = skin.skeleton,
    side = left ? 'L' : 'R',
    prefix = front ? 'front' : 'rear'
  const bone = (id) => bones.find((o) => o.name === prefix + id + side)
  const a = bone('Upr'),
    b = bone('Lwr'),
    c = bone(front ? 'Horselink' : 'Foot')
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion()
  const rest = c.getWorldPosition(V()),
    hip = a.getWorldPosition(V()),
    knee = b.getWorldPosition(V())
  const u = knee.clone().sub(hip),
    v = rest.clone().sub(knee),
    A = u.length(),
    B = v.length()
  u.normalize()
  v.normalize()
  const aq = a.getWorldQuaternion(Q()),
    bq = b.getWorldQuaternion(Q()),
    cq = c.getWorldQuaternion(Q())
  const { position, skinWeight, skinIndex } = skin.geometry.attributes
  // 足底固定在同一節骨上，足背漸變回原權重。
  const pad = []
  let sole = Infinity
  for (let i = 0; i < position.count; i++) {
    const y = (position.getY(i) + skin.parent.position.y) * k
    if (y > 0.065 * size || position.getX(i) > 0 !== left || position.getZ(i) > 0 !== front) continue
    pad.push(i)
    sole = Math.min(sole, y)
  }
  const id = bones.indexOf(c)
  for (const i of pad) {
    const w = ease((0.058 * size + sole - (position.getY(i) + skin.parent.position.y) * k) / (0.026 * size))
    let j = i * 4
    for (let h = i * 4; h < i * 4 + 4; h++) {
      if (skinIndex.array[h] === id) {
        j = h
        break
      }
      if (skinWeight.array[h] < skinWeight.array[j]) j = h
    }
    let sum = 0
    for (let h = i * 4; h < i * 4 + 4; h++) if (h !== j) sum += skinWeight.array[h] *= 1 - w
    skinIndex.array[j] = id
    skinWeight.array[j] = (skinWeight.normalized ? 255 : 1) - sum
  }
  rest.y -= sole
  const inv = Q(),
    rot = Q(),
    axis = new T.Vector3(0, 1, 0),
    dir = V(),
    pole = V()
  function set(o, q) {
    o.quaternion.copy(q).premultiply(o.parent.getWorldQuaternion(inv).invert())
  }
  function solve(point, yaw, heading, tilt) {
    dir.copy(point).sub(a.getWorldPosition(hip))
    const d = T.MathUtils.clamp(dir.length(), Math.abs(A - B) + 0.001 * k, A + B - 0.001 * k)
    dir.normalize()
    const along = (A * A - B * B + d * d) / (2 * d)
    pole.set(0, 0, front ? -1 : 1).applyAxisAngle(axis, heading)
    knee
      .copy(pole)
      .addScaledVector(dir, -pole.dot(dir))
      .setLength(Math.sqrt(Math.max(0, A * A - along * along)))
      .addScaledVector(dir, along)
    dir.multiplyScalar(d).sub(knee)
    set(a, rot.setFromUnitVectors(u, knee.normalize()).multiply(aq))
    set(b, rot.setFromUnitVectors(v, dir.normalize()).multiply(bq))
    set(c, rot.setFromAxisAngle(axis, yaw).multiply(cq).premultiply(tilt))
  }
  return { solve, rest, front, left, anchor: V(), target: V(), foot: V(), rotation: 0 }
}

// 在實例定好均勻比例、尚未放進地圖前初始化。+Z 朝前，距離和高度用公尺。
export function capyMotion(T, g, clips) {
  const skin = g.getObjectByProperty('isSkinnedMesh', true)
  skin.geometry = skin.geometry.clone()
  g.updateMatrixWorld(true)
  const k = g.scale.x,
    size =
      (k *
        new T.Box3().setFromBufferAttribute(skin.geometry.attributes.position).getSize(new T.Vector3()).z) /
      1.15
  const legs = [true, false].flatMap((f) => [true, false].map((l) => limb(T, skin, f, l, k, size)))
  const upper = upperBody(T, g, clips.capy_idle),
    root = g.getObjectByName('root'),
    base = root.position.clone(),
    back = g.getObjectByName('spine2')
  const axis = new T.Vector3(0, 1, 0),
    p = g.position
  let x,
    z,
    yaw,
    time = 0,
    cycle = 0,
    weight = 0,
    turnRate = 0,
    grazeWeight = 0
  const flat = () => p.y
  const normal = new T.Vector3(),
    tilt = new T.Quaternion(),
    localTilt = new T.Quaternion()
  function slope(floor, x, z, r) {
    if (floor === flat) return tilt.identity()
    normal.set(floor(x - r, z) - floor(x + r, z), 2 * r, floor(x, z - r) - floor(x, z + r)).normalize()
    return tilt.setFromUnitVectors(axis, normal)
  }
  function update(dt, floor = flat, graze = false) {
    if (!(dt > 0)) return
    const h = g.rotation.y
    const fresh = x === undefined || dt > 0.15 || Math.hypot(p.x - x, p.z - z) > 0.6 * size
    if (fresh) {
      time = turnRate = grazeWeight = 0
      x = p.x
      z = p.z
      yaw = h
      cycle = weight = 0
    }
    const dx = p.x - x,
      dz = p.z - z,
      dh = Math.atan2(Math.sin(h - yaw), Math.cos(h - yaw))
    x = p.x
    z = p.z
    yaw = h
    // 位移與轉動都換成基準體長下的路程。快跑縮短支撐期，對角腳之間留騰空時間。
    const travel = Math.hypot(dx, dz) / size + 0.43 * Math.abs(dh)
    const speed = travel / dt,
      run = ease((speed - 1.1) / 0.9),
      trot = ease((speed - 0.48) / 0.48)
    const stride = 0.29 + 0.1 * trot + 0.17 * run,
      stance = 0.58 - 0.07 * trot - 0.2 * run
    const advance = travel / stride
    cycle += advance
    time += dt
    weight += ((speed > 0.01 ? 1 : 0) - weight) * (1 - Math.exp(-16 * dt))
    const beat = Math.cos(4 * Math.PI * cycle)
    turnRate += (dh / dt - turnRate) * (1 - Math.exp(-22 * dt))
    grazeWeight += T.MathUtils.clamp((graze && speed < 0.01 ? 1 : 0) - grazeWeight, -dt * 2, dt * 2)
    const down = upper(time % 5, grazeWeight)
    // 軀幹跟著腳下坡度，足底則各自貼齊落點的切平面。
    slope(floor, p.x, p.z, 0.24 * size)
    localTilt.setFromAxisAngle(axis, h)
    root.quaternion.copy(localTilt).invert().multiply(tilt).multiply(localTilt)
    root.position.copy(base)
    root.position.y += base.z * (-2 * root.quaternion.x * root.quaternion.w)
    root.position.y -=
      (size / k) * (0.012 + 0.036 * down + weight * (0.031 + 0.012 * run + (0.006 + 0.01 * run) * beat))
    back.rotation.x = 0.305 * down + 0.025 * weight * beat
    for (const leg of legs) {
      const phase =
        (cycle + (leg.left === leg.front ? 0 : 0.5) + (!leg.front ? 0.14 * (1 - trot) * weight : 0)) % 1
      const swing = Math.max(0, (phase - stance) / (1 - stance))
      const { anchor, target, rest, foot } = leg
      if (fresh) {
        anchor.copy(rest).applyAxisAngle(axis, h).add(p)
        leg.rotation = h
        leg.done = false
      }
      // 跨過落地格或中途停步，用最後顯示的世界位置，避免倒退到上一步的錨點。
      if (!fresh && (speed < 0.01 || (leg.swing > 0 && swing === 0)) && !leg.done) {
        anchor.copy(foot)
        leg.rotation = leg.angle
      }
      leg.swing = swing
      if (swing < 0.1) leg.done = false
      if (speed >= 0.01 && swing > 0.1 && !leg.done) {
        // 落點預留半個支撐期的路程。先離地再前送，落地前鎖定腳掌方向。
        const lead = advance > 0 ? (1 - phase + stance / 2) / advance : 0
        const turn = turnRate * dt * lead
        target
          .copy(rest)
          .applyAxisAngle(axis, h + turn)
          .add(p)
        target.x += dx * lead
        target.z += dz * lead
        const w = ease((swing - 0.12) / 0.76)
        const diff = h + turn - leg.rotation
        const rot = leg.rotation + w * Math.atan2(Math.sin(diff), Math.cos(diff))
        foot.lerpVectors(anchor, target, w)
        if (swing >= 0.88) {
          anchor.copy(foot)
          leg.rotation = rot
          leg.done = true
        }
        leg.angle = rot
      } else {
        foot.copy(anchor)
        leg.angle = leg.rotation
      }
      foot.y =
        floor(foot.x, foot.z) +
        rest.y +
        size * weight * (0.05 + 0.01 * trot + 0.005 * run) * Math.pow(Math.sin(Math.PI * swing), 0.76)
      const ground = slope(floor, foot.x, foot.z, 0.05 * size)
      leg.solve(foot, leg.angle, h, ground)
    }
    return cycle
  }
  return { update, size }
}
