// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 依原動作時間播放，掛點與片段之間短暫交接。雙手劍另外修正插值後的掌距。
// 沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
const SAME = { MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
export const FADE = 0.1
// 片段名＋拔收進度 → 資料段名與段內時間。沒有對應的段回傳空字串
export function pick(ranges, p, n, time, dur) {
  if (p > 0 && p < 1) return ['draw', p]
  const key = (p ? 'up:' : 'dn:') + (SAME[n] || n)
  return [Object.hasOwn(ranges, key) ? key : '', Math.max(0, Math.min(1, time / Math.max(0.001, dur)))]
}
export function playback(T, clip, bones, objects, palms) {
  const arms = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[s + k]))
  const hands = { L: bones.LeftHand, R: bones.RightHand }, chest = bones.Spine2
  const { data, width, ranges, hold } = clip
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), M = () => new T.Matrix4(), one = V().set(1, 1, 1)
  const shown = arms.map(Q), from = arms.map(Q), r = Q(), inv = M(), mat = M()
  const gear = objects.map((o, i) => ({ o, side: clip.hand[i], grip: clip.grip[i], stow: clip.stow[i], on: '', p: V(), q: Q(), fromOn: '', fromP: V(), fromQ: Q() }))
  const close = [0, 0], start = [0, 0]
  let old = null, age = FADE, first = true
  // 雙手劍的拔收、換邊與下肢支撐均在原有判定之後顯示。
  const pair = !!ranges.pivot
  const wrist = pair ? wristLimit(T) : null
  const closeGrip = pair ? gripClosure(T, arms) : null
  const mapped = pair && pivotArc(T, data, width, ranges.pivot)
  let side = 0, stance = 0, fade = FADE, previous = 1, blend = false, rush = 0, bridge = 0, entering = false
  const feet = pair && bones.Hips && [bones.LeftFoot, bones.RightFoot]
  const footY = () => {
    bones.Hips.updateWorldMatrix(true, true)
    return (feet[0].matrixWorld.elements[13] + feet[1].matrixWorld.elements[13]) * .5
  }
  function posture() {
    if (!feet) return
    bones.Spine.rotateX(side * Math.PI * 21 / 180)
    bones.Neck.rotateX(-side * Math.PI / 20)
    if (stance > 0) {
      const before = footY()
      for (const s of ['Left', 'Right']) {
        const spread = (s === 'Left' ? -1 : 1) * stance * .14
        bones[s+'UpLeg'].rotateZ(spread).rotateX(-.065 * stance)
        bones[s+'Leg'].rotateX(.13 * stance)
        bones[s+'Foot'].rotateX(-.065 * stance).rotateZ(-spread)
      }
      bones.Hips.position.y += (before - footY()) / Math.max(1e-6, bones.Hips.parent.matrixWorld.getMaxScaleOnAxis())
    }
  }
  // 換到另一個掛點（手 ↔ 背）時，把舊位置換算到新掛點的座標，交接才不會跳
  const holder = (on) => hands[on] || chest
  function rebase(g, on) {
    if (g.fromOn === on) return
    mat.compose(g.fromP, g.fromQ, one).premultiply(holder(g.fromOn).matrixWorld)
    mat.premultiply(inv.copy(holder(on).matrixWorld).invert()).decompose(g.fromP, g.fromQ, V())
    g.fromOn = on
  }
  return (p, n, action, dt) => {
    const before = side
    let [key, u] = pick(ranges, p, n, action?.time || 0, action?.getClip().duration || 1)
    if (pair) {
      const want = +(key === 'up:MH_RUN')
      const stand = +(key === 'up:Idle')
      stance = first ? stand : stance + T.MathUtils.clamp(stand - stance, -7 * dt, 7 * dt)
      const turn = want || key === 'up:Idle' || key === 'up:MH_WALK' || key === 'up:Sword_Idle'
      if (want && side === 0) entering = old === 'up:Sword_Idle'
      const speed = turn ? (entering && want ? 1.85 : 2.35) : 10
      side = first ? want : side + T.MathUtils.clamp(want - side, -dt * speed, dt * speed)
      if (turn && side > 0 && side < 1) {
        key = 'pivot'
        u = mapped(side)
      }
      posture()
    }
    const id = key || (p ? 'up' : 'dn') + n
    if (old !== id) {
      if (!first) {
        // 兩手都已握穩時，從上格實際姿勢追向動態目標，避免兩次插值選到相反的四元數弧。
        blend = pair && key && old && key !== 'draw' && old !== 'draw' && close.every(v => v > .99)
        rush = blend && key === 'up:MH_A1' && (old === 'up:MH_RUN' || old === 'pivot') ? before : 0
        bridge = !blend ? 0 : old === 'up:Sword_Idle' && key === 'pivot' ? 1
          : old === 'up:MH_HV' && key === 'up:Sword_Block' ? 2 : 0
        fade = bridge === 2 ? .215 : rush ? .187 : blend ? transitionTime(old, key) : FADE
        previous = 0
        age = 0
        from.forEach((q, j) => q.copy(shown[j]))
        for (const g of gear) { g.fromP.copy(g.p); g.fromQ.copy(g.q); g.fromOn = g.on }
        start[0] = close[0]; start[1] = close[1]
      }
      old = id
    }
    age += dt
    const linear = Math.min(age / fade, 1)
    const w = blend && key === 'pivot' ? .5 : blend && key === 'up:MH_A1' ? .48 : 0
    const k = first ? 1 : w * linear + (1 - w) * T.MathUtils.smoothstep(age, 0, fade)
    let weight = blend && k < 1 ? (k - previous) / (1 - previous) : k
    // 先沿已烘好的身側弧線抽出，再朝第一刀的握姿追上。
    // 只調上肢，命中前 1 ms 已結束過渡，之後完全由原片驅動。
    if (rush && rush < .75 && age < fade) {
      u += (.69 - .24 * T.MathUtils.smoothstep(rush, .32, .64)) * (.376 - u)
      weight = dt / (fade - age + dt)
    } else if (rush && age < fade) {
      const via = fade * .545
      if (age <= via) {
        key = 'pivot'
        u = .09
        weight = dt / (via - age + dt)
      } else {
        u = .26 + .13 * (age - via - dt) / (fade - via)
        weight = dt / (fade - age + dt)
      }
    } else if (bridge && age < fade) {
      // 再起跑時從腰側繞過披肩，重擊收勢先降下護手再架劍。
      const via = fade * (bridge === 1 ? .43 : .29)
      if (age <= via) {
        key = bridge === 1 ? 'up:MH_A2' : 'up:Idle'
        u = bridge === 1 ? .5 : .18
        weight = dt / (via - age + dt)
      } else weight = dt / (fade - age + dt)
    }
    previous = k
    first = false
    let a = -1, b = -1, f = 0, row = 0
    if (key) {
      const [s, c] = ranges[key], x = c * u
      row = Math.min(c - 1, Math.floor(x)); f = x - row; a = (s + row) * width; b = a + width
    }
    const quat = (o, q) => q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
    arms.forEach((bone, j) => {
      const q = a < 0 ? shown[j].copy(bone.quaternion) : quat(4 * j, shown[j])
      if (k < 1) q.slerpQuaternions(from[j], r.copy(q), weight)
      if (wrist && key && j % 4 === 3) wrist(q, j === 3 ? 1 : -1)
      bone.quaternion.copy(q)
    })
    for (let j = 0; j < 2; j++) {
      const held = gear.some((g) => g.side === 'LR'[j])
      const to = a < 0 ? (p && held ? 1 : 0.25) : data[a + 32 + j] + (data[b + 32 + j] - data[a + 32 + j]) * f
      close[j] = start[j] + (to - start[j]) * k
      palms[j](close[j])
    }
    if (closeGrip && close[0] > .99 && close[1] > .99) {
      closeGrip()
      arms.forEach((bone, j) => from[j].copy(shown[j].copy(bone.quaternion)))
    }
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
    return key
  }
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
    const d = length[count] * (.55 * t + .45 * T.MathUtils.smoothstep(t, 0, 1))
    let j = 1
    while (j < count && length[j] < d) j++
    return (j - 1 + (d - length[j - 1]) / (length[j] - length[j - 1])) / count
  }
}

// 入跑時從戰鬥架勢收劍需要更長時間。急停接第一刀必須在刀刃接觸前結束過渡。
function transitionTime(from, to) {
  if (to === 'pivot') {
    if (from === 'up:Sword_Idle') return .29
    if (from === 'up:MH_RUN') return .09
    return .115
  }
  if (to === 'up:MH_A1') return .168
  if (/^up:(MH_A[23]|Sword_Block|MH_HV)/.test(to)) return .115
  return .16
}
