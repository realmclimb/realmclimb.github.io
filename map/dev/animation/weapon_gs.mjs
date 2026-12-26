// 雙手劍 82f35ac5。扛肩、換邊、轉身和握柄需和同版資料配套。
// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 只做四件事：依遊戲目前的片段與時間取出手臂角度、讓武器跟著手或掛在背上、手指照握柄的斜度握緊、換動作時短暫交接。
// 拿著武器的站姿與跑步前傾另有腰腿的差值，要在貼地之前套上（body），其餘在貼地之後（play）。
// 不再用程式反推手臂。沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
import { MODE } from '../game/strike_times.mjs'
import { leanOf, slantOf } from './weapon_slant.mjs'
const SAME = { U_Block: 'Sword_Block', MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
const BACK = 0.2 // 見 past()：全補會讓後半趕路，兩成剛好
const LEAD_SPIN = 0.8 // 迴旋斬：身體剛起步那幾格先讓手臂多轉，之後才不會兩邊的轉速疊在一起
const DASH = 11 / 60 // gs_dash.py 那一段有多長：到第一刀命中為止
export const FADE = 0.1, SETTLE = 0.2, HEAVY = 0.17 // 出招要快接；站走跑之間慢一點；雙手劍舉起、放下格擋也慢一點，重的武器才不會瞬間換位
export const BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((k) => s + k))]
export const BODY_WIDTH = 3 + 4 * BODY.length
export { SLANT } from './weapon_slant.mjs' // 舊的匯入位置仍可用
const calm = (id) => /^((up|dn|alt):?(Idle|Sword_Idle|MH_WALK|MH_RUN)|pivot|lift|sling)$/.test(id)
const swing = (id) => /^up:(MH_(A\d|HV|JUDGE|REAP|SPIN|KICK|TURN|THRUST|JUMP$)|1H_|GS_|TW_)/.test(id)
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
  const layers = Object.keys(ranges).map((key) => ({ key, w: 0, u: 0, on: 0, sign: list.map(() => 1) }))
  let first = true
  return (p, n, action, dt, hero, now = 'up:' + full(n)) => {
    const out = T.MathUtils.smoothstep(p, 0.3, 1)
    let used = false
    for (const L of layers) {
      const on = L.key === now ? out : 0, step = dt / (on ? 0.17 : 0.11)
      if (on) L.u = Math.max(0, Math.min(1, (action?.time || 0) / (action?.getClip().duration || 1)))
      const was = L.w
      L.w = first ? on : L.w < on ? Math.min(on, L.w + step) : Math.max(on, L.w - step)
      // 迴旋斬整個人轉超過一圈，差值會越過半圈：資料裡相鄰兩列的四元數正負已連續，所以方向只在進場選一次（看第一列），不可每格重選近的那邊，也不受畫面格率影響；全混進去之後才放開，退出時走近的
      const enter = !was, leave = !on && L.on && was === 1
      L.on = on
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
        if (enter || leave) L.sign[j] = (enter && L.u < 0.2 ? data[at + from * BODY_WIDTH + o + 3] : q.w) < 0 ? -1 : 1
        if (L.sign[j] < 0) q.set(-q.x, -q.y, -q.z, -q.w)
        const half = Math.acos(T.MathUtils.clamp(q.w, -1, 1)), n = Math.sin(half), g = n < 1e-4 ? k : Math.sin(k * half) / n
        if (k < 1) q.set(q.x * g, q.y * g, q.z * g, Math.cos(k * half))
        bone.quaternion.multiply(q).normalize()
      })
    }
    first = false
    return used
  }
}
export function playback(T, clip, bones, objects, palms, slant = null) {
  slant = slantOf(slant)
  const arms = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[s + k]))
  const hands = { L: bones.LeftHand, R: bones.RightHand }, chest = bones.Spine2
  let { data, width, ranges, hold } = clip
  // 獨立技能不改共用武器檔。沿用雙手劍的換握路徑，僅在這個播放器掛上手臂軌。
  function bindSky(action,name) {
    if (ranges['up:'+name]) return
    const tracks = action?.getClip()?.tracks
    if (!tracks) return
    const arm = ['Left','Right'].flatMap(side=>['Shoulder','Arm','ForeArm','Hand'].map(b=>tracks.find(t=>t.name.replace(/^mixamorig:?/,'')===side+b+'.quaternion')))
    if (!arm.every(Boolean)) return
    const n = arm[0].times.length, offset = Math.ceil(data.length / width)
    const extended = new Float32Array((offset+n)*width)
    extended.set(data)
    for(let i=0;i<n;i++){
      const row=(offset+i)*width
      for(let j=0;j<8;j++)extended.set(arm[j].values.subarray(i*4,i*4+4),row+j*4)
      extended[row+32]=extended[row+33]=1
      extended.set(clip.grip[0],row+34)
    }
    data=extended
    ranges={...ranges,['up:'+name]:[offset,n-1]}
    hold={...hold,['up:'+name]:[[0,'R']]}
  }
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), M = () => new T.Matrix4(), one = V().set(1, 1, 1)
  // 換動作時的交接：記住舊姿勢和目標差多少、差距正在以多快變化，讓差距平順歸零（慣性式），手不會停一下再走
  const shown = arms.map(Q), last = arms.map(Q), gap = arms.map(() => new T.Vector3()), drift = arms.map(() => new T.Vector3()), r = Q(), q1 = Q(), q2 = Q(), inv = M(), mat = M(), axis = V()
  const gear = objects.map((o, i) => ({ o, side: clip.hand[i], grip: clip.grip[i], stow: clip.stow[i], on: '', p: V(), q: Q(), fromOn: '', fromP: V(), fromQ: Q() }))
  const close = [0, 0], start = [0, 0]
  let old = null, age = FADE, fade = FADE, first = true
  // 雙手劍（有 pivot 段的武器）
  const wrist = wristLimit(T, clip.sex === 'm' ? 19.5 : 20)
const limitSky=wristLimit(T,19.3)
  const closeGrip = gripClosure(T, arms)
  const route = pivotArc(T, data, width, ranges.pivot)
  const fling = pivotArc(T, data, width, ranges.sling)
  let entering = false, roam = false, lone = false, snug = false, pause = 0, rush = 0, before = 0, join = 1, open = 0, ready = false, now = '', under = '', underU = 0
  const side = { x: 0, v: 0 }, shoulder = { x: 0, v: 0 }
  // 有加速度的推進：起步慢、停得柔，中途反向也不會折返
  function glide(s, want, rate, acc, dt) {
    if (first) { s.x = want; s.v = 0; return }
    const gap = want - s.x, goal = Math.sign(gap) * Math.min(rate, Math.sqrt(2 * acc * Math.abs(gap)))
    s.v += T.MathUtils.clamp(goal - s.v, -acc * dt, acc * dt)
    s.x += s.v * dt
    if (((want - s.x) * gap <= 0 && Math.abs(s.v) <= 2 * acc * dt) || Math.abs(want - s.x) < 0.006) { s.x = want; s.v = 0 } // 只差一點就算到了，不在終點前停好幾格
    s.x = T.MathUtils.clamp(s.x, 0, 1)
  }
  // 三個停得住的位置：身前兩手握（出招、格擋、戰鬥架勢）、單手扛在右肩（待機、走路）、兩手拖在右後（跑步）。兩兩之間各有一段專門擺的路，
  // 中途改變主意就沿原路退回，或走到最近的一頭再換路
  const EDGE = { lift: ['front', 'rest'], pivot: ['front', 'drag'], sling: ['rest', 'drag'] }
  const spot = { node: 'front', edge: '', x: 0, v: 0 }
  function travel(goal, rates, dt) {
    if (first) { spot.node = goal; spot.edge = ''; spot.v = 0 }
    if (!spot.edge && spot.node !== goal) {
      spot.edge = Object.keys(EDGE).find((k) => EDGE[k].includes(goal) && EDGE[k].includes(spot.node))
      spot.x = EDGE[spot.edge].indexOf(spot.node); spot.v = 0
    }
    // 三段路中途是相通的（sling 就是由另外兩段併成的，數字見 gs_carry.py 的 sling）：改變主意時直接換到能走到目標的那一段，不必先走到頭
    const hop = (edge, x) => { spot.edge = edge; spot.x = T.MathUtils.clamp(x, 0, 1); spot.v = 0 }, ease = (x) => T.MathUtils.smoothstep(x, 0, 1), back = (f, y) => { let a = 0, b = 1; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (f(m) < y) a = m; else b = m } return (a + b) / 2 }
    if (spot.edge === 'sling' && goal === 'front') {
      const f = fling(spot.x)
      if (f < 0.42) hop('lift', 1 - 0.6 * ease(f / 0.62))
      else hop('pivot', back(route, 0.05 + 0.95 * ease((f - 0.26) / 0.74)))
    } else if (spot.edge === 'lift' && goal === 'drag' && spot.x > 0.6) hop('sling', back(fling, 0.62 * back(ease, (1 - spot.x) / 0.6)))
    else if (spot.edge === 'pivot' && goal === 'rest') { const f = 0.26 + 0.74 * back(ease, (route(spot.x) - 0.05) / 0.95); if (f > 0.55) hop('sling', back(fling, f)) }
    if (spot.edge) {
      const ends = EDGE[spot.edge], want = ends.includes(goal) ? ends.indexOf(goal) : ends.indexOf('front')
      glide(spot, want, ...rates[spot.edge], dt)
      if (spot.x === want && !spot.v) { spot.node = ends[want]; spot.edge = '' } else spot.node = ''
    }
    const at = (edge) => (spot.edge === edge ? spot.x : 0), way = (edge) => (spot.edge === edge ? spot.v : 0)
    side.x = spot.node === 'drag' ? 1 : at('pivot') + at('sling'); side.v = way('pivot') + way('sling')
    shoulder.x = spot.node === 'rest' ? 1 : at('lift') + (spot.edge === 'sling' ? 1 - spot.x : 0); shoulder.v = way('lift') - way('sling')
  }
  const veer = V(), left = V()
  let swell = 0 // 路線中途兩手往前上方鼓出幾公尺（survey 算好的）
  const puff = { x: 0, v: 0 }, look = (list, f) => { const x = T.MathUtils.clamp(f, 0, 1) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(x)); return list[i] + (list[i + 1] - list[i]) * (x - i) }
  // 現在是從哪個狀態切進哪個動作、切進多久（查 detour 用）
  let entry = '', clock = 9, told = '', recent = '', stride = 0 // stride＝跑到一圈的哪裡
  // 收招後混合器常先播一格 Sword_Idle。實際上雙臂還在上一招的末姿，
  // 不能拿待機翻滾的固定中途點，應從當下雙手的位置重選。
  let waveTail = 0, waveRoll = false, skilled = 9
  function note(cmd, dt) {
    waveTail = clip.sex === 'f' && cmd === 'GS_WAVE' ? .08 : Math.max(0, waveTail - dt)
    clock += dt; skilled = /^GS_/.test(told) ? 0 : skilled + dt
    if (cmd === told) return
    waveRoll = cmd === 'Dodge_Forward' && waveTail > 0
    const from = !spot.edge ? (spot.node === 'front' ? told : spot.node === 'drag' ? 'drag' + Math.floor(stride * 4) : spot.node) : spot.edge === 'lift' ? 'lift' : spot.edge + Math.min(2, Math.floor(spot.x * 3)) // 換邊走到哪一段，姿勢差很多，分開記
    recent = clock < 0.35 && /^(MH_A3|draw)>Sword_Idle$/.test(entry) ? entry + '>' + cmd : '' // 剛收完第三刀、剛拔劍就出手：劍還沒回到架勢，另外記
    if (told) { entry = from + '>' + cmd; clock = dt; left.copy(veer) }
    told = cmd
  }
  function turn(p, n, action, dt) {
    if(/^GS_(SKY|SEVER|CLEAVE|WAVE)$/.test(n)||(clip.sex==='m'&&n==='GS_LUNGE'))bindSky(action,n)
    let [key, u] = pick(ranges, p, n, action?.time || 0, action?.getClip().duration || 1)
    const name = full(n), goal = p < 1 ? 'front' : name === 'MH_RUN' ? 'drag' : /^(Idle|MH_WALK)$/.test(name) ? 'rest' : 'front', free = p >= 1 && /^(Idle|MH_WALK|MH_RUN)$/.test(name), stand = +(p >= 1 && name === 'Idle')
    open = first ? stand : open + T.MathUtils.clamp(stand - open, -7 * dt, 7 * dt)
    before = side.x
    note(p < 1 ? 'draw' : name, dt)
    if (name === 'MH_RUN') stride = Math.min(0.999, u || 0)
    if (!p) { spot.node = 'front'; spot.edge = ''; spot.v = 0 }
    // 收招後先把劍帶回身前，再甩到身後（跑）或扛上肩（站、走）
    if (free && goal !== 'front' && swing(old || '') && spot.node === 'front') pause = goal === 'drag' ? 0.22 : 0.27
    pause = free && goal !== 'front' ? Math.max(0, pause - dt) : 0
    if (spot.node === 'front') entering = goal === 'drag' && old && !/^(up:Idle|draw|pivot)$/.test(old)      // 從戰鬥架勢、收招中起跑，收劍要久一點
    const quick = swing('up:' + name) && (!/^(GS|TW)_/.test(name) || Object.hasOwn(ranges, 'up:' + name)) // 技能片段還沒接上資料時照舊
    travel(pause ? 'front' : goal, free ? { pivot: entering ? [1.9, 60] : [3, 16], lift: [2.4, 12], sling: [2.9, 15] } : { pivot: [quick || /Dodge/.test(name) ? 8.5 : 6.5, 560], lift: quick ? [/Slice/.test(name) ? 9 : /JUDGE|REAP|SPIN|JUMP|THRUST/.test(name) ? 5.5 : 7, 200] : [4.5, 60], sling: [9, 600] }, dt)
    // 出招、格擋、翻滾、受擊：不管劍在肩上、右後還是半路上，都從當下的姿勢直接規劃到起手（survey）。以前先沿原路帶回身前再接招，劍會白繞兩三百度，最後三四格硬翻過去。
    // 只有拔收、以及沒有專門擺過的動作，才沿舉劍的路放下
    under = !free && p > 0 && (p < 1 || !Object.hasOwn(ranges, key)) && (spot.node === 'rest' || spot.edge === 'lift') ? 'lift' : ''
    underU = shoulder.x
    roam = free
    if (free) {
      if (spot.edge) { key = spot.edge; u = (spot.edge === 'pivot' ? route : spot.edge === 'sling' ? fling : (x) => x)(spot.x) }
      else if (spot.node === 'rest') key = 'alt:' + name
      else if (spot.node === 'front' && goal !== 'front') key = 'up:Idle'
    }
    const last = T.MathUtils.clamp(spot.x - spot.v * dt, 0, 1)
    now = [key, u, key === 'pivot' ? u - route(last) : key === 'sling' ? u - fling(last) : key === 'lift' ? spot.v * dt : null]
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
  // 握柄在這隻手裡斜多少：0＝與指根平行，1、2＝斜到 slant 的第一、第二個角度。反手握時刀尖朝小指側，握柄還是同一條線
  function lean(side) {
    const g = gear.find((g) => g.on === side) || (gear.length === 1 && gear[0].on ? gear[0] : null)
    if (!g || !slant) return 0
    axis.set(0, 0, 1).transformDirection(g.o.matrixWorld).transformDirection(inv.copy(hands[side].matrixWorld).invert())
    if (axis.z < 0) axis.negate()
    return leanOf(slant, (Math.atan2(axis.y, axis.z) * 180) / Math.PI)
  }
  const bend = stance(T, clip, bones)
  let owner = null // 角色本體，算劍在身前轉多少時扣掉轉身
  function body(p, n, action, dt, hero) {
    owner = hero || null
    turn(p, n, action, dt)
    ready = true
    bend?.(p, n, action, dt, hero, /^(lift|sling)$/.test(now[0]) ? 'alt:' + full(n) : now[0])
    posture()
    return true
  }
  const vec = (q, v) => { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const w = Math.sqrt(Math.max(0, 1 - q.w * q.w)), k = w < 1e-6 ? 2 : (2 * Math.acos(Math.min(1, q.w))) / w; return v.set(q.x * k, q.y * k, q.z * k) }
  const turnBy = (v, q) => { const a = v.length(); return a < 1e-7 ? q.set(0, 0, 0, 1) : q.setFromAxisAngle(axis.copy(v).multiplyScalar(1 / a), a) }
  const at = (key, u, o, q) => { const [s, c] = ranges[key], x = c * Math.max(0, Math.min(1, u)), i = Math.min(c - 1, Math.floor(x)); return q.fromArray(data, (s + i) * width + o).normalize().slerp(r.fromArray(data, (s + i + 1) * width + o).normalize(), x - i) }
  const heave = clip.sex === 'm' ? evenHeave(T, at) : null
  const arc = arms.map(() => 0)
  function aim(key, u, j, q) {
    if (!key) q.copy(arms[j].quaternion)
    else at(key, u, 4 * j, q)
    // 放下扛肩的劍接招：右手（握劍）晚一點併進去，左手一開始就伸過去
    // 兩個姿勢差近半圈時，目標一動「比較近的那一邊」就會換邊，手臂一格翻過去：一開始往哪邊走就一直走那邊
    if (under) {
      at(under, underU, 4 * j, q2)
      const dot = q.dot(q2), f = j < 4 ? T.MathUtils.smoothstep(underU, 0, 0.95) : T.MathUtils.smoothstep(underU, 0, 0.7)
      arc[j] ||= dot < 0 ? -1 : 1
      const w = Math.acos(T.MathUtils.clamp(dot * arc[j], -1, 1)), n = Math.sin(w)
      if (n < 1e-3) return q.slerp(q2, f)
      const x = Math.sin((1 - f) * w) / n, y = (Math.sin(f * w) / n) * arc[j]
      q.set(q.x * x + q2.x * y, q.y * x + q2.y * y, q.z * x + q2.z * y, q.w * x + q2.w * y).normalize()
    } else arc[j] = 0
    return q
  }
  // 切換動作時，先試走幾條路（雙手劍、劍盾、弓、法杖）：直接過去，或經過一個安全的姿勢。各關節走最短弧時，劍可能反而繞一大圈或穿過身體，
  // 所以實際算出劍在途中的位置，挑不碰頭、軀幹、手臂，而且劍轉得最少的那條
  const WAYS = [null, ['up:Idle', 0.18], ['up:Sword_Idle', 0.1], ['up:MH_A2', 0.5], ['up:Sword_Block', 0], ['up:MH_HV', 0.12], ['pivot', 0.12], ['pivot', 0.3], ['up:MH_A1', 0.1], ['up:MH_TURN', 0.1], ['up:Hit_Light', 0]].map((w) => { const k = w && 'mid:old_' + w[0].slice(3); return w && /MH_A\d/.test(k) && ranges[k] ? [k, w[1]] : w }) // 三刀換過姿勢：別的招借它們當中途點時仍用舊姿勢
  // 劍的輪廓：沿劍軸的位置、半寬、厚度（柄尾、柄、護手、劍身）
  const BLADE = [[-0.28, 0, 0.045], [-0.2, 0, 0.035], [0.17, 0.165, 0.03], ...[0.3, 0.42, 0.54, 0.66, 0.8, 0.95, 1.1, 1.25].map((z) => [z, 0.075, 0.03]), [1.38, 0, 0.03]]
  const seat = [new T.Vector3(0.046, 0.084, -0.017), new T.Vector3(-0.046, 0.084, -0.017)]
  // 雙刀、雙手劍繞路時走一條通過中途姿勢附近的弧線（兩段球面插值再插一次），全程沒有折角。試算與播放用同一條
  const bow = Q(), knee = Q()
  function curve(from, mid, to, f, out) {
    bow.slerpQuaternions(from, r.copy(to), 0.5)
    knee.slerpQuaternions(bow, r.copy(mid), 1.6)
    bow.slerpQuaternions(from, r.copy(knee), f)
    out.slerpQuaternions(knee, r.copy(to), f)
    return out.copy(bow.slerp(out, f))
  }
  // 有的招左手會離開握柄（鐵壁迎擊用左掌頂住劍身）：回傳這一刻左手該跟著握柄幾成。0＝照動作資料，1＝扣在柄上
  const holds = (key, u) => { const f = clip.free?.[key], s = f && u * ranges[key][1] / 60; return f ? 1 - T.MathUtils.smoothstep(s, f[0], f[1]) + T.MathUtils.smoothstep(s, f[2], f[3]) : 1 }
  let tied = 1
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
      const legs = ['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((b) => bones[s + b])).every(Boolean) ? ['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((b) => local(bones[s + b]))) : null
      const after = legs?.map((p, k) => (clip.torso?.[key]?.length > 15 ? V().fromArray(clip.torso[key], 15 + 3 * k) : p)), leg = (k, f) => V().lerpVectors(legs[k], after[k], f)
      const limbs = (f) => (legs ? [[0, 1, 0.115], [1, 2, 0.085], [3, 4, 0.115], [4, 5, 0.085]].map(([m, n, r]) => [leg(m, f), leg(n, f), r, true]) : [])
      solid = (f) => [[mix(0, f), mix(1, f), 0.125], [mix(1, f), mix(2, f), 0.12], [mix(3, f), mix(4, f), 0.235], ...limbs(f)]
    }
    arms.forEach((_, j) => at(key, Math.min(1, u), 4 * j, b[j]))
    const near = (p, m, n, r) => { const d = V().subVectors(n, m), t = T.MathUtils.clamp(V().subVectors(p, m).dot(d) / Math.max(1e-9, d.lengthSq()), 0, 1); return Math.max(0, r - p.distanceTo(V().copy(m).addScaledVector(d, t))) }
    function pose() { // 兩手扣好後，劍軸與各關節在胸口座標的位置
      wrist?.(arms[3].quaternion, 1)
      wrist?.(arms[7].quaternion, -1)
      if (join > 0.5 && holds(key, u) > 0.5) closeGrip?.()      // 左手還沒握到柄的時候，右手不會被牽動
      const J = [0, 4].map((o) => { const q = Q(), p = V(), l = []; for (let k = 0; k < 4; k++) { p.add(V().copy(arms[o + k].position).applyQuaternion(q)); q.multiply(arms[o + k].quaternion); l.push(p.clone()) } return { l, q } })
      return { d: V().set(0, 0, 1).applyQuaternion(J[1].q), p: V().copy(seat[1]).applyQuaternion(J[1].q).add(J[1].l[3]), J }
    }
    const fine = 48
    // 兩手繞過腰前時，各關節走最短弧會往肚子縮，柄尾就切進大腿。整條路都已知，先算好每一段兩手要往前上方鼓出多少（公尺）
    const OUT = V().set(0, 0.45, 0.89), thighs = (f) => solid(f).filter((_, k) => k !== 2).map(([m, n, r], k) => [m, n, r + (k > 1 ? 0.05 : 0.02)])
    const clear = (p, d, wide, f) => { const caps = thighs(f), pts = [[-0.29, 0], [-0.22, 0], [-0.14, 0], [0.16, 0.15], [0.16, -0.15]].map(([z, h]) => V().copy(p).addScaledVector(d, z).addScaledVector(wide, h)); let t = 0; while (t < 0.19 && pts.some((x) => caps.some(([m, n, r]) => near(x, m, n, r) > 0))) { t += 0.01; pts.forEach((x) => x.addScaledVector(OUT, 0.01)) } return t }
    // 抹成前後各三分之一段的鐘形，結尾收到零：提早開始、慢慢收回，不會在兩格內推出去
    const bell = (need, end) => { const wide = fine / 3; return need.map((_, i) => Math.max(...need.map((v, j) => (Math.abs(i - j) < wide ? v * Math.cos((Math.PI * (i - j)) / (2 * wide)) ** 2 : 0))) * (end ? T.MathUtils.smoothstep(fine - i, 0, 8) : 1)) }
    return plan(key, time, { a, b, c, pose, solid, near, clear, bell, fine, save })
  }
  // 雙手劍：從當下的姿勢到起手的整條路。中途點由 route.mjs 離線從全部擺好的姿勢裡逐招挑好（clip.via），沒列到的才現場試 WAYS；同一個鍵起點仍有差，所以挑好的那條明顯不合用時改直接過去。
  // 先看有沒有把劍白白多繞、每格平均轉幾度，再看碰不碰身體（擦到一點還能鼓開、有避讓表，繞一大圈救不回來）
  function plan(key, time, { b, c, pose, solid, near, clear, bell, fine, save }) {
    const leg = key === 'up:' + told ? entry : entry + '|' + key, known = waveRoll ? undefined : clip.via?.[leg], ways = clip.library || (known !== undefined ? (known ? [known, null] : [null]) : [...WAYS, ...(swing(key) ? [[key, 0.02], [key, 0.14]] : [])]), frames = time * 60, steps = 14, costs = []
    const go = (f, mid) => arms.forEach((bone, j) => { if (mid && !(lone && j < 4)) curve(shown[j], c[j], b[j], f, bone.quaternion); else bone.quaternion.slerpQuaternions(shown[j], r.copy(b[j]), f) })
    // 腳底在胸口座標沿「上」方向的高度；戰鬥姿勢胸口前傾約 25 度
    const up = V().set(0, 1, 0).transformDirection(inv), UP = V().set(-0.1, 0.88, -0.42), feet = [bones.LeftFoot, bones.RightFoot].filter(Boolean).map((f) => f.getWorldPosition(V()).applyMatrix4(inv).dot(up)), floor = feet.length ? Math.min(...feet) - 0.15 : -9
    let best = null, low = Infinity
    for (const w of ways) {
      if (w && !Object.hasOwn(ranges, w[0])) continue
      if (w) arms.forEach((_, j) => at(w[0], w[1], 4 * j, c[j]))
      go(0, w)
      const zero = pose()
      let last = zero, hit = 0, total = 0, far = 0, jerk = 0, dug = 0
      for (let i = 1; i <= steps && hit * 100 + 2 * total < low; i++) {
        go(i / steps, w)
        const now = pose(), { d, p, J } = now, body = solid(i / steps), wide = V().set(0, 1, 0).applyQuaternion(J[1].q)
        const spin = Math.max(last.J[1].q.angleTo(J[1].q), lone ? 0 : 0.85 * last.J[0].q.angleTo(J[0].q))
        total += spin; jerk = Math.max(jerk, spin); far += last.d.angleTo(d); last = now
        dug += Math.max(0, floor - 0.05 - V().copy(p).addScaledVector(d, 1.38).dot(V().lerpVectors(up, UP, i / steps).normalize())) // 劍尖插進地面
        for (const [z, half, thick] of BLADE) for (const h of half ? [-half, half] : [0]) {
          const x = V().copy(p).addScaledVector(d, z).addScaledVector(wide, h)
          for (const [m, n, rad, leg] of body) hit += leg ? near(x, m, n, rad + thick + 0.01) : near(x, m, n, rad + thick) + 0.12 * near(x, m, n, rad + thick + 0.05) // 留點空隙：頭會隨動作轉
          if (z > 0.12) for (const { l } of J) hit += near(x, l[1], l[2], 0.045 + thick) + near(x, l[2], l[3], 0.035 + thick)
        }
      }
      const loop = Math.max(0, far - zero.d.angleTo(last.d) - 0.3), cost = hit * 100 + 8 * loop + 6 * dug + 20 * Math.max(0, jerk - 0.6) + 2 * total + 30 * Math.max(0, (1.25 * total) / frames - 0.44) + (w ? 0.15 : known ? 6 : 0)
      costs.push([cost, hit, total])
      if (cost < low) { low = cost; best = w }
    }
    if (best) arms.forEach((_, j) => at(best[0], best[1], 4 * j, c[j]))
    const mid = best && c.map((q) => q.clone()), tick = [0], need = []
    let last = null
    for (let i = 0; i <= fine; i++) { // 選定之後再細量一次，分配每格的轉角才準
      go(i / fine, mid)
      const { J, p, d } = pose()
      need.push(clear(p, d, V().set(0, 1, 0).applyQuaternion(J[1].q), i / fine))
      if (last) tick.push(tick[i - 1] + Math.max(0.005, last[1].q.angleTo(J[1].q), lone ? 0 : 0.85 * last[0].q.angleTo(J[0].q)))
      last = J
    }
    arms.forEach((bone, j) => bone.quaternion.copy(save[j]))
    const way = { mid, at: 0, tick, total: tick[fine], swell: bell(need, true), from: shown.map((q) => q.clone()), to: b }
    clip.report?.(leg, costs, way, frames)
    return way
  }
  // 左掌離握點幾公尺（上一格顯示的姿勢）
  function astray() {
    const end = [0, 4].map((o) => { const q = Q(), p = V(); for (let k = 0; k < 4; k++) { p.add(V().copy(arms[o + k].position).applyQuaternion(q)); q.multiply(shown[o + k]) } return p.add((o ? V().set(-0.046, 0.084, -0.159) : V().set(0.046, 0.084, -0.017)).applyQuaternion(q)) })
    return end[0].distanceTo(end[1])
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
  const LEGS = ['Left', 'Right'].flatMap((s) => [[bones[s + 'UpLeg'], bones[s + 'Leg'], 0.1], [bones[s + 'Leg'], bones[s + 'Foot'], 0.09]]).concat([[bones.LeftUpLeg, bones.RightUpLeg, 0.13]]).filter((l) => l[0] && l[1])
  // 把 pts（世界座標）推出一根膠囊（起點 lo、向量 d、半徑 r）要移動多少，加進 want
  function push(pts, want, lo, d, r, size, way) {
    let deep = 0.0005 * size, step = null
    for (const p of pts) {
      const x = p.clone().add(want), v = x.clone().sub(V().copy(lo).addScaledVector(d, T.MathUtils.clamp(x.sub(lo).dot(d) / d.lengthSq(), 0, 1))), l = v.length(), over = r * size - l
      if (over > deep && l > 1e-5) { deep = over; step = v.multiplyScalar(over / l) }
    }
    // 腿：柄尾可能已經過了大腿中線，順著最近的方向會被推到腿後面，所以固定往身前上方讓
    if (step && way) step = way.clone().multiplyScalar(Math.min(0.04 * size, deep / Math.max(0.35, step.normalize().dot(way))))
    if (step) want.add(step)
    return !!step
  }
  // 一條手臂：手平移 by，方向不變，手肘留在原本那一側
  function shift([, arm, fore, hand], by, sign) {
    const S = arm.getWorldPosition(V()), E = fore.getWorldPosition(V()), H = hand.getWorldPosition(V()), keep = hand.getWorldQuaternion(Q()), a = S.distanceTo(E), b = E.distanceTo(H)
    const n = H.clone().add(by).sub(S), d = T.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.9995), e = E.clone().sub(S)
    e.addScaledVector(n.normalize(), -e.dot(n)).normalize()
    const c = T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), F = S.clone().addScaledVector(n, a * c).addScaledVector(e, a * Math.sqrt(1 - c * c))
    const aimAt = (bone, from, to) => { bone.getWorldQuaternion(q1).premultiply(q2.setFromUnitVectors(from.normalize(), to.normalize())); bone.quaternion.copy(bone.parent.getWorldQuaternion(q2).invert().multiply(q1)); bone.updateWorldMatrix(false, true) }
    aimAt(arm, E.clone().sub(S), F.clone().sub(S))
    const E2 = fore.getWorldPosition(V())
    aimAt(fore, hand.getWorldPosition(V()).sub(E2), S.clone().addScaledVector(n, d).sub(E2))
    hand.quaternion.copy(fore.getWorldQuaternion(q1).invert().multiply(keep))
    wrist?.(hand.quaternion, sign)
    hand.updateWorldMatrix(false, true)
  }
  // 雙手劍背在背上：照原位掛，跑步的前臂、踢起的腳跟、仰起的後腦都會掃到。偏移由 gs_back.py 用真正的身體表面找好（往後、往下、繞前後軸、繞左右軸），
  // 站走跑共用一組，落地另一組；換狀態與拔劍時平順切過去，手握上去之前回到原位
  const hung = clip.back ? { x: [0, 0, 0, 0], v: [0, 0, 0, 0] } : null, HANG = V().set(0, 0, 0.25)
  function hang(m, n, p, dt, snap) {
    const want = clip.back[n] || clip.back['*'] || [0, 0, 0, 0], k = 1 - T.MathUtils.smoothstep(p, 0, 0.22), w = 24, f = Math.exp(-w * dt)
    hung.x.forEach((x, i) => { const e = x - want[i], c = (hung.v[i] + w * e) * dt; hung.v[i] = snap ? 0 : (hung.v[i] - w * c) * f; hung.x[i] = snap ? want[i] : want[i] + (e + c) * f })
    const [back, down, roll, pitch] = hung.x.map((x) => x * k), root = V(), turn = Q(), g = Q()
    m.decompose(root, g, V())
    const pin = HANG.clone().applyQuaternion(g).add(root)
    turn.setFromAxisAngle(axis.set(1, 0, 0), pitch).multiply(q1.setFromAxisAngle(axis.set(0, 0, 1), roll))
    root.sub(pin).applyQuaternion(turn).add(pin); root.y -= down; root.z -= back
    m.compose(root, g.premultiply(turn), one)
  }
  // 挪動量不寫回 shown：它自己就是連續的，換動作時不必再交接一次
  function spare(dt, fresh) {
    const want = V(), g = gear[0], hand = arms[7]
    loft = T.MathUtils.clamp(loft + (shoulder.v < 0 && shoulder.x > 0.5 ? dt / 0.045 : -dt / 0.12), 0, 1)
    if (g.on !== 'R') return void aside.set(0, 0, 0)
    chest.updateWorldMatrix(true, true)
    const size = hand.matrixWorld.getMaxScaleOnAxis(), near = shoulder.x > 0.05 && bones.Head, set = (l) => l.map((p) => p.clone().applyQuaternion(g.q).add(g.p).applyMatrix4(hand.matrixWorld))
    if (near) {
      const up = V().set(0, 1, 0).transformDirection(bones.Head.matrixWorld), lo = bones.Head.getWorldPosition(V()).addScaledVector(up, 0.02 * size), d = up.multiplyScalar(0.24 * size), pts = set(blade)
      for (let k = 0; k < 4 && push(pts, want, lo, d, HEAD, size); k++);
      want.multiplyScalar(T.MathUtils.smoothstep(shoulder.x, 0.05, 0.4))
    }
    want.clampLength(0, 0.09 * size).addScaledVector(V().set(-1, 0, 0).transformDirection(chest.matrixWorld), LOFT * size * loft * loft * (3 - 2 * loft))
    // 記在胸口座標，轉身時不會留在原地
    want.applyQuaternion(chest.getWorldQuaternion(q1).invert())
    const gap = want.sub(aside), far = gap.length(), most = 0.9 * size * dt
    aside.addScaledVector(gap, fresh || far <= most ? 1 : most / far)
    // 事先算好的避讓：從哪個狀態切進哪個動作，切入後第幾格要把劍往哪邊挪多少（detour.py 用真正的身體表面算的）
    const path = clip.detour?.[entry], at = clock * 60, k = Math.floor(at), mm = (n, j) => (path?.[3 * n + j] ?? 0) / 1000, now = (j) => mm(k, j) + (mm(k + 1, j) - mm(k, j)) * (at - k)
    left.multiplyScalar(Math.max(0, 1 - dt / 0.12))
    veer.set(now(0), now(1), now(2)).add(left)
    // 翻過肩時雙掌一起抬過屈起的大腿，沿胸口的上軸收回，兩端速度都為零。
    if (waveRoll && clock < .4) veer.y += .08 * Math.sin(Math.PI * clock / .4) ** 2
    const w = 70, e = puff.x - swell, c = (puff.v + w * e) * dt, fall = Math.exp(-w * dt)
    puff.v = (puff.v - w * c) * fall; puff.x = fresh ? 0 : Math.max(0, swell + (e + c) * fall)
    veer.y += 0.45 * puff.x; veer.z += 0.89 * puff.x
    // 遊戲收招時腰和胸會順勢再轉一點（motion_v2 的 release），柄尾和左手被帶進左大腿：那一小段兩手連劍一起抬過去。依片段進度走，攻速快慢都對得上
    const over = clip.sex === 'm' && OVER[tale[0]]
    if (over && tale[1] > over[0] && tale[1] < over[3]) {
      const w = T.MathUtils.smoothstep(tale[1], over[0], over[1]) * (1 - T.MathUtils.smoothstep(tale[1], over[2], over[3]))
      veer.y += over[4] * w
    }
    // 剛起跑、剛煞車就出第一刀：腿還抬著，兩手連劍先讓過大腿（攻速 1.2 以上才需要）。[進度起, 進度迄, 上, 前]（公尺）
    const dodge = clip.sex === 'm' && told === 'MH_A1' && CLEAR[entry]
    if (dodge && tale[1] > dodge[0] && tale[1] < dodge[1]) { const w = Math.sin((Math.PI * (tale[1] - dodge[0])) / (dodge[1] - dodge[0])) ** 2 * (hurry - 1) / 0.39; veer.y += dodge[2] * w; veer.z += dodge[3] * w }
    // 前滾時先提柄讓過收膝，起身前交回雙手。沿胸口座標移動，由下方雙臂 IK 重扣握點。
    if (clip.sex === 'm') {
      // 兩掌從收招返回格擋時，先把柄尾帶過左膝，再放低。
      if (entry === 'Sword_Idle>Sword_Block' && at <= 17) {
        const w = Math.sin(Math.PI * at / 17) ** 2
        veer.y += .10 * w
        veer.z += .13 * w
      }
      // 裂天劍、斷岳斬、第三刀收回架勢的頭幾格，劍刃會掃過左大腿
      if (/^(GS_(SKY|SEVER)|MH_A3)>Sword_Idle$/.test(entry) && at < 12) veer.y += 0.15 * Math.sin((Math.PI * at) / 12)
      if (entry === 'MH_A1>Dodge_Forward' && at > 14 && at < 34) {
        const w = Math.sin((at - 14) * Math.PI / 20) ** 2
        veer.y += .14 * w
        veer.z += .03 * w
      }
      if (at < 12 && /^(MH_A1>GS_(LUNGE|SEVER)|MH_HV>GS_LUNGE|(Dodge_Forward|Sword_Block)>GS_(LUNGE|WAVE))$/.test(entry)) {
        const w = Math.sin(at * Math.PI / 12) * (
          entry === 'MH_A1>GS_SEVER' ? .5 : entry === 'MH_HV>GS_LUNGE' ? .29 :
          entry.startsWith('Dodge_') ? .72 : 1)
        if (entry === 'MH_A1>GS_LUNGE') {
          veer.x += .12 * w
          veer.y += .12 * w
          veer.z += .08 * w
        } else {
          veer.y += .07 * w
          veer.z += .128 * w
        }
      }
    }
    const sum = aside.clone().addScaledVector(veer, size), grip = join * join * (3 - 2 * join)
    // 左手還空著、正要去握柄：照事先算好的路繞過抬起的大腿與劍柄（reach.py），握上那一刻剛好歸零
    const free = clip.reach?.[entry], fly = (j) => { const m = (n) => (free[3 * n + j] ?? 0) / 1000; return m(k) + (m(k + 1) - m(k)) * (at - k) }
    if (free && (join < 1 || tied < 1) && 3 * k < free.length) shift(arms.slice(0, 4), V().set(fly(0), fly(1), fly(2)).multiplyScalar((1 - grip * tied) * size).applyQuaternion(chest.getWorldQuaternion(q1)), -1)
    if (sum.lengthSq() < 1e-10) return
    const by = sum.applyQuaternion(chest.getWorldQuaternion(q1))
    shift(arms.slice(4), by, 1)
    if (join > 0) shift(arms.slice(0, 4), by.multiplyScalar(grip), -1)
    if (join === 1 && tied === 1) closeGrip() // 手腕有上限，挪完再把兩掌貼回同一根柄
  }
  // 左手空著時出招：不照各關節最短弧走（會甩到臉旁），改成手掌直接追著劍柄去握。整段在胸口座標，手肘、鎖骨、手掌方向從放手的樣子連續走到招式資料的樣子
  let fetch = null
  const FETCH = [7.5, 0.12, 0.03, 0.06, 0], PALML = V().set(0.046, 0.084, -0.017), HAFT = V().set(-0.046, 0.084, -0.159)
  const link = (o, list) => { const q = Q(), p = V(), l = [], r = []; for (let k = 0; k < 4; k++) { p.add(V().copy(arms[o + k].position).applyQuaternion(q)); q.multiply(list[k]); l.push(p.clone()); r.push(q.clone()) } return { l, r } }
  const twist = (q) => { const a = 2 * Math.atan2(q.y, q.w); return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a }
  // 手肘偏離「肩到腕」那條線的方向
  const pole = ({ l }) => { const n = l[3].clone().sub(l[1]).normalize(), e = l[2].clone().sub(l[1]); return { n, e: e.addScaledVector(n, -e.dot(n)).normalize() } }
  const carry = (o, n) => o.e.clone().applyQuaternion(q2.setFromUnitVectors(o.n, n)) // 線轉了方向，手肘的朝向跟著轉過去
  function fetchStart() {
    const c = link(0, shown.slice(0, 4))
    return { f: 0, way: clip.fetch?.[entry] ?? clip.fetch?.['*>' + told] ?? FETCH, palm: PALML.clone().applyQuaternion(c.r[3]).add(c.l[3]), hand: c.r[3], pole: pole(c), collar: shown[0].clone(), roll: twist(shown[3]) }
  }
  function fetchStep(dt, key, u) {
    fetch.f += dt * 60
    const g = T.MathUtils.smoothstep(fetch.f, 0, fetch.way[0]), want = arms.map((_, j) => aim(key, u, j, Q())), goal = link(0, want), lead = link(4, want.slice(4)), left = arms.slice(0, 4)
    let right = link(4, arms.slice(4).map((b) => b.quaternion))
    const grasp = () => HAFT.clone().applyQuaternion(right.r[3]).add(right.l[3])
    left[0].quaternion.copy(fetch.collar).slerp(want[0], g)
    const len = [left[2].position.length(), left[3].position.length()], reach = (len[0] + len[1]) * 0.985
    const hand = fetch.hand.clone().slerp(right.r[3].clone().multiply(lead.r[3].clone().invert()).multiply(goal.r[3]), g)
    let haft = grasp(), S = link(0, left.map((b) => b.quaternion)).l[1]
    const wristAt = (p, q) => p.clone().sub(PALML.clone().applyQuaternion(q))
    // 還搆不到：先送鎖骨，再把劍柄往左肩帶一點（最多五公分）
    const over = () => Math.max(0, wristAt(haft, hand).distanceTo(S) - reach)
    if (over() > 0) {
      const a = S.clone().sub(left[0].position), b = wristAt(haft, hand).sub(left[0].position), turn = Q().setFromUnitVectors(a.clone().normalize(), b.normalize()), most = a.angleTo(b)
      if (most > 1e-4) left[0].quaternion.premultiply(Q().slerp(turn, Math.min(1, (g * Math.min(0.3, (1.4 * over()) / a.length())) / most)))
      S = link(0, left.map((b) => b.quaternion)).l[1]
      const lack = Math.min(0.05, over()) * g
      if (lack > 1e-4) {
        const size = arms[7].matrixWorld.getMaxScaleOnAxis()
        shift(arms.slice(4), S.clone().sub(wristAt(haft, hand)).setLength(lack * size).applyQuaternion(chest.getWorldQuaternion(Q())), 1)
        right = link(4, arms.slice(4).map((b) => b.quaternion)); haft = grasp()
      }
    }
    // 掌心走直線，中途往身前鼓一點，不從肚子裡穿過
    const palm = fetch.palm.clone().lerp(haft, g); palm.addScaledVector(V().fromArray(fetch.way, 1), Math.sin(Math.PI * g))
    // 起步時大腿可能正好抬起來：掌、腕、指節碰到腿或軀幹就往外讓
    const body = chest.matrixWorld.clone().invert(), at3 = (b) => b.getWorldPosition(V()).applyMatrix4(body), give = V(), pts = [palm, wristAt(palm, hand), V().set(0, 0.17, 0).applyQuaternion(hand).add(wristAt(palm, hand))]
    const caps = LEGS.slice(0, 4).map(([m, n, r]) => [m, n, r + 0.05]).concat(bones.Hips ? [[bones.Hips, bones.Spine1, 0.17], [bones.Spine1, bones.Spine2, 0.17]] : []).map(([m, n, r]) => [at3(m), at3(n), r])
    for (let k = 0; k < 3; k++) for (const [m, n, r] of caps) push(pts, give, m, n.clone().sub(m), r, 1)
    palm.addScaledVector(give.clampLength(0, 0.14), T.MathUtils.smoothstep(fetch.f, 0, 1.5) * (1 - T.MathUtils.smoothstep(g, 0.75, 1)))
    const aimed = pole(goal), roll = fetch.roll + (twist(want[3]) - fetch.roll) * g
    let q = hand.clone()
    for (let i = 0; i < 4; i++) {
      const n = wristAt(palm, q).sub(S), d = T.MathUtils.clamp(n.length(), Math.abs(len[0] - len[1]) + 1e-3, (len[0] + len[1]) * 0.999), c = T.MathUtils.clamp((len[0] ** 2 + d * d - len[1] ** 2) / (2 * len[0] * d), -1, 1)
      n.normalize()
      // 手肘從原本的朝向繞著「肩到腕」轉到資料的朝向；往哪邊轉只在一開始選一次，不會中途換邊
      const e = carry(fetch.pole, n), to = carry(aimed, n); let bow = Math.atan2(V().crossVectors(e, to).dot(n), e.dot(to))
      if (fetch.bow !== undefined) bow += 2 * Math.PI * Math.round((fetch.bow - bow) / (2 * Math.PI))
      fetch.bow = bow; e.applyAxisAngle(n, bow * g + fetch.way[4] * Math.sin(Math.PI * g))
      const E = n.clone().multiplyScalar(len[0] * c).addScaledVector(e, len[0] * Math.sqrt(1 - c * c)), W = n.clone().multiplyScalar(d).sub(E)
      const base = left[0].quaternion, up = base.clone().multiply(want[1]), y1 = left[2].position.clone().applyQuaternion(up).normalize()
      up.premultiply(Q().setFromUnitVectors(y1, E.clone().normalize()))
      // 上臂的自轉：讓肘彎的平面和資料一致
      const bendAxis = V().crossVectors(E, W).normalize(), fore0 = up.clone().multiply(want[2]), w0 = left[3].position.clone().applyQuaternion(fore0), was = V().crossVectors(E, w0)
      if (was.lengthSq() > 1e-8 && bendAxis.lengthSq() > 0.5) { was.normalize(); const y = E.clone().normalize(), a = Math.atan2(V().crossVectors(was, bendAxis).dot(y), was.dot(bendAxis)); up.premultiply(Q().setFromAxisAngle(y, a)) }
      const fore = up.clone().multiply(want[2]), y2 = left[3].position.clone().applyQuaternion(fore).normalize()
      fore.premultiply(Q().setFromUnitVectors(y2, W.clone().normalize()))
      // 前臂自轉吃掉掌心的轉向，手腕只留它該有的那一份
      const spare = twist(fore.clone().invert().multiply(hand)) - roll
      fore.multiply(Q().setFromAxisAngle(V().set(0, 1, 0), Math.atan2(Math.sin(spare), Math.cos(spare))))
      left[1].quaternion.copy(base).invert().multiply(up); left[2].quaternion.copy(up).invert().multiply(fore); left[3].quaternion.copy(fore).invert().multiply(hand)
      wrist?.(left[3].quaternion, 1)
      q = fore.multiply(left[3].quaternion)
    }
    arms.forEach((b, j) => { if (j < 4) shown[j].copy(b.quaternion) })
    arms[0].updateWorldMatrix(false, true)
    close[0] = Math.min(tied < 1 ? 0.12 + 0.88 * tied * tied : 1, 0.35 + 0.65 * T.MathUtils.smoothstep(fetch.f, fetch.way[0] - 2.5, fetch.way[0] + 1.5)) // 手到柄就扣上，不等劍的交接走完
    return g
  }
  const GRIP_SPIN = (31 * Math.PI) / 180
  const recorded = arms.map(Q), goalArm = arms.map(Q)
  const GRIPL = V().set(0.046, 0.084, -0.017)
  let cup = 0, bound = 0, tale = ['', 0]
  // 收招抬過大腿：[開始, 到頂, 開始放, 放完（片段進度）, 抬多高（公尺）]。從命中那一刻才開始，命中格不動
  const CLEAR = { 'sling0>MH_A1': [0.08, 0.36, 0.11, 0], 'sling2>MH_A1': [0.12, 0.42, 0, 0.06] }; for (let i = 0; i < 4; i++) CLEAR['drag' + i + '>MH_A1'] = [0.12, 0.42, 0, 0.05]
  const OVER = { 'up:MH_A1': [0.376, 0.5, 0.66, 0.87, 0.072], 'up:MH_A3': [0.458, 0.56, 0.72, 0.885, 0.045] }
  // 敏捷高的人出招較快，單格上限要等比放寬，不然第一刀到了命中格劍還在後面追。0.8545＝攻速 1 時這段的播放速度
  let paceId = '', paceAt = 0, hurry = 1
  function quicken(id, time, dt) {
    if (id !== paceId) { hurry = 1; paceId = id }
    else if (id === 'up:MH_A1' && dt > 0 && time > paceAt) // 1.17 倍以內原上限追得上；更快時多給一點，補回換招第一格量不到的份
      hurry = 1 + 3 * T.MathUtils.clamp((time - paceAt) / dt / 0.8545 - 1.17, 0, 0.13)
    paceAt = time
    return hurry
  }
  const settled = () => (skilled < 0.3 ? clip.settle?.['skill>' + told] : 0) || clip.settle?.[entry] || clip.settle?.['*>' + told] // 技能剛收完再出招，交接要短一點
  const out4 = [Q(), Q(), Q(), Q()] // 左臂上一格的樣子
  // 命中前後腰還在轉，頭卻留在原處，舉高的右上臂會插進臉頰：頸子抬起、往目標轉一點，手臂和劍都不動。[開始, 到位, 開始放, 放完（片段秒）, 抬幾度, 往左幾度]
  const NECK = { GS_LUNGE: [0.16, 0.3, 0.5, 0.64, 14, 12], GS_SKY: [0.18, 0.28, 0.68, 0.84, 9, -8] }, crane = [0, 0]
  function lookUp(n, time, dt, fresh) {
    const c = clip.sex === 'm' && bones.Neck && bones.Head ? NECK[n] : null, w = c ? T.MathUtils.smoothstep(time, c[0], c[1]) * (1 - T.MathUtils.smoothstep(time, c[2], c[3])) : 0
    for (let i = 0; i < 2; i++) { const e = (c ? c[4 + i] * w : 0) - crane[i], most = 140 * dt; crane[i] += fresh ? e : T.MathUtils.clamp(e, -most, most) } // 中途換招也不會一格彈回
    if (!crane[0] && !crane[1]) return
    bones.Neck.updateWorldMatrix(true, true)
    const ahead = V().set(0, 0, 1).transformDirection(bones.Head.matrixWorld).setY(0).normalize(), up = V().set(0, 1, 0), base = bones.Neck.parent.getWorldQuaternion(Q())
    const turn = Q().setFromAxisAngle(up, (crane[1] * Math.PI) / 180).multiply(Q().setFromAxisAngle(V().crossVectors(up, ahead), (-crane[0] * Math.PI) / 180))
    bones.Neck.quaternion.premultiply(base.clone().invert().multiply(turn).multiply(base))
    bones.Neck.updateWorldMatrix(false, true)
  }
  let was = 1 / 60, way = null, chase = false, done = 0, soft = false
  const play = (p, n, action, dt) => {
    if (!ready) turn(p, n, action, dt)
    ready = false
    const span = action?.getClip().duration || 1
    let [key, u, move] = now, id = key || (p ? 'up' : 'dn') + n
    if (heave && key === 'up:MH_HV') u = heave(u)
    tale = [p === 1 ? id : '', u]
    const vel = new T.Vector3()
    // 雙手劍、雙刀：出招時遊戲每格直接指定片段時間，timeScale 是 0；用切入那一格走了多少推回實際快慢，試走時才知道追上時目標在哪
    const pace = action?.timeScale === 0 && swing(id) && action.time < 0.06 ? T.MathUtils.clamp(action.time / Math.max(0.001, dt), 0.5, 2) : (action?.timeScale ?? 1)
    if (old !== id) {
      if (!first) {
        age = 0
        fade = calm(id) && calm(old) ? SETTLE : p === 1 && !swing(id) ? HEAVY : FADE
        if (key === 'draw') fade = FADE
        // 雙手劍的交接：從上一格實際的姿勢沿選好的路直接到起手，不會選到相反的轉向；刀刃接觸前追完。左手原本沒握著（扛在肩上）時，沿路伸過去再扣上
        chase = !(id === 'up:MH_RUN' && /^(sling|pivot)$/.test(old)) && !under && !!key && key !== 'draw' && old !== 'draw' && !/^(alt|lift|sling)/.test(key) && (!roam || (!/^(alt|lift)/.test(old) && (spot.edge === 'pivot' || old === 'sling' || close.every((v) => v > 0.99))))
        rush = chase && id === 'up:MH_A1' && /^(up:MH_RUN|pivot|sling)$/.test(old) && before >= 0.75 ? before : 0
        soft = chase && old === 'up:Sword_Idle' && id === 'pivot'
        lone = chase && join < 0.5 && astray() > 0.09 // 剛鬆手、還在柄旁邊的，直接握回去
        snug = chase && join < 0.5 && !lone && !/MH_A1|Slice/.test(id) // 剛鬆開、手還在柄邊：馬上扣回去，前臂才不會掃過柄尾
        fetch = clip.sex === 'm' && chase && join < 0.5 && !snug && swing(id) && id !== 'up:GS_GUARD' && !/MH_A[23]/.test(id) && !(/^alt/.test(old) && id === 'up:MH_A1') ? fetchStart() : null
        way = null
        if (chase) {
          fade = rush ? DASH : /^up:(Sword_Block|Hit)/.test(id) && /^(up:MH_RUN|pivot|sling)$/.test(old) ? 0.22 : settled() ? settled() : clip.settle?.[id] && /^alt/.test(old) ? clip.settle[id] : swing(id) && /^(up:MH_RUN|pivot|sling|lift|alt)/.test(old) ? budget(id) : catchUp(old, id) // 從肩上、右後出招要轉得多，把命中前的時間用滿
          if (clip.sex === 'm' && id === 'up:MH_A1' && !rush) fade /= T.MathUtils.clamp(pace / 0.8545, 1, 1.22) // 攻速快時交接跟著縮短，命中前要追完
          done = 0
          if (id === 'pivot' && !soft && calm(old)) fade = 0.16
          if (rush) { chase = false; key = 'dash'; u = Math.min(1, (u * span) / DASH) } // 切入那一格就要走，停一格的話下一格會一次走兩步
          else way = survey(key, u + (id === 'pivot' ? (soft ? 0.4 : 0.1) : calm(id) ? 0 : ((pace * fade) / span)), fade)
        }
        else if (/Block$/.test(old) && calm(id)) fade = 0.26      // 放下格擋是收勢，不急
        if (waveRoll) fade = .19
        const du = move ?? (id === 'draw' ? 0 : (pace * dt) / (key === 'dash' ? DASH : span))
        arms.forEach((bone, j) => {
          // 跑攻從段首切入，段首之前沒有資料：照頭一格的走法往回推，不然會以為目標是靜止的，下一格就一次跳兩步
          const past = (x) => { const e = aim(key, Math.max(0, x), j, Q()); if (key !== 'dash' || x >= 0) return e; return e.slerp(aim(key, 0, j, Q()).multiply(aim(key, -x, j, Q()).invert()).multiply(e), BACK) }
          vec(q1.copy(shown[j]).multiply(past(u - du).invert()), gap[j])
          vec(q1.copy(last[j]).multiply(past(u - 2 * du).invert()), vel)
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
    // 要轉得多就用接近等速的走法（起步快一點），每格才不會超過三十幾度；轉得少就柔柔地起步
    const lead = soft ? 0.55 : way?.total ? T.MathUtils.clamp((way.total / (fade * 60) - 0.12) / 0.2, key === 'pivot' || key === 'up:MH_A1' ? 0.48 : /SPIN/.test(key) ? LEAD_SPIN : 0, 0.85) : 0, reach = chase ? lead * t + (1 - lead) * k : way ? k : 1, still = age < fade
    let part = chase && t < 1 ? (reach - done) / (1 - done) : 1
    done = reach
    // 全速跑出第一刀：走專門擺的一段（gs_dash.py），從持劍側掃到身前，剛好接上命中那一格；其餘照 survey 選的路走
    if (rush && key !== 'dash' && id === 'up:MH_A1' && u * span < DASH) { key = 'dash'; u = (u * span) / DASH } // 依片段時間走，接回第一刀那一格完全相同
    const keep = first ? 0 : 1 - 3 * t * t + 2 * t * t * t, run = first ? 0 : fade * t * (1 - t) * (1 - t)
    const fresh = first
    first = false
    let a = -1, b = -1, f = 0, row = 0
    if (key) {
      const [s, c] = ranges[key], x = c * u
      row = Math.min(c - 1, Math.floor(x)); f = x - row; a = (s + row) * width; b = a + width
    }
    const quat = (o, q) => q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
    swell = 0
    arms.forEach((bone, j) => {
      last[j].copy(shown[j])
      aim(key, u, j, shown[j])
      const q = shown[j]
      if (way) {
        // 嚴格沿著選好的路走（終點是交接結束那一刻的姿勢），最後才對齊目標當下的位置。每格重新找最短弧，手臂差近半圈時會中途翻向
        if (t < 1) {
          q1.copy(way.to[j]).invert().multiply(q)
          if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w)
          q2.identity().slerp(q1, T.MathUtils.smoothstep(reach, 0.75, 1))
          const f = along(way.tick, reach)
          if (way.swell && !j) swell = look(way.swell, f)
          if (way.mid && !(lone && j < 4)) {
            curve(way.from[j], way.mid[j], way.to[j], f, q)
          } else if (f < way.at) q.slerpQuaternions(way.from[j], r.copy(way.mid[j]), f / way.at)
          else q.slerpQuaternions(way.mid && way.at ? way.mid[j] : way.from[j], r.copy(way.to[j]), (f - way.at) / (1 - way.at))
          q.multiply(q2)
        }
      } else if (chase) { if (t < 1) q.slerpQuaternions(last[j], r.copy(q), part) }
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
      // 左手從放開到握住：先沿路伸過去，到了才扣上，不會瞬間貼到柄尾。從肩上直接收劍時左手沒有握劍，全程不扣
      // 破空巨刃、突進斬的手臂由身體片段帶，兩手全程在柄上；接招混合途中左掌會漂開，照樣扣著
      const both = !key && p === 1 && /^GS_(WAVE|LUNGE)$/.test(n)
      const away = /^(alt|lift|sling)/.test(key) || (!key && !both) || (key === 'draw' && !!under) || close[1] < 0.99 || (close[0] < 0.99 && !under && !rush && !lone && !snug && !((chase || both) && join > 0)), open = under ? 1 - T.MathUtils.smoothstep(underU, 0.05, 0.85) : lone ? T.MathUtils.smoothstep(t, 0.35, 1) : 1
      join = fresh ? +!away : away ? 0 : lone ? open : Math.min(open, join + dt / (snug && !under ? 0.05 : swing(id) ? 0.1 : 0.17))
      if (lone && t >= 1) lone = false
      if (fetch) { if (t >= 1 && fetch.f >= fetch.way[0]) { fetch = null; join = 1 } else join = 0 }
      if (under || join < 1) close[0] = Math.min(close[0], 0.35 + 0.6 * join * join)
      if (clip.sex === 'm' && snug && join === 1 && key && age < fade) close[0] = Math.max(close[0], T.MathUtils.smoothstep(age, 0.05, 0.14)) // 手一直在柄上，手指馬上扣回去
      tied = key ? holds(key, u) : 1
      if (tied < 1) close[0] = Math.min(close[0], 0.12 + 0.88 * tied * tied)      // 手指張開，掌心貼著劍身
      if (join > 0 && tied > 0) {
        const loose = join < 1 || tied < 1
        if (loose) arms.forEach((bone, j) => last[j].copy(bone.quaternion))
        closeGrip()
        const w = join * join * (3 - 2 * join) * tied
        if (loose) { arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(last[j], q1.copy(bone.quaternion), w)); wrist(arms[3].quaternion, 1); wrist(arms[7].quaternion, -1) }
        arms.forEach((bone, j) => shown[j].copy(bone.quaternion))
      }
    }
    spare(dt, fresh)
    if (fetch) fetchStep(dt, key, u)
    if(n==='GS_SKY'||n==='GS_SEVER'||n==='GS_CLEAVE'){
      if(age<.24){
        const w=Math.sin(Math.PI*Math.min(1,age/.24))**.65
        const free=1-T.MathUtils.smoothstep(join,.18,.94)
        if(free&&!fetch){
          // 扛肩時副手在大腿旁，先往身前外側提，才回握劍柄。
          const a=arms[1]
          a.parent.updateWorldMatrix(true,false)
          const q=a.parent.getWorldQuaternion(Q()).invert().multiply(chest.getWorldQuaternion(Q()))
          const adj=Q().setFromEuler(new T.Euler(-.95*w*free,0,.52*w*free))
          a.quaternion.premultiply(q.clone().multiply(adj).multiply(q.invert()))
        }
        bones.Neck.rotateX(-.36*w)
      }
      limitSky(arms[3].quaternion,1);limitSky(arms[7].quaternion,-1)
    }
    { // 左手還在伸向劍柄、還沒扣上時，一格不能甩過太多；扣上以後一定跟著柄走，不限
      const whole = (list) => { const q = Q(); for (let i = 0; i < 4; i++) q.multiply(list[i]); return q }, now4 = arms.slice(0, 4).map((b) => b.quaternion), spin = whole(out4).angleTo(whole(now4)), most = GRIP_SPIN * 1.08 * dt * 60
      if (!fresh && join < 1 && (swing(id) || /Dodge/.test(id)) && spin > most) for (let i = 0; i < 4; i++) { now4[i].slerpQuaternions(out4[i], r.copy(now4[i]), most / spin); shown[i].copy(now4[i]) }
      for (let i = 0; i < 4; i++) out4[i].copy(now4[i])
    }
    // 換片段時肘部偶爾換解，一格轉過四十度以上。沿上格到本格的雙臂姿勢做二分，掌距校正後再檢查角速度。
    // 女角只管破空巨刃、突進斬前後：扣住柄之後同一個問題會出現；揮砍本身就快，過了交接逐步放開，劍才不會在命中時落後
    bound = p === 1 && /^GS_(WAVE|LUNGE)$/.test(n) ? .4 : Math.max(0, bound - dt)
    if (clip.sex === 'm' || clip.sex === 'f' && bound) {
      const ease = clip.sex === 'f' && swing(id) ? 1 + 40 * Math.max(0, age - fade) : 1
      if (join < 1) wrist(arms[3].quaternion, 1) // 左手伸向劍柄途中，上面限速內插出來的手腕可能折過頭
      const fast = quicken(id, action?.time || 0, dt), brisk = told === 'MH_A1' ? 1 : fast
      if (!fresh && p === 1) {
        const limit = dt * 60 * .603 * brisk * ease
        const fits = () => arms.every((arm,j) => arm.quaternion.angleTo(recorded[j]) <= limit)
        if (!fits()) {
          let lo=0, hi=1
          for (let j=0; j<8; j++) goalArm[j].copy(arms[j].quaternion)
          const sample = fraction => {
            for (let j=0; j<8; j++) arms[j].quaternion.slerpQuaternions(recorded[j],goalArm[j],fraction)
            // 兩個合法腕角中間仍可能越界，內插後照原上限再收一次。
            const cap = /^GS_/.test(told) ? limitSky : wrist
            cap(arms[3].quaternion,1); cap(arms[7].quaternion,-1)
            if (join === 1 && tied === 1) closeGrip(false) // 左手離柄時不拿握柄當條件
          }
          for (let i=0; i<6; i++) {
            const mid = (lo+hi)/2
            sample(mid)
            if (fits()) lo=mid
            else hi=mid
          }
          if (lo) sample(lo)
          else { // 上一格的左手還沒貼回柄，貼柄就一定超速，二分沒有解。不等它：照上限往目標走，下一格再貼
            const worst = Math.max(...goalArm.map((q, j) => q.angleTo(recorded[j])))
            for (let j=0; j<8; j++) arms[j].quaternion.slerpQuaternions(recorded[j],goalArm[j],limit/worst)
          }
        }
      }
    }
    lookUp(p === 1 ? n : '', action?.time || 0, dt, fresh)
    for (let j=0; j<8; j++) recorded[j].copy(arms[j].quaternion)
    chest.updateWorldMatrix(true, true)
    gear.forEach((g, i) => {
      const h = key ? hold[key][i] : p && g.side ? [0, g.side] : null
      const on = h && row >= h[0] ? h[1] : ''
      if (a < 0) { const s = on ? g.grip : g.stow; g.p.fromArray(s); g.q.fromArray(s, 3) }
      else {
        // 拔收時握住的那一格前後座標不同，不能跨過去內插
        const o = 34 + 7 * i, step = (h && !on && row + 1 >= h[0]) ? 0 : f, keep = f
        f = step
        g.p.set(data[a + o] + (data[b + o] - data[a + o]) * f, data[a + o + 1] + (data[b + o + 1] - data[a + o + 1]) * f, data[a + o + 2] + (data[b + o + 2] - data[a + o + 2]) * f)
        quat(o + 3, g.q)
        f = keep
      }
      g.on = on
      if (k < 1) { rebase(g, on); g.p.lerpVectors(g.fromP, g.p.clone(), k); g.q.slerpQuaternions(g.fromQ, g.q.clone(), k) }
      mat.compose(g.p, clip.edge ? on ? edgeTurn(action?.time || 0, dt, fresh, g.q, holder(on)) : g.q : g.q, one)
      if (on) mat.premultiply(holder(on).matrixWorld).premultiply(inv.copy(chest.matrixWorld).invert())
      else if (hung) hang(mat, full(n), p, dt, fresh)
      mat.decompose(g.o.position, g.o.quaternion, V())
      g.o.updateMatrixWorld(true)
    })
    // 片段自帶手臂的招式（男角破空巨刃）：左掌已經在柄上時手指要扣緊，不要搭著
    if (!key && p === 1 && gear[0].on === 'R') {
      const o = gear[0].o, size = arms[3].matrixWorld.getMaxScaleOnAxis(), at = V().copy(GRIPL).applyMatrix4(arms[3].matrixWorld).applyMatrix4(M().copy(o.matrixWorld).invert())
      cup = T.MathUtils.clamp(cup + (Math.hypot(at.x, at.y) * o.matrixWorld.getMaxScaleOnAxis() < 0.03 * size ? dt / 0.07 : -dt / 0.05), 0, 1)
      close[0] = Math.max(close[0], cup * cup * (3 - 2 * cup))
    } else cup = close[0]
    for (let j = 0; j < 2; j++) palms[j](close[j], lean('LR'[j]))      // 手指照握柄的斜度握緊
    return key
  }
  play.busy = () => age < fade || !!spot.edge
  // 劍刃朝前：揮的時候劍在手裡繞自己的長軸轉，讓刃口對著劍走的方向。握柄是圓的，手、手腕、握點、劍尖都不動。
  // clip.edge：動作（或 從>到，可再加 @攻速）→ [片段秒, 度, …]；沒寫的是 0。劍兩刃一樣，換動作時差 180 度的倍數不必轉回來
  const edge = { deg: 0, half: 0, told: '', time: 0, list: null, last: Q() }, spun = Q(), turned = Q(), palm = Q(), facing = Q(), PACES = [0.85, 1, 1.15, 1.3, 1.5]
  const early = MODE === '乙' && clip.edgeB || {} // 乙案：舉劍時就轉到「掃」的方向，之後幾乎不轉
  function edgeList(rate) { // 起手被手臂限速追著走，攻速不同劍的路線也不同：挑最接近的那張
    if (early[told]) return early[told]
    const h = PACES.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a)), E = clip.edge
    for (const k of [recent, entry]) if (k) { const l = E[k + '@' + h] ?? (h > 1.2 ? E[k + '@1.3'] : null) ?? E[k]; if (l) return l }
    return (h > 1.2 ? E[told + '@1.3'] : null) ?? E[told] ?? null
  }
  function edgeTurn(time, dt, fresh, base, hand) {
    const key = recent + entry + told, change = fresh || edge.told !== key, was = change ? 0 : edge.time
    const heavy = told === 'MH_HV', begun = heavy ? 0.1 : 0.03, soon = heavy ? 0.18 : 0.06 // 重斬從 0.089 秒開始播，每秒走 2.36
    if (change || (was < begun && time > was && time < soon && dt > 0)) { const old = edge.list; edge.list = edgeList(was && time > was && dt > 0 && time < soon ? (time - was) / dt / (heavy ? 2.36 : 0.8545) : heavy ? 1 : time > was && dt > 0 && time < soon ? (time - was) / dt / 0.8545 : 1); if (old !== edge.list) edge.told = '' }
    edge.time = time
    const list = edge.list; let want = 0
    if (list) { let i = 0; while (i < list.length - 2 && list[i + 2] <= time) i += 2; const j = Math.min(i + 2, list.length - 2), w = j > i ? T.MathUtils.clamp((time - list[i]) / (list[j] - list[i]), 0, 1) : 0; want = list[i + 1] + (list[j + 1] - list[i + 1]) * w }
    if (change || edge.told !== key) { edge.half = Math.round((edge.deg - want) / 180) * 180; edge.told = key }
    want += edge.half
    // 一格自轉最多 20 度，第一刀起手擠，放寬到 33 度；連同揮劍本身的轉動，劍在身前一格不超過 30.5 度（60 格；其他刀 34.5），超過就先少轉
    palm.setFromRotationMatrix(mat.extractRotation(hand.matrixWorld)).premultiply(owner ? owner.getWorldQuaternion(facing).invert() : facing.identity()).multiply(base)
    const held = edge.deg, most = (early[told] ? 700 : told === 'MH_A1' ? 2000 : 1200) * dt, step = fresh ? want - held : T.MathUtils.clamp(want - held, -most, most), cap = Math.max((told === 'MH_A1' ? 0.532 : 0.602) * 60 * dt, /^GS_|HV$/.test(told) ? turned.copy(palm).multiply(spun.setFromAxisAngle(axis.set(0, 0, 1), (held * Math.PI) / 180)).angleTo(edge.last) + 0.175 : 0) // 技能有幾格揮動本身就超過，那時最多再加 10 度
    const set = (k) => { edge.deg = held + step * k; return turned.copy(palm).multiply(spun.setFromAxisAngle(axis.set(0, 0, 1), (edge.deg * Math.PI) / 180)).angleTo(edge.last) }
    if (set(1) > cap && !fresh) { let best = 1, least = Infinity; for (let k = 1; k >= 0; k -= 0.125) { const a = set(k); if (a < least - 1e-6) { least = a; best = k } if (a <= cap) break } set(best) }
    edge.last.copy(turned)
    if (Math.abs(edge.deg) >= 360) { const full = Math.trunc(edge.deg / 360) * 360; edge.deg -= full; edge.half -= full }
    return q1.copy(base).multiply(spun)
  }
  play.reset = () => { waveRoll = false; waveTail = 0; first = true; old = null; ready = false; age = fade = FADE; told = entry = recent = ''; way = null; for (const g of gear) g.on = '' }
  play.body = body
  play.entry = () => entry // 給離線工具對照用
  return play
}
// 在兩個握好的關鍵格之間，各關節分開球面插值，掌心不會沿同一路徑。
// 以兩個鎖骨、兩個上臂的小轉角消掉掌距殘差。不平移骨頭，不再彎手腕。
export function gripClosure(T, arms) {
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
  // 左掌的方向：兩臂各關節各走最短弧時，左前臂的自轉可能繞錯邊，手腕還貼著柄、掌心卻橫過來。
  // 掌軸離劍柄超過 35 度的部分用前臂自轉（旋前旋後）帶回來，手腕只補它範圍內的
  const [collar, upper, fore, hand] = arms, lead = arms.slice(4), limb = quat(), world = quat(), grasp = quat(), blade = vec(), palm = vec(), bone = vec(), limit = wristLimit(T, 19.4), SLIP = (35 * Math.PI) / 180
  function straighten() {
    grasp.identity(); for (const b of lead) grasp.multiply(b.quaternion)
    blade.set(0,0,1).applyQuaternion(grasp)
    limb.copy(collar.quaternion).multiply(upper.quaternion).multiply(fore.quaternion)
    world.copy(limb).multiply(hand.quaternion)
    palm.set(0,0,1).applyQuaternion(world)
    const off = palm.angleTo(blade) - SLIP
    if (off <= 0) return false
    axis.crossVectors(palm, blade)
    if (axis.lengthSq() < 1e-8) return false
    turn.setFromAxisAngle(axis.normalize(), off)
    world.premultiply(turn)
    bone.set(0,1,0).applyQuaternion(limb)
    const spin = 2 * Math.atan2(turn.x*bone.x + turn.y*bone.y + turn.z*bone.z, turn.w)
    fore.quaternion.multiply(turn.setFromAxisAngle(axis.set(0,1,0), spin))
    limb.multiply(turn)
    hand.quaternion.copy(limb.invert().multiply(world))
    limit(hand.quaternion, 1)
    return true
  }
  const shut = () => {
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
  return (align = true) => {
    shut()
    if (!align) return
    for (let k = 0; k < 3 && straighten(); k++) shut()
  }
}

// 前臂局部座標，沿用 arm.py 的尺偏和掌屈定義。
// 兩個合法四元數間的球面插值仍可能越界，特別是換邊時。
export function wristLimit(T, most = 20) {
  const V = () => new T.Vector3()
  const axis = V().set(0, 1, 0), thumb = V(), y = V(), t = V(), neutral = V(), palm = V(), x = V()
  const basis = new T.Matrix4(), limit = (most * Math.PI) / 180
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
    const hand = [a, b].map((_, k) => { const q = new T.Quaternion(), c = new T.Quaternion(); for (let j = 4; j < 8; j++) q.multiply(c.fromArray(data, (start + i + k) * width + 4 * j).normalize()); return q })
    turn = Math.max(.055, turn * .5, hand[0].angleTo(hand[1]) * .7, Math.acos(Math.min(1, new T.Vector3(0, 0, 1).applyQuaternion(hand[0]).dot(new T.Vector3(0, 0, 1).applyQuaternion(hand[1])))))      // 劍實際轉過的角度也要平均，不在中途突然甩快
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

// 男角重擊原本前半段幾乎不動，最後四格一次甩過一百八十多度。同一條軌跡改成早點起動、逐步加速，命中那格的姿勢不變。
const HEAVE = [.2, .58] // 片段比例：開始下揮～刀刃接觸
function evenHeave(T, at) {
  const [from, to] = HEAVE, N = 76, sum = [0], a = new T.Quaternion(), b = new T.Quaternion()
  for (let i = 1; i <= N; i++) {
    let turn = 1e-4
    for (let j = 0; j < 8; j++) turn = Math.max(turn, at('up:MH_HV', from + (to - from) * (i - 1) / N, 4 * j, a).angleTo(at('up:MH_HV', from + (to - from) * i / N, 4 * j, b)))
    sum.push(sum[i - 1] + turn)
  }
  // 速度在前四成五由四成升到滿速，之後等速到接觸
  const RISE = .45, SLOW = .4, full = 1 / (1 - RISE * (1 - SLOW) / 2)
  const share = (x) => full * (x < RISE ? SLOW * x + (1 - SLOW) * x * x / (2 * RISE) : x - RISE * (1 - SLOW) / 2)
  return (u) => {
    if (u <= from || u >= to) return u
    const goal = sum[N] * share((u - from) / (to - from))
    let i = 1
    while (i < N && sum[i] < goal) i++
    return from + (to - from) * (i - 1 + (goal - sum[i - 1]) / (sum[i] - sum[i - 1])) / N
  }
}

// 出招後最晚幾秒要追上動作：不超過刀刃接觸的時刻（直劈、刺擊多給 0.02 秒，那時劍還在往前送）
function budget(id) {
  const [, s] = [[/1H_/, 0.235], [/GS_/, 0.32], [/JUMP/, 0.32], [/JUDGE/, 0.27], [/SPIN|REAP/, 0.32], [/THRUST/, 0.26], [/HV/, 0.3], [/TURN/, 0.21]].find(([k]) => k.test(id)) || [0, 0.18]
  return s
}

// 雙手劍各種交接的長度。從戰鬥架勢收劍起跑要久一點；接第一刀必須在刀刃接觸前追完。
function catchUp(from, to) {
  if (to === 'pivot') return from === 'up:Sword_Idle' ? 0.24 : from === 'up:MH_RUN' ? 0.09 : calm(from) ? 0.115 : 0.17
  if (to === 'up:MH_A1') return 0.168
  if (/Block$/.test(from) && calm(to)) return 0.28
  if (swing(from) && calm(to)) return 0.24 // 收招不急
  if (/GS_/.test(to)) return 0.22 // 技能的起手長，不必趕
  if (/Slice/.test(to)) return 0.18
  if (/^up:(1H_|MH_(JUDGE|REAP|SPIN|THRUST|JUMP))/.test(to)) return 0.165      // 這幾招命中在 0.2 秒以後，不必趕
  return /^up:(MH_|1H_)/.test(to) && swing(to) ? 0.115 : 0.17
}
