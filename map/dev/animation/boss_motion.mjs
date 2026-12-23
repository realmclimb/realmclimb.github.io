import { pawLock } from './boss_paws.mjs'
import reactions from './boss_reactions.mjs'
import shoreStep from './shore_step.mjs'
// 只在首領顯示層使用。幀首先退回原骨架與原始權重，碰撞及膠囊量測看不到此層。
import marsh from './marsh_sculpt.mjs'
import lynx from './lynx_sculpt.mjs'

const meshCache = new WeakMap()
const sat = (x) => Math.min(1, Math.max(0, x))
function surface(T, geo, data) {
  if (meshCache.has(geo)) return meshCache.get(geo)
  const raw = atob(data.patch),
    a = geo.attributes
  const index = a.skinIndex.clone(),
    weight = new T.Float32BufferAttribute(new Float32Array(data.count * 4), 4)
  const scale = a.skinWeight.normalized ? (a.skinWeight.array instanceof Uint8Array ? 255 : 65535) : 1
  for (let j = 0; j < weight.array.length; j++) weight.array[j] = a.skinWeight.array[j] / scale
  for (let i = 0; i < raw.length; i += 14) {
    const k = 4 * (raw.charCodeAt(i) + 256 * raw.charCodeAt(i + 1))
    for (let j = 0; j < 4; j++) {
      index.array[k + j] = raw.charCodeAt(i + 2 + j)
      weight.array[k + j] = (raw.charCodeAt(i + 6 + j * 2) + 256 * raw.charCodeAt(i + 7 + j * 2)) / 65535
    }
  }
  // 頂點位置、UV、材質與 morph 均不變，獨立權重不寫回共用幾何。
  // r128 的 BufferGeometry 建構會為 UUID 消耗四次 Math.random，
  // 改變下一次 AI 抽選。為同一筆幾何建立獨立 VAO 識別與事件表。
  const view = Object.create(geo, {
    id: { value: -1 - geo.id },
    uuid: { value: geo.uuid + '-boss' },
    _listeners: { value: {}, writable: true },
  })
  geo.addEventListener('dispose', () => view.dispose())
  view.index = geo.index
  view.attributes = { ...a, skinIndex: index, skinWeight: weight }
  view.morphAttributes = geo.morphAttributes
  view.morphTargetsRelative = geo.morphTargetsRelative
  view.groups = geo.groups
  view.boundingSphere = geo.boundingSphere
  view.boundingBox = geo.boundingBox
  meshCache.set(geo, view)
  return view
}

export function bossMotion(T, m, skin) {
  const cat = m.sp === 'lynx',
    data = cat ? lynx : m.sp === 'marsh' ? marsh : null
  if (!data || !skin || skin.geometry.attributes.position.count !== data.count) return null
  const bones = skin.skeleton.bones
  if (bones.length !== data.names.length || bones.some((b, i) => b.name !== data.names[i])) return null
  const original = skin.geometry,
    view = surface(T, original, data)
  const lock = pawLock(T, m, skin, view)
  const Q = () => new T.Quaternion(),
    V = () => new T.Vector3()
  const q = Q(),
    r = Q(),
    hips = bones[1],
    chest = bones[data.names.indexOf('chest')],
    neck = bones[data.names.indexOf('neck1')],
    g = m.g
  const joints = bones
    .slice(1)
    .map((b) => ({ b, raw: Q(), a: Q(), end: Q(), shown: Q(), leg: /^front|^rear/.test(b.name) }))
  const tracks = {}
  for (const [name, take] of Object.entries(data.clips))
    tracks[name] = Object.entries(take).map(([n, a]) => [bones[data.names.indexOf(n)], a])
  for (const [name, take] of Object.entries(reactions[m.sp]))
    for (const [n, a] of Object.entries(take)) tracks[name].push([bones[data.names.indexOf(n)], a])
  let lastRate = 0,
    tuck = 0,
    rush = 0,
    stride = 0,
    drive = 0,
    look = 0,
    lastYaw = 0,
    brake = 1,
    fresh = true,
    timer = 0,
    alert = 0,
    priorX = 0,
    priorY = 0,
    bodyY = 0,
    velocity = 0
  const palette = bones.map(() => new T.Matrix4()),
    pt = V(),
    sum = V(),
    tmp = V()
  const ids = data.pads.flat(),
    attr = view.attributes,
    weights = attr.skinWeight.array,
    si = attr.skinIndex.array
  const morph = view.morphAttributes.position
  // 記錄上格真正著地的趾墊。繞行時以肩/髖牽引同一頂點，放腳後立刻解除。
  const feet = data.pads.slice(0, 4).map((pad, i) => {
    const end = bones[data.names.indexOf((i < 2 ? 'front' : 'rear') + 'Horselink' + (i % 2 ? 'R' : 'L'))]
    return {
      end,
      upper: end.parent.parent,
      id: -1,
      anchor: V(),
      next: V(),
      pending: V(),
      h: 0,
      anchorPending: -1,
    }
  })
  const pivot = V(),
    from = V(),
    to = V(),
    axis = Q(),
    base = Q(),
    tmpMatrix = new T.Matrix4()
  // 接重後保持掌墊朝向與前格接觸點，讓肩肘或膝踝吸收斜向的餘量。
  // 只在後撤的承重窗使用，抬腳後放開。絕不縮放骨長。
  const arm = V(),
    shin = V(),
    dir = V(),
    elbow = V(),
    restoreEnd = Q()
  function aimBone(b, u, v) {
    axis.setFromUnitVectors(u.normalize(), v.normalize())
    base.setFromRotationMatrix(tmpMatrix.extractRotation(b.parent.matrixWorld))
    axis.multiply(base).premultiply(base.invert())
    b.quaternion.premultiply(axis)
    b.updateWorldMatrix(false, false)
  }
  function plant(f, pivot, dx, dz, dy = 0, yaw = 0) {
    const end = f.end,
      lower = end.parent
    arm.setFromMatrixPosition(lower.matrixWorld).sub(pivot)
    shin.setFromMatrixPosition(end.matrixWorld).sub(pivot).sub(arm)
    restoreEnd.setFromRotationMatrix(tmpMatrix.extractRotation(end.matrixWorld))
    dir.copy(arm).add(shin)
    if (yaw) restoreEnd.premultiply(axis.setFromAxisAngle(vertical, yaw))
    dir.y += dy
    dir.x += dx
    dir.z += dz
    const l = arm.length(),
      m = shin.length()
    const reach = Math.max(Math.abs(l - m) + 0.002, Math.min(l + m - 0.002, dir.length()))
    dir.normalize()
    const d = (l * l + reach * reach - m * m) / (2 * reach)
    elbow
      .copy(arm)
      .addScaledVector(dir, -dir.dot(arm))
      .normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, l * l - d * d)))
      .addScaledVector(dir, d)
    to.copy(elbow)
    aimBone(f.upper, arm, to)
    lower.updateWorldMatrix(false, false)
    end.updateWorldMatrix(false, false)
    shin.setFromMatrixPosition(end.matrixWorld).sub(pivot).sub(elbow)
    aimBone(lower, shin, dir.multiplyScalar(reach).sub(elbow))
    base.setFromRotationMatrix(tmpMatrix.extractRotation(lower.matrixWorld))
    end.quaternion.copy(base.invert().multiply(restoreEnd))
  }
  function stick(reset, dead, dt, floor, brace) {
    let changed = false
    for (let i = 0; i < 4; i++) {
      const f = feet[i]
      if (dt <= 0 || reset || dead || f.id < 0 || (!(brace && i < 2) && retreat !== 1 && f.h > 0.036))
        continue
      const old = f.next,
        target = f.anchor
      const dx = target.x - old.x,
        dz = target.z - old.z
      const dist = Math.hypot(dx, dz)
      const w =
        brace && i < 2
          ? brace * sat((0.062 - dist) / 0.025)
          : retreat === 1
            ? sat((0.32 - dist) / 0.084) * sat((0.525 - Math.abs(Math.sin(2 * Math.PI * phase))) / 0.065)
            : sat((0.036 - f.h) / 0.016) *
              sat((0.042 - (old.y - floor(old.x, old.z))) / 0.022) *
              sat((dt * (cat ? 28 : 9) - dist) / (dt * (cat ? 15 : 5)))
      if (w === 0 || dist < (cat ? 0.00015 : 0.002)) continue
      const b = f.upper
      pivot.setFromMatrixPosition(b.matrixWorld)
      if (retreat === 1 || (brace && i < 2)) {
        plant(f, pivot, dx * w, dz * w)
        changed = true
        continue
      }
      from.copy(old).sub(pivot)
      to.copy(from)
      to.x += dx * w
      to.z += dz * w
      axis.setFromUnitVectors(from.normalize(), to.normalize())
      base.setFromRotationMatrix(tmpMatrix.extractRotation(b.parent.matrixWorld))
      axis.multiply(base).premultiply(base.invert())
      q.identity().rotateTowards(axis, (cat ? 0.148 : 0.049) * w)
      b.quaternion.premultiply(q)
      changed = true
    }
    return changed
  }
  function clearance(floor, mode) {
    if (mode) for (let j = 0; j < 4; j++) feet[j].h = Infinity
    let paw = 0,
      limit = data.pads[0].length
    g.updateMatrixWorld(true)
    for (let i = 0; i < bones.length; i++)
      palette[i].multiplyMatrices(bones[i].matrixWorld, skin.skeleton.boneInverses[i])
    let min = Infinity
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]
      pt.fromBufferAttribute(attr.position, id)
      if (morph && skin.morphTargetInfluences[0])
        pt.addScaledVector(tmp.fromBufferAttribute(morph[0], id), skin.morphTargetInfluences[0])
      sum.set(0, 0, 0)
      for (let j = id * 4; j < id * 4 + 4; j++)
        if (weights[j]) sum.addScaledVector(tmp.copy(pt).applyMatrix4(palette[si[j]]), weights[j])
      const h = sum.y - floor(sum.x, sum.z)
      if (i === limit) limit += data.pads[++paw].length
      if (mode && paw < 4) {
        const f = feet[paw]
        if (mode === 1 && f.id === id) f.next.copy(sum)
        if (h < f.h) {
          f.h = h
          f.anchorPending = id
          f.pending.copy(sum)
        }
      }
      min = Math.min(min, h)
    }
    return min
  }
  function play(label, time, w) {
    const clip = tracks[label]
    if (!clip || time <= 0 || time >= 1 || !w) return
    const f = time * 20,
      k = Math.floor(f)
    for (let i = 0; i < clip.length; i++) {
      const a = clip[i][1]
      q.fromArray(a, k * 4)
        .normalize()
        .slerp(r.fromArray(a, k * 4 + 4).normalize(), f - k)
      clip[i][0].quaternion.multiply(r.identity().slerp(w < 0 ? q.invert() : q, Math.abs(w)))
    }
  }
  // 後退用交錯對角步。只有軀幹實際倒退才啟動，回放不讀招式名稱來猜退速。
  const back = cat
    ? Object.entries(data.retreat).map(([name, keys]) => ({
        bone: bones[data.names.indexOf(name)],
        keys,
        half: name.startsWith('front') ? name.includes('R') : /L(?:_01)?$/.test(name),
      }))
    : []
  const localHip = V(),
    hipTarget = V()
  let retreat = 0,
    phase = 0
  function stepBack(dt, speed, reset) {
    if (reset) {
      retreat = phase = 0
      return
    }
    const active = sat((speed - 3) / 6)
    if (!active && !retreat) return
    if (!retreat) phase = 0.048
    phase = (phase + dt * Math.min(3.43, Math.max(2.15, speed / 4.65))) % 1
    retreat += Math.min(dt * 12, Math.max(-dt * 6.4, active - retreat))
    if (!retreat) return
    hips.parent.updateWorldMatrix(true, false)
    base.setFromRotationMatrix(tmpMatrix.extractRotation(hips.parent.matrixWorld)).invert()
    axis.set(0, -Math.sin(m.head / 2), 0, Math.cos(m.head / 2))
    // 以原來的遊戲中心做落腳基準，去除向前跑片段在髖部殘留的左右及縱向擺幅。
    hipTarget.set(0, 0, -0.08).applyQuaternion(axis)
    g.getWorldPosition(tmp)
    hips.getWorldPosition(pt)
    hipTarget.add(tmp)
    hipTarget.y = pt.y
    hips.position.lerp(hips.parent.worldToLocal(hipTarget), retreat)
    for (const track of back) {
      const { bone, keys, half } = track
      if (bone === hips) q.fromArray(keys).premultiply(axis).premultiply(base)
      else if (keys.length === 4) q.fromArray(keys)
      else {
        const t = ((phase + (half ? 0.5 : 0)) % 1) * 72
        const k = Math.floor(t)
        q.fromArray(keys, k * 4)
          .normalize()
          .slerp(r.fromArray(keys, 4 * k + 4).normalize(), t - k)
      }
      bone.quaternion.slerp(q.normalize(), retreat)
    }
  }
  // 後退與短轉共用對角步。用實際走過的距離、足掌繞身體的弧長驅動，不倒播前進片段。
  const vertical = V().set(0, 1, 0),
    target = V(),
    tip = V(),
    neutral = Q()
  let offset = 0,
    stridePhase = 0,
    load = 0,
    backSpeed = 0,
    strafe = 0,
    across = false,
    angular = 0
  function shortSteps(dt, moving, reset, yaw, reverse, speed, side) {
    if (reset || !moving || dt <= 0) {
      offset = stridePhase = load = backSpeed = angular = strafe = 0
      across = false
      return
    }
    // 只攤開畫面瞬轉，世界朝向與判傷仍由戰鬥控制。
    const request = Math.atan2(Math.sin(yaw - offset), Math.cos(yaw - offset))
    // 連續大角度轉向時，視覺最多落後一次解卡的 22.5 度。
    const limit = Math.max(dt * 1.52, Math.abs(request) - Math.PI / 8)
    const arc = Math.max(-limit, Math.min(limit, request))
    offset = arc - request
    if (offset) g.rotateY(-offset)
    const turn = speed < 1.9 ? arc / dt : 0
    // 收招後面向主角橫著繞（戰鬥的 pacing）：側向、前後、轉身一起算進落腳，踩著的腳在地上才不動
    across = !!m.cb.pacing
    const retreatSpeed = across ? reverse : Math.max(0, reverse),
      sideSpeed = across ? side : 0
    const pace = Math.max(Math.abs(turn) * 0.85, Math.hypot(retreatSpeed, sideSpeed))
    const active = pace > (across ? 0.1 : 0.25)
    if (!active && !load) return
    const blend = Math.min(1, dt * (across ? 14 : retreatSpeed > 0.2 ? 30 : 44))
    strafe += (sideSpeed - strafe) * blend
    backSpeed += (retreatSpeed - backSpeed) * blend
    angular += (turn - angular) * blend
    load = sat(load + (active ? (across ? 5 : 9) : -6) * dt)
    const period = across || Math.abs(strafe) > 0.15 ? Math.max(0.42, Math.min(0.62, 0.5 / Math.max(0.1, pace))) : Math.max(0.24, Math.min(0.48, 0.38 / Math.max(0.1, pace)))
    stridePhase = (stridePhase + dt / period) % 1
    // 橫著繞起步慢慢接過去，不一格把四條腿擺回中立
    const weight = across ? load * load * (3 - 2 * load) : active && retreatSpeed < 0.2 ? 1 : Math.min(1, load * 2)
    for (const j of joints) if (j.leg) j.b.quaternion.slerp(neutral, weight)
    g.updateMatrixWorld(true)
    const h = m.head + offset
    for (let i = 0; i < 4; i++) {
      const f = feet[i],
        t = (stridePhase + (i === 1 || i === 2 ? 0.5 : 0)) % 1
      const u = Math.max(0, 2 * t - 1)
      const span = (0.25 - t + u * u * (3 - 2 * u)) * period * weight
      const angle = -span * angular * load
      // 沼背獸綁定姿勢的腕節到身體中心距離。支撐窗內抵消根位移，另一對足沿弧線換位。
      target.set(i % 2 ? 0.486 : -0.496, 0, i < 2 ? -0.77 : 0.368)
      target.z += span * backSpeed
      target.x += span * strafe
      target.applyAxisAngle(vertical, -h + angle).add(g.position)
      pivot.setFromMatrixPosition(f.upper.matrixWorld)
      tip.setFromMatrixPosition(f.end.matrixWorld)
      // 橫著跨的那對一離地就先抬，不貼著地皮帶過去
      const lift = across ? Math.sin(Math.PI * u) ** 1.2 * 0.085 : Math.sin(Math.PI * u) ** 2 * 0.095
      const height = tip.y + (g.position.y + (i < 2 ? 0.187 : 0.241) - tip.y) * sat(Math.max(backSpeed, Math.abs(strafe) * 1.5)) + lift
      plant(
        f,
        pivot,
        (target.x - tip.x) * weight,
        (target.z - tip.z) * weight,
        (height - tip.y) * weight,
        angle,
      )
      f.lift = lift * weight
    }
  }
  // 四掌各自找地：身體高度照原來的速度走、不跟著最低的那隻掌一格頂上頂下，撐著的掌伸長或縮短去踩地
  let carry = null
  function level(floor, w, dt) {
    const h = clearance(floor, 1),
      y = hips.matrixWorld.elements[13] * 0.4 + chest.matrixWorld.elements[13] * 0.43 + neck.matrixWorld.elements[13] * 0.17
    const want = y + 0.002 - h - bodyY,
      step = 0.0022 * (dt * 60) ** 2
    const move = Math.max(lastRate * dt - step, Math.min(lastRate * dt + step, want * 0.35))
    carry = bodyY + move - y
    // 尾巴、肚子不准插進地裡
    carry = Math.max(carry, -h - 0.008)
    for (const f of feet) {
      const gap = 0.002 - carry + f.lift - f.h
      if (Math.abs(gap) < 0.002) continue
      pivot.setFromMatrixPosition(f.upper.matrixWorld)
      plant(f, pivot, 0, 0, Math.max(-0.12, Math.min(0.12, gap)) * w)
    }
  }
  // 夜鉤猞登場：原片落地後只有一隻腳碰地，另外三隻懸在半空一到五十公分，右鉤刨地時整隻還跟著滑。
  // 落點排成一步一步：落地那一拍四腳一起踩住；右鉤舉起、貼著地皮往回刨、踩下；左後、左前各收一步，隨時至少兩隻腳撐著。
  const entry = cat ? entrance(T, bones, skin) : null
  function restore() {
    if (cat) hips.position.copy(localHip)
    skin.geometry = original
    for (let i = 0; i < joints.length; i++) joints[i].b.quaternion.copy(joints[i].raw)
  }
  const incline = Q(),
    normal = V(),
    slope = V()
  let shoreWeight = 0
  function show(dt, floor, discontinuous) {
    const c = m.cb,
      M = c.moves?.[c.mv],
      dead = c.st === 'dead'
    const attack = M && (c.st === 'wind' || c.st === 'strike' || c.st === 'recover')
    const travel = Math.hypot(priorX - m.X, priorY - m.Y)
    const reset = fresh || discontinuous || dt > 0.1 || travel > 1.4
    const reverse =
      ((priorX - m.X) * Math.sin(m.head) + (priorY - m.Y) * Math.cos(m.head)) / Math.max(0.001, dt)
    const side = ((m.X - priorX) * Math.cos(m.head) - (m.Y - priorY) * Math.sin(m.head)) / Math.max(0.001, dt)
    const land =
      cat &&
      attack &&
      c.mv === 'tiger_pounce' &&
      (c.st === 'recover' || (c.st === 'strike' && c.t >= M.strike - 0.093))
    priorX = m.X
    priorY = m.Y
    if (cat) localHip.copy(hips.position)
    skin.geometry = view
    for (let i = 0; i < joints.length; i++) joints[i].raw.copy(joints[i].b.quaternion)
    const gap = clearance(floor)
    const speedM = reset ? 0 : travel / Math.max(0.001, dt)
    const yaw = m.head - lastYaw
    lastYaw = m.head
    if (reset) {
      drive = look = 0
      brake = 1
      alert = 0
    }
    const moving = !dead && !attack && !c.introT && c.st !== 'stag'
    const blend = 1 - Math.exp(-dt * 12)
    if (moving && drive > 0.7 && speedM < 1.4 && brake === 1) brake = 0
    brake = sat(brake + dt / 0.43)
    stride = (stride + dt * (0.62 + Math.min(1.8, speedM * 0.22))) % 1
    drive += ((moving ? sat(speedM / 4) : 0) - drive) * blend
    look +=
      ((moving && !reset ? sat(0.5 + Math.sin(yaw) / Math.max(0.001, dt * 5)) * 2 - 1 : 0) - look) * blend
    play('stride', stride, drive)
    play('pivot', 0.85, look)
    if (moving) play('brake', brake, 1)
    const waiting = !dead && !attack && !c.introT && c.st !== 'stag' && travel < dt * 0.3
    timer = (timer + dt) % 3.8
    alert += ((waiting ? 1 : 0) - alert) * (1 - Math.exp(-dt * 8))
    play('alert', timer / 3.8, alert)
    if (c.introT > 0) play('intro', 1 - c.introT / (cat ? 2.9 : 1.6), 1)
    else if (attack) {
      const t =
        c.st === 'wind'
          ? (c.t / (c.wind || M.wind)) * M.wind
          : c.st === 'strike'
            ? M.wind + c.t
            : M.wind + M.strike + c.t
      const release = cat && c.mv === 'tiger_pounce' ? sat((M.wind + M.strike - 0.093 - t) / 0.14) : 1
      play(c.mv, t / (M.wind + M.strike + M.recover), release)
    } else if (c.st === 'stag') play(c.stagD > 0.32 ? 'stagger' : 'hit', c.t / (c.stagD || 0.2), 1)
    else if (dead) play('fall', c.t / 1.65, 1)
    // 兩段短弧跟隨只作用於骨骼。出手加快跟隨，保留命中拍，移動途中限制突然折返。
    // 衝撞起跑時四肢收回，等實際前進結束才落掌。碰撞提早截停時也會提早下放。
    const dash = !cat && attack && c.mv === 'boar_charge'
    const launch = dash && c.st === 'wind' ? sat((c.t - (c.wind || M.wind) + 0.092) / 0.092) * 0.57 : 0
    const reach = dash && c.st === 'strike' ? sat(speedM / 9) : launch
    if (reset) tuck = reach
    tuck += (reach - tuck) * (1 - Math.exp(-dt * (tuck > reach ? 23 : 27)))
    if (!cat) play('tuck', 0.5, tuck)
    if (cat) stepBack(dt, moving || land ? reverse : 0, reset)
    const fast = attack && c.st === 'strike'
    const a = 1 - Math.exp(-dt * (fast ? 115 : 77)),
      b = 1 - Math.exp(-dt * (fast ? 155 : 95))
    for (let i = 0; i < joints.length; i++) {
      const j = joints[i],
        rot = j.b.quaternion
      if (reset || (land && !retreat) || retreat === 1) {
        j.a.copy(rot)
        j.end.copy(rot)
        continue
      }
      const grounded = gap < 0.08 && !dead && !c.introT
      const speed = j.end.angleTo(rot) / Math.max(0.001, dt)
      const preserve = grounded ? sat(1 - (speed - 12) / 13) : 0
      const u = a + (1 - a) * preserve
      if (speedM > 7 && !attack && j.leg) {
        j.a.copy(rot)
        j.end.slerp(rot, 1 - Math.exp(-dt * 60))
        rot.copy(j.end)
        continue
      }
      j.a.slerp(rot, u)
      const d = j.end.angleTo(j.a)
      j.end.slerp(j.a, Math.min(b + (1 - b) * preserve, (dt * (j.leg ? 24 : 18)) / Math.max(1e-5, d)))
      rot.copy(j.end)
    }
    // 以四肢跨度量岸坡法線。改變受力方向時保留上一格的傾角，避免水陸標籤切換造成跳動。
    if (!cat) {
      const x = g.position.x,
        z = g.position.z
      normal
        .set(floor(x - 0.9, z) - floor(x + 0.9, z), 0, floor(x, z - 0.9) - floor(x, z + 0.9))
        .clampLength(0, 1.65)
      normal.y = 1.7
      normal.normalize()
      slope.lerp(normal, reset ? 1 : 1 - Math.exp(-dt * 10)).normalize()
      tmp.copy(vertical).applyQuaternion(g.quaternion)
      q.setFromUnitVectors(tmp, slope)
      const blend = sat((0.9999 - slope.y) * 50) * sat((3.2 - speedM) * 0.8)
      shoreWeight += ((moving ? blend : 0) - shoreWeight) * (reset ? 1 : 1 - Math.exp(-dt * 15))
      incline.identity().slerp(q, shoreWeight)
    }
    const bankWalk = !cat && moving && speedM < 3.2 && slope.y < 0.98
    if (!cat) shortSteps(dt, moving, reset, yaw, reverse, speedM, side)
    carry = null
    if (!cat && !reset && load && (across || Math.abs(strafe) > 0.05)) level(floor, 1, dt)
    if (!cat && (load || bankWalk) && !reset) {
      const limit = dt * (bankWalk ? 2.1 : Math.abs(strafe) > 0.05 ? 13 : backSpeed > 0.2 ? 8 : 8.4)
      for (const j of joints)
        if (j.leg) {
          const turn = j.shown.angleTo(j.b.quaternion)
          if (turn > limit) j.b.quaternion.slerp(j.shown, 1 - limit / turn)
        }
    }
    if (!cat) g.quaternion.premultiply(incline)
    let h = clearance(floor, 1)
    // 轉向首格若仍踩著舊掌墊，先消去超出承重範圍的橫向速度，再按新的接觸面交接。
    if (!cat && load && !bankWalk) {
      let shifted = false
      for (const f of feet) {
        if (f.id < 0 || f.h - h > 0.03) continue
        const dx = f.anchor.x - f.next.x,
          dz = f.anchor.z - f.next.z
        const dist = Math.hypot(dx, dz)
        if (dist < 0.023 || dist > 0.16 || f.next.y - floor(f.next.x, f.next.z) - h > 0.04) continue
        pivot.setFromMatrixPosition(f.upper.matrixWorld)
        from.copy(f.next).sub(pivot)
        to.copy(from)
        const k = 1 - 0.018 / dist
        to.x += dx * k
        to.z += dz * k
        aimBone(f.upper, from, to)
        shifted = true
      }
      if (shifted) h = clearance(floor, 1)
    }
    const y =
      hips.matrixWorld.elements[13] * 0.4 +
      chest.matrixWorld.elements[13] * 0.43 +
      neck.matrixWorld.elements[13] * 0.17
    if (reset) {
      bodyY = y
      velocity = 0
    }
    // 僅後蹬的前掌承重。後腳回落前逐漸放開，避免收招突然切回原片。
    const support =
      !cat && attack && c.mv === 'boar_kick' && c.st !== 'wind'
        ? c.st === 'strike'
          ? 1
          : sat(1 - c.t / 0.095)
        : 0
    if (
      stick(
        reset,
        bankWalk || dead || (land && !retreat) || (retreat > 0 && retreat < 1) || tuck > 0.05,
        dt,
        floor,
        support,
      )
    )
      h = clearance(floor, 2)
    const air = sat((gap - 0.005) / 0.12)
    const err = y - bodyY
    const k = 1 - Math.exp(-dt * 38)
    velocity += (err / Math.max(0.001, dt) - velocity) * k
    const smooth = Math.max(-0.05, Math.min(0.05, (velocity * dt - err) * 0.46)) * air
    const settle = (Math.max(0.002, gap) - h) * (1 - air) * (1 - sat(tuck * 2))
    const correction = Math.min(0.35, Math.max(-0.35, settle + smooth))
    rush = reset ? 0 : Math.max(speedM > 7 && !attack ? 0.15 : 0, rush - dt)
    const cap = !attack && rush > 0 ? 4.6 : 12.6
    let dy = Math.max(0.002 - h, Math.max(-dt * cap - err, Math.min(dt * 12.6 - err, correction)))
    if (!cat && !reset) {
      const damp = 1 - Math.exp(-dt * 29)
      const rate = (err + dy) / Math.max(0.001, dt)
      const wanted = lastRate + (rate - lastRate) * damp
      // 受力回彈時只允許最長 16 mm 的下放緩衝，不能向下壓進坡面。
      dy += Math.max(0, Math.min(0.023, Math.max((wanted - rate) * dt, (-1.48 - rate) * dt)))
      lastRate = (err + dy) / Math.max(0.001, dt)
    } else lastRate = 0
    if (retreat) {
      const step = Math.sin(phase * 2 * Math.PI)
      const lift = step * step * (0.122 - 0.054 * step * step)
      dy += (0.002 + lift - h - dy) * retreat
      // 後跳初段先卸重，交接落地時再壓肩。
      dy += 0.049 * Math.sin(retreat * Math.PI)
    }
    if (!cat) {
      if (load || bankWalk) dy = carry === null || bankWalk ? 0.002 - h : Math.max(carry, -h - 0.008)
      if (carry !== null) lastRate = (err + dy) / Math.max(0.001, dt)
      for (const j of joints) if (j.leg) j.shown.copy(j.b.quaternion)
    }
    g.position.y += dy
    bodyY = y + dy
    for (let j = 0; j < 4; j++) {
      const f = feet[j]
      f.id = f.h + dy < (retreat ? 0.025 : 0.033) ? f.anchorPending : -1
      f.anchor.copy(f.pending)
      f.anchor.y += dy
    }
    entry?.(m, dt, floor, reset, api.air)
    lock(dt, floor, reset, load > 0 && !bankWalk && speedM < 1.9, bankWalk)
    fresh = false
  }
  const api = { show, restore, air: 0 } // air：登場那一跳現在離地多高，由 boss_presence 給
  return api
}

// 出水是另一個模型，複製端只讀 acts.emerge.getClip()。在複製前合入局部曲線。
// 仍交給原來的 emergePose / seatMarsh 做逐格坡度與水位適配。
const prepared = new WeakMap()
export function prepareShore(T, m, tide = 'mid', clone) {
  shoreKeys(T, m, tide)
  if (!clone) return
  // 出水分身沿用戰鬥顯示層的關節權重。只在同步複製期間換視圖，絕不更動本體的判定蒙皮。
  const mesh = m?.g?.getObjectByProperty('isSkinnedMesh', true)
  if (
    !mesh ||
    mesh.geometry.attributes.position.count !== marsh.count ||
    mesh.skeleton.bones.length !== marsh.names.length ||
    mesh.skeleton.bones.some((b, i) => b.name !== marsh.names[i])
  )
    return clone()
  const geo = mesh.geometry
  mesh.geometry = surface(T, geo, marsh)
  try {
    return clone()
  } finally {
    mesh.geometry = geo
  }
}

// 登場四隻腳的落點：腕（踝）在身體座標的 [左右, 前後]（公尺，前方是負），之後每一步是 [起, 到, 左右, 前後, 抬多高]，時間從現身起算（秒）
const ENTRY = [
  { at: [-0.94, -2.2], move: [2.52, 2.86, -0.43, -1.29, 0.2] },
  { at: [0.77, -2.2], move: [1.84, 2.5, 0.42, -0.86, 0.05], rake: true },
  { at: [-0.48, -0.39], move: [2.1, 2.46, -0.45, 1.2, 0.26] },
  { at: [0.436, 0.42], move: [2.6, 2.88, 0.43, 0.96, 0.16] },
]
const TOUCH = 0.73, // 重踏落地
  AIR = 0.45, // 還在半空就開始把四隻腳擺到落點
  LIMP = 0.3 // 登場演完，腳交還給追擊動作的時間
function entrance(T, bones, skin) {
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion(),
    ease = (x) => ((x = sat(x)), x * x * (3 - 2 * x))
  const rest = bones.map((b, i) => new T.Matrix4().copy(skin.skeleton.boneInverses[i]).invert()),
    one = V(),
    at = V(),
    hip = V(),
    turn = Q(),
    inv = Q(),
    pitch = Q(),
    side = V().set(1, 0, 0),
    axis = V().set(0, 1, 0),
    m4 = new T.Matrix4()
  const { position } = skin.geometry.attributes,
    size = skin.getWorldScale(V()).x
  let ground = Infinity
  for (let i = 0; i < position.count; i++) ground = Math.min(ground, one.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).y)
  // 靜止姿勢的腳是平的：腕的朝向、趾骨的彎度都從那裡拿，踩著時才整掌貼地
  const local = (b) => {
    const q = Q(), i = bones.indexOf(b), up = bones.indexOf(b.parent)
    return q.setFromRotationMatrix(m4.extractRotation(rest[up])).invert().multiply(Q().setFromRotationMatrix(m4.extractRotation(rest[i])))
  }
  const feet = ENTRY.map((e, i) => {
    const end = bones.find((b) => b.name === (i < 2 ? 'front' : 'rear') + 'Horselink' + (i % 2 ? 'R' : 'L')),
      k = bones.indexOf(end),
      toes = [],
      pos = V().setFromMatrixPosition(rest[k])
    end.traverse((b) => b !== end && b.isBone && toes.push({ b, q: local(b) }))
    const knee = V().setFromMatrixPosition(rest[bones.indexOf(end.parent)]),
      top = V().setFromMatrixPosition(rest[bones.indexOf(end.parent.parent)])
    // 掌、爪外皮按小格取樣，量真正最低的地方：爪尖比掌墊低
    const { skinIndex, skinWeight } = skin.geometry.attributes, own = new Set(), cells = new Map()
    end.traverse((b) => own.add(bones.indexOf(b)))
    for (let v = 0; v < position.count; v++) {
      let n = 4 * v
      for (let j = n + 1; j < 4 * v + 4; j++) if (skinWeight.array[j] > skinWeight.array[n]) n = j
      if (!own.has(skinIndex.array[n])) continue
      one.fromBufferAttribute(position, v).applyMatrix4(skin.bindMatrix)
      if (one.y - ground > 0.09) continue
      const key = [Math.round(one.x * 40), Math.round(one.z * 40)].join(), had = cells.get(key)
      if (!had || one.y < had.y) cells.set(key, { y: one.y, b: bones[skinIndex.array[n]], p: one.clone().applyMatrix4(skin.skeleton.boneInverses[skinIndex.array[n]]) })
    }
    return {
      ...e, end, front: i < 2, skin: [...cells.values()], upper: end.parent.parent, toes, flat: Q().setFromRotationMatrix(m4.extractRotation(rest[k])),
      high: (pos.y - ground) * size, len: (pos.distanceTo(knee) + knee.distanceTo(top)) * size, want: V(), from: V(), to: V(), y: 0, bend: 0, yaw: 0, turn: 0, face: 0, set: false,
    }
  })
  const a = V(), b = V(), d = V(), pole = V(), hint = V(), from = V(), to = V(), keep = Q()
  function aim(o, x, y) {
    o.parent.getWorldQuaternion(inv).invert()
    o.quaternion.premultiply(pitch.setFromUnitVectors(x.applyQuaternion(inv).normalize(), y.applyQuaternion(inv).normalize()))
    o.updateMatrixWorld(true)
  }
  // 兩節腿解到目標，腕的朝向不變。原片的腿常常拉得筆直，彎向要給提示：肘往後、膝往前
  function reach(f, dx, dy, dz, w) {
    const knee = f.end.parent
    a.setFromMatrixPosition(f.upper.matrixWorld)
    b.setFromMatrixPosition(knee.matrixWorld)
    d.setFromMatrixPosition(f.end.matrixWorld)
    f.end.getWorldQuaternion(keep)
    const l = a.distanceTo(b), n = b.distanceTo(d)
    pole.subVectors(b, a)
    d.x += dx
    d.y += dy
    d.z += dz
    d.sub(a)
    const len = Math.max(Math.abs(l - n) + 0.002, Math.min(l + n - 0.002, d.length()))
    d.normalize()
    hint.set(0, 0, f.front ? -1 : 1).applyQuaternion(turn)
    pole.addScaledVector(d, -pole.dot(d))
    pole.multiplyScalar(1 - 0.85 * w).addScaledVector(hint.addScaledVector(d, -hint.dot(d)).normalize(), l * w)
    const k = (l * l - n * n + len * len) / (2 * len)
    pole.setLength(Math.sqrt(Math.max(0, l * l - k * k))).addScaledVector(d, k)
    aim(f.upper, from.subVectors(b, a), to.copy(pole))
    b.setFromMatrixPosition(knee.matrixWorld)
    aim(knee, from.setFromMatrixPosition(f.end.matrixWorld).sub(b), to.copy(d).multiplyScalar(len).sub(pole))
    f.end.quaternion.copy(knee.getWorldQuaternion(inv).invert()).multiply(keep)
    f.end.updateMatrixWorld(true)
  }
  const lowest = (f, floor) => {
    let low = Infinity
    for (const o of f.skin) low = Math.min(low, one.copy(o.p).applyMatrix4(o.b.matrixWorld).y - floor(one.x, one.z))
    return low
  }
  // 身體座標的落點轉到世界
  const place = (out, [x, z], cx, cz, head) => out.set(cx + x * Math.cos(head) - z * Math.sin(head), 0, cz + x * Math.sin(head) + z * Math.cos(head))
  let sag = 0, sink = 0, left = 0
  return function step(m, dt, floor, reset, lift) {
    const c = m.cb, g = m.g, on = c.introT > 0
    if (reset || c.st === 'dead') {
      left = sag = sink = 0
      for (const f of feet) f.set = false
    }
    const t = 2.9 - (c.introT || 0)
    if (on) left = LIMP
    else left = Math.max(0, left - dt)
    if ((on && t < TOUCH - AIR) || !left) {
      sag = sink = 0
      if (!on) for (const f of feet) f.set = false
      return
    }
    // 交還時先直直提起來、再往原動作的位置移，不貼著地拖
    const u = 1 - left / LIMP, w = on ? ease((t - TOUCH + AIR) / (AIR - 0.03)) : 1 - ease(u / 0.7), slide = on ? w : 1 - ease((u - 0.25) / 0.75)
    g.updateMatrixWorld(true)
    let far = 0
    for (const f of feet) {
      if (on) {
        // 登場時身體還會轉向玩家：踩下的那一刻就把落點、掌的方向釘在地上，要跨到下一步才跟著身體轉
        const air = t < TOUCH
        if (air || !f.set) {
          place(f.from, f.at, air ? g.position.x : m.X - 600, air ? g.position.z : 550 - m.Y, m.head)
          f.yaw = m.head
          f.set = true
        }
        f.y = air ? lift * 0.94 : 0 // 還在半空：腳跟著身體一起落下來，不先踩在地上等身體撞下去
        f.bend = 0
        f.want.copy(f.from)
        f.face = f.yaw
        const [a, b, dx, dz, up] = f.move, k = (t - a) / (b - a)
        if (k > 0) {
          if (k < 0.6) {
            place(f.to, [dx, dz], m.X - 600, 550 - m.Y, m.head)
            f.turn = m.head
          }
          const s = ease(f.rake ? (k - 0.42) / 0.5 : (k - 0.17) / 0.66)
          f.want.lerp(f.to, s)
          f.face += Math.atan2(Math.sin(f.turn - f.yaw), Math.cos(f.turn - f.yaw)) * s
          if (k < 1) {
            // 右鉤：先舉高，往下壓到離地幾公分，爪尖朝下往回刨
            f.y = f.rake ? up + 0.26 * ease(k / 0.2) * (1 - ease((k - 0.24) / 0.18)) - up * (1 - ease(k / 0.08)) - up * ease((k - 0.9) / 0.1) : up * Math.sin(Math.PI * k) ** 1.2
            f.bend = f.rake ? 0.5 * ease(k / 0.3) * (1 - ease((k - 0.8) / 0.2)) : 0.35 * Math.sin(Math.PI * sat((k - 0.18) / 0.62)) // 離地了才屈腕，不在地上搓
          }
        }
      }
      hip.setFromMatrixPosition(f.upper.matrixWorld)
      const y = floor(f.want.x, f.want.z) + f.high + f.y, room = 0.985 * f.len, flat = Math.hypot(f.want.x - hip.x, f.want.z - hip.z)
      if (on && f.y < 0.02) far = Math.max(far, hip.y - y - Math.sqrt(Math.max(0, room * room - flat * flat)))
      f.goal = y
    }
    // 搆不到地就把身體放低一點，慢慢下、慢慢回
    const pull = (Math.min(0.4, far) * w - sag) * 160 - sink * 25
    sink += pull * dt
    sag = Math.max(0, sag + sink * dt)
    g.position.y -= sag
    g.updateMatrixWorld(true)
    for (const f of feet) {
      hip.setFromMatrixPosition(f.upper.matrixWorld)
      at.setFromMatrixPosition(f.end.matrixWorld)
      f.end.parent.getWorldQuaternion(inv).invert()
      turn.setFromAxisAngle(axis, Math.PI - f.face)
      f.end.quaternion.slerp(inv.multiply(turn).multiply(pitch.setFromAxisAngle(side, f.bend)).multiply(f.flat), w)
      for (const o of f.toes) o.b.quaternion.slerp(o.q, w * (1 - 0.8 * f.bend))
      f.end.updateMatrixWorld(true)
      reach(f, (f.want.x - at.x) * slide, (f.goal - at.y) * w, (f.want.z - at.z) * slide, w)
      // 趾爪彎著的時候真正最低的是爪尖：照量到的高度補一次，不插進地裡
      const low = lowest(f, floor), miss = on ? (f.y + 0.002 - low) * w : Math.max(0, 0.002 - low)
      if (Math.abs(miss) > 0.001) reach(f, 0, miss, 0, w)
    }
  }
}

function shoreKeys(T, m, tide) {
  const clip = m?.marsh?.acts?.emerge?.getClip()
  if (!clip || Math.abs(clip.duration - 2) > 0.001) return
  const old = prepared.get(clip)
  if (old?.tide === tide) return
  const tracks = old?.tracks || clip.tracks.map((t) => t.clone())
  const bank = marsh.shore[tide === 'low' ? 0 : tide === 'high' ? 2 : 1][1]
  const q = new T.Quaternion(),
    r = q.clone(),
    base = q.clone()
  for (const [index, t] of clip.tracks.entries()) {
    if (!t.name.endsWith('.quaternion')) continue
    const name = t.name.slice(0, -11)
    const a = marsh.clips.emerge[name],
      pose = bank[name]
    const shallow = tide === 'low' && marsh.shallow[name]
    if (!a && !pose && !shallow && !(tide === 'low' && shoreStep[name])) {
      if (old && (marsh.shallow[name] || shoreStep[name])) {
        t.times = tracks[index].times
        t.values = tracks[index].values
      }
      continue
    }
    // 先以原插值器取樣。對新增 IK 的局部增量做五點低通，保持總時長，最後半秒把重量交給坡面上的四肢。
    const sample = tracks[index].createInterpolant(),
      times = new Float32Array(121),
      values = new Float32Array(484)
    const strength = t.name.startsWith('front') ? 0.77 : 1
    const weights = [1, 4, 6, 4, 1],
      p = new T.Quaternion(),
      s = new T.Quaternion()
    function read(j) {
      const pos = Math.min(60, Math.max(0, j)),
        lo = Math.min(59, Math.floor(pos))
      return p
        .fromArray(a, 4 * lo)
        .normalize()
        .slerp(s.fromArray(a, 4 * lo + 4).normalize(), pos - lo)
    }
    for (let i = 0; i <= 120; i++) {
      const time = (times[i] = i / 60)
      base.fromArray(sample.evaluate(time))
      if (a && i > 0 && i < 120) {
        q.set(0, 0, 0, 0)
        for (let j = -2; j <= 2; j++) {
          read(30 * time + j)
          const w = weights[2 + j]
          q.set(q.x + w * p.x, q.y + w * p.y, q.z + w * p.z, q.w + w * p.w)
        }
        base
          .multiply(r.identity().slerp(q.normalize(), strength * sat((120 - i) / 5) * sat(i / 5)))
          .normalize()
      }
      if (pose) {
        const amount = sat((i - 88) / 32)
        base
          .multiply(r.identity().slerp(q.fromArray(pose).normalize(), amount * amount * (3 - 2 * amount)))
          .normalize()
      }
      if (shallow && i > 0 && i < 120) {
        const half = shallow[i] * 0.5
        base.multiply(q.set(Math.sin(half), 0, 0, Math.cos(half))).normalize()
      }
      base.toArray(values, 4 * i)
    }
    // 只修出水的換掌尖峰。局部四元數與兩側中點的角差等於角速變化的一半。
    // 前後方向交替投影，保留起終點，不把整段落腳往後延。
    if (tide === 'low' && (shallow || name === 'neck1')) {
      const halfJump = (105 * Math.PI) / (360 * 60)
      for (let pass = 0; pass < 32; ++pass) {
        let changed = false
        for (let k = 1; k < 120; ++k) {
          const j = 4 * (pass % 2 ? 120 - k : k)
          q.fromArray(values, j - 4).slerp(r.fromArray(values, j + 4), 0.5)
          base.fromArray(values, j)
          const d = q.angleTo(base)
          if (d > halfJump + 1e-5) {
            q.slerp(base, halfJump / d)
              .normalize()
              .toArray(values, j)
            changed = true
          }
        }
        if (!changed) break
      }
    }
    // 低潮換掌補償，局部旋轉向量同時降低側滑與垂直衝擊，首尾保留原鍵。
    const delta = tide === 'low' && shoreStep[name]
    if (delta)
      for (let i = 65; i < 120; i++) {
        const k = (i - 65) * 3
        const x = delta[k],
          y = delta[k + 1],
          z = delta[k + 2]
        const angle = Math.hypot(x, y, z)
        if (!angle) continue
        const half = angle * 0.5,
          gain = Math.sin(half) / angle
        q.set(x * gain, y * gain, z * gain, Math.cos(half))
        base
          .fromArray(values, 4 * i)
          .multiply(q)
          .normalize()
          .toArray(values, 4 * i)
      }
    t.times = times
    t.values = values
  }
  prepared.set(clip, { tracks, tide })
}
