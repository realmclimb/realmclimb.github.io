// 僅定義動作、範圍與時間。地圖等級、數量、數值與啟戰條件由物種設定提供。
export const capyMoves = {
  capy_charge: {
    name: '衝撞',
    clip: 'capy_charge',
    dmg: 1,
    shape: 'line',
    dash: 4.4,
    w: 1.16,
    wind: 0.9,
    strike: 0.8,
    recover: 1.1,
    wrec: 0,
    min: 2.25,
    max: 5.5,
    heavy: true,
    track: 0,
  },
  capy_bite: {
    name: '近身頂咬',
    clip: 'capy_bite',
    dmg: 1,
    shape: 'cone',
    mouth: 0.72,
    r: 1.48,
    arc: 0.94,
    wind: 0.5,
    strike: 0.2,
    at: 0.1,
    recover: 0.7,
    min: 0,
    max: 2.25,
  },
}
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
  return function pose(t, graze, bend) {
    const down = graze ? graze * ease((t - 0.4) / 0.9) * ease((4.3 - t) / 0.8) : 0
    for (const { bone, sample } of tracks)
      bone.quaternion.fromArray(sample.evaluate(t % idle.duration)).slerp(rest, down * 0.85)
    neck.rotateX(0.42 * down - 0.033 * (1 - down))
    nape.rotateX(0.32 * down)
    head.rotateX(-0.06 * (1 - down) + down * (0.03 + 0.055 * Math.sin(12 * t)))
    neck.rotateY(bend * 0.1)
    head.rotateY(bend * 0.12)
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
  const { position } = skin.geometry.attributes
  // 足底固定在同一節骨上，足背漸變回原權重。
  let sole = Infinity
  for (let i = 0; i < position.count; i++) {
    const y = (position.getY(i) + skin.parent.position.y) * k
    if (y > 0.065 * size || position.getX(i) > 0 !== left || position.getZ(i) > 0 !== front) continue
    sole = Math.min(sole, y)
  }
  rest.y -= sole
  const yawQ = Q(),
    local = V(),
    inv = Q(),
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
    yawQ.setFromAxisAngle(axis, heading)
    set(
      a,
      rot
        .setFromUnitVectors(local.copy(u).applyQuaternion(yawQ), knee.normalize())
        .multiply(yawQ)
        .multiply(aq),
    )
    set(
      b,
      rot
        .setFromUnitVectors(local.copy(v).applyQuaternion(yawQ), dir.normalize())
        .multiply(yawQ)
        .multiply(bq),
    )
    set(c, rot.setFromAxisAngle(axis, yaw).multiply(cq).premultiply(tilt))
  }
  return { solve, rest, front, left, anchor: V(), target: V(), foot: V(), rotation: 0 }
}

// 原模型口鼻連成一體，以下顎鉸鏈帶動下唇與口腔。尺寸用基準體長的座標。
function lowerJaw(T, head, scale) {
  const hinge = new T.Group()
  hinge.scale.setScalar(scale)
  hinge.name = 'capyJaw'
  head.add(hinge)
  const sphere = new T.SphereGeometry(1, 16, 10)
  function part(color, width, thickness, length, y, z) {
    const mesh = new T.Mesh(
      sphere,
      new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear(), roughness: 1 }),
    )
    mesh.scale.set(width, thickness, length)
    mesh.position.set(0, y, z)
    hinge.add(mesh)
    return mesh
  }
  part(0x85452b, 0.066, 0.038, 0.078, -0.016, 0.057)
  part(0x351616, 0.062, 0.021, 0.072, 0.006, 0.061)
  part(0x90312b, 0.033, 0.009, 0.035, 0.024, 0.078)
  const throat = part(0x381713, 0.052, 0.047, 0.056, 0.024, 0.022)
  return (open) => {
    hinge.visible = open > 0
    hinge.position.set(0, -0.039 - 0.044 * open, -0.09 + 0.025 * open).multiplyScalar(scale)
    hinge.rotation.x = 0.76 * open
    throat.rotation.x = -0.38 * open
  }
}

// 在實例定好均勻比例、尚未放進地圖前初始化。+Z 朝前，距離和高度用公尺。
export function capyMotion(T, g, clips) {
  const skin = g.getObjectByProperty('isSkinnedMesh', true)
  const template = skin.geometry
  skin.geometry = template.clone()
  g.updateMatrixWorld(true)
  const k = g.scale.x,
    size =
      (k *
        new T.Box3().setFromBufferAttribute(skin.geometry.attributes.position).getSize(new T.Vector3()).z) /
      1.15
  const legs = [true, false].flatMap((f) => [true, false].map((l) => limb(T, skin, f, l, k, size)))
  // 相同模型共用靜姿與拓樸，每隻仍有獨立的頂點、骨架與求解緩衝。
  let mesh = coatCache.get(template)
  if (!mesh || mesh.y !== skin.parent.position.y) {
    rebind(T, skin, k / size)
    mesh = coatMesh(T, skin, k / size)
    coatCache.set(template, mesh)
  } else {
    skin.geometry.setAttribute('skinIndex', mesh.si)
    skin.geometry.setAttribute('skinWeight', mesh.sw)
  }
  const settle = coat(T, skin, mesh)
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
  const head = g.getObjectByName('head'),
    neck = g.getObjectByName('neck1')
  let swim = 0,
    floatY = 0,
    jaw
  const paddle = new T.Vector3(),
    level = new T.Quaternion()
  const model = skin.parent,
    origin = model.position.clone(),
    bankTilt = new T.Quaternion()
  let fade,
    roll = 0,
    shift = 0,
    contact = 0
  function topple(points, t) {
    const angle = -1.67 * ease((t - 0.13) / 0.64),
      c = Math.cos(angle),
      s = Math.sin(angle)
    let bottom = Infinity
    for (let i = 0; i < points.length; i += 3) bottom = Math.min(bottom, s * points[i] + c * points[i + 1])
    shift += (angle - roll) * (contact + bottom) * 0.5
    contact = bottom
    roll = angle
    model.rotation.set(0, 0, angle)
    model.quaternion.premultiply(bankTilt)
    model.position.set(shift, 0.00045 / k - bottom, 0).applyQuaternion(bankTilt)
    g.updateMatrixWorld(true)
  }
  // action 由狀態機傳入，elapsed 是該動作開始後的秒數。
  function update(
    dt,
    floor = flat,
    graze = false,
    water = -Infinity,
    action = '',
    elapsed = 0,
    sourceYaw = 0,
  ) {
    if (!(dt > 0)) return
    if (roll || fade) {
      model.position.copy(origin)
      model.quaternion.identity()
      if (action !== 'dead' || elapsed <= 0.13) roll = shift = contact = 0
    }
    const h = g.rotation.y
    const fresh = x === undefined || dt > 0.15 || Math.hypot(p.x - x, p.z - z) > 0.6 * size
    if (fresh) {
      time = turnRate = grazeWeight = 0
      x = p.x
      z = p.z
      yaw = h
      cycle = weight = 0
    }
    // 水面相對站面的高度，先卸掉腿部負重，再讓腳掌向後划。
    const bank = floor(p.x, p.z)
    const depth = (water - bank) / size
    const targetSwim = ease((depth - 0.3) / 0.21)
    const buoyancy = Math.max(bank, water - 0.399 * size)
    swim = fresh ? targetSwim : swim + T.MathUtils.clamp(targetSwim - swim, -dt * 3, dt * 3)
    floatY = fresh
      ? buoyancy
      : Math.max(bank, floatY + T.MathUtils.clamp(buoyancy - floatY, -dt * size, dt * size))
    p.y = floatY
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
    const gallop = ease((Math.hypot(dx, dz) / size / dt - 2) / 1.25)
    const stride = 0.29 + 0.1 * trot + 0.17 * run + 0.42 * gallop,
      stance = 0.58 - 0.07 * trot - 0.2 * run - 0.1 * gallop
    const advance = travel / stride
    cycle += advance
    time += dt
    weight += ((speed > 0.01 ? 1 : 0) - weight) * (1 - Math.exp(-16 * dt))
    const wave = Math.cos(2 * Math.PI * (cycle - 0.08))
    const beat = Math.cos(4 * Math.PI * (cycle - 0.09 * gallop)) * (1 - swim)
    turnRate += (dh / dt - turnRate) * (1 - Math.exp(-22 * dt))
    grazeWeight += T.MathUtils.clamp((graze && speed < 0.01 ? 1 : 0) - grazeWeight, -dt * 2, dt * 2)
    const bend = T.MathUtils.clamp(turnRate / 3, -1, 1) * weight
    const dead = action === 'dead',
      fall = dead ? ease((elapsed - 0.09) / 0.68) : 0
    const heavy = action === 'heavy',
      hit = heavy || action === 'light'
    const reaction = hit
      ? ease(elapsed / (heavy ? 0.23 : 0.105)) *
        (1 - ease((elapsed - (heavy ? 0.23 : 0.105)) / (heavy ? 0.62 : 0.32))) *
        (heavy ? 1 : 0.46)
      : 0
    const down = upper(dead ? Math.min(elapsed, 0.77) : time % 5, grazeWeight, bend)
    if (dead && !fade) fade = dissolve(T, skin)
    if (fade) fade(dead ? 1 - ease((elapsed - 1.28) / 0.65) : 1)
    // 軀幹跟著腳下坡度，足底則各自貼齊落點的切平面。
    slope(floor, p.x, p.z, 0.24 * size)
    if (swim) tilt.slerp(level, swim)
    localTilt.setFromAxisAngle(axis, h)
    root.quaternion.copy(localTilt).invert().multiply(tilt).multiply(localTilt)
    if (dead) {
      bankTilt.copy(root.quaternion)
      root.quaternion.identity()
    }
    root.position.copy(base)
    root.position.y += base.z * (-2 * root.quaternion.x * root.quaternion.w)
    root.position.y -=
      (size / k) *
      (0.012 +
        0.036 * down +
        weight *
          (0.031 +
            0.012 * run -
            0.003 * gallop +
            (0.006 + 0.01 * run - 0.005 * gallop) * beat +
            0.006 * gallop * wave))
    back.rotation.x = 0.305 * down + 0.025 * weight * beat + 0.055 * gallop * wave
    back.rotation.y = 0.065 * bend
    if (reaction || fall) {
      root.position.y -= (size / k) * ((heavy ? 0.065 : 0.101) * reaction + 0.052 * fall)
      // sourceYaw 是來擊者相對於水豚正前方的角度。重擊時身體先於腳掌向後沉。
      const retreat = ((heavy ? 0.102 : 0.107) * reaction * size) / k
      root.position.x -= retreat * Math.sin(sourceYaw)
      root.position.z -= retreat * Math.cos(sourceYaw)
      back.rotation.x += (heavy ? 0.065 : 0.12) * reaction + 0.035 * fall
      back.rotation.y -= 0.13 * reaction
      neck.rotateX(-0.39 * reaction + 0.27 * fall)
      neck.rotateY(-0.34 * reaction + 0.54 * fall)
      head.rotateZ(0.52 * fall)
      head.rotateY(-0.43 * reaction + 0.2 * fall)
      head.rotateX((heavy ? 0.065 : 0.12) * reaction + 0.28 * fall)
    }
    if (action === 'alert') {
      const lift = ease(elapsed / 0.21) * (1 - ease((elapsed - 0.43) / 0.22))
      neck.rotateX(-0.31 * lift)
      head.rotateX(0.1 * lift)
      head.rotateY(0.22 * lift * Math.sin(elapsed * 9))
    }
    const attack = capyMoves[action]
    let paw = 0,
      open = 0
    if (attack) {
      const charge = action === 'capy_charge',
        t = elapsed - attack.wind,
        recovery = t - attack.strike
      const load = ease(elapsed / (charge ? 0.52 : 0.4)) * (1 - ease(charge ? (t + 0.065) / 0.18 : t / 0.1))
      const thrust = ease(t / (charge ? 0.14 : 0.1)) * (1 - ease(recovery / (charge ? 0.26 : 0.18)))
      const spent = ease(recovery / 0.2) * (1 - ease((recovery - 0.24) / (attack.recover - 0.24)))
      const shake = spent * Math.sin(14 * recovery)
      root.position.y -=
        (size / k) * ((charge ? 0.051 : 0.035) * load + (0.041 + 0.012 * Math.sin(11 * recovery)) * spent)
      root.position.z += (size / k) * ((charge ? -0.092 : -0.076) * load + (charge ? 0 : 0.065) * thrust)
      back.rotation.x += (charge ? 0.205 : -0.075) * load + 0.125 * spent
      neck.rotateX((charge ? 0.43 : -0.36) * load + (charge ? 0.16 : 0.34) * thrust + 0.33 * spent)
      head.rotateX((charge ? 0.21 : -0.08) * load + (charge ? -0.13 : -0.31) * thrust + 0.19 * spent)
      neck.rotateY((charge ? 0 : 0.31) * load + 0.25 * shake)
      head.rotateY((charge ? 0 : 0.36) * load + 0.38 * shake)
      if (charge) {
        // 前掌兩次抬高、前探、往後刨。接地前回到支撐點。
        if (elapsed >= 0.1 && elapsed < 0.8) paw = ((elapsed - 0.1) / 0.35) % 1
      } else open = ease((elapsed - 0.16) / 0.28) * (1 - ease((t - 0.015) / 0.085))
    }
    if (open && !jaw) jaw = lowerJaw(T, head, size / k)
    if (jaw) jaw(open)
    const stroke = (dead ? Math.min(elapsed, 0.77) : time) * 8
    if (swim) {
      neck.rotateX(-0.24 * swim)
      head.rotateX(0.09 * swim)
      root.position.y += (size / k) * swim * (0.015 + 0.008 * Math.sin(stroke * 2))
      back.rotation.y += 0.038 * swim * Math.sin(stroke)
    }
    for (const leg of legs) {
      const phase =
        (cycle +
          (leg.left === leg.front ? 0 : 0.5) +
          (!leg.front ? 0.14 * (1 - trot) * weight : 0) +
          (leg.left ? 0 : leg.front ? -0.43 : 0.43) * gallop) %
        1
      const swing = Math.max(0, (phase - stance) / (1 - stance))
      const { anchor, target, rest, foot } = leg
      if (fresh) {
        anchor.copy(rest).applyAxisAngle(axis, h).add(p)
        leg.rotation = h
        leg.done = false
      }
      // 跨過落地格或中途停步，用最後顯示的世界位置，避免倒退到上一步的錨點。
      if (!fresh && (speed < 0.01 || (leg.swing > 0 && swing === 0)) && !leg.done) {
        anchor.copy(leg.swing > 0.75 && gallop > 0.6 && speed > 0.01 ? target : foot)
        leg.rotation = leg.angle
      }
      leg.swing = swing
      if (swing < 0.1) leg.done = false
      if (speed >= 0.01 && swing > 0.1 * (1 - gallop) && !leg.done) {
        // 落點預留半個支撐期的路程。先離地再前送，落地前鎖定腳掌方向。
        const lead = advance > 0 ? (1 - phase + stance / 2) / advance : 0
        const turn = turnRate * dt * lead
        target
          .copy(rest)
          .applyAxisAngle(axis, h + turn)
          .add(p)
        target.x += dx * lead
        target.z += dz * lead
        const w =
          ease((swing - 0.12) / 0.76) * (1 - gallop) +
          gallop *
            (T.MathUtils.clamp((swing - 0.065) / 0.87, 0, 1) -
              Math.sin(2 * Math.PI * T.MathUtils.clamp((swing - 0.065) / 0.87, 0, 1)) * 0.038)
        const diff = h + turn - leg.rotation
        const rot = leg.rotation + w * Math.atan2(Math.sin(diff), Math.cos(diff))
        foot.lerpVectors(anchor, target, w)
        if (swing >= 0.88 + 0.1 * gallop) {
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
        size *
          weight *
          (0.05 + 0.01 * trot + 0.005 * run - 0.003 * gallop) *
          Math.pow(Math.sin(Math.PI * swing), 0.76)
      // 退步是相對於落腳點的偏移。不要把偏移寫回 foot，否則下一格會重複累加。
      let goal = foot
      if (heavy && !swim) {
        const slide = 0.044 * size * (ease(elapsed / 0.36) - ease((elapsed - 0.4) / 0.45))
        goal = paddle.copy(foot)
        goal.x -= slide * Math.sin(h + sourceYaw)
        goal.z -= slide * Math.cos(h + sourceYaw)
        goal.y = floor(goal.x, goal.z) + rest.y
      }
      if (paw && leg.front && leg.left && !swim) {
        const reach = 0.077 * size * Math.sin(2 * Math.PI * ease((paw - 0.19) / 0.62))
        goal = paddle.copy(foot)
        goal.x += reach * Math.sin(h)
        goal.z += reach * Math.cos(h)
        goal.y += 0.068 * size * Math.sin(Math.PI * paw)
      }
      if (dead) {
        foot.copy(rest).applyAxisAngle(axis, h).add(p)
        const relax = ease((elapsed - 0.33) / 0.41)
        foot.y += size * (0.0011 + 0.044 * relax)
        if (leg.front) {
          foot.z += size * 0.11 * ease((elapsed - 0.54) / 0.23) * Math.cos(h)
          foot.x += size * 0.11 * ease((elapsed - 0.54) / 0.23) * Math.sin(h)
        }
      }
      const ground = dead ? level : slope(floor, goal.x, goal.z, 0.05 * size)

      if (swim) {
        const phase = stroke + (leg.left === leg.front ? 0 : Math.PI)
        paddle.copy(rest)
        paddle.z += size * (0.105 * Math.sin(phase) - 0.035)
        paddle.applyAxisAngle(axis, h).add(p)
        paddle.y += size * (0.085 + 0.035 * Math.cos(phase))
        const strokeWeight = ease((swim - 0.22) / 0.78)
        foot.y += swim * 0.085 * size
        foot.lerp(paddle, strokeWeight)
        foot.y = Math.max(foot.y, floor(foot.x, foot.z) + rest.y + swim * 0.072 * size)
        ground.slerp(level, swim)
      }
      leg.solve(
        goal,
        leg.angle + swim * Math.atan2(Math.sin(h - leg.angle), Math.cos(h - leg.angle)),
        h,
        ground,
      )
    }
    g.updateMatrixWorld(true)
    const points = settle(540)
    if (dead) topple(points, elapsed)
    return cycle
  }
  function drive(dt, floor, graze, water, c) {
    let action = '',
      elapsed = c?.t || 0
    const move = capyMoves[c?.mv]
    if (move && ['wind', 'strike', 'recover'].includes(c.st)) {
      action = c.mv
      if (c.st !== 'wind') elapsed += move.wind
      if (c.st === 'recover') elapsed += move.strike
    } else if (c?.st === 'stag') action = c.anim
    else if (c?.st === 'dead') action = 'dead'
    else if (c?.phase === 'alert') action = 'alert'
    update(dt, floor, graze && !action, water, action, elapsed, c?.sourceYaw)
  }
  // 載入時先落在實際站面，避免分批載入時顯示原點靜姿。首個遊戲格重新取腳掌錨點。
  function place(floor, water) {
    drive(1 / 30, floor, false, water)
    x = undefined
  }
  return { update, drive, size, place }
}

// 用靜姿座標重配，UV 島兩岸與不同法線的重複點取得相同權重。
function rebind(T, skin, k) {
  const { position: p, skinIndex: si } = skin.geometry.attributes
  const sw = new T.Float32BufferAttribute(new Float32Array(4 * p.count), 4)
  skin.geometry.setAttribute('skinWeight', sw)
  const ids = Object.fromEntries(skin.skeleton.bones.map((o, i) => [o.name, i]))
  const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)))
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * k,
      y = (p.getY(i) + skin.parent.position.y) * k,
      z = p.getZ(i) * k
    const front = z > 0,
      side = x > 0 ? 'L' : 'R',
      leg = front ? 'front' : 'rear'
    const foot = ids[leg + (front ? 'Horselink' : 'Foot') + side],
      upper = ids[leg + 'Upr' + side]
    const trunk = ramp(z, -0.29, 0.08)
    const mask =
      ramp(Math.abs(x), 0.0, 0.14) *
      ramp(front ? z : -z, front ? 0.04 : 0.16, front ? 0.16 : 0.28) *
      ramp(z, 0.43, 0.26)
    const a = 1 - ramp(y, 0.048, 0.33),
      b = ramp(y, 0.05, 0.26) * (1 - ramp(y, 0.26, 0.43)) * 0.4
    const legMask = ramp(y, 0.1, 0.24) * mask + (1 - ramp(y, 0.1, 0.24)) * ramp(Math.abs(x), 0, 0.055)
    const neck = ramp(z, 0.17, 0.48)
    const bodyW = 1 - (a + b) * legMask
    const influences = [
      [foot, a * legMask],
      [upper, b * legMask],
      [ids.root, bodyW * (1 - trunk)],
      [ids.spine2, bodyW * trunk * (1 - neck)],
      [ids.head, bodyW * neck],
    ]
    influences.sort((a, b) => b[1] - a[1])
    for (let j = 0; j < 4; j++) {
      si.array[i * 4 + j] = influences[j][0]
      sw.array[i * 4 + j] = influences[j][1]
    }
  }
}

// 以靜姿共點縫合 UV 與硬邊，僅在局部張力過大時調整綁定點。
const coatCache = new WeakMap()
function coatMesh(T, skin, k) {
  const {
    index,
    attributes: { position: p, skinIndex: si, skinWeight: sw },
  } = skin.geometry
  const map = new Map(),
    nodes = [],
    ids = []
  for (let i = 0; i < p.count; i++) {
    const rest = new T.Vector3().fromBufferAttribute(p, i),
      key = rest.toArray().join()
    if (!map.has(key)) {
      map.set(key, nodes.length)
      nodes.push({ i, rest, copies: [], pin: (rest.y + skin.parent.position.y) * k < 0.04 })
    }
    const j = map.get(key)
    ids.push(j)
    nodes[j].copies.push(i)
  }
  // 建立共點邊表與鄰邊索引。第一輪依網格順序讀取，之後只重算有端點移動的鄰邊。
  const edges = [],
    seen = new Set(),
    adj = nodes.map(() => [])
  for (let i = 0; i < index.count; i++) {
    const a = ids[index.getX(i)],
      b = ids[index.getX(i % 3 === 2 ? i - 2 : i + 1)]
    const key = Math.min(a, b) * nodes.length + Math.max(a, b)
    if (seen.has(key)) continue
    seen.add(key)
    if (nodes[a].pin && nodes[b].pin) continue
    const j = edges.length
    edges.push({ a, b, max: nodes[a].rest.distanceToSquared(nodes[b].rest) * 1.34 ** 2 })
    adj[a].push(j)
    adj[b].push(j)
  }
  const n = nodes.length,
    pin = Uint8Array.from(nodes, (a) => +a.pin)
  const from = Uint32Array.from(edges, (e) => e.a),
    to = Uint32Array.from(edges, (e) => e.b),
    max = Float64Array.from(edges, (e) => e.max)
  const order = Uint32Array.from(edges.keys())
  const offset = new Uint32Array(n + 1),
    near = new Uint32Array(edges.length * 2)
  for (let i = 0; i < n; i++) {
    near.set(adj[i], offset[i])
    offset[i + 1] = offset[i] + adj[i].length
  }
  // 固定資料壓成連續陣列，每個共點只保留非零影響。UV 複本僅在寫回時展開。
  const rest = new Float64Array(3 * n),
    start = new Uint32Array(n + 1),
    weights = new Float32Array(n * 4),
    joint = new Uint16Array(n * 4),
    copyAt = new Uint32Array(n + 1),
    copies = new Uint16Array(p.count)
  for (let i = 0; i < n; i++) {
    const a = nodes[i]
    a.rest.toArray(rest, 3 * i)
    copies.set(a.copies, copyAt[i])
    copyAt[i + 1] = copyAt[i] + a.copies.length
    let end = start[i]
    for (let j = 4 * a.i; j < 4 * a.i + 4 && sw.array[j]; j++) {
      weights[end] = sw.array[j]
      joint[end++] = si.array[j]
    }
    start[i + 1] = end
  }
  return {
    y: skin.parent.position.y,
    si,
    sw,
    n,
    pin,
    from,
    to,
    max,
    order,
    offset,
    near,
    rest,
    start,
    weights,
    joint,
    copyAt,
    copies,
  }
}
function coat(T, skin, mesh) {
  const { n, pin, from, to, max, order, offset, near, rest, start, weights, joint, copyAt, copies } = mesh
  const { bones, boneInverses } = skin.skeleton
  const mats = bones.map(() => new T.Matrix4()),
    p = skin.geometry.attributes.position
  const pos = new Float64Array(3 * n),
    dirty = new Uint8Array(n),
    changed = new Uint8Array(n)
  const mark = new Uint32Array(order.length),
    list = new Uint32Array(order.length),
    temp = list.slice()
  let round = 0
  const mix = new T.Matrix4(),
    v = new T.Vector3()
  const elements = mats.map((m) => m.elements)
  function deform() {
    for (let i = 0; i < n; i++) {
      const d = i * 3,
        x = rest[d],
        y = rest[d + 1],
        z = rest[d + 2]
      let X = 0,
        Y = 0,
        Z = 0
      for (let j = start[i]; j < start[i + 1]; j++) {
        const w = weights[j],
          m = elements[joint[j]]
        X += w * (m[0] * x + m[4] * y + m[8] * z + m[12])
        Y += w * (m[1] * x + m[5] * y + m[9] * z + m[13])
        Z += w * (m[2] * x + m[6] * y + m[10] * z + m[14])
      }
      pos[d] = X
      pos[d + 1] = Y
      pos[d + 2] = Z
    }
  }
  function project(passes) {
    let active = order,
      count = order.length
    for (let pass = 0; pass < passes; pass++) {
      let written = 0
      const next = pass % 2 ? temp : list
      round++
      for (let j = 0; j < count; j++) {
        const id = active[j],
          a = from[id],
          b = to[id],
          u = 3 * a,
          t = 3 * b
        const dx = pos[u] - pos[t],
          dy = pos[u + 1] - pos[t + 1],
          dz = pos[u + 2] - pos[t + 2]
        const d = dx * dx + dy * dy + dz * dz
        // 1.418 倍啟動，拉回 1.246 倍，避免臨界邊反覆喚醒整圈鄰邊。
        if (d <= max[id] * 1.12) continue

        const delta = (1 - 0.93 * Math.sqrt(max[id] / d)) * (pin[a] || pin[b] ? 1 : 0.5)
        for (let end = 0; end < 2; end++) {
          const i = end ? b : a,
            step = end ? delta : -delta
          if (pin[i]) continue
          for (let h = offset[i]; h < offset[i + 1]; h++) {
            const e = near[h]
            if (mark[e] !== round) {
              mark[e] = round
              next[written++] = e
            }
          }
          pos[i * 3] += dx * step
          pos[i * 3 + 1] += dy * step
          pos[i * 3 + 2] += dz * step
          dirty[i] = 1
        }
      }
      if (!written) break
      active = next
      count = written
    }
  }
  function write() {
    for (let i = 0; i < n; i++) {
      if (!dirty[i] && !changed[i]) continue
      if (dirty[i]) {
        const e = mix.elements
        for (let j = start[i]; j < start[i + 1]; j++) {
          const w = weights[j],
            m = elements[joint[j]]
          if (j === start[i]) for (let l = 0; l < 16; l++) e[l] = w * m[l]
          else for (let l = 0; l < 16; l++) e[l] += w * m[l]
        }
        v.fromArray(pos, 3 * i).applyMatrix4(mix.invert())
      } else v.fromArray(rest, 3 * i)
      for (let j = copyAt[i]; j < copyAt[i + 1]; j++) p.setXYZ(copies[j], v.x, v.y, v.z)
      changed[i] = dirty[i]
    }
  }
  return function (passes) {
    for (let j = 0; j < mats.length; j++)
      mats[j].multiplyMatrices(bones[j].matrixWorld, boneInverses[j]).premultiply(skin.bindMatrixInverse)
    dirty.fill(0)
    deform()
    project(passes)
    write()
    p.needsUpdate = true
    return pos
  }
}

// 同一像素的所有面一起捨棄，保留深度寫入。陰影圖套用同一進度。
function dissolve(T, skin) {
  const original = skin.material,
    m = original.clone(),
    coverage = { value: 1 }
  skin.material = m
  m.transparent = false
  m.depthWrite = true
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, skinning: true })
  skin.customDepthMaterial = depth
  for (const material of [m, depth]) {
    const compile = material === m ? original.onBeforeCompile : depth.onBeforeCompile
    const key = material === m ? original.customProgramCacheKey() : depth.customProgramCacheKey()
    material.customProgramCacheKey = () => key + '-capy-coverage'
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer)
      const tag = '#include <clipping_planes_fragment>'
      if (!shader.fragmentShader.includes(tag)) throw Error('水豚溶解找不到裁切段')
      shader.uniforms.capyCoverage = coverage
      shader.fragmentShader =
        'uniform float capyCoverage;\n' +
        shader.fragmentShader.replace(
          tag,
          tag +
            '\nif(fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))>=capyCoverage)discard;\n',
        )
    }
  }
  return (value) => {
    m.opacity = depth.opacity = coverage.value = value
    skin.visible = value > 0
  }
}
