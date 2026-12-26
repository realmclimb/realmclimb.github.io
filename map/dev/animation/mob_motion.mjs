import { brakeSteps } from './mob_brake.mjs'
import { turnSteps } from './mob_turn.mjs'
import { mobGround } from './mob_ground.mjs'
import { headClearance } from './mob_head.mjs'
import { clamp, wrap, ease } from './timing.mjs'
import { meshContacts } from './contacts.mjs'
import { foreleg } from './foreleg.mjs'
// A 版。上半身、步態相位、擺腿取自 Meshy。實際行程由外層提供，這裡不改世界位移。
const mix = (a, b, x) => a + (b - a) * x
const limit = (x, k) => Math.max(-k, Math.min(k, x))
const pulse = (t, a, b, c) => ease((t - a) / (b - a)) * ease((c - t) / (c - b))
// 相位取逐腳後掃區間中心。步行與奔跑先對齊同側落掌，再混合。
const bw = [0.5, 0.03, 0.075, 0.59],
  br = [0.711, 0.595, 1.018, 0.159],
  // 12-22 改用牛奔跑（boar_bake.mjs）：後左、後右、前右、前左依序落地，像豬一樣後腿先蹬、前身再接
  bc = [1.08, 0.87, 0.48, 0.62]
const lw = [0.274, 0.775, 0.917, 0.429],
  lr = [0.574, 0.544, 1.016, 0.862]

const gallop = (v) => ease((v - 2.05) / 2.15)
export function cadence(boar, v) {
  return mix(boar ? 1 + 0.22 * v : 1.15 + 0.28 * v, boar ? 1.37 + 0.146 * v : 1.53 + 0.155 * v, gallop(v))
}
// 野豬甩牙旋身的整圈朝向（弧度，加在牠原本的朝向上）。先往反方向扭 0.35 蓄力，再越轉越快，
// 判傷那格剛好轉滿一圈、獠牙掃到正前方；撞到之後只多帶 0.3，收招時踩回來。判定仍用原本的朝向與整圈範圍。
export function spinYaw(t, M) {
  const hit = M.wind + M.at,
    coil = 0.28 * M.wind,
    full = Math.PI * 2
  if (t <= coil) return -0.35 * ease(t / coil)
  if (t < hit) return -0.35 + (full + 0.1) * ((t - coil) / (hit - coil)) ** 1.7
  const s = t - hit
  return full - 0.25 + 0.55 * (1 - Math.exp(-14 * s)) - 0.3 * ease((s - 0.16) / (M.strike - M.at + M.recover - 0.2))
}
export function mobMotion(T, r, model, species, trial = false) {
  let filtered = 0
  if (species !== 'boar' && species !== 'lynx') throw Error(species)
  const boar = species === 'boar',
    corrected = headClearance(r.skin, species)
  const { root, feet } = r,
    bones = r.skin.skeleton.bones,
    size = new T.Box3().setFromObject(model).getSize(new T.Vector3()),
    // T19 校正值是以 1.35 m 夜鉤猞量得。外層改變體型時，整套解算仍在校正空間進行。
    ratio = boar ? 1 : Math.max(size.x, size.z) / 1.35,
    scale = root.scale.x / ratio
  const V = T.Vector3,
    Q = T.Quaternion
  const bone = (n) => bones.find((b) => b.name === n)
  const boneRoot = bone('root'),
    upper = bone('spine_03'),
    pelvis = bone('hips'),
    chest = bone('chest'),
    neck = bone('neck_01'),
    neck2 = bone('neck1'),
    spine = bone('spine2'),
    base = model.position.clone(),
    rotation = model.quaternion.clone(),
    terrain = mobGround(T, boar, model)
  const tailIndex = bones.indexOf(bone('tail1'))
  // 起步混完的速度（校正空間）。夜鉤猞原本 0.78 才混完，那時第二段權重已到 0.98，後掌會在一格內從前擺跳回後擺一公尺
  const start = boar ? 0.78 : 0.42
  const rigid = bones.filter((b) => /^(ear|jaw|head)/.test(b.name))
  const source = bones.map((b) => ({
    b,
    p: b.position.clone(),
    q: b.quaternion.clone(),
    rest: b.position.clone(),
    bind: b.quaternion.clone(),
  }))
  const restore = () => {
    for (let i = 0; i < source.length; i++) {
      const o = source[i]
      o.b.position.copy(o.p)
      o.b.quaternion.copy(o.q)
    }
    model.position.copy(base)
    model.quaternion.copy(rotation)
  }
  // 牛奔跑片段沒載到就沿用狼的奔跑
  const heavy = boar && !!r.actions.B_cattle_run,
    clips = heavy ? { ...r.species.clips, run: 'B_cattle_run' } : r.species.clips,
    gait = heavy ? bc : br,
    // 奔跑片段的骨盆高度、前後與俯仰平均值
    mean = heavy ? { y: -0.2, z: -0.282, pitch: 0.09 } : { y: 0.06, z: 0.57, pitch: 0.16 }
  // 夜鉤猞的上臂起點就是肘骨，平移它會改變原始上臂長度。
  const contact = meshContacts(T, r, !boar)
  const brake = brakeSteps(boar)
  const turn = turnSteps(boar)
  const pos = (o, v) => v.setFromMatrixPosition(o.matrixWorld)
  const states = feet.map((f) => ({
    f,
    locked: false,
    early: false,
    anchor: new V(),
    tilt: new Q(),
    startX: 0,
    startZ: 0,
    raw: new V(),
    upper: f.hip.position.clone(),
    lastKnee: new Q(),
    lastHip: new Q(),
    phase: 0,
    duty: 0,
    // 野豬的兩前腿共用胸骨，F 的兩個轉軸下移到各自的上臂、前臂。
    arm: boar ? { hip: f.knee, link: f.link, toe: f.toe } : f,
    window: { start: 0, duty: 0 },
  }))
  const adjust = foreleg(T, { span: boar ? 0.08 : 0.1, reach: boar ? 0.65 : 0.35, angle: 0.118 })
  const tmp = new V(),
    world = new V(),
    saved = new Q(),
    hip = new V(),
    target = new V(),
    forward = new V(0, 0, 1)
  let landed = false
  let phase = 0,
    time = 0,
    pace = -1,
    yawAt,
    whirl = 0 // 平滑過的轉身角速度（弧度／秒）
  function reset() {
    filtered = 0
    landed = false
    terrain.reset()
    turn.reset()
    brake.reset()
    restore()
    for (const a in r.actions) r.actions[a].stop()
    for (let i = 0; i < source.length; i++) {
      const o = source[i]
      o.b.position.copy(o.rest)
      o.p.copy(o.rest)
      o.b.quaternion.copy(o.bind)
      o.q.copy(o.bind)
    }
    phase = time = 0
    pace = -1
    yawAt = undefined
    whirl = 0
    for (let i = 0; i < 4; i++) states[i].stair = states[i].early = states[i].locked = states[i].ease = states[i].hop = false
    root.updateMatrixWorld(true)
  }
  // 外層只提供水平朝向與站面位置。ha 取渲染世界 XZ，回傳絕對高度。
  const physical = new V()
  let heightAt
  function localHeight(x, z) {
    return heightAt(x * ratio, z * ratio) / ratio
  }
  // 60 Hz 的 .5 秒前搖可能以 .499999… 結束，下一格出招又取 .5。
  // 只補顯示角度的重複取樣，在碰撞前還清，不推進動畫、判傷與 AI 朝向。
  let spinTime = -1, owed = 0
  function update(dt, dist, M = null, t = 0, ha = null, backing = false) {
    if ((M?.id ?? M?.clip) === 'boar_spin') {
      const elapsed = t - M.wind
      if (elapsed < 0 || t < spinTime) owed = 0
      else if (elapsed === 0 && spinTime >= 0) owed = Math.min(.025, Math.max(0, dt - (t - spinTime)))
      if (owed && elapsed >= 0 && elapsed < M.at) {
        const extra = owed * (1 - ease(elapsed / M.at))
        root.rotation.y += spinYaw(t + extra, M) - spinYaw(t, M)
      }
      spinTime = t
    } else spinTime = -1
    if (Math.abs(ratio - 1) < 1e-6) return solve(dt, dist, M, t, ha, backing)
    // 脫困、網路跳位等非步行位移必須先清掉四掌的世界錨點與轉步起點。
    if (dist > Math.max(0.45, dt * 12)) {
      turn.reset()
      terrain.reset()
      brake.reset()
      for (let i = 0; i < 4; i++) states[i].locked = states[i].early = states[i].stair = states[i].ease = false
    }
    physical.copy(root.position)
    const k = root.scale.x
    heightAt = ha
    root.position.divideScalar(ratio)
    root.scale.setScalar(scale)
    try {
      return solve(dt, dist / ratio, M, t, ha ? localHeight : null, backing)
    } finally {
      root.position.copy(physical)
      root.scale.setScalar(k)
      root.updateMatrixWorld(true)
    }
  }
  function solve(dt, dist, M, t, ha, backing) {
    const speed = dt > 0 ? dist / dt : 0,
      id = M?.id ?? M?.clip
    const charge = id === 'boar_charge',
      kick = id === 'boar_kick',
      spin = id === 'boar_spin',
      swipe = id === 'tiger_swipe',
      jump = id === 'tiger_pounce',
      low = id === 'tiger_lunge'
    const u = M ? (t - M.wind) / M.strike : 0,
      end = M ? M.wind + M.strike : 0,
      hit = M ? M.wind + (M.at || 0) : 0
    // 跨過落地時間的那格仍可能包含最後一段突進，下一格才計收招位移。
    const lunging = charge || jump || low
    const recovering = lunging && landed && t > end + 1e-6
    landed = lunging && t >= end - 1e-6
    if (!recovering) brake.reset()
    const braking = recovering && brake.advance(dt, dist, speed)
    const flight = (jump || low) && u > 0 && u < 1
    const drive = charge ? ease((t - M.wind + 0.16) / 0.16) * ease((end + 0.18 - t) / 0.18) : 0
    // 只讀外層實際轉角。後蹬保留原姿，飛撲離地與衝鋒啟動後交回原有擺腿。
    turn.advance(root.rotation.y, dt, spin || (M ? u < 0 && !kick && !drive : speed < 0.55), spin)
    // 片段混合依實際跑速，步幅與接觸錨點才用縮小後的距離。
    // 試驗只平滑步頻和混合權重。下方 stride 與世界錨點仍讀碰撞後實移。
    if (trial) filtered = M ? 0 : mix(filtered, speed, 1 - Math.exp(-dt * (speed > filtered ? 12 : 18)))
    const visual = trial ? filtered : speed
    // 慢走中一開始原地轉身，走路姿勢曾經一格就換成站姿，頭單格甩 20 公分。約 0.12 秒換完
    const wish = turn.active ? 0 : ease(visual / start)
    pace = M || pace < 0 ? wish : pace + limit(wish - pace, dt * (boar ? 8 : 14))
    const run = M ? drive : trial ? ease((visual * ratio - 2.85) / 2.4) : gallop(speed * ratio),
      moving = M ? drive : wish
    // 12-23 邊走邊轉時，腳在地上劃過的距離還要加上身體轉動那一份。原本步頻只看前進速度，慢走急轉一步踩半秒、
    // 身體轉過一弧度多，腳越過中線被強制放開，下一格又在三十公分外釘住，看起來就是一頓一頓地拖腳
    const spun = yawAt === undefined ? 0 : Math.atan2(Math.sin(root.rotation.y - yawAt), Math.cos(root.rotation.y - yawAt))
    yawAt = root.rotation.y
    whirl = M || turn.active || dt <= 0 ? 0 : mix(whirl, limit(spun / dt, 7), 1 - Math.exp(-dt * 16))
    const hz = cadence(boar, visual) + (boar ? 0.42 : 0.34) * Math.max(0, Math.abs(whirl) - 0.6)
    time += dt
    // 夜鉤猞退步以實移和轉身弦長推進，直退每輪 1.5 公尺。撞牆或高格率的空步不偷跑。
    const advance = backing ? Math.hypot(dist * ratio, 2 * Math.sin(spun / 2)) / 1.5 : dt * hz
    if (!M) phase = wrap(phase + advance)
    // 衝撞兩個大步。原本三步等於每秒五步，腿一格掃半公尺，看起來在抖
    const p = charge ? wrap(2 * clamp(u) + 0.32) : phase
    // 預備時四蹄踩住蓄力，出手才放開；身體姿勢仍提早 0.16 秒壓低
    const go = charge ? ease((t - M.wind) / 0.16) * ease((end + 0.18 - t) / 0.18) : moving
    const stride = M ? ((M.dash || 0) * (charge ? go : drive)) / (charge ? 2 : 3) : turn.active ? 0 : backing ? dist / Math.max(advance, 1e-6) : speed / hz
    // 盾前的退讓僅存在於繪製階段，掌心的世界錨點要連同退讓量一起算。
    const ward = !boar && r.wardStep
    const dx = root.position.x + (ward ? ward.x / ratio : 0),
      dz = root.position.z + (ward ? ward.z / ratio : 0),
      h = root.rotation.y,
      cs = Math.cos(h),
      sn = Math.sin(h)
    world.copy(root.position)
    saved.copy(root.quaternion)
    root.position.setScalar(0)
    root.quaternion.identity()
    // 還原上一個原始取樣，讓 r128 的常數軌和混合快取也能正確復原。
    restore()
    // 衝撞三個奔跑週期。野豬攻擊原片都有 0.2 秒前導。
    if (boar && M) {
      const k = charge ? 'B_charge' : kick ? 'B_kick' : 'B_spin'
      r.sample(k, Math.min(t + 0.2, r.duration(k)), clips.run, p * r.duration(clips.run), drive * 0.83)
    } else if (low) {
      const at =
        u < 0
          ? 0.047 * ease(t / M.wind)
          : u <= 1
            ? 0.047 + 0.513 * u
            : 0.56 + 0.54 * clamp((t - end) / M.recover)
      r.sample('L_leopard_skill_feipu', at)
    } else if (jump) {
      const a = 'L_leopard_jump_start',
        b = 'L_leopard_jump_loop',
        c = 'L_leopard_jump_end'
      // 起跳那兩格前身原本一格抬半公尺。前三成先慢後快，之後對回原本的時間
      const rise = u > 0 ? (u < 0.3 ? u * (0.4 + 2 * u) : u) : 0
      if (u < 0.5)
        r.sample(
          a,
          Math.min(1.16, Math.min(1, t / M.wind) * 0.43 + (u > 0 ? (u * M.strike * 0.43) / M.wind : 0) + rise * 1.4),
          b,
          0.8 * clamp(u),
          ease((u - 0.22) / 0.28),
        )
      else
        r.sample(
          b,
          0.8 * clamp(u),
          c,
          Math.min(0.86, 0.39 + Math.min(0, u - 1) * 0.78 + Math.max(0, t - end) * 0.79),
          ease((u - 0.53) / 0.36),
        )
    } else if (swipe) {
      r.sample(
        'tiger_swipe',
        1.3 * clamp(t / hit),
        clips.idle,
        Math.max(0, t - hit),
        ease((t - hit) / M.recover),
      )
    } else if (pace < 1) {
      const next = boar ? clips.walk : clips.fight
      r.sample(clips.idle, time % r.duration(clips.idle), next, p * r.duration(next), pace)
    } else if (trial) {
      const slow = boar ? clips.walk : clips.fight
      const trot = boar ? clips.trot : clips.walk
      const left = run > 0 ? trot : slow
      const right = run > 0 ? clips.run : trot
      const weight = run > 0 ? run : boar ? ease((visual - 0.78) / 2.07) : ease((visual - start) / 0.45)
      r.sample(left, p*r.duration(left), right, p*r.duration(right), weight)
    } else if (!boar && speed < 1.5) {
      r.sample(
        clips.fight,
        p * r.duration(clips.fight),
        clips.walk,
        p * r.duration(clips.walk),
        ease((speed - 0.78) / 0.72),
      )
    } else r.sample(clips.walk, p * r.duration(clips.walk), clips.run, p * r.duration(clips.run), run)
    for (let i = 0; i < source.length; i++) {
      const o = source[i]
      o.p.copy(o.b.position)
      o.q.copy(o.b.quaternion)
    }
    pos(pelvis, hip)
    const rawY = hip.y,
      rawZ = hip.z
    // 依肩髖行程限制承重窗，避免慢速步行拖過伸展極限。
    // 野豬奔跑原本每蹄只踏 13.8%，四蹄加起來有一半時間全部離地，看起來在飄。12-22 拉長到兩成。
    const duty = Math.min(
      mix(boar ? 0.415 : 0.385, boar ? 0.2 : 0.105, run),
      (boar ? 0.52 : 0.35) / Math.max(0.001, stride),
    )
    // 兩原片基準步幅為支撐後掃速度乘以週期。
    const factor = stride / (boar ? 2.476 : 2.025)
    for (let i = 0; i < 4; i++) {
      const st = states[i],
        f = st.f
      const a = boar ? bw[i] : lw[i],
        b = boar ? gait[i] : lr[i]
      st.duty = duty
      st.phase = wrap(p - a - wrap(b - a + 0.5) * run + 0.5 * run + duty / 2)
      st.window.start = wrap(b - duty / 2)
      st.window.duty = duty
      if (f.front && run) adjust(st.arm, st.window, p, factor, forward, run)
      pos(f.toe, st.raw).sub(hip)
    }
    // 取 Meshy 的收身程度分配腰背彎曲。保留尾巴、軀幹、頸部與左右重心差。
    const extension = (states[0].raw.z + states[1].raw.z - states[2].raw.z - states[3].raw.z) * 0.5
    const fold = run * limit((0.64 - extension) * 0.52, 0.32)
    const blow = kick ? ease((t - M.wind + 0.115) / 0.195) * ease((end + 0.25 - t) / 0.235) : 0
    const fling = spin ? ease((t - 0.42 * M.wind) / 0.1) * (1 - ease((t - hit - 0.01) / 0.1)) : 0
    const swipeW = swipe ? pulse(t, 0.11, hit, end + 0.29) : 0
    const lift = flight ? 4 * u * (1 - u) * (jump ? 0.9 : 0.16) / ratio : 0
    const launch = flight ? Math.sin(Math.PI * u) : 0
    const crouch = M ? pulse(t, 0, 0.8 * M.wind, M.wind + 0.05) : 0,
      land = M ? pulse(t, end - 0.05, end + 0.09, end + 0.36) : 0
    for (let i = 0; i < rigid.length; i++) rigid[i].quaternion.identity()
    const nod = neck.rotation.x + neck2.rotation.x
    // 旋身的整圈由 spinYaw 轉外層，四蹄照原地轉身的對角換步踩地。這裡只留原片的扭腰，頭先轉、身體跟上。
    const yaw = spin ? pelvis.rotation.y : 0
    const pitch = boneRoot.rotation.x + pelvis.rotation.x
    if (boar) {
      pelvis.rotation.x +=
        limit((pitch - (M ? mix(0.12, heavy ? mean.pitch : 0.12, run) : mix(0.4, mean.pitch, run))) * 0.58, 0.18) - pitch + 0.04 + 0.2 * blow - 0.13 * fling
      pelvis.rotation.y -= yaw * 0.34
      boneRoot.rotation.y += yaw * 0.9
      spine.rotation.y *= 0.51
      chest.rotation.x = limit((chest.rotation.x - 0.16) * 0.29, 0.092)
      neck.rotation.x = M
        ? limit(nod * 0.155 - 0.108, 0.144) - 0.075 * blow
        : limit(nod * 0.2 - 0.155, 0.18)
      neck2.rotation.x = M ? limit(nod * 0.068, 0.042) : limit(nod * 0.085, 0.05)
      neck.rotation.y *= 0.25
      neck2.rotation.y *= 0.27
    } else {
      boneRoot.rotation.y *= 0.65
      boneRoot.rotation.z *= 0.6
      chest.rotation.z *= 0.45
      chest.rotation.y *= 0.5
      pelvis.rotation.z *= 0.55
      pelvis.rotation.y *= 0.5
      // 骨盆與肩高照 Meshy 原片（髖 0.55、肩 0.34，體長 1.35 m 的校正空間）。原本骨盆寫死 0.513、
      // 胸口又前傾，肩只剩 0.26，前腿長 0.33 塞不下，肘腕折平成「跪著走」。骨盆抬高之外再把軀幹抬 0.08，頸部補回。
      const lean = low
        ? limit(pitch * 0.49, 0.1) + 0.06 * launch
        : limit(pitch * 0.49, 0.21) - 0.09 * swipeW
      pelvis.rotation.x += lean - pitch - fold * 0.86 - 0.08
      spine.rotation.x += fold * 1.05
      upper.rotation.x += fold * 0.76
      chest.rotation.x = limit(chest.rotation.x * 0.54, 0.18) - fold * 0.58
      neck.rotation.x = -0.046 + limit(nod * 0.34, 0.075) - lean * 0.24
      neck2.rotation.x = limit(nod * 0.16, 0.06)
    }
    const y = boar
      ? 0.795 + limit((rawY - mix(0.17, mean.y, run)) * (0.6 - 0.2 * run), 0.082) + 0.14 * blow + 0.03 * fling
      : 0.575 +
        (M ? -0.035 * crouch - 0.03 * land - 0.075 * swipeW : limit(rawY - mix(0.148, 0.203, run), 0.05) * 0.58) +
        run * 0.061 * Math.cos((p - 0.255) * Math.PI * 2)
    if (!boar) {
      const tail = bones[tailIndex]
      tail.rotation.x = limit(tail.rotation.x, 0.29) - 0.18 * fold
    }
    // 消除素材的累積位移，保留骨盆相對質心的前後起伏。
    const z = boar
      ? limit(rawZ - mix(0.5, mean.z, run), 0.17) * 0.63 + 0.115 * blow
      : limit(rawZ + 0.05, 0.1) * 0.55
    root.updateMatrixWorld(true)
    pos(pelvis, tmp)
    model.position.y += (y + lift - tmp.y) / scale
    model.position.z += (z + 0.03 * swipeW - tmp.z) / scale
    model.position.x -= (tmp.x * 0.58) / scale
    if (ha) terrain.setup(ha, world, cs, sn, dt, scale, speed < 0.55 && (!M || u <= 0 || spin))
    else terrain.reset()
    root.updateMatrixWorld(true)
    for (let i = 0; i < 4; i++) {
      const st = states[i],
        f = st.f,
        side = i % 2 ? -1 : 1,
        raw = st.raw
      const center = boar ? (f.front ? 0.54 : -0.51) : f.front ? 0.38 : -0.304
      const x0 = (boar ? 0.323 : f.front ? 0.14 : 0.16) * side
      const ph = st.phase,
        swing = clamp((ph - duty) / (1 - duty))
      const arc = Math.sin(swing * Math.PI) ** 2,
        free = ease(Math.min(swing, 1 - swing) / 0.28)
      // 擺腿跟隨原片相對髖部的趾端，接觸窗兩側平滑切入等速後掃。
      const rz = limit((raw.z - center) * (boar ? 0.83 : 1.01), boar ? 0.55 : 0.39)
      let lock = !go || ph <= duty
      let x = x0 + go * free * limit(raw.x - x0, 0.05)
      let z1 = center + mix(limit(stride * (duty / 2 - ph + ease(swing)), charge ? 0.6 : 9), rz * go, free)
      let up =
        go *
        (arc * (boar ? 0.102 : 0.046) +
          free * limit((raw.y + (boar ? 0.7 : 0.49)) * 0.55, boar ? 0.123 : 0.088))
      up = Math.max(up, arc * go * (boar ? 0.09 : 0.055))
      if (boar && f.front) up *= 0.74
      if (!boar && f.front) up *= 0.85
      let angle = arc * 0.34 * Math.cos(Math.PI * swing) * go
      if (kick && !f.front) {
        const tuck = pulse(t, 0.17, 0.3, 0.425)
        z1 += tuck * 0.115 - 0.965 * blow
        up = 0.135 * tuck + 0.69 * blow
        angle = 1.38 * blow
        lock = !up
      }
      if (flight) {
        z1 += launch * limit((raw.z - center) * 0.17 + (f.front ? 0.169 : -0.155), 0.268)
        up = launch * (0.034 + clamp(raw.y + 0.54) * 0.16)
        angle = launch * (f.front ? -0.46 : 0.38)
        lock = false
      }
      // 揮右掌時左前掌跟著踏前一步撐住身體，到位才鎖
      if (swipe && i === 0) {
        // 蓄力時肩壓低，太早跨出去前臂會貼地把整隻墊高，等出手才踏
        const step = pulse(t, hit - 0.13, hit - 0.02, end + 0.29)
        z1 += 0.05 * step
        up = 0.05 * Math.sin(Math.PI * step) ** 2
        lock = !step || step > 0.985
      }
      if (swipe && i === 1) {
        // 判傷那格掌要伸到主角胸口高度：身體只前送 0.03（再多後腿會被拉離地）、前腿伸直（校正空間，遊戲裡乘 3.26）
        x += swipeW * (-0.05 + 0.15 * Math.sin((t - hit) * 12))
        z1 += 0.5 * swipeW
        up = 0.25 * swipeW
        angle = -0.28 * swipeW
        lock = !swipeW
      }
      if (!M && moving) {
        const d = (st.anchor.x - dx) * sn + (st.anchor.z - dz) * cs - center
        const range = boar ? 0.243 : 0.187
        if (ph > duty) st.early = false
        if (st.locked && lock && d < -range) st.early = true
        if (st.early) {
          lock = false
          up += 0.02
          z1 = center - range
        }
      }
      if (boar) angle += 0.025
      // 落腳點往轉的方向領先半個踩地時間：踩著的那段身體從一側轉到另一側，腳不會愈拖愈後面
      if (whirl && !M) {
        const a = limit(whirl * (duty / hz) * 0.5, 0.45) * (ph > duty ? ease(swing) : 1), ca = Math.cos(a), sa = Math.sin(a), x1 = x
        x = side * Math.max(boar ? 0.16 : 0.09, side * (x1 * ca + z1 * sa))
        z1 = z1 * ca - x1 * sa
      }
      // 踩到一半被放開（轉過頭）：抬起來走一小步，不瞬移過去
      if (st.hop > 0) {
        st.hop = Math.max(0, st.hop - dt / 0.14)
        if (ph <= duty) up = Math.max(up, (boar ? 0.05 : 0.04) * Math.sin(Math.PI * st.hop))
      }
      target.set(x, (boar ? 0.003 : 0.007) + up + lift, z1)
      st.sliding = false
      if (braking) {
        target.set(x0, boar ? 0.003 : 0.007, center)
        angle = boar ? 0.025 : 0
        lock = brake.foot(st, i, target, center, dx, dz, cs, sn, speed)
      }
      // 甩牙旋身最快的那一段（每秒二十弧度）重心坐在後腿上，兩隻前蹄收起離地跟著身體甩過去，轉到正前方再一起踩下。
      // 原本四蹄輪流釘地換步，一步只有四格，前腿被身體帶著扭，每格都在抽
      const sweep = f.front ? fling : 0
      if (sweep > 0) {
        target.y += (i ? 0.16 : 0.12) * sweep
        target.z += 0.03 * sweep
        angle += 0.5 * sweep
        lock = false
      } else {
        if (st.hop > 0) lock = false
        const held = st.locked && lock
        lock = turn.foot(st, i, target, lock, dx, dz, cs, sn)
        if (held && !lock && !turn.active && !M && moving) st.hop = 1
      }
      // 對角交替後踏。揮擊掌和騰空姿勢沿用攻擊動畫，停下時完成尚未落地的一步。
      if (ward && !flight && (swipe || jump || !M) && !(swipe && i === 1 && swipeW)) {
        const drift = (st.anchor.x - dx) * sn + (st.anchor.z - dz) * cs - center
        if (!st.retreat && st.locked && Math.abs(drift) * ratio > (i === 0 || i === 3 ? .13 : .32)) {
          st.retreat = .2
          st.reach = -Math.sign(drift) * .28 / ratio
        }
        if (st.retreat > 0) {
          const a = 1 - st.retreat / .2
          target.y += .17 / ratio * Math.sin(Math.PI * a) ** 2
          target.z = center + st.reach
          lock = false
          st.retreat = Math.max(0, st.retreat - dt)
        } else if (!M || !swipe || !i) lock = true
      } else st.retreat = 0
      if (ha && (turn.active || spin)) terrain.widen(target, side)
      // 換招、起跑時承重腳突然放開，錨點和新的擺腿起點可差到半公尺。差距在 0.16 秒內走完，不讓腳瞬移。
      if (lock) st.ease = 0
      else {
        if (st.locked) {
          const ax = st.anchor.x - dx,
            az = st.anchor.z - dz
          st.ease = 1
          st.offX = ax * cs - az * sn - target.x
          st.offZ = ax * sn + az * cs - target.z
        } else st.ease = Math.max(0, (st.ease || 0) - dt / 0.16)
        const w = ease(st.ease)
        target.x += st.offX * w || 0
        target.z += st.offZ * w || 0
      }
      const dz1 = target.z - center
      f.hip.position.copy(st.upper)
      f.hip.quaternion.identity()
      f.knee.quaternion.identity()
      if (!boar && f.front) f.hip.parent.rotation.set(-limit(dz1 * 1.85, 0.34), 0, 0)
      f.hip.parent.updateMatrixWorld(true)
      let link = angle - limit(dz1 * (boar ? (f.front ? 0.8 : 1.42) : 2.7), 0.96)
      if (kick && !f.front) link = 1.5 * Math.sin(blow * 1.57)
      if (!f.front && (low || jump)) link = launch * 0.86
      if (!boar && !f.front && !M) link = angle * 0.42 - limit(dz1 * 2.33, 0.88)
      if (!boar && f.front && swipe) link = angle

      const stair = ha && terrain.onStep
      // 換層時限制每秒及單格局部轉角，避免後膝在一格內伸直又屈起。
      st.bendLimit = stair && st.stair ? (f.front ? Math.min(1.36, dt * 81) : Math.min(0.98, dt * 44)) : 0
      st.stair = stair
      contact(st, target, angle, link, lock, dx, dz, cs, sn, ha ? terrain : null)
      st.up = lock ? 0 : Math.max(0, up)
    }
    root.position.copy(world)
    // 野豬是重的：四蹄都在擺腿的那幾格，整隻往下沉五成，最低那隻蹄離地不超過三、四公分
    if (boar && !M && run > 0)
      root.position.y -= 0.5 * run * Math.min(states[0].up, states[1].up, states[2].up, states[3].up)
    root.quaternion.copy(saved)
    root.updateMatrixWorld(true)
    return states
  }
  return { reset, update, corrected, states }
}
