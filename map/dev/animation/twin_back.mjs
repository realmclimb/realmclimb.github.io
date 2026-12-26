import { swordArm } from './sword_arm.mjs'
// 雙刀背在腰後：方向與左右配置照舊，只收到貼身。腰後的外皮跟著骨盆動，刀也跟骨盆走，走跑翻滾時間隙才不會忽大忽小。
// 骨盆座標（公尺、四元數），[右刀, 左刀]。腰臀的外皮在走、跑、翻滾時鼓起的地方不同，各量一組，換動作時平滑過渡
const POSES = {
  m: {
    stand: [[-0.22557, 0.03563, -0.11594, 0.705265, 0.343373, 0.496357, 0.371922], [0.26457, 0.07528, -0.17675, 0.666095, -0.090703, -0.656418, 0.342353]],
    walk: [[-0.22899, 0.02247, -0.12307, 0.675468, 0.381325, 0.50055, 0.384427], [0.28899, 0.0732, -0.1466, 0.717979, -0.070167, -0.624261, 0.299801]],
    run: [[-0.14433, 0.11719, -0.12139, 0.677012, 0.408186, 0.445561, 0.420137], [0.19494, 0.12083, -0.13797, 0.660571, -0.288545, -0.549517, 0.422397]],
    roll: [[-0.22088, 0.04114, -0.11657, 0.683352, 0.360345, 0.506756, 0.382596], [0.26076, 0.07978, -0.12014, 0.724221, -0.081422, -0.607337, 0.316255]],
    swim: [[-0.22581, 0.04021, -0.12988, 0.680623, 0.359008, 0.506007, 0.389644], [0.27218, 0.07976, -0.15023, 0.698116, -0.083166, -0.63242, 0.325211]],
    back: [[-0.15806, 0.00476, -0.17353, 0.655156, 0.232354, 0.57863, 0.426579], [0.16471, -0.01188, -0.16042, 0.735473, -0.078609, -0.606188, 0.292295]],
    hit: [[-0.25074, 0.06593, -0.07865, 0.740413, 0.382035, 0.437205, 0.338659], [0.22866, 0.02622, -0.14136, 0.695178, -0.216762, -0.626934, 0.276938]],
    down: [[-0.16361, -0.0308, -0.11027, 0.667373, 0.407028, 0.388952, 0.487501], [0.20291, -0.07071, -0.14367, 0.698118, -0.15453, -0.600835, 0.35742]],
    squat: [[-0.2245, 0.04329, -0.12785, 0.682534, 0.35706, 0.505717, 0.388466], [0.26162, 0.08082, -0.14383, 0.705185, -0.08524, -0.626699, 0.320463]],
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
const HILT = [-0.075, 0.09, 0.017, 0], TIP = [0.54, 0.685, 0.029, 0.05], WIDE = 0.55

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
        s.away = snap ? need : s.away + T.MathUtils.clamp(need - s.away, -dt * 1.8, dt * 6)

        spread(s)
        if (near > 0) s.arm.reach(dt, (hq, grip) => { hq.premultiply(wi).premultiply(part).premultiply(wq); chest.localToWorld(shift(chest.worldToLocal(grip))) })
        else s.arm.stop()
      }
    },
  }
}
