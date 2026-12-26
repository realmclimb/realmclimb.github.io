import { TWIN } from './weapon_dimensions.mjs'
// 手與武器的接觸（劍盾、弓、法杖）。播放器混合完兩臂、擺好武器之後才呼叫，所以換動作的途中手也真的在武器上。
// 法杖 both＝雙手握的格數：左手沿杖身滑到搆得到的位置，到了才握緊。
// 手上的武器碰到腿時，整條手臂連武器往外轉開；換動作的混合途中也適用。
// 弓 nock＝箭在弦上的格數：右手先到弦的原位勾住，再一起往後拉；弦的中點、箭尾、指腹永遠是同一點。
import { FOLD } from './weapon_strap.mjs'
import { armEase } from './arm_ease.mjs'
import { HOOK, STRING, stringer } from './weapon_bow.mjs'
const REACH = 8, SLIP = 2.5, SWING = 14, JOIN = 0.14, DRAG = 0.18, MEET = 0.7 // 左手握上杖、右手從伸手到拉定的秒數；MEET＝第幾成碰到弦；SWING＝搭箭時箭身每秒最多轉幾弧度
// 武器的取樣點（武器座標，公尺）：量它離大腿、小腿多遠用
const span = (a, b, n, f) => Array.from({ length: n + 1 }, (_, i) => f(a + ((b - a) * i) / n))
const LIMB = [[0, 0, 0.022], [0.05, 0, 0.026], [0.1, 0, 0.026], [0.15, -0.001, 0.026], [0.2, -0.008, 0.028], [0.25, -0.022, 0.03], [0.29, -0.035, 0.032], [0.33, -0.056, 0.035], [0.363, -0.076, 0.037], [0.4, -0.106, 0.038], [0.435, -0.135, 0.038], [0.47, -0.163, 0.032], [0.508, -0.187, 0.026], [0.545, -0.194, 0.02], [0.576, -0.196, 0.018]] // 弓臂的真實彎度：高度、前後、半徑
export const SHAPE = {
  right: span(-0.07, TWIN.tip, 11, (z) => [0, 0, z, TWIN.half]),
  left: span(-0.07, TWIN.tip, 11, (z) => [0, 0, z, TWIN.half]), // 雙刀，選路線用（見 weapon_play.mjs 的 survey）
  sword: [...span(0.12, 0.7, 10, (z) => [0.022, 0, z, 0.016]), ...span(0.12, 0.7, 10, (z) => [-0.022, 0, z, 0.016]), [0, 0, 0.76, 0.012], [0.1, 0, 0.1, 0.03], [-0.1, 0, 0.1, 0.03], [0, 0, -0.165, 0.045]], // 劍身兩刃、劍尖、護手、柄頭
  shield: [...[-0.1, 0.08].flatMap((x) => [-0.1, 0, 0.1].map((y) => [x, y, -0.105, 0.022])), ...span(0, 337.5, 15, (d) => [0.285 * Math.cos((d * Math.PI) / 180), 0.285 * Math.sin((d * Math.PI) / 180), 0.02, 0.02, 1]), ...span(0, 315, 7, (d) => [0.15 * Math.cos((d * Math.PI) / 180), 0.15 * Math.sin((d * Math.PI) / 180), 0.03, 0.03, 1])], // 盾背皮件；盾板另外算（見 plate）
  staff: [...span(-0.55, 0.5, 21, (z) => [0, 0, z, 0.024]), [0, 0, 0.6, 0.06], [0, 0, 0.7, 0.06], [0, 0, 0.56, 0.095, 2], [0, 0, 0.64, 0.115, 2], [0, 0, 0.72, 0.115, 2], [0, 0, 0.78, 0.085, 2], ...[-0.11, 0.11].flatMap((x) => [0.58, 0.72].map((z) => [x, 0, z, 0.05, 2])), [0.05, -0.036, 0.29, 0.045, 2], [-0.045, -0.036, 0.27, 0.035, 2]], // 杖頭取三款裡最寬的：漂流木的彎鉤左右各 16 公分，高階那款的布條與羽毛
  arrow: span(0, 0.56, 10, (z) => [0, 0, z, 0.01]),
  bow: [...LIMB.flatMap(([y, z, r]) => [[0, y, z, r], [0, -y, z, r], [0, y, z, r + 0.03, 2], [0, -y, z, r + 0.03, 2]]), ...span(0, 0.38, 6, (z) => [0.038 + 0.1 * z, 0.076 + 0.05 * z, z, 0.02])], // 弓臂、搭在弦上的箭
}
const THIGH = 0.098, CALF = 0.09, WAIST = 0.125, SKULL = 0.23, SLEEVE = 0.055, BOOT = 0.112, BAG = 0.068, EDGE = 0.035, PELVIS = 0.115, CHEST = 0.135, PALM = 0.08, FIST = 0.072, SOFT = 0.03, NAPE = 0.235, CROWN = 0.29, ASIDE = 0.8, HASTE = 12, RELAX = 3, PUSH = 260, GAIN = 24, AHEAD = 0.05, NUDGE = 4 // 大腿、小腿、腰、頭、左前臂、靴、骨盆、胸的半徑（公尺）、最多轉開幾弧度、讓開與收回每秒最多幾弧度、加速度、追趕快慢
const TAIL = -0.566, GRASP = 0.23, PLANT = [0.25, 0.58] // 杖尾、拄杖時掌心在杖上的位置；走路時杖尾著地的時段（plan_st.py 的 planted）
// 哪些東西要讓開哪個部位（用半徑認部位）
const touches = (r, name) => (r === WAIST ? /arrow|staff|sword|shield/ : r === FIST ? /shield|bow/ : r === PELVIS ? /sword|bow|staff|arrow/ : r === CHEST ? /staff|sword|arrow|shield/ : r === SKULL ? /staff|sword|bow|shield/ : r === SLEEVE ? /arrow|sword/ : r === BOOT ? /sword|bow|staff/ : /./).test(name)
const soft = (x, m) => (x >= m ? x : x <= -m ? 0 : ((x + m) * (x + m)) / (4 * m)) // 還沒碰到就先慢慢讓，不會到了才突然彈開
const within = (list, key, row) => (list?.[key] || []).some(([a, b]) => row >= a && row <= b)
export function holding(T, clip, arms, chest, gear, bones = {}) {
  const strap = gear.map((g) => g.o.getObjectByName('shieldStrap'))
  if (!clip.both && !clip.show && !strap.some(Boolean)) return null
  const V = () => new T.Vector3(), Q = () => new T.Quaternion(), M = () => new T.Matrix4()
  const shaft = clip.show && gear[clip.gear.indexOf('arrow')], bow = shaft && gear[0], cord = bow?.o.getObjectByName('bowString'), pull = cord ? stringer(T, cord) : () => {}
  const S = V(), E = V(), H = V(), P = V(), n = V(), e = V(), A = V(), B = V(), W = V(), hit = V(), aim = V(), rod = V(), q = Q(), qh = Q(), turn = Q(), par = Q(), inv = M(), mat = M()
  const fold = gear.map(() => 0), palmL = V().set(0.046, 0.084, -0.017), hook = V().fromArray(HOOK.hand), thumb = V().set(0, 0, 1), ahead = V().set(0, 0, 1)
  const point = V(), near = V(), raw = arms.map(Q), ease = shaft ? armEase(T, arms.slice(5), true) : clip.both ? armEase(T, arms.slice(1, 4), false, 36, 106) : null // 弓的右手、法杖的左手
  let nocking = false, strung = false
  let clipId = '', leap = true, fetch = false, was = false, drawn = false, pinch = 0, tug = 0, seen = false, fresh = true
  const vec = (q, v) => { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const l = Math.hypot(q.x, q.y, q.z); return v.set(q.x, q.y, q.z).multiplyScalar(l < 1e-7 ? 2 : (2 * Math.atan2(l, q.w)) / l) } // 四元數 → 轉軸×角度
  // 一條手臂：手上的 grip 點移到 to，手肘留在原本那一側。dir＝順便把拇指方向轉到世界方向
  function reach(i, grip, to, w, dir) {
    const [, arm, fore, hand] = arms.slice(i, i + 4)
    S.setFromMatrixPosition(arm.matrixWorld); E.setFromMatrixPosition(fore.matrixWorld); H.setFromMatrixPosition(hand.matrixWorld)
    hand.getWorldQuaternion(qh)
    if (dir) { A.copy(thumb).applyQuaternion(qh); turn.setFromUnitVectors(A, dir); q.copy(turn).multiply(qh); qh.slerp(q, w) }
    const size = hand.matrixWorld.getMaxScaleOnAxis(), a = S.distanceTo(E), b = E.distanceTo(H)
    W.copy(grip).multiplyScalar(size).applyQuaternion(qh); P.copy(to).sub(W); W.lerpVectors(H, P, w)
    n.subVectors(W, S); const d = T.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.9995)
    n.normalize(); e.subVectors(E, S); e.addScaledVector(n, -e.dot(n))
    if (e.lengthSq() < 1e-10) return
    e.normalize()
    const c = T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)
    P.copy(S).addScaledVector(n, a * c).addScaledVector(e, a * Math.sqrt(1 - c * c)) // 新的手肘
    A.subVectors(E, S).normalize(); B.subVectors(P, S).normalize(); turn.setFromUnitVectors(A, B)
    arm.getWorldQuaternion(q).premultiply(turn); arm.quaternion.copy(arm.parent.getWorldQuaternion(par).invert().multiply(q)); arm.updateWorldMatrix(false, true)
    E.setFromMatrixPosition(fore.matrixWorld); H.setFromMatrixPosition(hand.matrixWorld)
    A.subVectors(H, E).normalize(); B.copy(S).addScaledVector(n, d).sub(E).normalize(); turn.setFromUnitVectors(A, B)
    fore.getWorldQuaternion(q).premultiply(turn); fore.quaternion.copy(fore.parent.getWorldQuaternion(par).invert().multiply(q)); fore.updateWorldMatrix(false, true)
    hand.quaternion.copy(fore.getWorldQuaternion(par).invert().multiply(qh)); hand.updateWorldMatrix(false, true)
  }
  // 手上的武器讓開兩腿：整條手臂連武器一起繞肩膀轉開一點，手肘、手腕、握法都不變
  const cq = Q(), last = [], hurry = [], look = (n) => ({ fa: V(), fd: V(), oa: Array.from({ length: n + 1 }, V), ob: Array.from({ length: n + 1 }, V) }) // f＝往前看的位置，o＝上一格（胸口座標）
  const legs = ['Left', 'Right'].flatMap((s) => [[bones[s + 'UpLeg'], bones[s + 'Leg'], THIGH], [bones[s + 'Leg'], bones[s + 'Foot'], CALF], [bones[s + 'Foot'], bones[s + 'ToeBase'], BOOT]]).concat([[bones.Hips, bones.Spine1, WAIST], [bones.Head, bones.Head, SKULL], [bones.LeftArm, bones.LeftForeArm, SLEEVE], [bones.LeftForeArm, bones.LeftHand, SLEEVE], [bones.RightForeArm, bones.RightHandMiddle1 || bones.RightHand, FIST], [bones.LeftUpLeg, bones.RightUpLeg, PELVIS], [bones.Spine1, bones.Neck, CHEST]]).filter((l) => l[0] && l[1]).map(([a, b, r]) => ({ a, b, r, leg: r === THIGH || r === CALF || r === BOOT, A: V(), D: V(), dd: 1, ...look(gear.length) }))
  const solid = gear.map((g, i) => (SHAPE[clip.gear[i]] || []).map(([x, y, z, r, rim]) => ({ at: V().set(x, y, z), w: V(), f: V(), o: V(), r, rim }))), aside = gear.map(Q), pace = gear.map(V), want = Q(), step = V(), rel = gear.map(M), none = Q()
  const bag = gear[clip.gear.indexOf('bag')], elbow = bag && arms[6] && { on: '', o: arms[6] }, movers = elbow ? [...gear, elbow] : gear, kinds = [...clip.gear, 'elbow'] // elbow：換動作途中右前臂讓開箭袋
  if (elbow) { legs.push({ a: bag.o, b: bag.o, r: BAG, bag: true, A: V(), D: V(), dd: 1, ...look(gear.length) }); solid.push(span(0, 1, 6, (t) => ({ at: V().copy(arms[7].position).multiplyScalar(t), w: V(), f: V(), o: V(), r: 0.045 }))); aside.push(Q()); pace.push(V()) }
  if (clip.gear[1] === 'shield') legs.push({ a: gear[0].o, b: gear[0].o, r: EDGE, blade: true, A: V(), D: V(), dd: 1, ...look(gear.length) }) // 盾讓開自己手上的劍身
  // 粗略包圍：每件武器一顆球（武器座標的中心、半徑）。離得遠的部位整格不比
  const ball = solid.map((list) => { const c = V(); for (const p of list) c.addScaledVector(p.at, 1 / list.length); return { c, r: Math.max(0, ...list.map((p) => p.at.distanceTo(c) + p.r)), w: V() } }), close_ = [], quiet = movers.map(() => 0)
  const SPURT = 0.055, stride = [], start_ = Q(), used = movers.map(Q), before = movers.map(Q) // 這一格、上一格手臂實際讓開多少（胸口座標）
  legs.forEach((l) => { l.skip = kinds.map((n) => (l.blade ? n !== 'shield' : (n === 'elbow') !== !!l.bag || !(l.bag || touches(l.r, n)))) })
  let apart = false // 弓：右手沒有要碰弓的動作，右拳也要讓開
  function clear(dt, k, grab = -1, u = 1) {
    let moved = false, ready = false
    if (elbow) elbow.on = k < 1 ? 'R' : ''
    chest.getWorldQuaternion(cq)
    movers.forEach((g, i) => {
      before[i].copy(used[i]); used[i].identity()
      if (!solid[i].length) return
      if (api.instant) api.seed(g.on, want)
      else want.copy(aside[i]).slerp(none, g.on ? 0.5 : 1).premultiply(cq).multiply(par.copy(cq).invert()) // 從上一格讓開的那一側接著算，不會忽左忽右。讓開量記在胸口座標，轉身時跟著轉
      if (g.on) g.gone = g.on; else if (g.gone && aside[i].angleTo(none) < 1e-3) g.gone = '' // 剛放手：手臂讓開的量慢慢收回，不會彈一下
      const by = g.on || g.gone, hand = by === 'L' ? 0 : 4, arm = arms[hand + 1], wrist = arms[hand + 3], size = g.o.matrixWorld.getMaxScaleOnAxis()
      if (g.on) {
        if (!ready || clip.gear[i] === 'shield') for (const l of legs) { if (l.bag) { l.A.set(0, -0.28, 0).applyMatrix4(l.a.matrixWorld); l.D.set(0, 0.28, 0).applyMatrix4(l.a.matrixWorld).sub(l.A) } else if (l.blade) { l.A.set(0, 0, 0.1).applyMatrix4(l.a.matrixWorld); l.D.set(0, 0, 0.75).applyMatrix4(l.a.matrixWorld).sub(l.A) } else if (l.a === l.b) { l.A.set(0, 0.13, 0.02).applyMatrix4(l.a.matrixWorld); l.D.set(0, 0.26, 0).applyMatrix4(l.a.matrixWorld).sub(l.A) } else { l.A.setFromMatrixPosition(l.a.matrixWorld); l.D.setFromMatrixPosition(l.b.matrixWorld).sub(l.A) } l.dd = l.D.lengthSq(); ready = true }
        S.setFromMatrixPosition(arm.matrixWorld)
        for (const p of solid[i]) p.w.copy(p.at).applyMatrix4(g.o.matrixWorld).sub(S)
        // 往前看 0.05 秒：照現在的相對速度，腿和武器會到哪裡。讓開的速度有上限，要早幾格開始動
        const seen = !fresh && !api.instant && last[i] === g.on && dt > 0.004, look = seen ? AHEAD / dt : 0
        last[i] = g.on
        par.copy(cq).invert()
        let fast = 0
        const ahead = (w, o, out) => { A.copy(w).applyQuaternion(par); out.copy(A); if (seen) { B.subVectors(A, o); fast = Math.max(fast, B.length()); out.add(B.multiplyScalar(look).clampLength(0, 0.15 * size)) } o.copy(A); return out.applyQuaternion(cq) }
        for (const p of solid[i]) ahead(p.w, p.o, p.f)
        const swing = fast / dt / size // 武器自己揮得多快（公尺／秒）：揮得快時多讓一點也看不出跳
        hurry[i] = seen ? swing * 0.6 : 0
        const lean_ = want.angleTo(none)
        n.copy(ball[i].c).applyMatrix4(g.o.matrixWorld)
        close_.length = 0
        for (const l of legs) {
          ahead(W.subVectors(l.A, S), l.oa[i], l.fa); ahead(W.add(l.D), l.ob[i], l.fd).sub(l.fa); l.fa.add(S)
          if (l.skip[i]) continue
          B.subVectors(n, l.A); W.copy(l.A).addScaledVector(l.D, T.MathUtils.clamp(B.dot(l.D) / l.dd, 0, 1))
          if (W.distanceTo(n) < (ball[i].r + l.r + SOFT + 0.02) * size + lean_ * n.distanceTo(S) + (seen ? 0.3 * size : 0)) close_.push(l)
        }
        // 站著不動、上一格也不用再讓：沿用上一格的讓開量
        quiet[i] = seen && fast < 0.0006 * size ? quiet[i] + 1 : 0
        const rest = quiet[i] > 3 && (stride[i] || 0) < 1e-4
        if (rest) want.copy(aside[i]).premultiply(cq).multiply(par.copy(cq).invert())
        for (let k = rest || (!close_.length && clip.gear[i] !== 'shield') ? 32 : api.cheap ? 22 : 0; k < 32; k++) { // 每次把插得最深的一點推到腿外
          let deep = 0.001 * size
          for (let f = 0; f <= +seen; f++) for (const p of solid[i]) {
            P.copy(f ? p.f : p.w).applyQuaternion(want)
            for (const l of close_) {
              if ((l.r === FIST && shaft && !apart) || (p.rim && l.r !== SKULL && (p.rim > 1 || (l.r !== FIST && l.r !== CHEST && !l.blade)))) continue
              const la = f ? l.fa : l.A, ld = f ? l.fd : l.D
              A.copy(P).add(S); B.copy(A).sub(la); W.copy(la).addScaledVector(ld, T.MathUtils.clamp(B.dot(ld) / l.dd, 0, 1)); A.sub(W)
              const d = A.length(), over = soft((l.r + p.r) * size - d, SOFT * size)
              if (over > deep && d > 1e-5) { deep = over; step.copy(A).multiplyScalar(over / d); n.copy(P) }
            }
          }
          if (clip.gear[i] === 'shield') { // 盾板：腿一定要在盾的背面，插到前面多少就沿盾面往外推多少（逐點往外推會被推到腿的另一邊）
            aim.set(0, 0, 1).transformDirection(g.o.matrixWorld).applyQuaternion(want); rod.setFromMatrixPosition(g.o.matrixWorld).sub(S).applyQuaternion(want)
            for (const l of legs) if (l.leg) for (let m = 0; m <= 6; m++) {
              A.copy(l.A).addScaledVector(l.D, m / 6).sub(S); B.copy(A).sub(rod); const s = B.dot(aim), out = Math.sqrt(Math.max(0, B.lengthSq() - s * s)), r = l.r * size
              if (s > 0.24 * size) continue
              const over = (s + r + 0.012 * size) * T.MathUtils.clamp((0.3 * size + 0.6 * r - out) / (0.05 * size), 0, 1)
              if (over > deep) { deep = over; step.copy(aim).multiplyScalar(over); n.copy(A) }
            }
          }
          if (deep <= 0.001 * size) break
          A.crossVectors(n, step); const a = A.length() / Math.max(1e-6, n.lengthSq())
          if (a < 1e-5) break
          want.premultiply(q.setFromAxisAngle(A.normalize(), Math.min(0.3, a)))
        }
        if (want.angleTo(none) > ASIDE) want.slerp(none, 1 - ASIDE / want.angleTo(none))
      }
      // 讓開的速度與加速度都有上限：直接彈過去，武器會一格跳十幾公分。平時該讓的量已經烘進姿勢（pose/tuck.mjs），這裡只管換動作的途中
      want.premultiply(par.copy(cq).invert()).multiply(cq)
      if (fresh || api.instant) { aside[i].copy(want); pace[i].set(0, 0, 0) }
      else {
        vec(q.copy(want).multiply(par.copy(aside[i]).invert()), step); start_.copy(aside[i])
        const back = aside[i].angleTo(none) - want.angleTo(none) > 0.8 * aside[i].angleTo(want)
        step.multiplyScalar(GAIN).clampLength(0, back ? RELAX : HASTE)
        A.subVectors(step, pace[i]).clampLength(0, PUSH * dt); pace[i].add(A)
        const w = pace[i].length() * dt
        if (w > 1e-6) aside[i].premultiply(q.setFromAxisAngle(A.copy(pace[i]).normalize(), w)).normalize()
        if (!back) aside[i].rotateTowards(want, (NUDGE + (hurry[i] || 0)) * dt) // 還差一點點就直接補上，每格幾公分看不出跳
        const most = (stride[i] || 0) + SPURT * dt * 60, far = aside[i].angleTo(start_); if (far > most) aside[i].copy(start_.slerp(aside[i], most / far))
        stride[i] = Math.min(far, most) // 起步也要漸進：每格轉的角度最多比上一格多 SPURT
      }
      if (!by || aside[i].angleTo(none) < 1e-4) return
      gear.forEach((o, j) => { if (o.on === by) rel[j].copy(wrist.matrixWorld).invert().multiply(o.o.matrixWorld) })
      want.copy(aside[i]).premultiply(cq).multiply(par.copy(cq).invert())
      if (grab >= 0) want.slerp(none, 1 - T.MathUtils.smoothstep(u, grab, grab + 0.12)) // 收刀：放手前先回到原路，離手那一格才不會跳
      used[i].copy(cq).invert().multiply(want).multiply(cq)
      arm.getWorldQuaternion(q).premultiply(want); arm.quaternion.copy(arm.parent.getWorldQuaternion(par).invert().multiply(q)); arm.updateWorldMatrix(false, true)
      gear.forEach((o, j) => { if (o.on === by) { mat.copy(chest.matrixWorld).invert().multiply(wrist.matrixWorld).multiply(rel[j]).decompose(o.o.position, o.o.quaternion, step); o.o.updateMatrixWorld(true) } })
      moved = true
    })
    return moved
  }
  // 拄杖：杖尾著地的那段時間釘在世界座標的同一點，身體往前走、呼吸搖晃都不拖動它；離地後差距慢慢歸零
  const nail = V(), slip = V()
  let nailed = false, lean = 0, place = null
  function plant(key, u, dt, settled) {
    const staff = gear[0].o, size = staff.matrixWorld.getMaxScaleOnAxis()
    const down = settled && gear[0].on && (key === 'up:Idle' || (key === 'up:MH_WALK' && u > PLANT[0] && u < PLANT[1]))
    P.set(0, 0, TAIL).applyMatrix4(staff.matrixWorld)
    if (!down) { nailed = false; slip.multiplyScalar(Math.exp(-dt / 0.07)); if (slip.lengthSq() < 1e-8) return void slip.set(0, 0, 0) }
    else {
      if (!nailed) { nail.copy(P).add(slip); nailed = true }
      nail.y = Math.min(nail.y, P.y + slip.y * Math.exp(-dt / 0.05)) // 高度也釘住；剛觸地還差一點時往下落到底，之後不再浮起
      slip.subVectors(nail, P)
      if (slip.length() > 0.16 * size) { slip.setLength(0.16 * size); nail.copy(P).add(slip) }
    }
    // 杖尾釘著時腿從旁邊跨過去：太近就往外讓，不插進小腿、靴子
    for (const l of legs) if (l.r === CALF || l.r === BOOT) {
      A.setFromMatrixPosition(l.a.matrixWorld); n.setFromMatrixPosition(l.b.matrixWorld).sub(A); W.copy(P).add(slip); e.copy(A).addScaledVector(n, T.MathUtils.clamp(B.copy(W).sub(A).dot(n) / Math.max(1e-9, n.lengthSq()), 0, 1)); W.sub(e); W.y = 0
      const d = W.length(), over = soft((l.r + 0.03) * size - d, SOFT * size); if (over > 0 && d > 1e-5) slip.addScaledVector(W, over / d)
    }
    P.add(slip); W.set(0, 0, GRASP).applyMatrix4(staff.matrixWorld); aim.set(0, 0, 1).transformDirection(staff.matrixWorld); B.subVectors(W, P).normalize() // 杖身仍穿過掌心
    mat.copy(chest.matrixWorld).invert(); chest.getWorldQuaternion(par).invert()
    staff.quaternion.copy(par.multiply(turn.setFromUnitVectors(aim, B).multiply(staff.getWorldQuaternion(q))))
    staff.position.copy(P.addScaledVector(B, -TAIL * size)).applyMatrix4(mat); staff.updateMatrixWorld(true)
  }
  // 左手握杖
  // 從握杖架勢接施法：關節各自混合時，左手會在胸前折來折去、前臂來回擰。改成過渡「握在杖上哪裡、手怎麼朝、手肘往哪」，
  // 手全程在杖上，GLIDE 秒後和片段完全一樣
  const GLIDE = 0.18, HINGE = (clip.sex === 'm' ? 37.8 : 23.6) * Math.PI / 180
  const grab = () => ({ q: Q(), at: 0, elbow: V(), dev: 0, ok: false }), was_ = grab(), from_ = grab(), to_ = grab()
  let glide = 1, casting = false
  const sQ = Q(), cQ = Q(), UP = V().set(0, 1, 0), qa = Q(), qb = Q(), qc = Q()
  // 記下左手相對杖的握法。s0、sp＝杖的世界朝向與位置；四根骨頭的世界座標由呼叫端先更新好
  function take(o, list, s0, sp, size) {
    const [S1, E1, H1, Hq, Uq] = list
    o.q.copy(s0).invert().multiply(Hq)
    A.set(0, 0, 1).applyQuaternion(s0); o.at = B.copy(palmL).multiplyScalar(size).applyQuaternion(Hq).add(H1).sub(sp).dot(A)
    n.subVectors(H1, S1).normalize(); o.elbow.subVectors(E1, S1); o.elbow.addScaledVector(n, -o.elbow.dot(n)).normalize().applyQuaternion(chest.getWorldQuaternion(cQ).invert())
    B.subVectors(H1, E1).normalize().applyQuaternion(qa.copy(Uq).invert()); o.dev = Math.atan2(Math.sin(Math.atan2(B.x, B.z) - HINGE), Math.cos(Math.atan2(B.x, B.z) - HINGE)); o.bent = Math.acos(T.MathUtils.clamp(B.y, -1, 1)) > 0.25; if (!o.bent) o.dev = 0
    return o
  }
  const here = () => [V().setFromMatrixPosition(arms[1].matrixWorld), V().setFromMatrixPosition(arms[2].matrixWorld), V().setFromMatrixPosition(arms[3].matrixWorld), arms[3].getWorldQuaternion(Q()), arms[1].getWorldQuaternion(Q())]
  // 照一種握法把左臂擺好：手腕、手肘先定，扭轉由前臂和手腕分
  function place_(o, staff, size) {
    staff.getWorldQuaternion(sQ); aim.set(0, 0, 1).applyQuaternion(sQ)
    const hq = Q().copy(sQ).multiply(o.q)
    H.setFromMatrixPosition(staff.matrixWorld).addScaledVector(aim, o.at).sub(B.copy(palmL).multiplyScalar(size).applyQuaternion(hq))
    S.setFromMatrixPosition(arms[1].matrixWorld); E.setFromMatrixPosition(arms[2].matrixWorld); const a = S.distanceTo(E), b = E.distanceTo(P.setFromMatrixPosition(arms[3].matrixWorld))
    n.subVectors(H, S); const d = T.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.998); n.normalize()
    e.copy(o.elbow).applyQuaternion(chest.getWorldQuaternion(cQ)); e.addScaledVector(n, -e.dot(n)); if (e.lengthSq() < 1e-8) return; e.normalize()
    const c = T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)
    E.copy(S).addScaledVector(n, a * c).addScaledVector(e, a * Math.sqrt(1 - c * c))
    arms[1].parent.getWorldQuaternion(qc); qa.copy(qc).invert()
    A.subVectors(E, S).normalize().applyQuaternion(qa); B.copy(S).addScaledVector(n, d).sub(E).normalize().applyQuaternion(qa)
    const up = Q().setFromUnitVectors(UP, A); W.copy(B).applyQuaternion(qb.copy(up).invert()); up.multiply(qb.setFromAxisAngle(UP, Math.atan2(W.x, W.z) - HINGE - o.dev))
    const fore = Q().setFromUnitVectors(UP, W.copy(B).applyQuaternion(qb.copy(up).invert()))
    qa.copy(qc).multiply(up).multiply(fore).invert().multiply(hq)
    qb.setFromUnitVectors(UP, W.copy(UP).applyQuaternion(qa)).invert().multiply(qa)
    const t = Math.atan2(Math.sin(2 * Math.atan2(qb.y, qb.w)), Math.cos(2 * Math.atan2(qb.y, qb.w))) * 0.62
    arms[1].quaternion.copy(up); arms[2].quaternion.copy(fore).multiply(qb.setFromAxisAngle(UP, t)); arms[3].quaternion.setFromAxisAngle(UP, -t).multiply(qa)
    arms[1].updateWorldMatrix(false, true)
  }
  const blend_ = grab(), smooth = T.MathUtils.smoothstep
  function slideIn(dt) {
    const staff = gear[0].o, size = arms[3].matrixWorld.getMaxScaleOnAxis(), clean = api.clean
    glide = Math.min(1, glide + dt / GLIDE)
    if (glide >= 1 || !clean) return
    // 片段自己的握法：用片段的左右臂算，不受正在混合的右手影響
    const now = arms.map((b) => b.quaternion.clone())
    arms.forEach((b, j) => b.quaternion.copy(clean[j])); chest.updateWorldMatrix(false, true)
    const rq = arms[7].getWorldQuaternion(Q()), g = clip.grip[0]
    take(to_, here(), Q().copy(rq).multiply(qb.fromArray(g, 3)), V().fromArray(g).multiplyScalar(size).applyQuaternion(rq).add(P.setFromMatrixPosition(arms[7].matrixWorld)), size)
    arms.forEach((b, j) => b.quaternion.copy(now[j])); chest.updateWorldMatrix(false, true)
    const w = smooth(glide, 0, 1)
    blend_.q.copy(from_.q).slerp(to_.q, w); blend_.at = T.MathUtils.lerp(from_.at, to_.at, w); blend_.elbow.copy(from_.elbow).lerp(to_.elbow, w); blend_.dev = T.MathUtils.lerp(from_.dev, to_.dev, w)
    place_(blend_, staff, size)
  }
  let cup = 0
  function twoHands(key, row, dt, close) {
    // 施法片段自帶手臂：左掌已經貼在杖身上時把手指收攏，不要攤著手掌
    if (!key && !api.cast) {
      const staff = gear[0].o, size = arms[3].matrixWorld.getMaxScaleOnAxis()
      aim.set(0, 0, 1).transformDirection(staff.matrixWorld); hit.copy(palmL).applyMatrix4(arms[3].matrixWorld).sub(rod.setFromMatrixPosition(staff.matrixWorld)); hit.addScaledVector(aim, -hit.dot(aim))
      const on = gear[0].on && hit.length() < (cup > 0.5 ? 0.06 : 0.025) * size
      cup = fresh ? +!!on : T.MathUtils.clamp(cup + (on ? dt / 0.07 : -dt / 0.05), 0, 1)
      close[0] = Math.max(close[0], 0.25 + 0.75 * cup * cup * (3 - 2 * cup))
    } else cup = pinch // 從兩手握杖接過來時延續握力，手指不會先張開
    const want = api.cast || within(clip.both, key, row) ? 1 : 0
    if (api.cast) close[0] = 1
    else if (!key) pinch = 0 // 要放手的招就直接放，不邊走邊把手往杖上拉
    pinch = fresh ? want : T.MathUtils.clamp(pinch + (want ? dt : -dt) / JOIN, 0, 1)
    if (!pinch) { place = null; lean = 0; return false }
    const w = pinch * pinch * (3 - 2 * pinch), staff = gear[0].o
    aim.set(0, 0, 1).transformDirection(staff.matrixWorld); rod.setFromMatrixPosition(staff.matrixWorld)
    hit.copy(palmL).applyMatrix4(arms[3].matrixWorld); S.setFromMatrixPosition(arms[1].matrixWorld)
    const size = arms[3].matrixWorld.getMaxScaleOnAxis(), long = S.distanceTo(E.setFromMatrixPosition(arms[2].matrixWorld)) + E.distanceTo(H.setFromMatrixPosition(arms[3].matrixWorld)) + 0.075 * size
    const mine = rod.distanceTo(P.set(-0.046, 0.084, -0.017).applyMatrix4(arms[7].matrixWorld)) * Math.sign(P.sub(rod).dot(aim) || 1), lo = mine + 0.1 * size, hi = Math.max(lo, 0.36 * size) // 不和右手重疊
    let t = T.MathUtils.clamp(hit.sub(rod).dot(aim), lo, hi)
    // 差一點搆不到：左肩往前送
    P.copy(rod).addScaledVector(aim, T.MathUtils.clamp(A.copy(S).sub(rod).dot(aim), lo, hi)); const short = P.distanceTo(S) - long * 0.985
    lean += T.MathUtils.clamp((short > 0 ? Math.min(0.32, (1.5 * short) / Math.max(1e-6, S.distanceTo(E.setFromMatrixPosition(arms[0].matrixWorld)))) : 0) - lean, -2.4 * dt, 2.4 * dt) // 肩膀前送、收回都慢慢來
    if (lean > 1e-4) {
      E.setFromMatrixPosition(arms[0].matrixWorld); A.copy(S).sub(E); B.copy(P).sub(E).normalize(); A.normalize(); n.crossVectors(A, B)
      if (n.lengthSq() > 1e-8) { arms[0].getWorldQuaternion(q).premultiply(turn.setFromAxisAngle(n.normalize(), lean * w)); arms[0].quaternion.copy(arms[0].parent.getWorldQuaternion(par).invert().multiply(q)); arms[0].updateWorldMatrix(false, true); S.setFromMatrixPosition(arms[1].matrixWorld) }
    }
    const ts = S.sub(rod).dot(aim), off = Math.sqrt(Math.max(0, S.lengthSq() - ts * ts)), span = Math.sqrt(Math.max(0, long * long - off * off))
    t = T.MathUtils.clamp(T.MathUtils.clamp(t, ts - span, ts + span), lo, hi)
    if (place === null) place = t
    t = place += T.MathUtils.clamp(t - place, -SLIP * dt * size, SLIP * dt * size) // 手沿杖身滑，不跳
    reach(0, palmL, hit.copy(rod).addScaledVector(aim, t), w, api.cast ? null : aim) // 施法片段的手已經順著杖擺好，不再硬轉
    if (api.cast) {
      if (fresh) glide = 1
      else if (!casting && was_.ok) { glide = 0; from_.q.copy(was_.q); from_.at = was_.at; from_.elbow.copy(was_.elbow); from_.dev = was_.dev }
      casting = true
      if (glide < 1) slideIn(dt)
    } else { casting = false; glide = 1 }
    const miss = P.copy(palmL).applyMatrix4(arms[3].matrixWorld).distanceTo(hit) / size
    close[0] = Math.min(close[0], 0.3 + 0.7 * w * w, glide < 1 ? 1 : 1 - T.MathUtils.clamp((miss - 0.02) / 0.05, 0, 0.6)) // 真的搆不到就鬆開手指，不假裝握著
    return true
  }
  // 勾弦的手太靠近腰腹時往外移，箭尾才不會埋進身體
  function outside(p) {
    const l = legs.find((x) => x.r === WAIST), size = bow.o.matrixWorld.getMaxScaleOnAxis()
    if (!l) return p
    l.A.setFromMatrixPosition(l.a.matrixWorld); l.D.setFromMatrixPosition(l.b.matrixWorld).sub(l.A)
    const t = T.MathUtils.clamp(B.copy(p).sub(l.A).dot(l.D) / Math.max(1e-9, l.D.lengthSq()), 0, 1); W.copy(l.A).addScaledVector(l.D, t); B.copy(p).sub(W)
    const d = B.length(), r = (WAIST + 0.03) * size
    return d < r && d > 1e-5 ? p.copy(W).addScaledVector(B, r / d) : p
  }
  // 右手勾弦、箭、弦
  function archery(key, row, dt, k) {
    const show = within(clip.show, key, row), nock = show && within(clip.nock, key, row)
    let moved = false
    tug = !nock ? 0 : fresh ? 1 : Math.min(1, tug + (dt / DRAG) * (/Idle$|Block$|Hit_|Dodge/.test(key) ? (tug < MEET ? 0.7 : 0.4) : 1)) // 收招回架勢不趕：伸手、拉弦都慢一點，手不會兩三格就彈回去
    const coming = fetch
    fetch = nock && (tug < 1 || (fetch && k < 1))
    if (fetch) { // 往後拉的進度不超過換動作的進度：手還在身側時，箭不會從腰邊橫過
      hit.copy(hook).applyMatrix4(arms[7].matrixWorld); rod.set(0, HOOK.lift, -STRING.back).applyMatrix4(bow.o.matrixWorld)
      const s = tug < MEET ? tug / MEET : (tug - MEET) / (1 - MEET), w = s * s * (3 - 2 * s)
      if (tug < MEET) aim.lerpVectors(hit, rod, w)
      else aim.lerpVectors(rod, hit, Math.min(w, k * k))
      outside(aim)
      const size = bow.o.matrixWorld.getMaxScaleOnAxis(); step.copy(near).applyMatrix4(chest.matrixWorld)
      if (coming && aim.distanceTo(step) > REACH * dt * size) aim.copy(step.lerp(aim, (REACH * dt * size) / aim.distanceTo(step))) // 手伸向弦有上限速度
      near.copy(aim).applyMatrix4(mat.copy(chest.matrixWorld).invert())
      reach(4, hook, aim, 1); moved = true
    }
    const on = nock && tug >= MEET
    shaft.o.visible = show && (drawn || (nock ? tug >= MEET : k > 0.97)) // 手上本來沒箭：手到了弦上箭才出現，不會橫著掃過腰
    drawn = shaft.o.visible
    if (nock) {
      inv.copy(chest.matrixWorld).invert()
      hit.copy(hook).applyMatrix4(arms[7].matrixWorld); shaft.o.position.copy(hit).applyMatrix4(inv)
      aim.set(HOOK.side, HOOK.lift, 0).applyMatrix4(bow.o.matrixWorld).applyMatrix4(inv).sub(shaft.o.position).normalize()
      if (tug < 1 && was) { const a = point.angleTo(aim); if (a > SWING * dt) aim.copy(point.lerp(aim, (SWING * dt) / a).normalize()) } // 手上拿著箭要搭上弦：箭頭慢慢轉過去，不橫掃過身體
      shaft.o.quaternion.setFromUnitVectors(ahead, aim)
      shaft.o.updateMatrixWorld(true)
      shaft.on = ''; shaft.p.copy(shaft.o.position); shaft.q.copy(shaft.o.quaternion)
      hit.applyMatrix4(mat.copy(bow.o.matrixWorld).invert())
    }
    was = shaft.o.visible
    if (was) point.copy(ahead).applyQuaternion(shaft.o.quaternion)
    nocking = nock; strung = on
    pull(on ? hit : null, dt)
    seen = show
    return moved
  }
  // 背著的武器讓開後腦與踢起來的腳：跳起、落地時頭往後仰或轉開，頭髮會壓到背上的武器；跑步時鞋跟會踢到盾緣。
  // 像真的背帶一樣傾斜：讓頭時繞下端轉（上端離開、下端仍貼背），讓腳與手時繞上端轉。不整組平移，否則武器會飄離身體
  // 從目前的掛法量起（跑步另有掛法），所以平常不必動；要讓的時候像彈簧一樣平順讓開、慢慢放回，不會一格彈五公分
  const LEAD = 0.05, BACK = 1, n_ = V(), LOW = V().set(0, -0.3, -0.2), HIGH = V().set(0, 0.12, -0.2), tilt = [0, 1].map((h) => ({ pivot: h ? HIGH : LOW, q: Q(), now: V(), v: V() })), slung = M(), near_ = V(), ONE = V().set(1, 1, 1), back = [], kick = []
  let calm = true // 背上的武器還沒動過：第一格直接就位
  function rack(k, idle, dt, steady) { // steady：跑步的掛法已經照整圈的頭髮與腳跟量好，不必再臨時讓
    if (!k || !bones.Head) { calm = true; return null }
    if (!back.length) gear.forEach((g, i) => { if (clip.gear[i] === 'bag' || clip.gear[i] === 'arrow') return; for (const [x, y, z, r, rim] of SHAPE[clip.gear[i]] || []) if (rim !== 2 || clip.gear[i] === 'staff') back.push([g, V().set(x, y, z), r, V(), rim === 2]); // 杖頭的彎鉤、燈籠、水晶只拿來避後腦與頭髮
      if (clip.gear[i] === 'shield') back.push([g, V().set(0, 0, 0.03), 0.06, V()]) })
    for (const [g, at, , p] of back) p.copy(at).applyQuaternion(g.q).add(g.p)
    // 後腦兩顆球、兩隻往後踢的小腿與靴子各一根膠囊，都換到胸口座標
    mat.copy(chest.matrixWorld).invert(); let m = 0
    // 每個部位量兩次：現在的位置，和照目前速度 LEAD 秒後會到的位置（彈簧才來得及先讓開）
    const put = (a, b, r) => { const o = (kick[m] ??= { a: V(), d: V(), o: V() }), f = (kick[m + 1] ??= { a: V(), d: V() }); m += 2; o.r = f.r = r; o.head = f.head = m <= 4; o.a.copy(a).applyMatrix4(mat); o.d.copy(b).applyMatrix4(mat).sub(o.a); f.a.copy(o.a); f.d.copy(o.d); if (!calm && dt > 0.004) f.a.add(n.subVectors(o.a, o.o).multiplyScalar(LEAD / dt).clampLength(0, 0.16)); o.o.copy(o.a) }
    P.set(0, 0.17, -0.03).applyMatrix4(bones.Head.matrixWorld); put(P, P, NAPE); P.set(0, 0.3, -0.02).applyMatrix4(bones.Head.matrixWorld); put(P, P, CROWN)
    for (const s of ['Left', 'Right']) if (bones[s + 'ToeBase']) { E.setFromMatrixPosition(bones[s + 'Leg'].matrixWorld); H.setFromMatrixPosition(bones[s + 'Foot'].matrixWorld); put(E, H, 0.09); P.setFromMatrixPosition(bones[s + 'ToeBase'].matrixWorld); put(H, P.addScaledVector(W.subVectors(P, H), 0.35), 0.1) }
    for (const [side, j] of [['Left', 3], ['Right', 7]]) { E.setFromMatrixPosition((bones[side + 'HandMiddle1'] || arms[j]).matrixWorld); H.setFromMatrixPosition(arms[j].matrixWorld); put(H, P.copy(E).addScaledVector(W.subVectors(E, H), 0.7), idle ? 0.05 : -1) } // 空著的兩手往後甩也不碰到；拔收時手本來就要去握，不算
    for (const t of tilt) t.q.identity()
    for (let n = steady ? 24 : 0; n < 24; n++) {
      let deep = 0, by = null
      for (const [g, , r, p, tip] of back) if (!g.on) {
        A.copy(p); for (const t of tilt) A.sub(t.pivot).applyQuaternion(t.q).add(t.pivot)
        for (const o of kick) { if (tip && !o.head) continue; S.copy(o.a).addScaledVector(o.d, T.MathUtils.clamp(E.copy(A).sub(o.a).dot(o.d) / Math.max(1e-9, o.d.lengthSq()), 0, 1)); H.subVectors(A, S); const d = H.length(), over = soft(o.r + r - d, 0.01); if (over > deep) { deep = over; by = tilt[o.head ? 0 : 1]; W.copy(H).divideScalar(d); n_.copy(W).add(E.set(0, 0, -BACK)).normalize(); W.copy(n_).multiplyScalar(over / Math.max(0.4, n_.dot(W))); near_.copy(A) } } // 偏向正後方讓：兩隻腳一左一右踢上來時，才不會左右推來推去
      }
      if (deep < 0.001) break
      near_.sub(by.pivot); const l = Math.max(0.2, near_.length()); n_.crossVectors(near_, W); if (n_.lengthSq() < 1e-10) break
      by.q.premultiply(q.setFromAxisAngle(n_.normalize(), Math.min(0.2, W.length() / l)))
    }
    slung.identity()
    for (const t of tilt) {
      vec(t.q, B).clampLength(0, 0.6)
      if (calm) { t.now.copy(B); t.v.set(0, 0, 0) }
      else { // 臨界阻尼彈簧：往外快、放回慢
        const w = B.lengthSq() > t.now.lengthSq() ? 60 : 9, e = Math.exp(-w * dt); A.subVectors(t.now, B); E.copy(t.v).addScaledVector(A, w).multiplyScalar(dt)
        t.now.copy(B).addScaledVector(A.add(E), e); t.v.addScaledVector(E, -w).multiplyScalar(e)
      }
      const a = t.now.length() * k; if (a < 1e-5) continue
      turn.setFromAxisAngle(n_.copy(t.now).normalize(), a); P.copy(t.pivot).sub(H.copy(t.pivot).applyQuaternion(turn)); slung.premultiply(mat.compose(P, turn, ONE))
    }
    calm = false
    return slung
  }
  // 手的三個點離腰、胸太近就往外推，回傳要推多少（世界座標）
  const spots = [V(), V().set(0, 0.06, 0), V().set(-0.02, 0.1, -0.02)], torso = legs.filter((l) => l.r === WAIST || l.r === CHEST), out_ = V()
  let early = 0 // 換招前段才推，接近出手時回到原來的位置，箭才不會偏
  function pushOut() {
    const size = arms[7].matrixWorld.getMaxScaleOnAxis()
    let deep = 0
    out_.set(0, 0, 0)
    for (const l of torso) {
      l.A.setFromMatrixPosition(l.a.matrixWorld); l.D.setFromMatrixPosition(l.b.matrixWorld).sub(l.A)
      for (const p of spots) {
        P.copy(p).applyMatrix4(arms[7].matrixWorld)
        W.copy(l.A).addScaledVector(l.D, T.MathUtils.clamp(B.copy(P).sub(l.A).dot(l.D) / Math.max(1e-9, l.D.lengthSq()), 0, 1)); B.copy(P).sub(W)
        const d = B.length(), over = (l.r + PALM) * size - d
        if (over > deep && d > 1e-5) { deep = over; out_.copy(B).multiplyScalar(over / d) }
      }
    }
    return out_.multiplyScalar(early)
  }
  // 手被拉去搭弦時掌心朝向不變，手腕會折到一百多度。顯示前收回人做得到的角度，箭尾和弦跟著手；
  // 交接用的仍是原來的姿勢（raw），所以命中前後的箭完全照舊
  const shaftWay = V(), still = V(), stay = () => still
  function relax(dt, k, key) {
    early = 1 - T.MathUtils.smoothstep(k, 0.25, 0.7)
    if (fresh) ease.reset()
    arms.forEach((b, j) => raw[j].copy(b.quaternion))
    api.raw = null
    if (clip.both) { // 左手握杖時拇指硬要順著杖，手腕會勾到五六十度；讓掌心留在原點，手稍微斜著握
      const held = gear[0].on && key !== 'draw' && (pinch > 0 || cup > 0)
      const freeze = () => { was_.ok = gear[0].on && pinch >= 1 && key !== 'draw'; if (was_.ok) take(was_, here(), gear[0].o.getWorldQuaternion(Q()), V().setFromMatrixPosition(gear[0].o.matrixWorld), arms[3].matrixWorld.getMaxScaleOnAxis()) }
      if (ease.play(dt, palmL, held ? stay : null, !held && api.loose ? 84 : 0, api.loose ? 84 : undefined, held ? shaftWay.set(0, 0, 1).transformDirection(gear[0].o.matrixWorld) : null)) api.raw = raw
      freeze()
      return
    }
    if (!ease.play(dt, hook, fetch ? pushOut : null)) return
    api.raw = raw
    if (!nocking) return
    hit.copy(hook).applyMatrix4(arms[7].matrixWorld)
    shaft.o.position.copy(P.copy(hit).applyMatrix4(mat.copy(chest.matrixWorld).invert())); shaft.o.updateMatrixWorld(true)
    if (strung) pull(hit.applyMatrix4(mat.copy(bow.o.matrixWorld).invert()), 0)
  }
  // 換動作後，搭弦與扶杖的 IK 會再轉一次手。以胸口為基準限制最後的轉量，
  // 超出時繞指腹／掌心轉，再解一次手肘，避免握點跟著飄。
  const previous = Q(), relative = Q(), chestQ = Q(), anchor = V()
  function settle(dt) {
    const hand = arms[shaft ? 7 : 3], grip = shaft ? hook : palmL
    hand.updateWorldMatrix(true, false)
    chest.getWorldQuaternion(chestQ)
    relative.copy(chestQ).invert().multiply(hand.getWorldQuaternion(q))
    const step = dt * 60 * 34.5 * Math.PI / 180
    if (fresh || api.instant || dt <= 0 || previous.angleTo(relative) <= step) {
      previous.copy(relative)
      return false
    }
    anchor.copy(grip).applyMatrix4(hand.matrixWorld)
    previous.rotateTowards(relative, step)
    hand.quaternion.copy(hand.parent.getWorldQuaternion(par).invert()).multiply(chestQ).multiply(previous)
    hand.updateWorldMatrix(false, true)
    reach(shaft ? 4 : 0, grip, anchor, 1)
    return true
  }
  // 弓：接招那幾格，右手和前臂從頭、身體、大腿前面繞過去，不穿過去。一律往身前推，手換邊時不會忽前忽後；交接完就不推
  const FRONT = V(), SIDE = V(), shoulder = V(), q1 = Q(), ROUND = [[bones.Hips, bones.Spine1, 0.125], [bones.Spine1, bones.Spine2, 0.135], [bones.Head, bones.Head, 0.235, V().set(0, 0.17, -0.03)], [bones.Head, bones.Head, 0.27, V().set(0, 0.28, -0.02)], [bones.LeftUpLeg, bones.LeftLeg, 0.125], [bones.RightUpLeg, bones.RightLeg, 0.125]]
  const SPOT = [[7, 0, 0, 0, 0.05], [7, 0, 0.06, 0, 0.05], [7, -0.02, 0.1, 0.01, 0.045], [6, 0, 0.55, 0, 0.05], [6, 0, 0.85, 0, 0.045]] // 手三點（公尺）、前臂兩點（比例）
  const bent = Q(), along = (to) => { bent.copy(arms[7].quaternion); reach(4, still, to, 1); arms[7].quaternion.copy(bent); arms[7].updateWorldMatrix(false, true) } // 手腕照原本的彎法跟著前臂走
  function around(k) {
    const w = 1 - T.MathUtils.smoothstep(k, 0.7, 1); if (fresh || w <= 0) return false
    const size = arms[7].matrixWorld.getMaxScaleOnAxis(); let any = false
    FRONT.set(0, 0, 1).transformDirection(chest.matrixWorld); SIDE.set(-0.9, 0, 0.45).normalize().transformDirection(chest.matrixWorld)
    for (let i = 0; i < 10; i++) {
      let most = 0.002; out_.set(0, 0, 0); arms[4].updateWorldMatrix(true, true)
      // 手肘先往身側讓開，手留在原處
      const S0 = shoulder.setFromMatrixPosition(arms[5].matrixWorld)
      for (const [a, b, rad] of ROUND.slice(0, 2)) for (const part of [1, 0.7]) {
        if (!a || !b) continue
        A.setFromMatrixPosition(a.matrixWorld); B.setFromMatrixPosition(b.matrixWorld).sub(A)
        P.setFromMatrixPosition(arms[6].matrixWorld).sub(S0).multiplyScalar(part).add(S0)
        W.copy(A).addScaledVector(B, T.MathUtils.clamp(E.copy(P).sub(A).dot(B) / Math.max(1e-9, B.lengthSq()), 0, 1)); P.sub(W)
        const R = (rad + 0.045) * size * w; if (P.lengthSq() >= R * R) continue
        E.copy(P).multiplyScalar(1 / R).addScaledVector(SIDE, 1.2).normalize()
        const c = P.dot(E), far = (-c + Math.sqrt(Math.max(0, c * c - P.lengthSq() + R * R))) / part
        if (far < 0.002) continue
        hit.setFromMatrixPosition(arms[7].matrixWorld)
        P.setFromMatrixPosition(arms[6].matrixWorld).sub(S0); W.copy(P).addScaledVector(E, far).normalize(); q.setFromUnitVectors(P.normalize(), W)
        arms[5].getWorldQuaternion(q1).premultiply(q); arms[5].quaternion.copy(arms[5].parent.getWorldQuaternion(par).invert()).multiply(q1); arms[5].updateWorldMatrix(false, true)
        along(hit); any = true
      }
      for (const [a, b, rad, at] of ROUND) {
        if (!a || !b) continue
        A.copy(at || still).applyMatrix4(a.matrixWorld); B.copy(at || still).applyMatrix4(b.matrixWorld).sub(A)
        for (const [j, x, y, z, thick] of SPOT) {
          if (j === 7) P.set(x, y, z).applyMatrix4(arms[7].matrixWorld)
          else P.setFromMatrixPosition(arms[6].matrixWorld).lerp(H.setFromMatrixPosition(arms[7].matrixWorld), y)
          W.copy(A).addScaledVector(B, T.MathUtils.clamp(E.copy(P).sub(A).dot(B) / Math.max(1e-9, B.lengthSq()), 0, 1)); P.sub(W)
          const R = (rad + thick) * size * w; if (P.lengthSq() >= R * R) continue
          E.copy(P).multiplyScalar(1 / R).addScaledVector(FRONT, 1.2).normalize()
          const c = P.dot(E), far = (-c + Math.sqrt(Math.max(0, c * c - P.lengthSq() + R * R))) * (j === 6 ? 1 / Math.max(0.5, y) : 1)
          if (far > most) { most = far; out_.copy(E).multiplyScalar(far) }
        }
      }
      if (out_.lengthSq() === 0) break
      along(hit.setFromMatrixPosition(arms[7].matrixWorld).add(out_)); any = true
    }
    return any
  }
  // 弓：右手的上臂、前臂、手最後再限一次單格轉量。普攻、重擊換邊揮和收招回去搭弦時，手臂原本會一格翻過去；
  // 轉不完的留到下一格，箭尾和弦跟著手走。左手（弓）不動
  const drawnArm = [5, 6, 7].map(() => ({ q: Q(), at: Q(), ok: false })), bentTo = Q()
  function unflip(dt, k) {
    const pushed = around(k)
    chest.updateWorldMatrix(true, false); chest.getWorldQuaternion(chestQ)
    const step = dt * 60 * 34.5 * Math.PI / 180; let cut = false
    // 限住之後手肘可能又落回身體裡：再讓一次、再限一次
    for (let go = pushed ? 3 : 1; go > 0; go--) {
      drawnArm.forEach((d, i) => {
        const b = arms[5 + i]; b.updateWorldMatrix(true, false)
        relative.copy(chestQ).invert().multiply(b.getWorldQuaternion(q))
        if (!d.ok || fresh || api.instant || dt <= 0) { d.q.copy(relative); d.at.copy(b.quaternion); d.ok = true; return }
        // 對胸口、對上一節都不超過上限。只看胸口的話，前臂和手各往反方向轉，手腕一格會折六十度
        if (d.q.angleTo(relative) > step || d.at.angleTo(b.quaternion) > step) {
          bentTo.copy(b.quaternion); par.copy(chestQ).invert().multiply(b.parent.getWorldQuaternion(q)); cut = true
          for (let n = 24; n >= 0; n--) {
            b.quaternion.copy(d.at).slerp(bentTo, n / 24); relative.copy(par).multiply(b.quaternion)
            if (d.at.angleTo(b.quaternion) <= step && d.q.angleTo(relative) <= step) break
          }
          b.updateWorldMatrix(false, true)
        }
        if (go === 1) { d.q.copy(relative); d.at.copy(b.quaternion) }
      })
      if (go > 1) around(k)
    }
    if (!(cut || pushed) || !nocking) return cut || pushed
    hit.copy(hook).applyMatrix4(arms[7].matrixWorld)
    shaft.o.position.copy(P.copy(hit).applyMatrix4(mat.copy(chest.matrixWorld).invert())); shaft.o.updateMatrixWorld(true)
    if (strung) pull(hit.applyMatrix4(mat.copy(bow.o.matrixWorld).invert()), 0)
    return true
  }
  const first = clip.hold?.draw?.find(Boolean), grabbed = first ? first[0] / clip.ranges.draw[1] : 0
  const api = {
    rack,
    // 最後的單格上限可能讓左手晚一格才到杖上：還差一截時先鬆開手指
    loosen(close) {
      if (!gear[0].on || close[0] < 0.6) return
      const o = gear[0].o, size = arms[3].matrixWorld.getMaxScaleOnAxis()
      aim.set(0, 0, 1).transformDirection(o.matrixWorld); hit.copy(palmL).applyMatrix4(arms[3].matrixWorld).sub(rod.setFromMatrixPosition(o.matrixWorld)); hit.addScaledVector(aim, -hit.dot(aim))
      close[0] = Math.min(close[0], 1 - T.MathUtils.clamp((hit.length() / size - 0.025) / 0.04, 0, 0.6))
    },
    // 限速把左臂往回拉之後，掌心回到杖身上原來的位置；w 是拉回多少。沒有兩手握著時回傳 false
    regrip(w) {
      if (!clip.both || pinch < 1 || place === null) return false
      arms[0].updateWorldMatrix(true, true); const o = gear[0].o
      aim.set(0, 0, 1).transformDirection(o.matrixWorld)
      reach(0, palmL, hit.setFromMatrixPosition(o.matrixWorld).addScaledVector(aim, place), w)
      return true
    },
    // 各處的單格上限疊起來，掌心還是離杖：各關節在自己的上限 most 內一節一節把掌心帶回杖身，可以沿杖滑幾公分
    pullIn(from, most) {
      if (!clip.both || pinch < 1 || place === null) return false
      const o = gear[0].o, size = arms[3].matrixWorld.getMaxScaleOnAxis(), pull = [0.5, 1, 1, 0.5], palm = arms[3].quaternion.clone()
      let moved = false
      aim.set(0, 0, 1).transformDirection(o.matrixWorld); rod.setFromMatrixPosition(o.matrixWorld); arms[0].updateWorldMatrix(true, true)
      for (let i = 0; i < 18; i++) for (const j of i < 6 ? [2, 1, 0] : [2, 1, 0, 3]) { // 前幾輪不動手腕
        hit.copy(palmL).applyMatrix4(arms[3].matrixWorld)
        P.copy(rod).addScaledVector(aim, T.MathUtils.clamp(A.copy(hit).sub(rod).dot(aim), place - 0.09 * size, place + 0.09 * size))
        if (hit.distanceTo(P) < (moved ? 0.003 : 0.02) * size) return moved
        moved = true
        E.setFromMatrixPosition(arms[j].matrixWorld); A.copy(hit).sub(E).normalize(); B.copy(P).sub(E).normalize()
        q.identity().slerp(turn.setFromUnitVectors(A, B), pull[j]).multiply(arms[j].getWorldQuaternion(par))
        arms[j].quaternion.copy(arms[j].parent.getWorldQuaternion(par).invert().multiply(q))
        const a = from[j].angleTo(arms[j].quaternion), cap = j ? most : most * 0.8
        if (a > cap) arms[j].quaternion.slerpQuaternions(from[j], q.copy(arms[j].quaternion), cap / a)
        if (j === 3) { const b = palm.angleTo(arms[3].quaternion); if (b > 0.2) arms[3].quaternion.slerpQuaternions(palm, q.copy(arms[3].quaternion), 0.2 / b) }
        arms[j].updateWorldMatrix(false, true)
      }
      return moved
    },
    clean: null, // 動作片段這一格的手臂，還沒和上一個動作混合
    get strung() { return strung }, // 弦手正搭在弦上
    cast: false, loose: false, // 這段施法兩手全程握著杖；左手會離開杖
    raw: null, // 這一格收回手腕之前的手臂
    // 隱藏後再出現：釘住的杖尾、讓開量、拉弦進度都重來
    reset() { fresh = true; calm = true; nailed = false; slip.set(0, 0, 0); pinch = lean = tug = 0; place = null; was = seen = drawn = fetch = false; last.length = hurry.length = stride.length = 0; for (const v of [...aside, ...used, ...before]) v.identity(); for (const v of pace) v.set(0, 0, 0); for (const g of movers) g.gone = '' },
    cheap: false, // 遠方的角色：少算幾次就好
    instant: false, probe: null, seed: null, // 給 pose/tuck.mjs 用：不交接、不限速，直接給出這一格該讓多少
    // 換動作：上一格顯示的手臂已經含讓開量。交接的差距要先扣掉它，讓開量自己接著延續；不扣會疊兩次，武器一格彈十幾公分
    handover(shown, last) {
      movers.forEach((g, i) => {
        const by = g.on || g.gone; if (!by || (g === elbow && fetch)) return
        const o = by === 'L' ? 0 : 4
        for (const [list, u] of [[shown, used[i]], [last, before[i]]]) list[o + 1].premultiply(q.copy(list[o]).invert().multiply(par.copy(u).invert()).multiply(list[o])).normalize()
      })
    },
    // 箭：上一格沒出現的話直接就位，不從箭袋滑過去；飛出、取箭的前後兩格也不內插
    jump(g, id) {
      if (id !== clipId) { clipId = id; leap = !drawn }
      return g === shaft && leap
    },
    cut: (g, key, row) => g === shaft && within(clip.show, key, row) !== within(clip.show, key, row + 1),
    // 回傳是否動了手臂
    apply(key, row, dt, close, u = 0, k = 1, away = false) { // away＝正在收回：不必先回到原路，放手時 weapon_play.mjs 會把差距慢慢歸零
      gear.forEach((g, i) => { if (strap[i]) strap[i].scale.z = FOLD + (1 - FOLD) * (fold[i] += ((g.on ? 1 : 0) - fold[i]) * Math.min(1, dt * 16)) }) // 盾背皮件：掛著時壓平，握住時撐開
      apart = /Cheer|Raise|MH_SPIN|BlockHit/.test(key)
      api.probe?.(arms, 0)
      const off = legs.length && clear(dt, k, key === 'draw' && !away ? grabbed : -1, u)
      api.probe?.(arms, 1)
      if (clip.both) plant(key, u, dt, k >= 1)
      const held = clip.both ? twoHands(key, row, dt, close) : shaft ? archery(key, row, dt, k) : false, moved = off || held
      const settled = (shaft || clip.both) && settle(dt)
      if (ease) relax(dt, k, key)
      const slowed = shaft && clip.sex === 'm' && unflip(dt, k)
      fresh = false
      return moved || settled || slowed || !!api.raw
    },
  }
  return api
}
