import { swordArm } from './sword_arm.mjs'
// 雙刀背在腰後：方向與左右配置照舊，只收到貼身。腰後的外皮跟著骨盆動，刀也跟骨盆走，走跑翻滾時間隙才不會忽大忽小。
// 骨盆座標（公尺、四元數），[右刀, 左刀]。腰臀的外皮在走、跑、翻滾時鼓起的地方不同，各量一組，換動作時平滑過渡
const POSES = {
  m: {
    stand: [[-0.20438, 0.05642, -0.13136, 0.683914, 0.323012, 0.568676, 0.323313], [0.15536, 0.10821, -0.12522, 0.770951, -0.179469, -0.542128, 0.281997]],
    walk: [[-0.19451, 0.0323, -0.14418, 0.682581, 0.321185, 0.570007, 0.325601], [0.13035, 0.09385, -0.11592, 0.800879, -0.218464, -0.518515, 0.20496]],
    run: [[-0.25807, 0.10473, -0.16133, 0.619038, 0.274534, 0.618498, 0.3986], [0.21477, 0.11737, -0.09563, 0.747008, -0.275766, -0.54952, 0.252905]],
    roll: [[-0.24428, 0.07964, -0.11403, 0.681842, 0.295269, 0.590934, 0.314173], [0.21818, 0.14401, -0.10973, 0.706172, -0.231165, -0.599843, 0.296769]],
    swim: [[-0.22989, 0.09122, -0.11116, 0.675017, 0.324832, 0.582151, 0.316128], [0.1213, 0.13389, -0.13817, 0.761, -0.154398, -0.574148, 0.259605]],
  },
  f: {
    stand: [[-0.25805, 0.00806, -0.14109, 0.618617, 0.314352, 0.567572, 0.443122], [0.2898, 0.00392, -0.18675, -0.627001, 0.196829, 0.642937, -0.393394]],
    walk: [[-0.24427, -0.02135, -0.19104, 0.595793, 0.27324, 0.589044, 0.472649], [0.30524, -0.01282, -0.22354, -0.6161, 0.179174, 0.639224, -0.423923]],
    run: [[-0.23326, 0.02306, -0.19031, 0.589444, 0.273445, 0.574502, 0.497726], [0.28925, 0.0536, -0.19183, -0.649482, 0.135976, 0.668269, -0.336303]],
    roll: [[-0.23975, 0.0057, -0.15013, 0.610544, 0.3032, 0.588433, 0.434801], [0.2523, 0.01851, -0.22128, -0.597539, 0.16409, 0.637214, -0.458235]],
    swim: [[-0.25747, -0.01631, -0.16154, 0.600279, 0.321059, 0.586384, 0.439021], [0.28229, 0.00343, -0.22478, -0.615877, 0.169049, 0.626132, -0.447299]],
  },
}

const SEATS = ['stand', 'walk', 'run', 'roll', 'swim']
const seatOf = (n) => (n === 'MH_RUN' ? 2 : n === 'MH_WALK' ? 1 : /^Dodge/.test(n) ? 3 : /^Swim/.test(n) ? 4 : 0)

// 走跑時手會往後擺到刀柄旁邊：整條手臂從肩膀微微往外張，手腕手肘的角度都不變。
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
    return { o, seats, old, inv: old.q.clone().invert(), now: { p: V(), q: Q() }, turn: Q(), part: Q(),
      away: 0, hand: bones[s + 'Hand'], fore: bones[s + 'ForeArm'], bone: bones[s + 'Arm'], side: i ? 1 : -1, arm: swordArm(T, ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((b) => bones[s + b]), { tight: true, left: !!i }) }
  })
  const mix = SEATS.map((_, k) => +!k)
  const spots = SPOTS.map(() => V()), v = V(), way = V(), axis = V(), hub = V(), qa = Q(), qb = Q(), FRONT = V().set(0, 0, 1)
  // 兩腿一起彎（深蹲、踩陡坡）時臀部會往後頂出來：回傳較直那條腿的彎度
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
  return {
    restore() {}, // 刀與手臂每格都由播放器重寫，不必還原
    update(dt, p, n, snap) {
      const at = seatOf(n)
      mix.forEach((m, k) => { mix[k] = snap ? +(k === at) : m + ((k === at) - m) * (1 - Math.exp(-dt / 0.1)) })
      // 手伸到刀柄之前逐漸改去新的位置；握住之後慢慢回到原本的路
      const near = p < grab ? T.MathUtils.smoothstep(p, 0.02, grab * 0.86) : 1 - T.MathUtils.smoothstep(p, grab + 0.05, grab + 0.36)
      if (p >= 1 || !near && p > 0 && p >= grab) { for (const s of sets) s.arm.stop(); return }
      chest.updateWorldMatrix(true, true); hips.updateWorldMatrix(true, false)
      toChest.copy(chest.matrixWorld).invert().multiply(hips.matrixWorld)
      chest.getWorldQuaternion(wq); wi.copy(wq).invert()
      const crouch = mix[0] * T.MathUtils.smoothstep(squat(), 0.35, 1)
      for (const [i, s] of sets.entries()) {
        const { o, seats, old, now, turn, part } = s
        spare.set(0, 0, 0); now.q.set(0, 0, 0, 0)
        seats.forEach(({ p, q }, k) => { spare.addScaledVector(p, mix[k]); for (const c of 'xyzw') now.q[c] += q[c] * mix[k] })
        spare.z -= 0.012 * (1 - mix.reduce((a, m) => a + m * m, 0)) // 兩組之間的中途略往後讓，換動作時不擦到身體
        spare.z -= 0.035 * crouch
        o.matrix.compose(spare, now.q.normalize(), one).premultiply(toChest).decompose(now.p, now.q, spare)
        turn.copy(now.q).multiply(s.inv); if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
        part.copy(none).slerp(turn, near)
        const shift = (v) => v.sub(old.p).applyQuaternion(part).add(old.p).addScaledVector(spare.subVectors(now.p, old.p), near)
        if (held(i)) { shift(o.position); o.quaternion.premultiply(part) }
        else { o.position.copy(now.p); o.quaternion.copy(now.q) }
        o.updateMatrixWorld(true)
        // 張開要快、收回要慢，走路時手臂才不會一開一合
        const need = p < grab * 0.8 && !held(i) ? room(s, sets[1 - i]) * (1 - T.MathUtils.smoothstep(p, grab * 0.45, grab * 0.8)) : 0
        s.away = snap ? need : s.away + T.MathUtils.clamp(need - s.away, -dt * (p > 0 ? 1.8 : 0.12), dt * 1.8)

        spread(s)
        if (near > 0) s.arm.reach(dt, (hq, grip) => { hq.premultiply(wi).premultiply(part).premultiply(wq); chest.localToWorld(shift(chest.worldToLocal(grip))) })
        else s.arm.stop()
      }
    },
  }
}
