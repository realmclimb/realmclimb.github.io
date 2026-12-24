import { wolfContact, shell } from './contact_v2.mjs'
import { replant } from './replant_v2.mjs'
import { support, preparePads } from './support_v2.mjs'
import { deerGait } from './gait_v2.mjs'
import { settle } from './settle_v2.mjs'
import { pivotSteps } from './pivot_v2.mjs'
import { ease } from './timing.mjs'
import { skinGap } from './mob_surface.mjs'
const clamp = (x, limit) => Math.max(-limit, Math.min(limit, x))
const arc = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const follow = (x, to, k, dt) => to + (x - to) * Math.exp(-dt * k)
const wave = (t, a, b) => Math.sin(Math.PI * ease((t - a) / (b - a)))

// 狼與野豬沒有耳骨。從兩種現用底模的靜姿耳廓生成左右兩個形變，
// 同底模只建一次，避免每隻動物每格拷貝整張頂點表。未辨識的網格不套。
// 形變只改耳尖，不改碰撞、足底與網格貼圖。
const earMeshes = new WeakMap()
function pinnae(T, skin, wolf, prepare = false) {
  const source = skin.geometry,
    pos = source.attributes.position
  if (pos.count !== (wolf ? 13618 : 12476) || source.morphAttributes.position || Array.isArray(skin.material))
    return
  let geo = earMeshes.get(source)
  if (!geo) {
    geo = new T.BufferGeometry()
    for (const key of Object.keys(source.attributes)) geo.setAttribute(key, source.attributes[key])
    geo.setIndex(source.index)
    geo.groups = source.groups.slice()
    geo.morphTargetsRelative = true
    const ears = (geo.morphAttributes.position = [0, 1].map(
      () => new T.BufferAttribute(new Float32Array(pos.count * 3), 3),
    ))
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i),
        a = Math.abs(x)
      if (wolf ? a < 0.075 || a > 0.19 || z < 0.62 || z > 0.78 : a < 0.205 || z < 0.46 || z > 0.635) continue
      const w = wolf ? ease((y - 0.335) / 0.125) : ease((y - 0.17) / 0.13) * ease((a - 0.205) / 0.07)
      ears[x < 0 ? 0 : 1].setXYZ(i, Math.sign(x) * 0.034 * w, -0.042 * w, -0.077 * w)
    }
    earMeshes.set(source, geo)
  }
  if (prepare) return
  // 這裡必須沿用 mobInit 已為個體複製的材質，受擊閃光還會透過 c.mats 寫入它。
  skin.geometry = geo
  skin.material.morphTargets = true
  skin.material.needsUpdate = true
  skin.updateMorphTargets()
  return skin.morphTargetInfluences
}

// 與原版 rig.gap 一起建表。只預備共用幾何，不改遠景材質或建立每隻的顯示層。
export function prepareWolf(T, skin) {
  shell(T, skin)
  preparePads(T, skin)
  pinnae(T, skin, true, true)
}

// 近身招判傷時，攻擊部位離身體中心多遠（reach）、最多可以往玩家踏多近（step）。單位公尺，已含體型。
// 判定範圍比身體搆得到的距離大一截，原本爪子、角、蹄都停在主角前面一公尺就扣血。
const STEPS = {
  wolf_snap: { reach: 2.07, step: 0.45 }, boar_kick: { reach: 1.21, step: 0.8 }, boar_spin: { reach: 1.47, step: 0.8 },
  tiger_swipe: { reach: 3.04, step: 0.9 }, deer_kick: { reach: 0.86, step: 0.8 }, ibex_butt: { reach: 1, step: 0.85 },
}
// 原始混合器、招式與地形決定腳掌，之後才做肩髖、頭尾與反作用。下一格判定前完整還原。
export function animal(T, m, skin) {
  const wolf = m.sp === 'wolf',
    boar = m.sp === 'boar',
    deer = m.sp === 'deer',
    cat = m.sp === 'lynx',
    goat = m.sp === 'ibex'
  const g = m.g,
    model = g.children[0],
    base = new T.Vector3()
  const find = (n) => g.getObjectByName(n)
  const hip = find('hips'),
    chest = find('chest'),
    back = find('spine2') || find('spine_03')
  const neck = find('neck_01') || find('neck1'),
    head = find('head'),
    jaw = find('jaw')
  const earL = find('earL'),
    earR = find('earR'),
    tail = find('tail1') || find('tail2') || find('tail_02'),
    tip = find('tail4')
  const ears = (wolf || boar) && !earL ? pinnae(T, skin, wolf) : null
  const limb = replant(T, skin, wolf ? 7 : cat ? 11 : 6.5, g, cat ? 0 : deer || goat ? 2 : 1),
    feet = support(T, skin, false)
  const gait = deer ? deerGait(T, m, skin) : null
  const pivot = deer || goat ? pivotSteps(T, 4, m.spec?.len || 1.7, skin) : null
  let pivotOn = null, leveled = false
  const contact = wolf && head && chest ? wolfContact(T, m, skin, model, head, jaw, chest) : null
  const gap = m.rig?.gap || skinGap(T, skin)
  const bones = skin.skeleton.bones.map((b) => ({
    b,
    q: new T.Quaternion(),
    last: new T.Quaternion(),
    p: new T.Vector3(),
    prev: new T.Vector3(),
    leg: /^(front|rear|clavicle)/.test(b.name),
  }))
  const legs = settle(T, skin.skeleton.bones.filter((b) => /^(front|rear|clavicle|tail)/.test(b.name)), m.spec?.len || 1.7)
  const offset = new T.Vector3(),
    axis = new T.Vector3(),
    inv = new T.Quaternion(),
    parent = new T.Quaternion(),
    q = new T.Quaternion(),
    e = new T.Euler()
  const scale = cat ? Math.min(2.2, Math.max(1, g.scale.x)) : 1
  let stamp,
    prev,
    age,
    heading,
    bend,
    turned = 0,
    drag,
    speed,
    x,
    y,
    yaw,
    time = 0,
    cycle = 0,
    look = 0,
    rock = 0,
    recoil = 0,
    toss = 0,
    whirl = 0,
    drop = 0,
    reachDip = 0,
    dipRate = 0,
    squat = 0,
    hipRate = 0
  const legA = new T.Vector3(), legB = new T.Vector3(), legC = new T.Vector3()
  const lunge = { key: '', since: 0, now: 0, size: 0, dir: new T.Vector3(), v: new T.Vector3() }
  const slew = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  let slack = 1
  let baseHeading = 0,
    previousState
  const hipAt = new T.Vector3(),
    lastHip = new T.Vector3()
  const stride = boar ? 1.35 : deer ? 1.83 : cat ? 1.95 : goat ? 1.4 : 1.52
  const seed = arc(m.X * 1.307 + m.Y * 0.915)
  function restore() {
    if (ears) ears[0] = ears[1] = 0
    limb.restore()
    g.rotation.y = baseHeading
    model.position.copy(base)
    for (let i = 0; i < bones.length; i++) {
      const j = bones[i]
      j.b.quaternion.copy(j.q)
      j.b.position.copy(j.p)
    }
  }
  // 先把模型座標軸轉成父骨的局部軸。各種底模的靜姿軸向不同。
  function rotate(b, pitch, turn, roll) {
    if (!b?.parent) return
    b.parent.getWorldQuaternion(parent).invert().multiply(g.quaternion)
    q.setFromEuler(e.set(pitch, turn, roll, 'YXZ'))
    q.premultiply(parent).multiply(parent.invert())
    b.quaternion.premultiply(q).normalize()
  }
  const patch = {}
  function terrainPatch(floor, cell) {
    const nb = m.rig?.nb
    if (!cell || (nb && (nb.wk.length || nb.pl.length))) return
    // 取涵蓋角色的五乘五格。三角形內高度不超過任一角點最大值。
    // 只在原野地形使用，橋板、邊界或框外頂點沿用完整查詢。
    const x = Math.floor((600 + g.position.x) / cell)
    const z = Math.floor((550 - g.position.z) / cell)
    patch.x0 = (x - 2) * cell - 600
    patch.x1 = (x + 3) * cell - 600
    patch.z0 = 550 - (z + 3) * cell
    patch.z1 = 550 - (z - 2) * cell
    if (patch.x0 <= -600 || patch.x1 >= 600 || patch.z0 <= -550 || patch.z1 >= 550) return
    let top = -Infinity
    for (let i = 0; i <= 5; i++)
      for (let j = 0; j <= 5; j++) top = Math.max(top, floor(patch.x0 + cell * i, patch.z0 + cell * j))
    patch.max = top + 1e-6
    return patch
  }
  function show(dt, floor, frame, fade, P, cell) {
    const c = m.cb,
      st = c.st,
      M = c.moves[c.mv],
      action = st === 'wind' || st === 'strike' || st === 'recover'
    const fresh = stamp !== frame - 1 || Math.hypot(m.X - x, m.Y - y) > 2
    const dist = fresh ? 0 : Math.hypot(m.X - x, m.Y - y)
    const v = Math.min(12, dist / Math.max(0.001, dt))
    if (fresh) {
      reachDip = dipRate = squat = 0
      time = cycle = age = bend = drag = look = rock = recoil = 0
      heading = yaw = m.head
      speed = m.va || 0
      feet.reset()
      contact?.reset()
    }
    x = m.X
    y = m.Y
    stamp = frame
    base.copy(model.position)
    baseHeading = g.rotation.y
    const key = action ? M : st
    if (prev !== key || fresh) age = fresh ? 1 : 0
    age += dt
    prev = key
    const weight = 1 - fade
    const delta = arc(m.head - heading)
    heading = m.head
    const accel = clamp((v - speed) * 0.055, 0.32)
    speed = follow(speed, v, v > speed ? 12 : 18, dt)
    const calm = !action && st !== 'stag' && st !== 'dead'
    const planted = !c.lift && st !== 'strike' && st !== 'dead'
    const limit = st === 'strike' ? 11 : st === 'wind' ? 8.5 : boar ? 5.05 : deer || goat ? 5.85 : 7
    const error = arc(m.head - yaw)
    // 轉身快停下來了（多半接著起手）：身體提早跟上，起手那一格頭尾和預警對得齊
    const easing = calm && (boar || wolf) && Math.abs(delta) < Math.abs(turned) ? 1 + 1.4 * clamp((Math.abs(turned) - Math.abs(delta)) / Math.max(dt, 0.001) / 34 / Math.max(dt, 0.001), 1) : 1
    turned = delta
    yaw += clamp(error * (1 - Math.exp(-dt * (action ? 36 : 17 * easing))), limit * easing * dt)
    const lag = arc(m.head - yaw)
    g.rotation.y = baseHeading + lag * weight
    const rate = delta / Math.max(dt, 0.001)
    bend += clamp(follow(bend, clamp(rate * 0.095, 0.53), boar ? 7 : 12, dt) - bend, dt * 4.5)
    drag = follow(drag, bend, 5, dt)
    whirl = fresh ? 0 : follow(whirl, calm ? Math.min(7, Math.abs(rate)) : 0, 14, dt)
    time += dt
    cycle += (dist * 2 * Math.PI) / stride
    const t = time + seed
    const moving = ease(speed / 1.2)
    const fast = ease((speed - 2.15) / 3.35)
    const trot = moving * (1 - fast)
    const wait = (slew[6] = fresh ? (calm ? 1 - moving : 0) : slew[6] + clamp((calm ? 1 - moving : 0) - slew[6], dt * 8))
    const phase = Math.sin(cycle)
    const breath = Math.sin(3.5 * t) + 0.32 * Math.sin(6.2 * t)
    const gaze = arc(Math.atan2(P.X - m.X, P.Y - m.Y) - yaw)
    // 玩家繞到正後方時視角在 ±180 度翻號，頭會一格從左甩到右。看不到的角度就慢慢轉回正面
    const target = st === 'roam' ? 0.39 * Math.sin(t * 1.67) + 0.16 * Math.sin(t * 3.9) : clamp(gaze, 0.88) * (1 - ease((Math.abs(gaze) - 1.9) / 0.8))
    look = follow(look, calm ? target : 0, action ? 19 : 8, dt)
    rock = follow(rock, calm ? accel : 0, 11, dt)
    const hurt = st === 'stag' && previousState !== 'stag' && !fresh
    previousState = st
    // 12-22 實戰逐格量：招式被打斷、受擊的那一格，蹲伏與後縮的疊加量從 1 直接歸零或跳滿，頭會單格甩 1.5 公尺。
    // 每個疊加量限制變化速度（約三格走完），第一格就看得到反應，但不會斷開。
    // 近處挨刀的方向由 flinch.mjs 疊上去；這裡一律往後縮，從背後打會變成迎著刀退，所以只留給硬直和遠處
    const jab = Math.min(1, c.rcP || 0)
    recoil += clamp(Math.max(hurt ? 1 : 0, m.jolt === undefined ? jab : 0, recoil * Math.exp(-dt * 9)) - recoil, fresh ? 1 : dt * (deer || goat ? 14 : cat ? 9 : 11))
    if ((wolf || boar || cat) && st === 'stag') recoil = Math.max(recoil, .38 * wave(age, 0, .145))
    const ramp = (k, v) => (slew[k] = fresh ? v : slew[k] + clamp(v - slew[k], dt * 20))
    // 假動作的節拍在硬直時照樣走，回到追擊那格可能已經踏到一半
    const feint = (slew[7] = fresh ? 0 : slew[7] + clamp((st === 'chase' && wolf ? c.v2Feint || 0 : 0) - slew[7], dt * 6))
    const wind = ramp(0, st === 'wind' ? ease(c.t / c.wind) : 0)
    const u = st === 'strike' && M ? c.t / M.strike : 0
    const kick = action && M?.behind
    const launch = ramp(1, st === 'strike' ? wave(u, 0, 1) : 0)
    const plant = ramp(2, st === 'recover' ? wave(c.t, 0, Math.min(0.36, c.rec)) : 0)
    const lift = ramp(3, st === 'recover' ? wave(c.t, 0.15, c.rec) : 0)
    const loading = ramp(4, st === 'wind' ? ease(c.t / c.wind) : st === 'strike' ? 1 - ease(u / 0.32) : 0)
    const claw = cat && c.mv === 'tiger_swipe'
    // 夜鉤猞爪擊的原片本來就壓肩低頭，再疊滿下蹲會下巴碰地、整隻被墊高十幾公分；
    // 出手時後腳站著，也不能整隻往前送太多，後腿會被拉離地
    const sink = (claw ? 0.3 : 1) * loading + 0.6 * plant + 0.61 * feint
    const arch = ramp(5, wave(st === 'wind' ? c.t / c.wind : 0, 0.03, 0.94))
    const scanning = Math.sin(1.85 * t) * wait
    // 走跑的起伏與前後擺原片本來就有。再疊一份、蹄子又釘在原地，野鹿、岩羊幾乎伸直的腿每格都在抖（身體差一公分，膝蓋就折二十度）
    const sway = cat ? 1 : 0
    const flex = (0.019 * trot + 0.044 * fast) * phase * sway
    const shift = (0.035 * scanning + 0.029 * trot * phase * sway - 0.084 * bend * (deer || goat ? 0.4 : 1)) * weight
    // 切段頭幾格用上一姿勢制動。受擊不鎖死四肢，預備到出手沿用同一段時間。
    for (let i = 0; i < bones.length; i++) {
      const j = bones[i]
      j.q.copy(j.b.quaternion)
      j.p.copy(j.b.position)
    }
    if (gait && calm && !fresh && (speed > 0.05 || gait.on())) gait(speed > 0.05 ? speed : 0, dist, dt)
    else gait?.stand(fresh ? 1 : dt)
    const blend = (1 - ease(age / (boar ? 0.18 : 0.145))) * weight
    for (let i = 0; i < bones.length; i++) {
      const j = bones[i],
        b = j.b
      // 根骨的父座標在各解算器之間不同（有的移模型、有的移根骨），逐骨混合會把整隻往後甩半公尺。
      // 近景播放器有接續層（handoff）時，換手由它在身體座標裡混，這裡不碰根骨。
      if (!fresh && !(m.rig?.hand && b.name === 'root')) {
        const a = b.quaternion.angleTo(j.last)
        const max = dt * (j.leg ? 15 : 8)
        if (a > max) b.quaternion.slerp(j.last, Math.max(blend, j.leg ? 0.18 : 0.72) * (1 - max / a))
        b.position.lerp(j.prev, blend * 0.63)
      }
      j.last.copy(b.quaternion)
      j.prev.copy(b.position)
    }
    const flight = action && M.shape === 'leap' ? launch : 0
    // 判傷前 0.1 秒踏進去、打完退回原位。距離與方向在踏出那一格就定死，玩家閃開不會追著吸過去。只動畫面，不動判定。
    const S = action && STEPS[c.mv]
    const since = st === 'wind' ? c.t - c.wind : st === 'strike' ? c.t : M ? M.strike + c.t : 9
    let into = 0
    if (S && since > -0.1) {
      if (lunge.key !== c.mv || since < lunge.since) {
        const dx = P.X - m.X, dy = P.Y - m.Y, d = Math.hypot(dx, dy) || 1, h = m.head + (M.dir || 0)
        lunge.key = c.mv
        lunge.size = Math.max(0, Math.min(S.step, d - S.reach - 0.45))
        if (M.shape === 'circle') lunge.dir.set(dx / d, 0, -dy / d)
        else lunge.dir.set(Math.sin(h), 0, -Math.cos(h))
      }
      lunge.since = since
      into = ease((since + 0.1) / (M.at + 0.1)) * (1 - ease((since - M.at - 0.08) / 0.34))
    } else lunge.key = ''
    lunge.now = fresh ? 0 : lunge.now + clamp(into - lunge.now, dt * 9)
    lunge.v.copy(lunge.dir).multiplyScalar(lunge.now * lunge.size * weight)
    const hop = 0.09 * scale * Math.sin(Math.PI * lunge.now) * Math.min(1, lunge.size / 0.4) * weight
    // 站著轉身：對角兩蹄釘住、另外兩蹄提起來換位
    if (pivot) {
      if (fresh) pivot.reset()
      // 站在平台、橋面上時沒有坡，用站面高度
      const deck = Math.abs(m.y - floor(g.position.x, g.position.z)) >= 0.04, land = (x, z) => (deck ? m.y : floor(x, z))
      // 身體只跟著坡前後傾。側坡上兩側蹄子的地面差兩、三十公分，要各自落到腳下的地面，不然下坡那側整排懸空
      const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y), tilt = Math.tan(m.pp || 0)
      leveled = false
      pivotOn = (feet) => {
        let low = 0
        leveled = true
        if (!deck && !c.lift) for (const f of feet) {
          const x = f.foot.x - g.position.x, z = f.foot.z - g.position.z
          const dy = clamp(land(f.foot.x, f.foot.z) - m.y - (x * fx + z * fz) * tilt, 0.35)
          f.foot.y += dy
          f.origin.y += dy
          low = Math.min(low, dy)
        }
        slew[9] = fresh ? low : slew[9] + clamp(low - slew[9], dt * 0.9)
        pivot.step(dt, g.rotation.y, v, feet, g.position.x, land, g.position.z, calm && !c.lift && !(st === 'roam' && m.graze && m.restFor), st === 'stag' || st === 'dead')
        // 落點搆不到就由身體蹲一點去就牠，不是把腿拉到全直：拉直的那一格膝蓋會轉六、七十度，停轉時最明顯
        let far = 0
        if (pivot.active || pivot.leaving) for (const f of feet) {
          f.hip.getWorldPosition(legA)
          f.knee.getWorldPosition(legB)
          const full = legA.distanceTo(legB) + legB.distanceTo(f.end.getWorldPosition(legC))
          far = Math.max(far, legA.distanceTo(f.origin) - 0.955 * full)
        }
        // 橫著走、往後退時一直保持微蹲，不然每跨一步身體就一沉一浮。只能蹲一點點：蹲滿時岩羊矮 17 公分，像趴著走
        const want = Math.min((pivot.glide ? 0.03 : goat ? 0.085 : 0.07) * (m.spec?.len || 1.7) / 1.7, Math.max(1.1 * far, pivot.glide ? Math.max(0.005, Math.min(reachDip, 0.03)) : pivot.strafe ? Math.max(0.03, reachDip) : goat && pivot.active ? 0.03 : 0))
        // 沉下去、浮上來的速度本身也慢慢變，身體才不會一格頓一下
        dipRate += clamp(clamp((want - reachDip) * 14, 1.1) - dipRate, dt * 24)
        if (reachDip < want === dipRate < 0 && Math.abs(want - reachDip) < 0.004) dipRate *= 0.5
        reachDip = Math.max(0, reachDip + dipRate * dt)
      }
    }
    // 12-23 畫面朝向（yaw）比遊戲朝向慢半拍，步態層卻是照遊戲朝向把腳釘在地上。直接記的話，釘住的四隻腳會跟著身體一起被轉走，
    // 邊走邊轉時每秒在地上拖一公尺。記腳的位置時先把落後的那一段轉回來，身體慢慢跟上、腳留在原地。野鹿、岩羊由 pivot 處理。
    // 落後太多時只退一部分，不然腳會搆不到地；只有野豬需要
    const undo = clamp(lag, boar ? 0.25 : 0) * weight
    const unlag = pivotOn || !undo ? pivotOn : (legs) => {
      q.setFromAxisAngle(axis.set(0, 1, 0), -undo)
      for (const f of legs) {
        f.origin.sub(g.position).applyQuaternion(q).add(g.position)
        f.foot.sub(g.position).applyQuaternion(q).add(g.position)
        f.world.premultiply(q)
      }
    }
    limb.capture(planted || flight > 0 || loading > 0.001 || (kick && launch > 0) || lunge.now > 0, dt, fresh, lunge.now > 0 ? lunge.v : null, hop, unlag)
    if (pivot && !leveled) (reachDip *= Math.exp(-dt * 8)), (dipRate = 0)
    if (pivot && !leveled) slew[9] += clamp(-slew[9], dt * 0.9)
    const stampFoot = st === 'wind' && M.shape === 'line' ? Math.sin((4 * Math.PI * c.t) / c.wind) * arch : 0
    // 飛撲不是直立跳。起飛先抬肩，空中沿前進方向探爪，接近地面時壓回前掌。
    const dive = cat && flight ? ease(u / 0.28) * (1 - ease((u - 0.69) / 0.31)) : 0
    const gather = (cat ? 0.185 : boar ? 0.12 : deer || goat ? 0.112 : 0.137) * sink
    // 換步時身體略蹲。站姿的前腿幾乎伸直，不蹲的話釘住的前蹄搆不到地
    // 換一輪步子時 active 會斷一格，多留半步才站起來
    squat = pivot?.active ? 0.07 : squat - dt
    const dip = pivot ? (slew[8] = fresh ? 0 : slew[8] + clamp((squat > 0 ? (goat && pivot.glide ? 0.2 : 1) : 0) - slew[8], dt * 8)) * (goat ? 0.075 : 0.03) : 0
    const height =
      scale *
      (-dip - reachDip / scale + (pivot ? 0.9 * slew[9] : 0) / scale - gather - 0.071 * recoil + (deer || goat ? 0.008 : 0.032) * wait * breath + flex - (deer || goat ? 0 : 0.034) * Math.abs(bend) + 0.09 * flight)
    const surge =
      scale *
      (-0.2 * loading + (claw ? 0.06 : 0.195) * launch - 0.14 * recoil + 0.21 * feint + (deer || goat ? 0.008 : 0.032) * wait * Math.cos(t * 2.3))
    offset.set(shift, height * weight, surge * weight).divide(g.scale)
    model.position.add(offset)
    if (lunge.now > 0) model.position.add(offset.copy(lunge.v).applyQuaternion(inv.copy(g.quaternion).invert()).divide(g.scale))
    const lean = clamp(bend * (0.18 + 0.3 * moving), 0.24)
    const pulse = 0.048 * breath * wait * (deer || goat ? 0.4 : 1) + (0.052 * trot * phase + 0.11 * fast * Math.sin(cycle - 0.7)) * sway
    // 野鹿吃草：頸子不夠長，胸口再低一點嘴才搆得到地，前腿跟著彎
    const bow = deer && m.graze && m.restFor && st === 'roam' ? 1 - m.t / m.restFor : 0
    slew[10] = fresh ? 0 : follow(slew[10], bow > 0.08 && bow < 0.84 ? 0.13 : 0, 7, dt)
    rotate(
      hip,
      weight * (0.07 * loading - 0.065 * plant + slew[10]),
      weight * (0.21 * drag),
      weight * (0.06 * scanning - (deer || goat ? 0 : 0.25) * lean), // 鹿、羊骨盆一側傾，內側後蹄就貼著地往前刮
    )
    rotate(
      back,
      weight * (0.075 * sink - 0.105 * launch + 0.43 * pulse),
      weight * (-0.38 * bend - 0.19 * look),
      weight * (-0.57 * lean),
    )
    rotate(
      chest,
      weight * (0.12 * sink + 0.14 * dive + 0.36 * rock - 0.22 * recoil - 0.08 * lift + 0.34 * pulse),
      weight * (-0.45 * bend - 0.17 * look + 0.115 * scanning - 0.12 * recoil),
      weight * (-0.48 * lean + 0.13 * recoil),
    )
    // 野鹿、岩羊、野豬衝撞用角和獠牙頂人：衝刺時頭壓低，真的撞到才上挑
    const horn = (deer || goat || boar) && action && M.shape === 'line'
    toss = horn && c.hitDone && !c.miss ? toss + dt : 0
    const fling = toss ? wave(toss, 0, 0.34) : 0
    // 灰狼撲擊的抬頭由撲擊模組決定，這裡再往上仰會把喉嚨和胸毛扯長；夜鉤猞低撲要壓著頭看人，仰起來只看得到下巴
    // 爪擊保持視線在目標高度，避免把飛撲的仰頭也疊進短促的抬肩。
    const reach = (wolf ? 0 : claw ? 0.08 : cat && action && M.shape === 'line' ? 0.3 : kick ? 0.16 : horn ? (boar ? 0.3 : 0.12) : boar ? -0.26 : -0.32) * launch - 0.8 * fling
    const nod =
      (boar ? 0.2 : 0.15) * sink +
      reach +
      0.26 * dive +
      0.13 * plant -
      0.24 * lift -
      0.3 * recoil -
      0.26 * arch +
      0.15 * wait * Math.sin(t * 2.15)
    rotate(
      neck,
      weight * (nod - 0.37 * rock),
      weight * (-0.46 * look - 0.28 * bend),
      weight * (-0.19 * bend),
    )
    rotate(
      head,
      weight * (-0.52 * pulse - 0.17 * rock - 0.08 * loading - 0.07 * scanning - 0.3 * fling),
      weight * (-0.19 * look - 0.14 * bend),
      weight * (0.1 * wait * Math.sin(2.47 * t) + 0.26 * lean),
    )
    rotate(jaw, weight * (0.13 + 0.08 * breath + 0.26 * loading + 0.19 * launch), 0, 0)
    const twitch = Math.max(0, Math.sin(3.43 * t)) ** 8
    if (ears) {
      ears[0] = weight * Math.min(1, 0.57 * loading + 0.76 * twitch + 0.35 * Math.max(recoil, jab))
      ears[1] =
        weight * Math.min(1, 0.67 * loading + 0.68 * Math.max(0, Math.sin(t * 4.2)) ** 8 + 0.25 * Math.max(recoil, jab))
    }
    rotate(earL, weight * (-0.47 * loading + 0.37 * twitch), 0.12 * look * weight, 0.23 * twitch * weight)
    rotate(
      earR,
      weight * (-0.37 * loading + 0.31 * Math.max(0, Math.sin(t * 4.2)) ** 8),
      -0.18 * look * weight,
      0,
    )
    rotate(
      tail,
      weight * (0.24 * wind - 0.18 * plant + 0.17 * fast + 0.12 * Math.sin(t * 5.2)),
      weight * (0.62 * drag + 0.35 * Math.sin(4.75 * t) + 0.19 * phase),
      0,
    )
    rotate(
      tip,
      weight * (0.19 * Math.sin(t * 5 - 1.45)),
      weight * (0.21 * Math.sin(4.75 * t - 1.5) + 0.4 * drag),
      0,
    )
    // 收招交回走跑時，原片可能把高度從模型根節點轉回髖骨。以世界座標限制換層的跳動。
    if (hip) {
      hip.getWorldPosition(hipAt)
      hipAt.sub(g.position)
      hipAt.y += g.position.y - m.y
      if (fresh) lastHip.copy(hipAt)
      const max = dt * (action ? 5.4 : 3.1) * scale
      offset.subVectors(lastHip, hipAt)
      offset.x -= clamp(offset.x, max)
      offset.z -= clamp(offset.z, max)
      offset.y -= clamp(offset.y, c.lift ? dt * 12 : max)
      // 換片段時胸髖會一格沉兩三公分，野豬換檔最明顯。升降的速度一格最多變 8 公釐（起手時 16），腿這時還沒解，腳不受影響
      const move = hipAt.y + offset.y - lastHip.y
      if (!cat && !wolf && (calm || st === 'wind') && !fresh && !c.lift) {
        const most = (calm ? (deer || goat ? 0.007 : 0.008) : 0.016) * (dt * 60) ** 2, keep = hipRate * dt
        offset.y += Math.max(keep - most, Math.min(keep + most, move)) - move
      }
      offset.multiplyScalar(weight)
      hipRate = fresh ? 0 : clamp((hipAt.y + offset.y - lastHip.y) / Math.max(dt, 0.004), 3) // 極短的一格除出上百公尺的速度，整隻會飛上天
      lastHip.copy(hipAt).add(offset)
      model.position.add(offset.applyQuaternion(inv.copy(g.quaternion).invert()).divide(g.scale))
    }
    limb.step(
      dt,
      !fresh && calm && !deer && !goat && speed > 0.15,
      fade,
      stampFoot,
      0.23 * Math.cos(4 * Math.PI * wind),
      flight,
      kick ? launch : 0,
      dive ? u : 0,
      speed + 0.8 * whirl, // 轉身時腳劃得更快，不能被當成瞬移拖住
      st !== 'dead',
    )
    const steady = c.show || c.mv === 'boar_spin' && action || calm && age > 0.25
    slack = fresh ? 1 : slack + clamp((pivot?.active && calm ? (dt < 0.02 ? 2.2 : 150 * dt) : pivot?.leaving ? 1.5 : steady ? (deer || goat ? 2.4 : 1.4) : 1) - slack, dt * (pivot?.active ? 400 : 8))
    legs(dt, fresh, g, m.X - 600, m.y, 550 - m.Y, g.rotation.y, slack, wolf && action && st !== 'wind' && m.rig?.mode === 'pn' ? m.rig.floor || plane : null)
    const surface = Math.abs(m.y - floor(g.position.x, g.position.z)) < 0.04 ? floor : null
    // 撲咬、飛撲落地：腳還在追上落點的那幾格，整隻會飄在離地十公分的地方，像又彈了一下。照最低的那隻腳把身體放回地面
    if (wolf && st === 'recover' && m.rig?.mode === 'pn' && !fresh) {
      g.updateMatrixWorld(true)
      const over = gap(m.rig.floor || surface || plane) - 0.004
      drop = Math.max(0, Math.min(over, drop + dt * 3, 0.2))
      model.position.y -= drop / g.scale.y
    } else drop = 0
    let low = Infinity
    const close = contact && c.agg && Math.hypot(P.X - m.X, P.Y - m.Y) < 12
    if (!close && (cat || action || st === 'stag' || age < 0.23 || sink > 0.1 || Math.abs(bend) > 0.21)) {
      g.updateMatrixWorld(true)
      const ground = m.rig?.floor || surface || plane
      low = gap(ground, ground === plane ? undefined : terrainPatch(floor, cell))
    }
    feet.solve(g, model, dt, surface, m.y, planted && calm && recoil < 0.02, low, undefined, drop > 0 ? 70 : 18, undefined, !cat && (calm || (st === 'wind' && (wolf || boar))) && !fresh && !c.lift && fade <= 0)
    if (close) {
      contact.measure(dt, m.rig?.floor || surface || plane)
      return contact
    }
    contact?.reset()
    if (fade > 0) {
      model.position.lerp(base, fade)
      for (let i = 0; i < bones.length; i++) {
        const j = bones[i]
        j.b.quaternion.slerp(j.q, fade)
        j.b.position.lerp(j.p, fade)
      }
    }
  }
  function plane() {
    return m.y
  }
  return { show, restore, get push() { return contact?.a } }
}
