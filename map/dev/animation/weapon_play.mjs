// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 只做四件事：依遊戲目前的片段與時間取出手臂角度、讓武器跟著手或掛在背上、手指照握柄的斜度握緊、換動作時短暫交接。
// 拿著武器的站姿與跑步前傾另有腰腿的差值，要在貼地之前套上（body），其餘在貼地之後（play）。
// 不再用程式反推手臂。沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
import { holding } from './weapon_hold.mjs'
const SAME = { U_Block: 'Sword_Block', MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
export const FADE = 0.1, SETTLE = 0.2, HEAVY = 0.17 // 出招要快接；站走跑之間慢一點；雙手劍舉起、放下格擋也慢一點，重的武器才不會瞬間換位
export const BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((k) => s + k))]
export const BODY_WIDTH = 3 + 4 * BODY.length
export const SLANT = { tw: 26 } // 手指可以跟著斜握的最大角度
const calm = (id) => /^((up|dn|alt):?(Idle|Sword_Idle|MH_WALK|MH_RUN)|pivot|lift)$/.test(id)
const swing = (id) => /^up:(MH_(A\d|HV|JUDGE|REAP|SPIN|KICK|TURN|THRUST)|1H_)/.test(id)
const full = (n) => SAME[n] || n
// 片段名＋拔收進度 → 資料段名與段內時間。沒有對應的段回傳空字串
export function pick(ranges, p, n, time, dur) {
  if (p > 0 && p < 1) return ['draw', p]
  const key = (p ? 'up:' : 'dn:') + full(n)
  return [Object.hasOwn(ranges, key) ? key : '', Math.max(0, Math.min(1, time / Math.max(0.001, dur)))]
}
// 腰腿：data 裡存的是相對原動作的差值，所以遊戲自己的呼吸、轉身、傾身都還在
export function stance(T, clip, bones) {
  if (!clip.body?.ranges || !bones.Hips) return null
  const { data } = clip, { at, ranges } = clip.body, list = BODY.map((k) => bones[k]), hips = bones.Hips
  const q = new T.Quaternion(), r = new T.Quaternion(), one = new T.Quaternion(), v = new T.Vector3(), m = new T.Matrix4()
  const layers = Object.keys(ranges).map((key) => ({ key, w: 0, u: 0 }))
  let first = true
  return (p, n, action, dt, hero, now = 'up:' + full(n)) => {
    const out = T.MathUtils.smoothstep(p, 0.3, 1)
    let used = false
    for (const L of layers) {
      const on = L.key === now ? out : 0, step = dt / (on ? 0.17 : 0.11)
      if (on) L.u = Math.max(0, Math.min(1, (action?.time || 0) / (action?.getClip().duration || 1)))
      L.w = first ? on : L.w < on ? Math.min(on, L.w + step) : Math.max(on, L.w - step)
      if (!L.w) continue
      used = true
      const [from, count] = ranges[L.key], x = count * L.u, row = Math.min(count - 1, Math.floor(x)), f = x - row
      const a = at + (from + row) * BODY_WIDTH, b = a + BODY_WIDTH, k = L.w * L.w * (3 - 2 * L.w)
      hips.parent.updateWorldMatrix(true, false)
      m.copy(hips.parent.matrixWorld).invert().multiply(hero.matrixWorld).setPosition(0, 0, 0)
      hips.position.add(v.set(data[a] + (data[b] - data[a]) * f, data[a + 1] + (data[b + 1] - data[a + 1]) * f, data[a + 2] + (data[b + 2] - data[a + 2]) * f).multiplyScalar(k).applyMatrix4(m))
      list.forEach((bone, j) => {
        const o = 3 + 4 * j
        q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
        bone.quaternion.multiply(q.slerp(one, 1 - k)).normalize()
      })
    }
    first = false
    return used
  }
}
export function playback(T, clip, bones, objects, palms, slant = 0) {
  const arms = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[s + k]))
  const hands = { L: bones.LeftHand, R: bones.RightHand }, chest = bones.Spine2
  const { data, width, ranges, hold } = clip
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), M = () => new T.Matrix4(), one = V().set(1, 1, 1)
  // 換動作時的交接：記住舊姿勢和目標差多少、差距正在以多快變化，讓差距平順歸零（慣性式），手不會停一下再走
  const shown = arms.map(Q), last = arms.map(Q), gap = arms.map(() => new T.Vector3()), drift = arms.map(() => new T.Vector3()), r = Q(), q1 = Q(), q2 = Q(), inv = M(), mat = M(), axis = V()
  const gear = objects.map((o, i) => ({ o, side: clip.hand[i], grip: clip.grip[i], stow: clip.stow[i], on: '', p: V(), q: Q(), fromOn: '', fromP: V(), fromQ: Q() }))
  const close = [0, 0], start = [0, 0]
  const touch = holding(T, clip, arms, chest, gear, bones) // 劍盾、弓、法杖的接觸，見 weapon_hold.mjs
  let old = null, age = FADE, fade = FADE, first = true
  // 雙手劍：站（劍在身前）和跑（劍拖在右後）之間有一段專門擺的換邊動作，side 是走到哪裡；中途反向就沿原路退回。
  const pair = !!ranges.pivot
  const wrist = pair ? wristLimit(T) : null
  const closeGrip = pair ? gripClosure(T, arms) : null
  const route = pair ? pivotArc(T, data, width, ranges.pivot) : null
  let entering = false, before = 0, join = 1, open = 0, ready = false, now = '', under = '', underU = 0
  const side = { x: 0, v: 0 }, shoulder = { x: 0, v: 0 }
  // 有加速度的推進：起步慢、停得柔，中途反向也不會折返
  function glide(s, want, rate, acc, dt) {
    if (first) { s.x = want; s.v = 0; return }
    const gap = want - s.x, goal = Math.sign(gap) * Math.min(rate, Math.sqrt(2 * acc * Math.abs(gap)))
    s.v += T.MathUtils.clamp(goal - s.v, -acc * dt, acc * dt)
    s.x += s.v * dt
    if ((want - s.x) * gap <= 0 && Math.abs(s.v) <= 2 * acc * dt) { s.x = want; s.v = 0 }
    s.x = T.MathUtils.clamp(s.x, 0, 1)
  }
  function turn(p, n, action, dt) {
    let [key, u] = pick(ranges, p, n, action?.time || 0, action?.getClip().duration || 1)
    const free = /^up:(Idle|MH_WALK|MH_RUN|Sword_Idle)$/.test(key), stand = +(key === 'up:Idle'), carry = play.carry && ranges.lift
    open = first ? stand : open + T.MathUtils.clamp(stand - open, -7 * dt, 7 * dt)
    // 換邊跑（甲）與扛上肩（乙）。出招、格擋時很快歸位
    before = side.x
    if (key === 'up:MH_RUN' && side.x === 0) entering = old === 'up:Sword_Idle'      // 從戰鬥架勢起跑，收劍要久一點
    const slow = entering && key === 'up:MH_RUN'
    glide(side, +(key === 'up:MH_RUN' && !carry), free ? (slow ? 1.9 : 3) : 7, free ? (slow ? 60 : 16) : 200, dt)
    glide(shoulder, +(!!carry && /^up:MH_(WALK|RUN)$/.test(key)), free ? 2.4 : swing(key) ? 7 : 4.5, free ? 12 : swing(key) ? 200 : 60, dt)
    if (free && shoulder.x === 1 && Object.hasOwn(ranges, 'alt:' + key.slice(3))) key = 'alt:' + key.slice(3)
    else if (free && shoulder.x > 0) { key = 'lift'; u = shoulder.x }
    else if (free && side.x > 0 && side.x < 1) { key = 'pivot'; u = route(side.x) }
    // 扛著劍出招：劍沿舉劍的路線放回身前，同時併進出招，不會從身體裡抄近路
    under = !free && shoulder.x > 0 ? 'lift' : ''
    underU = shoulder.x
    now = [key, u, key === 'pivot' ? u - route(T.MathUtils.clamp(side.x - side.v * dt, 0, 1)) : key === 'lift' ? shoulder.v * dt : null]
  }
  // 雙手劍的前傾與張腿。要在貼地之前套，腳掌才會落在地面
  function posture() {
    bones.Spine.rotateX((side.x * Math.PI * 21) / 180)
    bones.Neck.rotateX((-side.x * Math.PI) / 20)
    if (!open) return false
    const foot = () => (bones.Hips.updateWorldMatrix(true, true), (bones.LeftFoot.matrixWorld.elements[13] + bones.RightFoot.matrixWorld.elements[13]) / 2), before = foot()
    for (const s of ['Left', 'Right']) {
      const spread = (s === 'Left' ? -1 : 1) * open * 0.14
      bones[s + 'UpLeg'].rotateZ(spread).rotateX(-0.065 * open)
      bones[s + 'Leg'].rotateX(0.13 * open)
      bones[s + 'Foot'].rotateX(-0.065 * open).rotateZ(-spread)
    }
    bones.Hips.position.y += (before - foot()) / Math.max(1e-6, bones.Hips.parent.matrixWorld.getMaxScaleOnAxis())
  }
  // 換到另一個掛點（手 ↔ 背）時，把舊位置換算到新掛點的座標，交接才不會跳
  const holder = (on) => hands[on] || chest
  function rebase(g, on) {
    if (g.fromOn === on) return
    mat.compose(g.fromP, g.fromQ, one).premultiply(holder(g.fromOn).matrixWorld)
    mat.premultiply(inv.copy(holder(on).matrixWorld).invert()).decompose(g.fromP, g.fromQ, V())
    g.fromOn = on
  }
  // 握柄在這隻手裡斜了幾成（0＝與指根平行，1＝斜到 slant 度）。雙手劍的左手也量同一把劍
  function lean(side) {
    const g = gear.find((g) => g.on === side) || (gear.length === 1 && gear[0].on ? gear[0] : null)
    if (!g || !slant) return 0
    axis.set(0, 0, 1).transformDirection(g.o.matrixWorld).transformDirection(inv.copy(hands[side].matrixWorld).invert())
    return Math.max(0, Math.min(1.1, (Math.atan2(axis.y, axis.z) * 180) / Math.PI / slant))
  }
  const bend = stance(T, clip, bones)
  function body(p, n, action, dt, hero) {
    if (!pair) return bend?.(p, n, action, dt, hero)
    turn(p, n, action, dt)
    ready = true
    bend?.(p, n, action, dt, hero, now[0] === 'lift' ? 'alt:' + full(n) : now[0])
    posture()
    return true
  }
  const vec = (q, v) => { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const w = Math.sqrt(Math.max(0, 1 - q.w * q.w)), k = w < 1e-6 ? 2 : (2 * Math.acos(Math.min(1, q.w))) / w; return v.set(q.x * k, q.y * k, q.z * k) }
  const turnBy = (v, q) => { const a = v.length(); return a < 1e-7 ? q.set(0, 0, 0, 1) : q.setFromAxisAngle(axis.copy(v).multiplyScalar(1 / a), a) }
  const at = (key, u, o, q) => { const [s, c] = ranges[key], x = c * Math.max(0, Math.min(1, u)), i = Math.min(c - 1, Math.floor(x)); return q.fromArray(data, (s + i) * width + o).normalize().slerp(r.fromArray(data, (s + i + 1) * width + o).normalize(), x - i) }
  function aim(key, u, j, q) {
    if (!key) q.copy(arms[j].quaternion)
    else at(key, u, 4 * j, q)
    if (under) q.slerp(at(under, underU, 4 * j, q2), T.MathUtils.smoothstep(underU, 0.05, 0.42))
    return q
  }
  let was = 1 / 60, chase = false, done = 0, rush = 0, bridge = 0
  const play = (p, n, action, dt) => {
    if (pair && !ready) turn(p, n, action, dt)
    ready = false
    const span = action?.getClip().duration || 1
    let [key, u, move] = pair ? now : pick(ranges, p, n, action?.time || 0, span), id = key || (p ? 'up' : 'dn') + n
    const vel = new T.Vector3()
    if (old !== id) {
      if (!first) {
        age = 0
        fade = calm(id) && (touch ? old !== 'draw' : calm(old)) ? SETTLE : pair && p === 1 && !swing(id) ? HEAVY : FADE
        if (key === 'draw') fade = FADE
        else if (touch && id === 'up:MH_A1') fade = 0.15 // 起手離命中還有 0.19 秒，多給一點時間，跑步中出招手不會甩過去
        // 兩手都握著的交接：從上一格實際的姿勢直接追向正在動的目標，不會選到相反的轉向；刀刃接觸前追完
        chase = pair && !under && !!key && key !== 'draw' && old !== 'draw' && !/^(alt|lift)/.test(key + old) && close.every((v) => v > 0.99)
        rush = chase && id === 'up:MH_A1' && /^(up:MH_RUN|pivot)$/.test(old) ? before : 0
        bridge = !chase ? 0 : old === 'up:Sword_Idle' && id === 'pivot' ? 1 : old === 'up:MH_HV' && id === 'up:Sword_Block' ? 2 : 0
        if (chase) { fade = bridge === 2 ? 0.215 : rush ? 0.187 : catchUp(old, id); done = 0 }
        else if (touch && /Dodge/.test(old) && calm(id)) fade = 0.3 // 翻滾起身腿還彎著，武器晚一點放下
        else if (/Block$/.test(old) && calm(id)) fade = 0.26      // 放下格擋是收勢，不急
        const du = move ?? (id === 'draw' ? 0 : ((action?.timeScale ?? 1) * dt) / span)
        arms.forEach((bone, j) => {
          vec(q1.copy(shown[j]).multiply(aim(key, u - du, j, Q()).invert()), gap[j])
          vec(q1.copy(last[j]).multiply(aim(key, u - 2 * du, j, Q()).invert()), vel)
          drift[j].copy(gap[j]).sub(vel).multiplyScalar(1 / Math.max(0.001, was)).clampLength(0, 22)
        })
        for (const g of gear) { g.fromP.copy(g.p); g.fromQ.copy(g.q); g.fromOn = g.on }
        start[0] = close[0]; start[1] = close[1]
      }
      old = id
    }
    was = dt
    age += dt
    const t = Math.min(1, age / fade), k = first ? 1 : T.MathUtils.smoothstep(age, 0, fade)
    const lead = key === 'pivot' || key === 'up:MH_A1' ? 0.48 : 0, reach = chase ? lead * t + (1 - lead) * k : 1, still = age < fade
    let part = chase && t < 1 ? (reach - done) / (1 - done) : 1
    done = reach
    // 跑步急停出第一刀：先沿換邊的弧線把劍帶回身側，再追上起手；從架勢起跑、重擊轉格擋也各繞一個中途點，劍不翻面、不掃披肩（Astra eb1e7f17）
    if (rush && rush < 0.75 && still) {
      u += (0.69 - 0.24 * T.MathUtils.smoothstep(rush, 0.32, 0.64)) * (0.376 - u)
      part = dt / (fade - age + dt)
    } else if (rush && still) {
      const via = fade * 0.545
      if (age <= via) { key = 'pivot'; u = 0.09; part = dt / (via - age + dt) } else { u = 0.26 + (0.13 * (age - via - dt)) / (fade - via); part = dt / (fade - age + dt) }
    } else if (bridge && still) {
      const via = fade * (bridge === 1 ? 0.43 : 0.29)
      if (age <= via) { key = bridge === 1 ? 'up:MH_A2' : 'up:Idle'; u = bridge === 1 ? 0.5 : 0.18; part = dt / (via - age + dt) } else part = dt / (fade - age + dt)
    }
    const keep = first ? 0 : 1 - 3 * t * t + 2 * t * t * t, run = first ? 0 : fade * t * (1 - t) * (1 - t)
    const fresh = first
    first = false
    let a = -1, b = -1, f = 0, row = 0
    if (key) {
      const [s, c] = ranges[key], x = c * u
      row = Math.min(c - 1, Math.floor(x)); f = x - row; a = (s + row) * width; b = a + width
    }
    const quat = (o, q) => q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
    arms.forEach((bone, j) => {
      last[j].copy(shown[j])
      aim(key, u, j, shown[j])
      const q = shown[j]
      if (chase) { if (t < 1) q.slerpQuaternions(last[j], r.copy(q), part) }
      else if (k < 1) q.premultiply(turnBy(vel.copy(gap[j]).multiplyScalar(keep).addScaledVector(drift[j], run), q1))
      if (wrist && key && j % 4 === 3) wrist(q, j === 3 ? 1 : -1)
      if (fresh) last[j].copy(q)
      bone.quaternion.copy(q)
    })
    for (let j = 0; j < 2; j++) {
      const held = gear.some((g) => g.side === 'LR'[j])
      const to = a < 0 ? (p && held ? 1 : 0.25) : data[a + 32 + j] + (data[b + 32 + j] - data[a + 32 + j]) * f
      close[j] = start[j] + (to - start[j]) * k
    }
    if (closeGrip) {
      // 左手從放開到握住：先沿路伸過去，到了才扣上，不會瞬間貼到柄尾
      const away = /^(alt|lift)/.test(key) || !key || close[1] < 0.99 || (close[0] < 0.99 && !under), route = under ? 1 - T.MathUtils.smoothstep(underU, 0.05, 0.42) : 1
      join = fresh ? +!away : away ? 0 : Math.min(route, join + dt / (swing(id) ? 0.1 : 0.17))
      if (under || join < 1) close[0] = Math.min(close[0], 0.35 + 0.65 * join * join)
      if (join > 0) {
        if (join < 1) arms.forEach((bone, j) => last[j].copy(bone.quaternion))
        closeGrip()
        const w = join * join * (3 - 2 * join)
        if (join < 1) arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(last[j], q1.copy(bone.quaternion), w))
        if (chase || join < 1) arms.forEach((bone, j) => shown[j].copy(bone.quaternion))
      }
    }
    chest.updateWorldMatrix(true, true)
    gear.forEach((g, i) => {
      const h = key ? hold[key][i] : p && g.side ? [0, g.side] : null
      const on = h && row >= h[0] ? h[1] : ''
      if (a < 0) { const s = on ? g.grip : g.stow; g.p.fromArray(s); g.q.fromArray(s, 3) }
      else {
        // 拔收時握住的那一格前後座標不同，不能跨過去內插
        const o = 34 + 7 * i, step = touch?.cut(g, key, row) || (h && !on && row + 1 >= h[0]) ? 0 : f, keep = f
        f = step
        g.p.set(data[a + o] + (data[b + o] - data[a + o]) * f, data[a + o + 1] + (data[b + o + 1] - data[a + o + 1]) * f, data[a + o + 2] + (data[b + o + 2] - data[a + o + 2]) * f)
        quat(o + 3, g.q)
        f = keep
      }
      g.on = on
      if (k < 1 && !touch?.jump(g)) { rebase(g, on); g.p.lerpVectors(g.fromP, g.p.clone(), k); g.q.slerpQuaternions(g.fromQ, g.q.clone(), k) }
      mat.compose(g.p, g.q, one)
      if (on) mat.premultiply(holder(on).matrixWorld).premultiply(inv.copy(chest.matrixWorld).invert())
      mat.decompose(g.o.position, g.o.quaternion, V())
      g.o.updateMatrixWorld(true)
    })
    if (touch?.apply(key, row, dt, close, u, k >= 1)) arms.forEach((bone, j) => shown[j].copy(bone.quaternion))
    for (let j = 0; j < 2; j++) palms[j](close[j], lean('LR'[j]))      // 手指照握柄的斜度握緊
    return key
  }
  play.body = body
  play.carry = false // 預覽開關：走、跑改成單手扛肩
  return play
}
// 在兩個握好的關鍵格之間，各關節分開球面插值，掌心不會沿同一路徑。
// 以兩個鎖骨、兩個上臂的小轉角消掉掌距殘差。不平移骨頭，不再彎手腕。
function gripClosure(T, arms) {
  const vec = () => new T.Vector3(), quat = () => new T.Quaternion()
  const error = vec(), axis = vec(), inverse = quat(), turn = quat(), jac = new T.Matrix3()
  const chain = [0, 4].map((offset, i) => {
    const [collar, arm, fore, hand] = arms.slice(offset, offset + 4)
    const wrist = vec(), fromArm = vec(), fromCollar = vec()
    const grip = i ? vec().set(-.046,.084,-.159) : vec().set(.046,.084,-.017)
    function sample() {
      wrist.copy(grip).applyQuaternion(hand.quaternion).add(hand.position)
      fromArm.copy(wrist).applyQuaternion(fore.quaternion).add(fore.position)
        .applyQuaternion(arm.quaternion).applyQuaternion(collar.quaternion)
      fromCollar.copy(arm.position).applyQuaternion(collar.quaternion).add(fromArm)
      error.addScaledVector(fromCollar, i ? -1 : 1).addScaledVector(collar.position, i ? -1 : 1)
    }
    function rotate(bone, delta, factor) {
      axis.crossVectors(delta, error).multiplyScalar((i ? 1 : -1) * factor)
      const angle = axis.length()
      if (angle < 1e-7) return
      if (bone === arm) axis.applyQuaternion(inverse.copy(collar.quaternion).invert())
      turn.setFromAxisAngle(axis.multiplyScalar(1 / angle), Math.min(.19, angle))
      bone.quaternion.premultiply(turn)
    }
    return { sample, fromArm, fromCollar, apply() {
      rotate(arm, fromArm, 1)
      rotate(collar, fromCollar, .35)
    } }
  })
  function add({x,y,z}, k) {
    const e = jac.elements
    e[0]+=k*(y*y+z*z); e[4]+=k*(x*x+z*z); e[8]+=k*(x*x+y*y)
    e[1]-=k*x*y; e[2]-=k*x*z; e[5]-=k*y*z
  }
  return () => {
    for (let j=0;j<14;j++) {
      error.set(0,0,0)
      chain[0].sample(); chain[1].sample()
      if (error.lengthSq()<1e-6) break
      jac.set(.001,0,0,0,.001,0,0,0,.001)
      for (const part of chain) { add(part.fromArm,1); add(part.fromCollar,.35) }
      const e=jac.elements
      e[3]=e[1]; e[6]=e[2]; e[7]=e[5]
      error.applyMatrix3(jac.invert())
      chain[0].apply(); chain[1].apply()
    }
  }
}

// 前臂局部座標，沿用 arm.py 的尺偏和掌屈定義。
// 兩個合法四元數間的球面插值仍可能越界，特別是換邊時。
function wristLimit(T) {
  const V = () => new T.Vector3()
  const axis = V().set(0, 1, 0), thumb = V(), y = V(), t = V(), neutral = V(), palm = V(), x = V()
  const basis = new T.Matrix4(), limit = Math.PI / 9
  return (q, sign) => {
    thumb.set(0, 0, 1).applyQuaternion(q)
    y.copy(axis).applyQuaternion(q)
    let d = Math.asin(T.MathUtils.clamp(thumb.y, -1, 1))
    t.set(thumb.x, 0, thumb.z).normalize()
    neutral.copy(axis).multiplyScalar(Math.cos(d)).addScaledVector(t, -Math.sin(d))
    palm.crossVectors(thumb, neutral).multiplyScalar(-sign)
    let e = Math.atan2(y.dot(palm), y.dot(neutral))
    if (Math.max(Math.abs(d), Math.abs(e)) <= limit) return
    d = T.MathUtils.clamp(d, -limit, limit)
    e = T.MathUtils.clamp(e, -limit, limit)
    thumb.copy(t).multiplyScalar(Math.cos(d)).addScaledVector(axis, Math.sin(d))
    neutral.copy(axis).multiplyScalar(Math.cos(d)).addScaledVector(t, -Math.sin(d))
    y.copy(neutral).multiplyScalar(Math.cos(e)).addScaledVector(palm, Math.sin(e))
    q.setFromRotationMatrix(basis.makeBasis(x.crossVectors(y, thumb), y, thumb))
  }
}

// 依換邊時最忙的關節重新分配取樣時間。保持起訖點，正放、倒放和中途反向使用同一條曲線。
function pivotArc(T, data, width, [start, count]) {
  const length = [0], a = new T.Quaternion(), b = new T.Quaternion()
  for (let i = 0; i < count; i++) {
    let turn = .055
    for (let j = 0; j < 8; j++) {
      const at = (start + i) * width + 4 * j
      turn = Math.max(turn, a.fromArray(data, at).normalize().angleTo(b.fromArray(data, at + width).normalize()))
    }
    length.push(length[i] + turn)
  }
  return t => {
    const d = length[count] * (t)
    let j = 1
    while (j < count && length[j] < d) j++
    return (j - 1 + (d - length[j - 1]) / (length[j] - length[j - 1])) / count
  }
}

// 雙手劍各種交接的長度。從戰鬥架勢收劍起跑要久一點；接第一刀必須在刀刃接觸前追完。
function catchUp(from, to) {
  if (to === 'pivot') return from === 'up:Sword_Idle' ? 0.29 : from === 'up:MH_RUN' ? 0.09 : 0.115
  if (to === 'up:MH_A1') return 0.168
  if (/Block$/.test(from) && calm(to)) return 0.28
  return /^up:(MH_|1H_)/.test(to) && swing(to) ? 0.115 : 0.17
}
