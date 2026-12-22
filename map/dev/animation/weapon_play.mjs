// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 只做四件事：依遊戲目前的片段與時間取出手臂角度、讓武器跟著手或掛在背上、手指照握柄的斜度握緊、換動作時短暫交接。
// 拿著武器的站姿與跑步前傾另有腰腿的差值，要在貼地之前套上（body），其餘在貼地之後（play）。
// 不再用程式反推手臂。沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
const SAME = { U_Block: 'Sword_Block', MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
export const FADE = 0.1, SETTLE = 0.2 // 出招要快接；站走跑之間慢一點，重的武器才不會瞬間換位
export const BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((k) => s + k))]
export const BODY_WIDTH = 3 + 4 * BODY.length
export const SLANT = { tw: 26 } // 手指可以跟著斜握的最大角度
const calm = (id) => /^((up|dn|alt):?(Idle|Sword_Idle|MH_WALK|MH_RUN)|pivot|lift)$/.test(id)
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
  const shown = arms.map(Q), from = arms.map(Q), r = Q(), inv = M(), mat = M(), axis = V()
  const gear = objects.map((o, i) => ({ o, side: clip.hand[i], grip: clip.grip[i], stow: clip.stow[i], on: '', p: V(), q: Q(), fromOn: '', fromP: V(), fromQ: Q() }))
  const close = [0, 0], start = [0, 0]
  let old = null, age = FADE, fade = FADE, first = true
  // 雙手劍：站（劍在身前）和跑（劍拖在右後）之間有一段專門擺的換邊動作，side 是走到哪裡；中途反向就沿原路退回。
  const pair = !!ranges.pivot
  const wrist = pair ? wristLimit(T) : null
  const closeGrip = pair ? gripClosure(T, arms) : null
  let open = 0, ready = false, now = ''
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
    glide(side, +(key === 'up:MH_RUN' && !carry), free ? 3 : 10, free ? 16 : 200, dt)
    glide(shoulder, +(!!carry && /^up:MH_(WALK|RUN)$/.test(key)), free ? 2.4 : 10, free ? 12 : 200, dt)
    if (free && shoulder.x === 1 && Object.hasOwn(ranges, 'alt:' + key.slice(3))) key = 'alt:' + key.slice(3)
    else if (free && shoulder.x > 0) { key = 'lift'; u = shoulder.x }
    else if (free && side.x > 0 && side.x < 1) { key = 'pivot'; u = side.x }
    now = [key, u]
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
  const play = (p, n, action, dt) => {
    if (pair && !ready) turn(p, n, action, dt)
    ready = false
    const [key, u] = pair ? now : pick(ranges, p, n, action?.time || 0, action?.getClip().duration || 1), id = key || (p ? 'up' : 'dn') + n
    if (old !== id) {
      if (!first) {
        age = 0
        fade = calm(old) && calm(id) ? SETTLE : FADE
        from.forEach((q, j) => q.copy(shown[j]))
        for (const g of gear) { g.fromP.copy(g.p); g.fromQ.copy(g.q); g.fromOn = g.on }
        start[0] = close[0]; start[1] = close[1]
      }
      old = id
    }
    age += dt
    const k = first ? 1 : T.MathUtils.smoothstep(age, 0, fade)
    first = false
    let a = -1, b = -1, f = 0, row = 0
    if (key) {
      const [s, c] = ranges[key], x = c * u
      row = Math.min(c - 1, Math.floor(x)); f = x - row; a = (s + row) * width; b = a + width
    }
    const quat = (o, q) => q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
    arms.forEach((bone, j) => {
      const q = a < 0 ? shown[j].copy(bone.quaternion) : quat(4 * j, shown[j])
      if (k < 1) q.slerpQuaternions(from[j], r.copy(q), k)
      if (wrist && key && j % 4 === 3) wrist(q, j === 3 ? 1 : -1)
      bone.quaternion.copy(q)
    })
    for (let j = 0; j < 2; j++) {
      const held = gear.some((g) => g.side === 'LR'[j])
      const to = a < 0 ? (p && held ? 1 : 0.25) : data[a + 32 + j] + (data[b + 32 + j] - data[a + 32 + j]) * f
      close[j] = start[j] + (to - start[j]) * k
    }
    if (closeGrip && close[0] > 0.99 && close[1] > 0.99) closeGrip()
    chest.updateWorldMatrix(true, true)
    gear.forEach((g, i) => {
      const h = key ? hold[key][i] : p && g.side ? [0, g.side] : null
      const on = h && row >= h[0] ? h[1] : ''
      if (a < 0) { const s = on ? g.grip : g.stow; g.p.fromArray(s); g.q.fromArray(s, 3) }
      else {
        // 拔收時握住的那一格前後座標不同，不能跨過去內插
        const o = 34 + 7 * i, step = h && !on && row + 1 >= h[0] ? 0 : f, keep = f
        f = step
        g.p.set(data[a + o] + (data[b + o] - data[a + o]) * f, data[a + o + 1] + (data[b + o + 1] - data[a + o + 1]) * f, data[a + o + 2] + (data[b + o + 2] - data[a + o + 2]) * f)
        quat(o + 3, g.q)
        f = keep
      }
      g.on = on
      if (k < 1) { rebase(g, on); g.p.lerpVectors(g.fromP, g.p.clone(), k); g.q.slerpQuaternions(g.fromQ, g.q.clone(), k) }
      mat.compose(g.p, g.q, one)
      if (on) mat.premultiply(holder(on).matrixWorld).premultiply(inv.copy(chest.matrixWorld).invert())
      mat.decompose(g.o.position, g.o.quaternion, V())
      g.o.updateMatrixWorld(true)
    })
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
    for (let j=0;j<6;j++) {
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
