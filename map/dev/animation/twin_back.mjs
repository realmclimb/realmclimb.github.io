import { swordArm } from './sword_arm.mjs'
// 雙刀背在腰後：方向與左右配置照舊，只收到貼身。腰後的外皮跟著骨盆動，刀也跟骨盆走，走跑翻滾時間隙才不會忽大忽小。
// 骨盆座標（公尺、四元數），[右刀, 左刀]。腰臀的外皮在走、跑、翻滾時鼓起的地方不同，各量一組，換動作時平滑過渡
const POSES = {
  m: {
    stand: [[-0.23306, 0.03786, -0.10395, 0.682013, 0.372759, 0.521426, 0.35217], [0.19606, -0.00072, -0.14153, 0.688189, -0.145092, -0.645085, 0.298679]],
    walk: [[-0.22151, 0.02385, -0.12499, 0.671057, 0.37093, 0.535681, 0.353751], [0.26244, 0.03949, -0.17723, 0.653432, -0.177483, -0.672375, 0.299063]],
    run: [[-0.17434, 0.09477, -0.12944, 0.680031, 0.375274, 0.525561, 0.347149], [0.19583, 0.08738, -0.14526, 0.647232, -0.28258, -0.600206, 0.37549]],
    roll: [[-0.24428, 0.07964, -0.11403, 0.681842, 0.295269, 0.590934, 0.314173], [0.21818, 0.14401, -0.10973, 0.706172, -0.231165, -0.599843, 0.296769]],
    swim: [[-0.22989, 0.09122, -0.11116, 0.675017, 0.324832, 0.582151, 0.316128], [0.1213, 0.13389, -0.13817, 0.761, -0.154398, -0.574148, 0.259605]],
    back: [[-0.1706, 0.02054, -0.17611, 0.624095, 0.252996, 0.609631, 0.418148], [0.16506, -0.01774, -0.15378, 0.728221, -0.089516, -0.613712, 0.291616]],
    hit: [[-0.23692, 0.05271, -0.10966, 0.662353, 0.386248, 0.52768, 0.36559], [0.22589, 0.0227, -0.13928, 0.693155, -0.214511, -0.636249, 0.262124]],
    down: [[-0.1639, -0.03519, -0.11247, 0.668538, 0.398902, 0.402588, 0.481516], [0.20711, -0.06889, -0.13615, 0.69207, -0.148634, -0.609437, 0.357119]],
    squat: [[-0.23728, 0.06237, -0.13657, 0.611167, 0.370256, 0.569737, 0.405937], [0.2786, 0.03695, -0.13579, 0.697332, -0.195078, -0.62398, 0.293805]],
  },
  f: {
    stand: [[-0.2282, -0.02726, -0.10018, 0.63671, 0.420989, 0.491587, 0.419179], [0.27017, -0.05702, -0.148, 0.66529, -0.186356, -0.602695, 0.399273]],
    walk: [[-0.21413, -0.06978, -0.12094, 0.625818, 0.448142, 0.487684, 0.411929], [0.21629, -0.05414, -0.14771, 0.695035, -0.186227, -0.574703, 0.389824]],
    run: [[-0.20018, -0.0134, -0.1207, 0.666472, 0.391944, 0.510904, 0.37573], [0.19162, -0.03778, -0.14889, 0.595668, -0.373349, -0.583353, 0.406805]],
    roll: [[-0.23975, 0.0057, -0.15013, 0.610544, 0.3032, 0.588433, 0.434801], [0.2523, 0.01851, -0.22128, 0.597539, -0.16409, -0.637214, 0.458235]],
    swim: [[-0.25747, -0.01631, -0.16154, 0.600279, 0.321059, 0.586384, 0.439021], [0.28229, 0.00343, -0.22478, 0.615877, -0.169049, -0.626132, 0.447299]],
    back: [[-0.28611, -0.07896, -0.13966, 0.569483, 0.428582, 0.513158, 0.478199], [0.28552, -0.09225, -0.16867, 0.646413, -0.215375, -0.623166, 0.383964]],
    hit: [[-0.28658, 0.03824, -0.10609, 0.613922, 0.410298, 0.490471, 0.462811], [0.2599, 0.00051, -0.19391, 0.616636, -0.238811, -0.596215, 0.455255]],
    down: [[-0.24275, -0.14822, -0.10759, 0.588921, 0.44726, 0.503502, 0.446784], [0.28031, -0.17408, -0.125, 0.640811, -0.281649, -0.629596, 0.337112]],
    squat: [[-0.28702, -0.01286, -0.11855, 0.586469, 0.436864, 0.527803, 0.432005], [0.28963, -0.06705, -0.15145, 0.673251, -0.20883, -0.587765, 0.397059]],
  },
}

const SEATS = ['stand', 'walk', 'run', 'roll', 'swim', 'back', 'hit', 'down', 'squat']
const seatOf = (n) => ({ MH_WALK: 1, MH_RUN: 2, Walking_Backwards: 5 }[n] ?? (/^Dodge/.test(n) ? 3 : /^Swim/.test(n) ? 4 : /^Hit/.test(n) ? 6 : /^Death/.test(n) ? 7 : 0))

// 伸手拔刀、放手收回時會經過刀柄旁邊：整條手臂從肩膀微微往外張，手腕手肘的角度都不變。背著時不動手臂，刀的位置本來就讓開了擺臂。
// 檢查點：[離肘的比例, 手骨座標] 二選一與粗細（公尺）；刀的兩段：自己這把的刀柄、另一把露在這一側的刀尖
const SPOTS = [[0, 0.05], [0.25, 0.055], [0.5, 0.054], [0.75, 0.048], [[0, 0.02, 0], 0.046], [[0.01, 0.07, -0.03], 0.05], [[0.01, 0.07, 0.03], 0.05], [[-0.045, 0.1, 0.045], 0.036], [[0, 0.13, -0.02], 0.04], [[-0.03, 0.165, 0], 0.036], [[-0.01, 0.145, -0.06], 0.034]]
// [起, 迄, 粗細, 刀尖往刀背側彎多少]
const HILT = [-0.075, 0.09, 0.017, 0], TIP = [0.47, 0.575, 0.024, 0.045], WIDE = 0.3

export function twinBack(T, sex, clip, bones, parts, held, grab) {
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), M = () => new T.Matrix4(), one = V().set(1, 1, 1), none = Q()
  const chest = bones.Spine2, hips = bones.Hips, toChest = M(), wq = Q(), wi = Q(), spare = V()
  const read = (a) => ({ p: V().fromArray(a), q: Q().fromArray(a, 3).normalize() })
  const sets = parts.map((o, i) => {
    const s = i ? 'Left' : 'Right', seats = SEATS.map((k) => read((POSES[sex][k] || POSES[sex].stand)[i])), old = read(clip.stow[i])
    for (const { q } of seats) if (q.dot(seats[0].q) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
    return { o, seats, old, inv: old.q.clone().invert(), now: { p: V(), q: Q() }, rest: { p: V(), q: Q() }, turn: Q(), part: Q(),
      away: 0, hand: bones[s + 'Hand'], fore: bones[s + 'ForeArm'], bone: bones[s + 'Arm'], side: i ? 1 : -1, arm: swordArm(T, ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((b) => bones[s + b]), { tight: true, left: !!i }) }
  })
  const mix = SEATS.map((_, k) => +!k)
  let seat = 0, from = 0, wait = 9, stowed = false
  const spots = SPOTS.map(() => V()), v = V(), way = V(), axis = V(), hub = V(), qa = Q(), qb = Q(), FRONT = V().set(0, 0, 1)
  // 兩腿一起彎（深蹲、踩陡坡）時臀部會往後頂出來，改用深蹲那一組：回傳較直那條腿的彎度
  function squat() {
    let low = 9
    for (const side of ['Left', 'Right']) { hips.worldToLocal(v.setFromMatrixPosition(bones[side + 'Leg'].matrixWorld)).sub(hub.copy(bones[side + 'UpLeg'].position)); low = Math.min(low, Math.atan2(v.z, -v.y)) }
    return low
  }
  // 手臂要張開幾度（弧度）才碰不到刀
  function room(s, other) {
    const { hand, fore, bone, side } = s
    hub.copy(chest.worldToLocal(v.setFromMatrixPosition(bone.matrixWorld)))
    SPOTS.forEach(([at], i) => {
      if (at.length) { spots[i].set(-side * at[0], at[1], at[2]); hand.localToWorld(spots[i]) }
      else spots[i].setFromMatrixPosition(fore.matrixWorld).lerp(v.setFromMatrixPosition(hand.matrixWorld), at)
      chest.worldToLocal(spots[i]).sub(hub)
    })
    const clear = (o, [from, to, thick, bend]) => {
      axis.copy(FRONT).applyQuaternion(o.quaternion); way.set(side * bend, 0, 0).applyQuaternion(o.quaternion).add(o.position)
      return SPOTS.every(([, r], i) => { v.copy(spots[i]).applyQuaternion(qa).add(hub).sub(way); return v.addScaledVector(axis, -T.MathUtils.clamp(v.dot(axis), from, to)).length() > r + thick })
    }
    for (let a = 0; a < WIDE; a += 0.01) { qa.setFromAxisAngle(FRONT, side * a); if (clear(s.o, HILT) && clear(other.o, TIP)) return a }
    return WIDE
  }
  function spread(s) {
    if (s.away < 0.001) return
    s.bone.getWorldQuaternion(qb); qa.setFromAxisAngle(FRONT, s.side * s.away)
    qb.premultiply(wi).premultiply(qa).premultiply(wq)
    s.bone.quaternion.copy(s.bone.parent.getWorldQuaternion(qa).invert().multiply(qb)); s.bone.updateWorldMatrix(false, true)
  }
  // 站著的小動作（歪腰、挺胸）在刀放好之後才套上：刀掛在胸口會被帶著插進腰臀，照骨盆再放一次
  const reseat = () => {
    if (!stowed) return
    chest.updateWorldMatrix(true, false); toChest.copy(chest.matrixWorld).invert().multiply(hips.matrixWorld)
    for (const { o, rest } of sets) { o.matrix.compose(rest.p, rest.q, one).premultiply(toChest).decompose(o.position, o.quaternion, spare); o.updateMatrixWorld(true) }
  }
  chest.userData.reseat = reseat
  return {
    restore() {}, // 刀與手臂每格都由播放器重寫，不必還原
    dispose() { if (chest.userData.reseat === reseat) delete chest.userData.reseat },
    update(dt, p, n, snap) {
      const at = seatOf(n)
      stowed = p === 0
      if (at !== seat) { from = seat; seat = at; wait = 0 }
      wait += dt
      // 換組的快慢看手臂：起跑頭幾格手還在刀尖旁邊，等手擺過去再挪刀；停下來時慢慢回；後退、倒地手很快到背後，要先讓開
      const pace = at === 2 && !from && wait < 0.1 ? 0 : 1 - Math.exp(-dt / ([0.22, 0.09, 0.075, 0.15, 0.1, 0.058, 0.1, 0.075][at]))
      mix.forEach((m, k) => { mix[k] = snap ? +(k === at) : m + ((k === at) - m) * pace })
      // 手伸到刀柄之前逐漸改去新的位置；握住之後慢慢回到原本的路
      const near = p < grab ? T.MathUtils.smoothstep(p, 0.02, grab * 0.86) : 1 - T.MathUtils.smoothstep(p, grab + 0.05, grab + 0.36)
      if (p >= 1 || !near && p > 0 && p >= grab) { for (const s of sets) s.arm.stop(); return }
      chest.updateWorldMatrix(true, true); hips.updateWorldMatrix(true, false)
      toChest.copy(chest.matrixWorld).invert().multiply(hips.matrixWorld)
      chest.getWorldQuaternion(wq); wi.copy(wq).invert()
      const crouch = mix[0] * (sex === 'm' ? T.MathUtils.smoothstep(squat(), 0.21, 0.44) : T.MathUtils.smoothstep(squat(), 0.34, 0.76)), last = SEATS.length - 1
      for (const [i, s] of sets.entries()) {
        const { o, seats, old, now, turn, part } = s
        spare.set(0, 0, 0); now.q.set(0, 0, 0, 0)
        seats.forEach(({ p, q }, k) => { const w = k === last ? crouch : k ? mix[k] : mix[0] - crouch; spare.addScaledVector(p, w); for (const c of 'xyzw') now.q[c] += q[c] * w })
        spare.z -= 0.012 * (1 - mix.reduce((a, m) => a + m * m, 0)) // 兩組之間的中途略往後讓，換動作時不擦到身體
        s.rest.p.copy(spare); s.rest.q.copy(now.q.normalize())
        o.matrix.compose(spare, now.q, one).premultiply(toChest).decompose(now.p, now.q, spare)
        turn.copy(now.q).multiply(s.inv); if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
        part.copy(none).slerp(turn, near)
        const shift = (v) => v.sub(old.p).applyQuaternion(part).add(old.p).addScaledVector(spare.subVectors(now.p, old.p), near)
        if (held(i)) { shift(o.position); o.quaternion.premultiply(part) }
        else { o.position.copy(now.p); o.quaternion.copy(now.q) }
        o.updateMatrixWorld(true)
        const need = p > 0 && p < grab * 0.8 && !held(i) ? room(s, sets[1 - i]) * (1 - T.MathUtils.smoothstep(p, grab * 0.45, grab * 0.8)) : 0
        s.away = snap ? need : s.away + T.MathUtils.clamp(need - s.away, -dt * 1.8, dt * 1.8)

        spread(s)
        if (near > 0) s.arm.reach(dt, (hq, grip) => { hq.premultiply(wi).premultiply(part).premultiply(wq); chest.localToWorld(shift(chest.worldToLocal(grip))) })
        else s.arm.stop()
      }
    },
  }
}
