// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 只做四件事：依遊戲目前的片段與時間取出手臂角度、讓武器跟著手或掛在背上、手指照握柄的斜度握緊、換動作時短暫交接。
// 拿著武器的站姿與跑步前傾另有腰腿的差值，要在貼地之前套上（body），其餘在貼地之後（play）。
// 不再用程式反推手臂。沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
import { SHAPE, holding } from './weapon_hold.mjs'
const SAME = { U_Block: 'Sword_Block', MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
export const FADE = 0.1, SETTLE = 0.2, HEAVY = 0.17 // 出招要快接；站走跑之間慢一點；雙手劍舉起、放下格擋也慢一點，重的武器才不會瞬間換位
export const BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((k) => s + k))]
export const BODY_WIDTH = 3 + 4 * BODY.length
export const SLANT = { tw: 26 } // 手指可以跟著斜握的最大角度
const calm = (id) => /^((up|dn|alt):?(Idle|Sword_Idle|MH_WALK|MH_RUN)|pivot|lift)$/.test(id)
const swing = (id) => /^up:(MH_(A\d|HV|JUDGE|REAP|SPIN|KICK|TURN|THRUST|JUMP$)|1H_)/.test(id)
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
  let entering = false, homing = false, spent = 0, pause = 0, rush = 0, before = 0, join = 1, open = 0, ready = false, now = '', under = '', underU = 0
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
    if (key === 'up:MH_RUN' && !carry && swing(old || '') && side.x === 0) pause = 0.18      // 收招中起跑：先把劍帶回身前，再甩到身後
    pause = key === 'up:MH_RUN' ? Math.max(0, pause - dt) : 0
    if (key === 'up:MH_RUN' && side.x === 0) entering = old && !/^(up:(Idle|MH_WALK)|draw|pivot)$/.test(old)      // 從戰鬥架勢、收招中起跑，收劍要久一點
    const slow = entering && key === 'up:MH_RUN'
    glide(side, +(key === 'up:MH_RUN' && !carry && !pause), free ? (slow ? 1.9 : 3) : 8.5, free ? (slow ? 60 : 16) : 600, dt)
    glide(shoulder, +(!!carry && /^up:MH_(WALK|RUN)$/.test(key)), free ? 2.4 : swing(key) ? 7 : 4.5, free ? 12 : swing(key) ? 200 : 60, dt)
    if (free && shoulder.x === 1 && Object.hasOwn(ranges, 'alt:' + key.slice(3))) key = 'alt:' + key.slice(3)
    else if (free && shoulder.x > 0) { key = 'lift'; u = shoulder.x }
    else if (free && pause) key = 'up:Idle'
    else if (free && side.x > 0 && side.x < 1) { key = 'pivot'; u = route(side.x) }
    // 扛著劍出招：劍沿舉劍的路線放回身前，同時併進出招，不會從身體裡抄近路
    under = !free && shoulder.x > 0 ? 'lift' : ''
    underU = shoulder.x
    // 跑到一半切進格擋、劍技、翻滾、受擊：劍先沿換邊的弧線帶回身前，再接那個動作。直接抄近路會穿過手臂與身體
    const sudden = !free && side.x > 0.1 && Object.hasOwn(ranges, key) && !(key === 'up:MH_A1' && before >= 0.75)
    homing = sudden && !(key === 'up:MH_A1' && rush)
    if (homing) { key = 'pivot'; u = route(side.x); spent += dt } else if (free) spent = 0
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
    // 放下扛肩的劍接招：右手（握劍）晚一點併進去，左手一開始就伸過去
    if (under) q.slerp(at(under, underU, 4 * j, q2), j < 4 ? T.MathUtils.smoothstep(underU, 0, 0.95) : T.MathUtils.smoothstep(underU, 0.05, 0.42))
    return q
  }
  // 切換動作時，先試走幾條路（雙手劍、劍盾、弓、法杖）：直接過去，或經過一個安全的姿勢。各關節走最短弧時，劍可能反而繞一大圈或穿過身體，
  // 所以實際算出劍在途中的位置，挑不碰頭、軀幹、手臂，而且劍轉得最少的那條
  const WAYS = [null, ['up:Idle', 0.18], ['up:Sword_Idle', 0.1], ['up:MH_A2', 0.5], ['up:Sword_Block', 0], ['up:MH_HV', 0.12], ['pivot', 0.12], ['pivot', 0.3]]
  // 劍的輪廓：沿劍軸的位置、半寬、厚度（柄尾、柄、護手、劍身）
  const BLADE = [[-0.28, 0, 0.045], [-0.2, 0, 0.035], [0.17, 0.165, 0.03], ...[0.3, 0.42, 0.54, 0.66, 0.8, 0.95, 1.1, 1.25].map((z) => [z, 0.075, 0.03]), [1.38, 0, 0.03]]
  const seat = [new T.Vector3(0.046, 0.084, -0.017), new T.Vector3(-0.046, 0.084, -0.017)]
  function survey(key, u, time) {
    const save = arms.map((b) => b.quaternion.clone()), a = arms.map(Q), b = arms.map(Q), c = arms.map(Q), local = (o) => o.getWorldPosition(V()).applyMatrix4(inv)
    chest.updateWorldMatrix(true, true)
    inv.copy(chest.matrixWorld).invert()
    let solid = () => []
    if (bones.Hips && bones.Neck && bones.Head) {
      const head = local(bones.Head), up = V().set(0, 1, 0).transformDirection(bones.Head.matrixWorld).transformDirection(inv)
      const here = [local(bones.Hips), local(bones.Spine1), local(bones.Neck), head.clone().addScaledVector(up, 0.12), head.clone().addScaledVector(up, 0.26)]
      // 頭與腰會轉到新動作的位置（烘焙時量好的），途中取兩者之間
      const there = here.map((p, k) => (clip.torso?.[key] ? V().fromArray(clip.torso[key], 3 * k) : p)), mix = (k, f) => V().lerpVectors(here[k], there[k], f)
      const legs = ['Left', 'Right'].flatMap((s) => [[bones[s + 'UpLeg'], bones[s + 'Leg'], 0.085], [bones[s + 'Leg'], bones[s + 'Foot'], 0.07]]).filter((l) => l[0] && l[1]).map(([m, n, r]) => [local(m), local(n), r, true])
      solid = (f) => [[mix(0, f), mix(1, f), 0.125], [mix(1, f), mix(2, f), 0.12], [mix(3, f), mix(4, f), 0.235], ...legs]
    }
    arms.forEach((_, j) => at(key, Math.min(1, u), 4 * j, b[j]))
    // 劍盾、弓、法杖：每一件拿在手上的武器各自跟著自己的手，途中從現在的握法轉到新動作的握法
    const row = data.subarray(ranges[key][0] * width), carried = pair ? [] : gear.flatMap((g, i) => (g.side && g.on === g.side && hold[key][i] ? [{ o: g.side === 'L' ? 0 : 1, pts: SHAPE[clip.gear[i]] || [], p: g.p.clone(), q: g.q.clone(), p1: V().fromArray(row, 34 + 7 * i), q1: Q().fromArray(row, 37 + 7 * i).normalize() }] : []))
    if (!pair && !carried.length) return null
    const near = (p, m, n, r) => { const d = V().subVectors(n, m), t = T.MathUtils.clamp(V().subVectors(p, m).dot(d) / Math.max(1e-9, d.lengthSq()), 0, 1); return Math.max(0, r - p.distanceTo(V().copy(m).addScaledVector(d, t))) }
    function pose() { // 兩手扣好後，劍軸與各關節在胸口座標的位置
      wrist?.(arms[3].quaternion, 1)
      wrist?.(arms[7].quaternion, -1)
      closeGrip?.()
      const J = [0, 4].map((o) => { const q = Q(), p = V(), l = []; for (let k = 0; k < 4; k++) { p.add(V().copy(arms[o + k].position).applyQuaternion(q)); q.multiply(arms[o + k].quaternion); l.push(p.clone()) } return { l, q } })
      return { d: V().set(0, 0, 1).applyQuaternion(J[1].q), p: V().copy(seat[1]).applyQuaternion(J[1].q).add(J[1].l[3]), J }
    }
    let best = null, low = Infinity
    for (const w of WAYS) {
      if (w && !Object.hasOwn(ranges, w[0])) continue
      if (w) arms.forEach((_, j) => at(w[0], w[1], 4 * j, c[j]))
      arms.forEach((bone, j) => bone.quaternion.copy(shown[j]))
      const zero = pose()
      let last = zero.d, hit = 0, turned = zero.J[carried[0]?.o ?? 1].q
      const len = [0, 0]
      for (let leg = w ? 0 : 1; leg < 2; leg++) for (let i = 1; i <= 9; i++) {
        arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(leg && w ? c[j] : shown[j], r.copy(leg ? b[j] : c[j]), i / 9))
        const { d, p, J } = pose()
        const hand = J[carried[0]?.o ?? 1].q
        const spin = turned.angleTo(hand)      // 連同繞劍軸的翻轉
        len[leg] += pair ? last.angleTo(d) : spin
        last = d; turned = hand
        const body = solid(w ? (leg + i / 9) / 2 : i / 9), wide = V().set(0, 1, 0).applyQuaternion(J[1].q)
        for (const c of carried) {
          const g = J[c.o], arm = J[1 - c.o].l, m = c.p.clone().lerp(c.p1, i / 9), n = c.q.clone().slerp(c.q1, i / 9)
          for (const [px, py, pz, thick] of c.pts) {
            const x = V().set(px, py, pz).applyQuaternion(n).add(m).applyQuaternion(g.q).add(g.l[3])
            for (const [m, n, rad, leg] of body) hit += leg ? 0.4 * near(x, m, n, rad + thick) : near(x, m, n, rad + thick) + 0.12 * near(x, m, n, rad + thick + 0.05)
            hit += near(x, arm[1], arm[2], 0.045 + thick) + near(x, arm[2], V().lerpVectors(arm[2], arm[3], 0.75), 0.035 + thick)
          }
        }
        if (pair) for (const [z, half, thick] of BLADE) for (const h of half ? [-half, half] : [0]) {
          const x = V().copy(p).addScaledVector(d, z).addScaledVector(wide, h)
          for (const [m, n, rad, leg] of body) hit += leg ? 0.4 * near(x, m, n, rad + thick) : near(x, m, n, rad + thick) + 0.12 * near(x, m, n, rad + thick + 0.05)      // 留點空隙：頭會隨動作轉
          if (z > 0.12) for (const { l } of J) hit += near(x, l[1], l[2], 0.045 + thick) + near(x, l[2], l[3], 0.035 + thick)
        }
      }
      const cost = hit * 90 + ((len[0] + len[1]) * 0.17) / time + (w ? 0.25 : 0)      // 時間越短，越不能繞遠路
      if (cost < low) { low = cost; best = { mid: w && c.map((q) => q.clone()), at: w ? 0.5 : 0 } }
    }
    // 選定之後再細量一次，分配每格的轉角才準
    const fine = 48, tick = [0]
    let turned = null
    for (let i = 0; i <= fine; i++) {
      const f = i / fine, half = best.at && f < best.at
      arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(best.at && !half ? best.mid[j] : shown[j], r.copy(half ? best.mid[j] : b[j]), best.at ? (half ? f / best.at : (f - best.at) / (1 - best.at)) : f))
      const hand = pose().J[carried[0]?.o ?? 1].q
      if (turned) tick.push(tick[i - 1] + Math.max(0.005, turned.angleTo(hand)))
      turned = hand
    }
    best.tick = tick
    arms.forEach((bone, j) => bone.quaternion.copy(save[j]))
    return { ...best, from: shown.map((q) => q.clone()), to: b }
  }
  // 走了幾成 → 路線上的位置。各關節同時轉，武器在途中會忽快忽慢；照武器實際轉過的角度分配，每格轉得一樣多
  function along(tick, f) {
    const d = tick.at(-1) * f
    let j = 1
    while (j < tick.length - 1 && tick[j] < d) j++
    return (j - 1 + (d - tick[j - 1]) / (tick[j] - tick[j - 1])) / (tick.length - 1)
  }
  // 扛肩、舉劍、放下的途中：頭會跟著身體轉過來，劍身離頭太近就把握劍的手往外挪；放下的頭幾格先把劍往外側讓開三公分再往身前帶。劍的方向不變，手肘留在原本那一側
  const HEAD = clip.head || 0.3, LOFT = 0.03, aside = V(), blade = [0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 1.1].flatMap((z) => [V().set(0, 0.075, z), V().set(0, -0.075, z)]).concat([V().set(0, 0.165, 0.16), V().set(0, -0.165, 0.16)])
  let loft = 0
  function spare(dt, fresh) {
    const want = V(), g = gear[0], [, arm, fore, hand] = arms.slice(4)
    loft = T.MathUtils.clamp(loft + (shoulder.v < 0 && shoulder.x > 0.5 ? dt / 0.045 : -dt / 0.12), 0, 1)
    if (shoulder.x <= 0.05 && aside.lengthSq() < 1e-8) return void aside.set(0, 0, 0)
    chest.updateWorldMatrix(true, true)
    const size = hand.matrixWorld.getMaxScaleOnAxis()
    if (shoulder.x > 0.05 && g.on === 'R' && bones.Head) {
      const h = bones.Head.getWorldPosition(V()), up = V().set(0, 1, 0).transformDirection(bones.Head.matrixWorld), lo = h.addScaledVector(up, 0.02 * size), d = up.multiplyScalar(0.24 * size)
      const pts = blade.map((p) => p.clone().applyQuaternion(g.q).add(g.p).applyMatrix4(hand.matrixWorld))
      for (let k = 0; k < 4; k++) {
        let deep = 0.0005 * size, step = null
        for (const p of pts) {
          const x = p.clone().add(want), v = x.clone().sub(V().copy(lo).addScaledVector(d, T.MathUtils.clamp(x.sub(lo).dot(d) / d.lengthSq(), 0, 1))), l = v.length(), over = HEAD * size - l
          if (over > deep && l > 1e-5) { deep = over; step = v.multiplyScalar(over / l) }
        }
        if (!step) break
        want.add(step)
      }
      want.clampLength(0, 0.07 * size).multiplyScalar(T.MathUtils.smoothstep(shoulder.x, 0.05, 0.4)).addScaledVector(V().set(-1, 0, 0).transformDirection(chest.matrixWorld), LOFT * size * loft * loft * (3 - 2 * loft))
    }
    // 記在胸口座標，轉身時不會留在原地
    want.applyQuaternion(chest.getWorldQuaternion(q1).invert())
    const gap = want.sub(aside), far = gap.length(), most = 0.9 * size * dt
    aside.addScaledVector(gap, fresh || far <= most ? 1 : most / far)
    if (aside.lengthSq() < 1e-10) return
    const S = arm.getWorldPosition(V()), E = fore.getWorldPosition(V()), H = hand.getWorldPosition(V()), keep = hand.getWorldQuaternion(Q()), a = S.distanceTo(E), b = E.distanceTo(H)
    const n = H.clone().add(aside.clone().applyQuaternion(chest.getWorldQuaternion(q1))).sub(S), d = T.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.9995), e = E.clone().sub(S)
    e.addScaledVector(n.normalize(), -e.dot(n)).normalize()
    const c = T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), F = S.clone().addScaledVector(n, a * c).addScaledVector(e, a * Math.sqrt(1 - c * c))
    const aimAt = (bone, from, to) => { bone.getWorldQuaternion(q1).premultiply(q2.setFromUnitVectors(from.normalize(), to.normalize())); bone.quaternion.copy(bone.parent.getWorldQuaternion(q2).invert().multiply(q1)); bone.updateWorldMatrix(false, true) }
    aimAt(arm, E.clone().sub(S), F.clone().sub(S))
    const E2 = fore.getWorldPosition(V())
    aimAt(fore, hand.getWorldPosition(V()).sub(E2), S.clone().addScaledVector(n, d).sub(E2))
    hand.quaternion.copy(fore.getWorldQuaternion(q1).invert().multiply(keep))
    wrist(hand.quaternion, 1)
    for (const k of [5, 6, 7]) shown[k].copy(arms[k].quaternion)
  }
  let was = 1 / 60, way = null, chase = false, done = 0, bridge = 0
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
        rush = chase && !spent && id === 'up:MH_A1' && /^(up:MH_RUN|pivot)$/.test(old) && before >= 0.75 ? before : 0
        bridge = chase && old === 'up:Sword_Idle' && id === 'pivot' ? 1 : 0
        way = null
        if (chase) {
          fade = rush ? 0.187 : spent && id === 'up:MH_A1' ? Math.max(0.05, 0.183 - spent) : spent && swing(id) ? Math.max(0.08, catchUp(old, id) + 0.035 - spent) : catchUp(old, id)
          done = 0
          if (id === 'pivot' && !homing && !bridge && calm(old)) fade = 0.16
          if (!rush && !bridge && !homing) way = survey(key, u + (id === 'pivot' ? 0.1 : calm(id) ? 0 : (((action?.timeScale ?? 1) * fade) / span)), fade)
        }
        else if (touch && /Dodge/.test(old) && calm(id)) fade = 0.3 // 翻滾起身腿還彎著，武器晚一點放下
        else if (/Block$/.test(old) && calm(id)) fade = 0.26      // 放下格擋是收勢，不急
        // 劍盾、弓、法杖：直接過去最好就照舊（慣性式）；會掃到頭、軀幹或另一隻手臂時才繞路，並多給一點時間
        if (touch && /^up:/.test(key) && /^up:/.test(old)) {
          const span2 = Math.max(fade, swing(id) ? 0.14 : 0.18), plan = survey(key, u + (calm(id) ? 0 : ((action?.timeScale ?? 1) * span2) / span), span2)
          if (plan?.mid) { way = plan; fade = span2 }
        }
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
    const lead = key === 'pivot' || key === 'up:MH_A1' ? (way && fade < 0.16 ? 0.85 : 0.48) : 0, reach = chase ? lead * t + (1 - lead) * k : way ? k : 1, still = age < fade
    let part = chase && t < 1 ? (reach - done) / (1 - done) : 1
    done = reach
    // 全速跑急停出第一刀：沿換邊的弧線把劍帶回身側，再追上起手（Astra eb1e7f17）；從架勢起跑經過身側，不掃披肩；其餘照 survey 選的路走
    if (rush && still) {
      const via = fade * 0.545
      if (age <= via) { key = 'pivot'; u = 0.09; part = dt / (via - age + dt) } else { u = 0.26 + (0.13 * (age - via - dt)) / (fade - via); part = dt / (fade - age + dt) }
    } else if (bridge && still) {
      const via = fade * 0.43
      if (age <= via) { key = 'up:MH_A2'; u = 0.5; part = dt / (via - age + dt) } else part = dt / (fade - age + dt)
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
      if (way) {
        // 嚴格沿著選好的路走（終點是交接結束那一刻的姿勢），最後才對齊目標當下的位置。每格重新找最短弧，手臂差近半圈時會中途翻向
        if (t < 1) {
          q1.copy(way.to[j]).invert().multiply(q)
          if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w)
          q2.identity().slerp(q1, T.MathUtils.smoothstep(reach, swing(id) ? 0.82 : 0.75, 1))
          const f = along(way.tick, reach)
          if (f < way.at) q.slerpQuaternions(way.from[j], r.copy(way.mid[j]), f / way.at)
          else q.slerpQuaternions(way.mid ? way.mid[j] : way.from[j], r.copy(way.to[j]), (f - way.at) / (1 - way.at))
          q.multiply(q2)
        }
      } else if (chase) { if (t < 1) q.slerpQuaternions(last[j], r.copy(q), part) }
      else if (k < 1) q.premultiply(turnBy(vel.copy(gap[j]).multiplyScalar(keep).addScaledVector(drift[j], run), q1))
      if (wrist && key && j % 4 === 3) wrist(q, j === 3 ? 1 : -1)
      if (fresh) last[j].copy(q)
      bone.quaternion.copy(q)
    })
    if (ranges.lift && play.carry) spare(dt, fresh)
    for (let j = 0; j < 2; j++) {
      const held = gear.some((g) => g.side === 'LR'[j])
      const to = a < 0 ? (p && held ? 1 : 0.25) : data[a + 32 + j] + (data[b + 32 + j] - data[a + 32 + j]) * f
      close[j] = start[j] + (to - start[j]) * k
    }
    if (closeGrip) {
      // 左手從放開到握住：先沿路伸過去，到了才扣上，不會瞬間貼到柄尾
      const away = /^(alt|lift)/.test(key) || !key || close[1] < 0.99 || (close[0] < 0.99 && !under), open = under ? 1 - T.MathUtils.smoothstep(underU, 0.05, 0.85) : 1
      join = fresh ? +!away : away ? 0 : Math.min(open, join + dt / (swing(id) ? 0.1 : 0.17))
      if (under || join < 1) close[0] = Math.min(close[0], 0.35 + 0.65 * join * join)
      if (join > 0) {
        if (join < 1) arms.forEach((bone, j) => last[j].copy(bone.quaternion))
        closeGrip()
        const w = join * join * (3 - 2 * join)
        if (join < 1) arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(last[j], q1.copy(bone.quaternion), w))
        arms.forEach((bone, j) => shown[j].copy(bone.quaternion))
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

const SPREAD = 1
// 依換邊時最忙的關節重新分配取樣時間。保持起訖點，正放、倒放和中途反向使用同一條曲線。
function pivotArc(T, data, width, [start, count]) {
  const length = [0], a = new T.Quaternion(), b = new T.Quaternion()
  for (let i = 0; i < count; i++) {
    let turn = .055
    const hand = [a, b].map((_, k) => { const q = new T.Quaternion(), c = new T.Quaternion(); for (let j = 4; j < 8; j++) q.multiply(c.fromArray(data, (start + i + k) * width + 4 * j).normalize()); return q })
    turn = Math.max(turn, SPREAD * hand[0].angleTo(hand[1]))      // 劍實際轉過的角度也要平均，不在中途突然甩快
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
  if (to === 'pivot') return from === 'up:Sword_Idle' ? 0.29 : from === 'up:MH_RUN' ? 0.09 : calm(from) ? 0.115 : 0.17
  if (to === 'up:MH_A1') return 0.168
  if (/Block$/.test(from) && calm(to)) return 0.28
  if (/^up:(1H_|MH_(JUDGE|REAP|SPIN|THRUST|JUMP))/.test(to)) return 0.165      // 這幾招命中在 0.2 秒以後，不必趕
  return /^up:(MH_|1H_)/.test(to) && swing(to) ? 0.115 : 0.17
}
