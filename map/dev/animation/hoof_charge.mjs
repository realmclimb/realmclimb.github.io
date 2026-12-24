// 四蹄攻擊只改近景骨架。原播放器下一格先還原，世界座標、膠囊與判傷時鐘均由戰鬥程式維護。
import clips from './hoof_clips.mjs'
import { ease } from './timing.mjs'

export function hoofCharge(T, m, skin) {
  const d = clips[m.sp],
    g = m.g,
    root = g.getObjectByName('root'),
    chest = g.getObjectByName('chest')
  const neck = g.getObjectByName(m.sp === 'deer' ? 'neck_01' : 'neck1')
  const group = d.bones.map((n) => g.getObjectByName(n))
  if (!root || !chest || !neck || group.some((b) => !b)) return null
  const animated = group.length - d.fixed.length,
    size = 7 + 4 * animated
  const Q = () => new T.Quaternion(),
    V = () => new T.Vector3()
  const p = V(),
    r = V(),
    s = V(),
    q = Q(),
    t = Q(),
    u = Q(),
    upper = Q(),
    inv = Q()
  const target = group.map(Q),
    rootQ = Q(),
    offset = V()
  let frame = -1,
    lastX,
    lastY,
    prev = '',
    key = '',
    distance = 0,
    brake = 0,
    ending = -1,
    leave = 0
  const heldRoot = Q(),
    heldOffset = V(),
    lastRoot = Q(),
    lastOffset = V()
  // 衝刺從後蹄推離、前蹄將要接地的步相開始。
  const running = 0.8,
    saved = group.map(Q),
    savedRoot = Q(),
    savedOffset = V()
  function remember() {
    root.getWorldQuaternion(savedRoot).premultiply(inv.copy(g.quaternion).invert())
    root.getWorldPosition(savedOffset).sub(g.position).applyQuaternion(inv)
    for (let i = 0; i < group.length; i++) saved[i].copy(group[i].quaternion)
  }
  const plant = contacts(T, m, skin, d.pads)
  function sample(data, v, w = 1) {
    const f = Math.min(1, Math.max(0, v)) * (data.length / size - 1)
    const a = Math.min(data.length / size - 2, Math.floor(f)),
      i = a * size,
      h = f - a
    p.fromArray(data, i).lerp(r.fromArray(data, i + size), h)
    offset.lerp(p, w)
    for (let j = -1; j < animated; j++) {
      const k = i + 7 + j * 4
      q.fromArray(data, k)
        .normalize()
        .slerp(t.fromArray(data, k + size).normalize(), h)
      const b = j < 0 ? rootQ : target[j]
      if (w === 1) b.copy(q)
      else b.slerp(q, w)
    }
  }
  function show(dt, stamp, amount, floor) {
    const c = m.cb,
      st = c.st,
      M = c.moves?.[c.mv]
    const gap = Math.hypot(lastX - m.X, lastY - m.Y)
    const reset = stamp !== frame + 1 || !(gap < 1.5)
    lastX = m.X
    lastY = m.Y
    frame = stamp
    if (reset) {
      brake = 0
      prev = ''
      ending = -1
    }
    const action =
      M &&
      (m.sp === 'deer'
        ? c.mv === 'deer_charge' || c.mv === 'deer_kick'
        : c.mv === 'ibex_ram' || c.mv === 'ibex_butt') &&
      (st === 'wind' || st === 'strike' || st === 'recover')
    if (!action || !amount) {
      // 出招到一半被打斷、打死：這裡一放手，底下的片段還帶著整段前移，身體會往前瞬移七十公分再退回來。用 0.22 秒慢慢放
      if (prev && !reset && (st === 'stag' || st === 'dead')) {
        leave = 1
        lastRoot.copy(heldRoot)
        lastOffset.copy(heldOffset)
      }
      if (leave > 0 && amount && !reset) {
        leave = Math.max(0, leave - dt / 0.22)
        const k = ease(leave) * amount
        root.parent.getWorldQuaternion(inv).invert()
        root.quaternion.slerp(q.copy(g.quaternion).multiply(lastRoot).premultiply(inv), k)
        s.copy(lastOffset).applyQuaternion(g.quaternion).add(g.position)
        root.position.lerp(root.parent.worldToLocal(s), k)
        g.updateMatrixWorld(true)
      } else leave = 0
      if (amount) remember()
      prev = ''
      return
    }
    leave = 0
    const speed = reset ? 0 : gap / Math.max(0.001, dt)
    const start = prev === '' || key !== c.mv || (st === 'wind' && prev !== 'wind')
    if (start) {
      distance = 0
      brake = 0
      ending = -1
    }
    key = c.mv
    const wind = c.wind || M.wind
    const at = st === 'wind' ? c.t - wind : st === 'strike' ? c.t : M.strike + c.t
    const lead = st === 'wind' ? ease(c.t / 0.36) : 1
    let w = amount
    if (st === 'recover') w *= ease(((c.rec || M.recover) - c.t) / 0.44)
    if (M.shape === 'line') {
      if (st === 'wind') {
        sample(d.load, c.t / wind)
        const f = ease(1 + at / 0.115)
        if (f) sample(d.run, running, f)
      } else {
        const delta = reset ? M.dash * Math.min(1, at / M.strike) : gap
        if (st === 'strike' || (prev === 'strike' && st === 'recover')) distance += delta
        sample(d.run, (running + distance / d.length) % 1)
        if (st === 'strike' && speed >= 2) {
          ending = -1
          brake = 0
        }
        if (ending < 0 && (st === 'recover' || (st === 'strike' && c.t > 0 && speed < 2))) ending = at
        if (ending >= 0) {
          brake = Math.max(0, at - ending + dt)
          sample(d.brake, brake / 0.49, ease(brake / 0.132))
        }
      }
    } else {
      const hit = m.sp === 'deer' ? 0.588 : 0.58
      const f =
        at < M.at
          ? (hit * (at + wind)) / (M.at + wind)
          : hit + ((1 - hit) * (at - M.at)) / (M.strike + (c.rec || M.recover) - M.at)
      sample(m.sp === 'deer' ? d.kick : d.butt, f)
    }
    // 岩羊衝撞煞停時身體原本壓到站姿的七成三、四腿收在肚子下，看起來像被壓扁。衝刺尾段起漸漸抬高，兩隻前蹄先踩實撐住、後蹄再跟上，站穩才還回去
    if (m.sp === 'ibex' && M.shape === 'line' && st !== 'wind') offset.y += 0.07 * ease((at - M.strike + 0.16) / 0.2) * (1 - ease((at - M.strike - 0.1) / 0.22))
    for (let i = 0; i < d.fixed.length; i++) target[animated + i].fromArray(d.fixed[i]).normalize()
    if (lead < 1) {
      if (reset) remember()
      rootQ.slerp(savedRoot, 1 - lead)
      offset.lerp(savedOffset, 1 - lead)
      for (let i = 0; i < group.length; i++) target[i].slerp(saved[i], 1 - lead)
    }
    prev = st
    if (w <= 0) return
    // 頸部保留命中時原片上挑，先消去被替換的胸骨朝向，再讓胸口帶動一小段。
    chest.getWorldQuaternion(upper)
    root.parent.getWorldQuaternion(inv).invert()
    q.copy(g.quaternion).multiply(rootQ).premultiply(inv)
    root.quaternion.slerp(q, w)
    s.copy(offset).applyQuaternion(g.quaternion).add(g.position)
    root.parent.worldToLocal(s)
    root.position.lerp(s, w)
    for (let i = 0; i < group.length; i++) group[i].quaternion.slerp(target[i], w)
    heldRoot.copy(rootQ)
    heldOffset.copy(offset)
    chest.getWorldQuaternion(u).invert().multiply(upper)
    t.identity().slerp(u, 0.8)
    neck.quaternion.premultiply(t)
    plant(
      dt,
      floor,
      w,
      st,
      at,
      brake,
      speed,
      lead,
      M.shape === 'line' && st === 'strike' && ending < 0 ? (running + distance / d.length) % 1 : -1,
      reset || start,
    )
  }
  return show
}

// 用原始蒙皮的蹄底取樣，避免只鎖踝骨而讓蹄尖在踝骨下方滑行。
function contacts(T, m, skin, pads) {
  const { bones, boneInverses } = skin.skeleton
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion()
  const limbs = pads.map(([top, end, ids]) => {
    const a = m.g.getObjectByName(top),
      c = m.g.getObjectByName(end),
      b = c.parent
    const points = ids.map((id) => {
      const v = V().fromBufferAttribute(position, id).applyMatrix4(skin.bindMatrix)
      let sum = 0
      const parts = []
      for (let i = 4 * id; i < 4 * id + 4; i++) {
        const w = skinWeight.array[i]
        if (!w) continue
        const k = skinIndex.array[i]
        sum += w
        parts.push({ bone: bones[k], w, p: v.clone().applyMatrix4(boneInverses[k]) })
      }
      for (const p of parts) p.w /= sum
      return { parts, point: V(), base: false }
    })
    const joints = []
    for (let k = b; k !== a.parent; k = k.parent) joints.push({ b: k, l: V() })
    const memory = [...joints.map((e) => e.b), c].map((b) => ({ b, q: Q() }))
    return { a, c, points, joints, memory, locked: false, anchor: V(), center: V(), slack: V() }
  })
  // 每節以腳踝為槓桿解最小轉角。阻尼防止腿伸直時膝蓋反折。
  const F = V(),
    v = V(),
    delta = V(),
    tip = V(),
    axis = V(),
    pull = V(),
    target = V()
  const q = Q(),
    endQ = Q(),
    basis = Q()
  const mat = new T.Matrix3(),
    tmpMatrix = new T.Matrix4()
  function adjust(f, passes) {
    const { a, c, joints } = f
    endQ.setFromRotationMatrix(tmpMatrix.extractRotation(c.matrixWorld))
    target.setFromMatrixPosition(c.matrixWorld).add(delta)
    for (let it = 0; it < passes; it++) {
      tip.setFromMatrixPosition(c.matrixWorld)
      let xx = 0.002,
        yy = 0.002,
        zz = 0.002,
        xy = 0,
        xz = 0,
        yz = 0
      for (let j = 0; j < joints.length; j++) {
        const e = joints[j],
          l = e.l.setFromMatrixPosition(e.b.matrixWorld).sub(tip).negate()
        xx += l.y * l.y + l.z * l.z
        yy += l.x * l.x + l.z * l.z
        zz += l.x * l.x + l.y * l.y
        xy -= l.x * l.y
        xz -= l.x * l.z
        yz -= l.y * l.z
      }
      mat.set(xx, xy, xz, xy, yy, yz, xz, yz, zz).invert()
      pull.subVectors(target, tip).applyMatrix3(mat)
      for (let j = 0; j < joints.length; j++) {
        const e = joints[j],
          b = e.b
        basis.setFromRotationMatrix(tmpMatrix.extractRotation(b.parent.matrixWorld)).invert()
        axis.crossVectors(e.l, pull).applyQuaternion(basis)
        const n = axis.length()
        if (n > 1e-6) b.quaternion.premultiply(q.setFromAxisAngle(axis.divideScalar(n), Math.min(0.16, n)))
      }
      a.updateMatrixWorld(true)
      c.quaternion
        .copy(basis.setFromRotationMatrix(tmpMatrix.extractRotation(c.parent.matrixWorld)).invert())
        .multiply(endQ)
      c.updateMatrixWorld(true)
      if (tip.setFromMatrixPosition(c.matrixWorld).distanceToSquared(target) < 1e-7) break
    }
  }
  // 坡面上比較蹄緣各點的離地高度，避免前緣穿入上坡或後緣陷進下坡。
  let dx = 0,
    dz = 0
  function relative(p) {
    return p.y - (p.x - m.g.position.x) * dx - (p.z - m.g.position.z) * dz
  }
  function read(f) {
    let low = Infinity
    f.center.set(0, 0, 0)
    for (let i = 0; i < f.points.length; i++) {
      const { parts: j, point } = f.points[i]
      F.set(0, 0, 0)
      for (let k = 0; k < j.length; k++) {
        const a = j[k]
        F.addScaledVector(v.copy(a.p).applyMatrix4(a.bone.matrixWorld), a.w)
      }
      low = Math.min(low, relative(F))
      point.copy(F)
    }
    let count = 0
    for (let i = 0; i < f.points.length; i++) {
      const sample = f.points[i]
      if (!f.locked) sample.base = relative(sample.point) - low < 0.018
      if (sample.base) {
        f.center.add(sample.point)
        count++
      }
    }
    f.center.multiplyScalar(1 / Math.max(1, count))
    return low
  }
  const { length, contacts: touch } = clips[m.sp]
  const order = [0.66, 0.22, 0.44, 0]
  let travel = 0,
    time = -99,
    was = ''
  return function (dt, floor, amount, st, at, brake, speed, lead, cycle, begin) {
    const g = m.g
    g.updateMatrixWorld(true)
    let minimum = Infinity
    const deck = Math.abs(m.y - floor(g.position.x, g.position.z)) > 0.04
    const { x, z } = g.position
    dx = deck ? 0 : floor(x + 0.5, z) - floor(x - 0.5, z)
    dz = deck ? 0 : floor(x, z + 0.5) - floor(x, z - 0.5)
    if (Math.abs(dx) > 0.7) dx = 0
    if (Math.abs(dz) > 0.7) dz = 0
    const fresh = begin || at < time || at - time > 0.12 || (was === 'recover' && st !== 'recover')
    travel = fresh ? 0 : travel + speed * dt
    // 後蹬兩腿在命中時必須伸到位。直衝起步前把濾波權重交還給位移驅動的片段。
    const line = m.cb.moves[m.cb.mv].shape === 'line'
    const kick = m.sp === 'deer' && !line
    let blend = cycle >= 0 || fresh ? 0 : Math.exp(-dt * 20) * ease(amount * 7)
    if (kick) blend *= ease((Math.abs(at) - 0.035) / 0.12)
    if (line && st === 'wind') blend *= ease(-at / 0.056)
    for (let i = 0; i < 4; i++) {
      const f = limbs[i]
      if (fresh) f.locked = false
      const low = read(f),
        mid = f.center
      const land = deck ? m.y : floor(mid.x, mid.z) - (mid.x - x) * dx - (mid.z - z) * dz
      const h = low - land
      if (fresh) {
        f.anchor.copy(mid)
        f.locked = false
        f.lift = 0
        f.slack.set(0, 0, 0)
      }
      delta.subVectors(f.anchor, mid)
      delta.y = 0
      const stride = delta.length(),
        side = i === 0 || i === 3
      // 起步／收招先後移交支撐，不能同時把四蹄抬出地面。遭遇追擊減速時，最後幾步按實距切換支撐端。
      const a = st === 'wind' ? lead : st === 'recover' ? amount : 1
      let lift = 0,
        support = false
      if (a < 1) {
        if (i >= 2) {
          support = i === 2 ? a < 0.43 && (st === 'wind' || a > 0.12) : a >= 0.43
          lift =
            st === 'recover' && i === 2 && a < 0.12
              ? 0.046 * ease(a / 0.05)
              : support
                ? 0
                : 0.055 *
                  (i === 2
                    ? ease((a - 0.43) / 0.26) * ease((1 - a) / 0.23)
                    : ease((0.43 - a) / 0.19) * ease(a / 0.15))
        } else {
          const phase = side ? 0.45 : 0.28
          lift = 0.067 * ease((a - Math.max(0, phase - 0.405)) / 0.21) * ease((phase + 0.41 - a) / 0.255)
        }
      }
      if (st === 'wind' && speed > 1.25) {
        const slot = travel % 0.88
        const z = (slot + order[i]) % 0.88
        support = z < 0.22 && (h < 0.06 || f.locked)
        lift = !support && h > 0.06 ? 0.045 : 0.07 * ease((z - 0.172) / 0.164) * ease((0.915 - z) / 0.166)
      }
      if (st === 'wind' && a === 1 && at > -0.09 && at < -0.031 && line && i === 2) support = true
      if (brake > 0 && brake < 0.155) {
        support = i === 3 && brake > 0.058
        lift = support ? 0 : (side ? 0.07 : 0.05) * ease(brake / 0.05) * ease((0.155 - brake) / 0.076)
      }
      if (m.sp === 'ibex' && line && brake > 0.03 && a >= 0.999) {
        support = i < 2 ? brake > (side ? 0.03 : 0.055) : brake > (side ? 0.06 : 0.12)
        if (support) lift = 0
      }
      if (cycle >= 0) {
        const reach = Math.abs((((cycle - touch[i] + 1.5) % 1) - 0.5) * length)
        support = reach <= 0.365
        if (!support && speed > 10) lift = 0.048 * ease((reach - 0.305) / 0.111)
      }
      if (f.locked && stride > 0.063 && h < 0.03 && speed < 10 && !support) f.lift = 0.046
      else f.lift = Math.max(0, f.lift - dt * 0.77)
      lift = support ? 0 : Math.max(lift, f.lift)
      if (support && f.locked && stride > 0.144) {
        lift = 0.044
        support = false
      }
      if (!support && (h > 0.035 || lift > 0.024 || stride > (speed > 10 ? 0.15 : 0.086))) f.locked = false
      // 後蹬：撐著的蹄放開之後，離原片的距離在零點一秒左右還完，不在出腳那一格跳二、三十公分
      if (kick && st === 'recover') f.slack.set(0, 0, 0)
      if (kick && !f.locked) delta.copy(f.slack.multiplyScalar(Math.exp(-dt * 24))), (delta.y = 0)
      else if (!f.locked) delta.set(0, 0, 0)
      else if (kick && st === 'wind') (f.slack.x = delta.x), (f.slack.z = delta.z)
      const ground = 0.003
      const weight = ease(amount * 8)
      delta.y = support
        ? ground - h
        : lift > 0
          ? Math.max(0, lift - h)
          : (ground - h) * ease((0.035 - h) / 0.016)
      // 煞停的前蹄兩三格內踩到地，不是一格拉下去
      if (m.sp === 'ibex' && line && brake > 0 && support) delta.y *= ease((brake - (i < 2 ? (side ? 0.01 : 0.035) : side ? 0.04 : 0.1)) / 0.075)
      if (kick) {
        if (support && st === 'wind') f.slack.y = delta.y
        else if (!support) delta.y += f.slack.y
      }
      delta.y += dx * delta.x + dz * delta.z
      delta.multiplyScalar(weight)
      let floorNow = low
      if (delta.lengthSq() > 1e-7) {
        delta.clampLength(0, support ? 0.24 : 0.125)
        adjust(f, support ? 6 : 4)
        floorNow = read(f)
      }
      // 換支撐時限制局部關節折返；高速衝刺照已烘焙的實距取樣。
      for (let j = 0; j < f.memory.length; j++) {
        const entry = f.memory[j]
        entry.b.quaternion.slerp(entry.q, blend)
      }
      if (blend > 0) {
        f.a.updateMatrixWorld(true)
        const gap = read(f) - land
        // 平滑後再一次按同一片蹄底接地，限制每次修正，免得最後一格把關節硬拉回。
        if (f.locked && floorNow - land < 0.026) {
          delta.subVectors(f.anchor, mid)
          delta.y = ground - gap
        } else {
          delta.set(
            0,
            (support || brake > 0) && floorNow - land < 0.026
              ? Math.max(-0.046, ground - gap)
              : Math.max(0, Math.min(floorNow - land, 0.049) - gap),
            0,
          )
        }
        delta.clampLength(0, 0.056).multiplyScalar(weight)
        if (delta.lengthSq() > 1e-6) adjust(f, 3)
        floorNow = read(f)
      }
      for (let j = 0; j < f.memory.length; j++) f.memory[j].q.copy(f.memory[j].b.quaternion)
      minimum = Math.min(minimum, floorNow - land)
      if (!f.locked) f.anchor.copy(mid)
      f.locked = floorNow - land < 0.026
    }
    if (minimum < 0.001) {
      const root = g.getObjectByName('root')
      root.getWorldPosition(v)
      v.y += Math.min(0.046, 0.002 - minimum) * ease(amount * 4)
      root.position.copy(root.parent.worldToLocal(v))
    }
    time = at
    was = st
  }
}
