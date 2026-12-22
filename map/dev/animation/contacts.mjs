import { wolf, bone } from './species.mjs'
import { foreleg } from './foreleg.mjs'
import { wrap, ease } from './timing.mjs'
// 四足模型在原點、正向 +Z 的靜止姿勢建立一次。使用遊戲相同的 r128。
export function wolfPads(T, root, skin, species = wolf) {
  const { pads } = species
  const V = T.Vector3
  // 獨立測量蒙皮，r128 的 getX 等方法讀到的仍是原始整數。
  const { skinIndex, skinWeight, position } = skin.geometry.attributes
  const { bones, boneInverses } = skin.skeleton
  const feet = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'].map((role, i) => {
    const spec = species.feet[role],
      front = i < 2
    const toe = bone(root, spec.toe)
    const wrist = spec.wrist ? bone(root, spec.wrist) : toe.parent
    const link = spec.link ? bone(root, spec.link) : front ? wrist : wrist.parent
    const knee = spec.knee ? bone(root, spec.knee) : link.parent
    const hip = spec.hip ? bone(root, spec.hip) : knee.parent
    return { name: spec.toe, front, toe, wrist, link, knee, hip, probes: [], low: Infinity }
  })
  function vertex(sample, out) {
    // 骨骼世界矩陣為仿射，依原權重順序累加，省去每筆權重來回寫入暫存向量。
    const weights = sample.weights
    let x = 0, y = 0, z = 0
    for (let i = 0; i < weights.length; i++) {
      const b = weights[i], e = b.bone.matrixWorld.elements, p = b.p
      x += (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) * b.w
      y += (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) * b.w
      z += (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]) * b.w
    }
    return out.set(x, y, z)
  }
  for (let i = 0; i < position.count; i++) {
    const p = new V().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix)
    const weights = []
    let sum = 0
    for (let j = 0; j < 4; j++) {
      const k = skinIndex.array[i * 4 + j],
        w = skinWeight.array[i * 4 + j]
      if (!w) continue
      sum += w
      weights.push({ bone: bones[k], p: p.clone().applyMatrix4(boneInverses[k]), w })
    }
    for (const b of weights) b.w /= sum
    const sample = { weights, i }
    const v = vertex(sample, new V())
    if (v.y > pads.maxY) continue
    const f = feet[(v.z > 0 ? 0 : 2) + (v.x > 0 ? 0 : 1)]
    f.low = Math.min(f.low, v.y)
    sample.bind = v
    f.probes.push(sample)
  }
  for (const f of feet) {
    f.probes = f.probes.filter((s) => s.bind.y < f.low + pads.thickness)
    if (!f.probes.length) throw Error(f.name)
    f.center = f.toe.getWorldPosition(new V()).z
  }
  const tmp = new V()
  function bottom(f) {
    let y = Infinity
    const probes = f.probes
    for (let i = 0; i < probes.length; i++) y = Math.min(y, vertex(probes[i], tmp).y)
    return y
  }
  function minY() {
    return Math.min(bottom(feet[0]), bottom(feet[1]), bottom(feet[2]), bottom(feet[3]))
  }
  return { feet, bottom, minY, vertex }
}
// 對應承重窗。邊界內逐漸加權，跨過週期末端不重設落點。
// 校正檔的 floor 取全周期最低點。為保留彎膝餘裕，按片段減掉足底與根節點的基準差。
export function padHeight(name, clip, species = wolf) {
  const { clips, height } = species
  const offset =
    name === clips.run ? height.runOffset : name === clips.walk ? height.walkOffset : height.offset
  return clip.floor - offset
}
// 自己踏步時，腳離原位最遠幾公尺
const REACH = 0.45
const flat = () => 0
const unit = (x) => Math.max(-1, Math.min(1, x))
export function contacts(T, rig) {
  const V = T.Vector3,
    Q = T.Quaternion
  const v = new V(),
    a = new V(),
    b = new V(),
    c = new V(),
    dir = new V(),
    pole = new V(),
    elbow = new V(),
    goal = new V()
  const up = new V(0, 1, 0),
    normal = new V(),
    forward = new V()
  const q = new Q(),
    inv = new Q(),
    turn = new Q(),
    wristQ = new Q(),
    toeQ = new Q(),
    linkQ = new Q(),
    plane = new Q()
  const pos = (o, v) => v.setFromMatrixPosition(o.matrixWorld)
  const world = readRotation(T)
  const { pads, shoulder } = rig.species ?? wolf
  const ahead = rig.ahead || 0
  const adjust = shoulder && foreleg(T, shoulder)
  const states = rig.feet.map((f) => {
    const chain = [...new Set([f.hip.parent, f.hip, f.knee, f.link, f.wrist, f.toe])]
    const basis = f.probes.reduce((avg, s) => avg.add(s.bind), new V()).divideScalar(f.probes.length)
    return {
      f,
      chain,
      rest: f.hip.parent.position.clone(),
      glide: 0,
      base: chain.map((b) => b.quaternion.clone()),
      basis,
      link: f.link.getWorldQuaternion(new Q()),
      anchor: new V(),
      p: new V(),
      source: new V(),
      active: false,
      free: 0, // 1＝這隻腳由自己的步子帶（側移、後退、轉身），0＝照原片
      fly: false,
      air: 0,
      up: 0,
      flat: 1,
      hold: new V(),
      land: new V(),
      stretch: 0,
      locked: false,
      releasing: false,
      easing: false,
      gap: 0,
      pitch: 0,
      toePitch: 0,
      weight: 0,
      drift: 0,
    }
  })
  function orient(o, rotation) {
    world(o.parent, inv).invert()
    o.quaternion.multiplyQuaternions(inv, rotation)
    o.updateMatrixWorld(true)
  }
  function point(o, from, to) {
    turn.setFromUnitVectors(from.normalize(), to.normalize())
    world(o, q).premultiply(turn)
    orient(o, q)
  }
  // 只動旋轉。由來源的彎曲平面決定肘膝方向，不改骨長。
  // 側移、轉身時腿偏離原片很多，直接投影彎曲面會在某一格翻到另一側：先把整條腿轉向目標再彎。
  // 腿快伸直、看不出彎向時，前肢肘朝後、後肢膝朝前。
  function solve(f, goal) {
    pos(f.hip, a)
    pos(f.link, c)
    point(f.hip, v.subVectors(c, a), dir.subVectors(goal, a))
    pos(f.knee, b)
    pos(f.link, c)
    const l = a.distanceTo(b),
      m = b.distanceTo(c)
    dir.subVectors(goal, a)
    const d = Math.min(l + m - 0.00001, Math.max(Math.abs(l - m) + 0.00001, dir.length()))
    dir.normalize()
    pole.subVectors(b, a)
    pole.addScaledVector(forward, (f.front ? -0.15 : 0.15) * l)
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const x = (l * l - m * m + d * d) / (2 * d)
    elbow
      .copy(dir)
      .multiplyScalar(x)
      .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - x * x)))
    point(f.hip, b.sub(a), v.copy(elbow))
    point(f.knee, pos(f.link, c).sub(pos(f.knee, b)), dir.multiplyScalar(d).sub(elbow))
    orient(f.link, linkQ)
  }
  // 同時量掌墊前後半部。高度按每個取樣點的局部地面求得。
  function measure(s, height) {
    const p = s.p.setScalar(0)
    let low = Infinity,
      front = 0,
      rear = 0,
      z1 = 0,
      z2 = 0,
      n = 0,
      m = 0
    const probes = s.f.probes
    for (let i = 0; i < probes.length; i++) {
      const probe = probes[i]
      rig.vertex(probe, v)
      p.add(v)
      const y = v.y - height(v.x, v.z)
      low = Math.min(low, y)
      if (probe.bind.z >= s.basis.z) {
        front += y
        z1 += v.dot(forward)
        n++
      } else {
        rear += y
        z2 += v.dot(forward)
        m++
      }
    }
    p.divideScalar(n + m)
    s.gap = low
    s.pitch = (Math.atan2(front / n - rear / m, z1 / n - z2 / m) * 180) / Math.PI
  }
  function restore() {
    for (let i = 0; i < states.length; i++) {
      const s = states[i]
      if (s.active) {
        for (let j = 0; j < s.chain.length; j++) s.chain[j].quaternion.copy(s.base[j])
        s.f.hip.parent.position.copy(s.rest)
        s.active = false
      }
    }
  }
  function reset() {
    restore()
    for (let i = 0; i < states.length; i++) {
      states[i].locked = states[i].releasing = states[i].easing = false
      states[i].weight = states[i].free = states[i].stretch = 0
      states[i].fly = false
    }
  }
  // 自己的步子：踩著就釘在地上；抬起後照剩下的節拍擺到落點。落點＝承重一半時腳剛好在身體正下方原位的那一點，
  // 用身體與轉身的速度往前推，所以起腳、落地那一刻腳對地面都是靜止的，方向中途改變也只是換落點。
  function swing(s, window, d, step, i, yaw) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw), vel = step.vel[i]
    const left = 1 - d, out = window && d > window.duty
    if (!s.fly && out && left > 0.3 * (1 - window.duty)) {
      s.fly = true
      s.air = 0
    }
    const rate = Math.max(0.5, step.rate), duty = window ? window.duty : 1
    const z = s.basis.z + ahead
    s.land.set(rig.root.position.x + cs * s.basis.x + sn * z, 0, rig.root.position.z - sn * s.basis.x + cs * z)
    if (s.fly) {
      const was = s.air / (s.air + (out ? left : 0) + step.rate * step.dt || 1)
      s.air += step.rate * step.dt
      const now = out ? s.air / (s.air + left) : 1
      // 落點離原位也有上限：急轉時算出來的一步可以有一公尺寬，兩條前腿會交叉
      const half = duty / 2 / rate
      s.land.addScaledVector(vel, Math.min(half, REACH / Math.max(1e-6, vel.length())) + (out ? left : 0) / rate)
      s.hold.lerp(s.land, 1 - (1 - ease(now)) / Math.max(1e-6, 1 - ease(was)))
      // 掌面落地前先放平，抬起後才慢慢勾起來
      s.flat = Math.max(1 - ease(now / 0.4), ease((now - 0.5) / 0.5))
      s.up = (0.03 + Math.min(0.15, (0.3 * vel.length()) / rate)) * Math.sin(Math.PI * now) ** 2
      if (!out) s.fly = false
      s.stretch = 0
    } else {
      s.up = 0
      s.flat = 1
      // 身體轉得比換腳還快時，踩著的腳離原位太遠會搆不到地、整條腿被吊起來。到極限就貼地跟著走
      const x = s.hold.x - s.land.x, y = s.hold.z - s.land.z, far = Math.hypot(x, y)
      if (far > REACH) (s.hold.x = s.land.x + (x * REACH) / far), (s.hold.z = s.land.z + (y * REACH) / far)
      const reach = (vel.length() * duty) / 2 / step.base
      s.stretch = reach > 0.02 ? ((s.land.x - s.hold.x) * vel.x + (s.land.z - s.hold.z) * vel.z) / vel.length() / Math.max(0.12, reach) : 0
    }
  }
  const flying = () => states.some((s) => s.free && s.fly)
  // 踩著的腳落在身體後面多遠（1＝該抬腳了）：超過就把節拍加快，最多兩倍
  const stretch = () => Math.min(2, Math.max(1, ...states.map((s) => s.free * s.stretch)))
  // clip 來自逐腳校正。phase 為 [0,1)，stride 是目標與原始前後行程比。
  // way：每隻腳的步向量（世界座標，長度＝步幅比例）。側移、後退、轉身時把原片的前後跨距換過去。
  function apply(clip, phase, stride = 1, height = flat, blend = 1, running = false, way = null, step = null) {
    rig.root.updateMatrixWorld(true)
    world(rig.root, q)
    forward.set(0, 0, 1).applyQuaternion(q)
    forward.y = 0
    forward.normalize()
    const yaw = Math.atan2(forward.x, forward.z)
    for (let j = 0; j < states.length; j++) {
      const s = states[j],
        f = s.f,
        window = clip?.feet[f.name]
      const d = window ? wrap(phase - window.start) : 0
      const u = window ? d / window.duty : 0
      // 站定時四掌全鎖，一起步就換成步態的承重窗，權重會從 1 掉到 0。最快六格鬆完，腳才不會瞬移半公尺
      const weight = Math.max(blend * (window ? ease(Math.min(u, 1 - u) / 0.19) : 1), s.weight - 0.17)
      const planted = weight > 0.999
      // 沒有承重窗的招式（撲擊預備、落地），權重往下放時錨點要留著慢慢鬆手。原本一低於 1 就改錨到現在的位置，腳單格跳 40 公分。
      const easing = weight > 0 && weight <= s.weight && (s.locked || s.easing)
      s.weight = weight
      s.active = true
      s.rest.copy(f.hip.parent.position)
      s.glide = 0
      for (let i = 0; i < s.chain.length; i++) s.base[i].copy(s.chain[i].quaternion)
      const front = running && !way && f.front && adjust && window
      if (front) adjust(f, window, phase, stride, forward, blend)
      measure(s, height)
      s.source.copy(s.p)
      const dz = v.subVectors(s.p, rig.root.position).dot(forward) - s.basis.z - ahead
      if (way) s.source.addScaledVector(forward, -dz).addScaledVector(way[j], stride * dz)
      else if (!front) s.source.addScaledVector(forward, (stride - 1) * dz)
      if (!s.locked && !easing && (!s.releasing || u < 0.5 || !weight)) s.anchor.copy(s.source)
      s.releasing = !!weight && u > 0.5
      s.easing = easing
      s.locked = planted
      if (step) {
        const free = step.free ? 1 : 0
        // 踩著時兩套落點相同，可以直接換；半空中才慢慢換
        if (planted && !s.fly) s.free = free
        else s.free += Math.max(-step.dt * 7, Math.min(step.dt * 7, free - s.free))
        if (s.free) swing(s, window, d, step, j, yaw)
        else s.fly = false
      }
      const flat = weight + (s.flat - weight) * s.free
      if (flat > 0) {
        const px = s.source.x,
          pz = s.source.z
        normal
          .set(
            height(px - 0.05, pz) - height(px + 0.05, pz),
            0.1,
            height(px, pz - 0.05) - height(px, pz + 0.05),
          )
          .normalize()
        plane.setFromAxisAngle(up, yaw).premultiply(turn.setFromUnitVectors(up, normal))
        // 先解腕再算趾的局部角度，避免把父骨旋轉疊加兩次。
        world(f.wrist, wristQ).slerp(plane, flat)
        world(f.toe, toeQ).slerp(plane, flat)
        orient(f.wrist, wristQ)
        orient(f.toe, toeQ)
      }
      world(f.link, linkQ)
      // 原片在擺腿時把跗骨整支抬起來；落點換了方向還照抄，膝蓋會被擠到貼著髖部再彈開
      if (s.free && !f.front) linkQ.slerp(plane.setFromAxisAngle(up, yaw).multiply(s.link), 0.9 * s.free)
      // 擺腿不因骨盆壓低而貼著地面前掃，離地高度仍由片段控制。
      const lift =
        window && d > window.duty ? Math.sin((Math.PI * (d - window.duty)) / (1 - window.duty)) : 0
      let yTarget = Math.max(pads.clearance + pads.swing * lift * lift * blend, s.gap * (1 - weight))
      s.source.lerp(s.anchor, weight)
      if (s.free) {
        s.source.x += (s.hold.x - s.source.x) * s.free
        s.source.z += (s.hold.z - s.source.z) * s.free
        // 離地高度也由這一步決定：原片的腳這時可能還在別處的半空，照抄會在落地那幾格從高處掉下來
        yTarget += (pads.clearance + s.up - yTarget) * s.free
        s.anchor.x = s.source.x
        s.anchor.z = s.source.z
      } else s.hold.copy(s.source)
      for (let i = 0; i < 4; i++) {
        measure(s, height)
        v.set(s.source.x - s.p.x, yTarget - s.gap, s.source.z - s.p.z)
        if (v.lengthSq() < 1e-9) break
        goal.copy(pos(f.link, c)).add(v)
        // 前肢整體朝向目標，剩餘距離由肩胛沿胸廓滑移，避免鎖腳再折肘。
        if (front) {
          pos(f.hip, a)
          dir.subVectors(goal, a)
          v.subVectors(c, a)
          point(f.hip, v, dir)
          orient(f.link, linkQ)
          pos(f.link, c)
          v.subVectors(goal, c)
          world(f.hip.parent.parent, inv).invert()
          f.hip.parent.position.add(
            v.applyQuaternion(inv).divideScalar(f.hip.parent.parent.getWorldScale(b).x),
          )
          f.hip.parent.position
            .sub(s.rest)
            .clampLength(0, shoulder.glide / b.x)
            .add(s.rest)
          s.glide = f.hip.parent.position.distanceTo(s.rest) * b.x
          f.hip.parent.updateMatrixWorld(true)
          // 混合步態或地面落差超過肩胛餘裕，才用雙節解剩餘誤差。
          if (s.glide >= shoulder.glide - 0.00001) solve(f, goal)
        } else solve(f, goal)
      }
      measure(s, height)
      s.drift = Math.hypot(s.anchor.x - s.p.x, s.anchor.z - s.p.z)
      s.toePitch = weight
        ? (Math.asin(unit(v.set(0, 0, 1).applyQuaternion(world(f.toe, q)).dot(normal))) * 180) / Math.PI
        : 0
    }
    return states
  }
  return { apply, restore, reset, states, flying, stretch }
}

// 野豬與猞猁的支撐解算。野豬沒有獨立肩胛，使用每腳各自的上肢起點。
export function meshContacts(T, r, fixed = false) {
  const V = T.Vector3,
    Q = T.Quaternion
  const a = new V(),
    b = new V(),
    c = new V(),
    dir = new V(),
    pole = new V(),
    v = new V(),
    elbow = new V(),
    delta = new V()
  const parent = new Q(),
    q = new Q(),
    axis = new V(1, 0, 0),
    rot = new Q()
  const pos = (o, out) => out.setFromMatrixPosition(o.matrixWorld)
  const world = readRotation(T)
  function orient(o, goal) {
    o.quaternion.copy(world(o.parent, parent).invert().multiply(goal))
    o.updateMatrixWorld(true)
  }
  function aim(o, from, to) {
    q.setFromUnitVectors(from.normalize(), to.normalize()).multiply(world(o, rot))
    orient(o, q)
  }
  const endPoint = new V(),
    correction = new Q()
  function damp(o, last, max) {
    const d = o.quaternion.angleTo(last)
    if (d > max) o.quaternion.slerp(last, 1 - max / d)
  }
  // 固定肘膝的彎曲側，留出伸直前的緩衝。
  function solve(f, goal) {
    pos(f.hip, a)
    pos(f.knee, b)
    pos(f.link, c)
    const l = a.distanceTo(b),
      m = b.distanceTo(c)
    dir.subVectors(goal, a)
    let d = T.MathUtils.clamp(dir.length(), Math.abs(l - m) + 0.0003, l + m - 0.0003)
    // 同灰狼 F 先讓整條腿接近落點，快伸直時以小量肩胛滑移補足。
    const excess = dir.length() - l - m + 0.004
    if (!fixed && excess > 0) {
      const scale = r.root.scale.x
      const shift = Math.min(excess, Math.max(0, (f.front ? 0.1 : 0.07) + f.allowance - f.slide))
      f.slide += shift
      f.hip.position.addScaledVector(
        v.copy(dir).normalize().applyQuaternion(world(f.hip.parent, parent).invert()),
        shift / scale,
      )
      f.hip.updateMatrixWorld(true)
      pos(f.hip, a)
      pos(f.knee, b)
      pos(f.link, c)
      dir.setLength(dir.length() - shift)
      d = Math.min(l + m - 0.0003, dir.length())
    }
    dir.normalize()
    pole.set(f.hip.position.x > 0 ? 0.05 : -0.05, -dir.z, dir.y).multiplyScalar(f.front ? 1 : -1)
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const x = (l * l - m * m + d * d) / (2 * d)
    elbow
      .copy(dir)
      .multiplyScalar(x)
      .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - x * x)))
    aim(f.hip, b.sub(a), v.copy(elbow))
    aim(f.knee, pos(f.link, c).sub(pos(f.knee, b)), dir.multiplyScalar(d).sub(elbow))
  }
  // 迭代以實際蒙皮掌墊回授；僅轉動骨頭，骨長固定。
  function place(f, target, angle, link, st, terrain) {
    f.allowance = terrain ? st.allowance : 0
    f.slide = 0
    for (let j = 0; j < 6; j++) {
      if (f.link !== f.wrist) {
        q.setFromAxisAngle(axis, link)
        if (terrain) q.premultiply(st.tilt)
        orient(f.link, q)
      }
      q.setFromAxisAngle(axis, terrain ? angle + st.pitch : angle)
      if (terrain) q.premultiply(st.tilt)
      orient(f.wrist, q)
      orient(f.toe, q)
      if (j === 5) return
      let low = Infinity
      delta.setScalar(0)
      for (let k = 0; k < f.probes.length; k++) {
        r.vertex(f.probes[k], v)
        delta.add(v)
        let gap = v.y
        // 一般坡面以局部切面計算。階緣兩邊高度不連續，承重時再逐探點確認。
        if (terrain) {
          if (st.edge) {
            if (st.locked) gap -= terrain.sample(v.x, v.z) - st.floor
          } else gap -= (v.x - target.x) * st.gx + (v.z - target.z) * st.gz
        }
        low = Math.min(low, gap)
      }
      delta.divideScalar(f.probes.length)
      delta.y = low
      delta.subVectors(target, delta)
      if (delta.lengthSq() < 1e-10) return
      solve(f, pos(f.link, v).add(delta))
    }
  }

  return function contact(state, target, angle, link, lock, dx, dz, cs, sn, terrain) {
    const p = state.anchor
    if (lock) {
      if (terrain && !state.locked) terrain.landing(target)
      if (!state.locked) p.set(dx + cs * target.x + sn * target.z, 0, dz - sn * target.x + cs * target.z)
      const x = p.x - dx,
        z = p.z - dz
      target.x = x * cs - z * sn
      target.z = x * sn + z * cs
    }
    state.locked = lock
    if (terrain) terrain.pad(state, target, lock)
    place(state.f, target, angle, link, state, terrain)
    const f = state.f
    // 反解收斂後才漸變肩髖及肘膝。沿用肩髖滑移自由度，保留腕踝世界位置與方向。
    if (
      state.bendLimit &&
      (f.knee.quaternion.angleTo(state.lastKnee) > state.bendLimit ||
        f.hip.quaternion.angleTo(state.lastHip) > state.bendLimit)
    ) {
      pos(f.link, endPoint)
      world(f.link, correction)
      const cap = state.bendLimit
      damp(f.knee, state.lastKnee, cap)
      damp(f.hip, state.lastHip, cap)
      f.hip.updateMatrixWorld(true)
      if (!fixed) f.hip.position.addScaledVector(
        endPoint.sub(pos(f.link, v)).applyQuaternion(world(f.hip.parent, parent).invert()),
        1 / r.root.scale.x,
      )
      f.hip.updateMatrixWorld(true)
      orient(f.link, correction)
    }
    if (state.stair) {
      state.lastKnee.copy(f.knee.quaternion)
      state.lastHip.copy(f.hip.quaternion)
    }
  }
}

// 進入接地解算前已更新全身，每次改姿勢也立刻更新該骨以下的矩陣。
// 沿用 r128 的 decompose 讀法，避免每次拿方向都從場景根節點重算到腳趾。
function readRotation(T) {
  const position = new T.Vector3(), scale = new T.Vector3()
  return (o, q) => {
    o.matrixWorld.decompose(position, q, scale)
    return q
  }
}
