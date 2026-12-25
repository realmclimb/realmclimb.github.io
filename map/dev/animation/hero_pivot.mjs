import { pivot } from './hero_four_keys.mjs'

// 支撐解完後再分開兩腿。只解水平面，距離不足就保留殘差，不能為了追到錨點提高鞋底。
export function turningFeet(T, root) {
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion()
  const a = V(),
    b = V(),
    c = V(),
    knee = V(),
    p = V(),
    axis = V(),
    hint = V(),
    u = V(),
    w = V()
  const inv = Q(),
    rot = Q(),
    facing = Q(),
    up = V().set(0, 1, 0)
  const feet = ['Left', 'Right'].map((side) => root.getObjectByName('mixamorig' + side + 'Foot'))
  if (feet.some((f) => !f?.parent?.parent)) return null
  const shifts = [V(), V()],
    coast = V(),
    goal = V(),
    wanted = V()
  let previousWalk,
    transfer = 0
  let step = 0,
    mix = 0,
    last = 0
  function reset() {
    step = mix = last = 0
    previousWalk = undefined
    transfer = 0
    coast.set(0, 0, 0)
    for (const d of shifts) d.set(0, 0, 0)
  }
  function aim(bone, from, to) {
    bone.parent.getWorldQuaternion(inv).invert()
    rot.setFromUnitVectors(from.normalize().applyQuaternion(inv), to.normalize().applyQuaternion(inv))
    bone.quaternion.premultiply(rot).normalize()
    bone.updateWorldMatrix(true, false)
  }
  function place(foot, shift, angle, reserve = 0.001, incline=false) {
    const shin = foot.parent,
      thigh = shin.parent
    foot.getWorldQuaternion(facing)
    a.setFromMatrixPosition(thigh.matrixWorld)
    b.setFromMatrixPosition(shin.matrixWorld)
    c.setFromMatrixPosition(foot.matrixWorld)
    const l = a.distanceTo(b),
      r = b.distanceTo(c)
    axis.subVectors(c, a)
    const span = Math.max(axis.length(), l + r - reserve)
    const radius = Math.sqrt(Math.max(0, span * span - axis.y * axis.y))
    // 用原腿軸把彎曲方向平行搬到新腿軸，避免伸直附近直接投影讓膝蓋翻面。
    u.copy(axis).normalize()
    hint.subVectors(b, a)
    hint.addScaledVector(u, -hint.dot(u))
    axis.add(shift)
    // 夠不到下一個坡面落點時屈腿提腳，不能把腳掌橫拖回身體下方。
    if(incline)axis.y=Math.max(axis.y,-Math.sqrt(Math.max(0,span*span-axis.x*axis.x-axis.z*axis.z)))
    const scale = incline ? Math.min(1,span/(axis.length()||1)) : Math.min(1, radius / (Math.hypot(axis.x, axis.z) || 1))
    axis.x *= scale
    axis.z *= scale
    p.addVectors(a, axis)
    shift.subVectors(p, c)
    const d = axis.length()
    if (d < Math.abs(l - r) + 0.002) {
      shift.set(0, 0, 0)
      return
    }
    axis.divideScalar(d)
    hint.applyQuaternion(rot.setFromUnitVectors(u, axis))
    if (hint.lengthSq() < 1e-9) {
      shift.set(0, 0, 0)
      return
    }
    const x = (l * l - r * r + d * d) / (2 * d)
    knee
      .copy(a)
      .addScaledVector(axis, x)
      .addScaledVector(hint.normalize(), Math.sqrt(Math.max(0, l * l - x * x)))
    aim(thigh, u.subVectors(b, a), w.subVectors(knee, a))
    foot.updateWorldMatrix(true, false)
    aim(shin, u.setFromMatrixPosition(foot.matrixWorld).sub(knee), w.subVectors(p, knee))
    shin.getWorldQuaternion(inv).invert()
    foot.quaternion.copy(inv).multiply(rot.setFromAxisAngle(up, angle)).multiply(facing).normalize()
    foot.updateWorldMatrix(true, false)
  }
  // 步行最後一格的兩腿鎖點和重心殘差分開釋放，不改鞋底高度。
  function settle(dt, group) {
    if (!previousWalk) return reset()
    const fade = Math.exp(-dt * 14)
    let done = true
    for (let j = 0; j < 2; j++) {
      const shift = shifts[j].multiplyScalar(fade)
      shift.y=0
      if (shift.lengthSq() < 1e-8) continue
      feet[j].updateWorldMatrix(true, false)
      place(feet[j], shift, 0)
      done = false
    }
    coast.multiplyScalar(fade)
    root.position.add(u.copy(coast).applyQuaternion(inv.copy(group.quaternion).invert()).divide(group.scale))
    if (done && coast.lengthSq() < 1e-8) reset()
  }
  function apply(dt, group, steps, turn, moving, reversing, walk = false, slope = null) {
    // 切步後跑姿很快騰空，走姿則經過兩次雙腳承重。短暫將腿長以外的殘差分給重心。
    if (previousWalk !== undefined && previousWalk !== walk) transfer = walk ? 0.9 : 0.24
    else transfer = Math.max(0, transfer - dt)
    previousWalk = walk
    const rate = Math.abs(turn)
    if (moving) step = mix = last = 0
    else if (rate > 0.0005) {
      step += rate / 0.78
      last = Math.sign(turn)
      mix = Math.min(1, mix + dt * 12)
    } else mix = Math.max(0, mix - dt * 9)
    const frame = 10 * (step % 1),
      i = Math.floor(frame)
    const phase = T.MathUtils.lerp(pivot[i], pivot[i + 1], frame - i)
    const swing = last * mix * (step % 2 < 1 ? phase : 1 - phase) * 0.4 - last * mix * 0.2
    // 急轉會在單格反轉速度。若大腿已近伸直，剩下的制動距離交給重心，
    // 不向外拉長腿、也不位移角色的碰撞中心。離地時逐步收回。
    goal.set(0, 0, 0)
    let contacts = 0
    for (let j = 0; j < 2; j++) {
      const delta = steps[j],
        shift = shifts[j],
        foot = feet[j]
      if (moving) {
        if (delta.y) {
          shift.x -= delta.x
          shift.z -= delta.z
          wanted.copy(shift)
          shift.y=0;shift.clampLength(0, slope ? .14 : reversing ? 0.125 : transfer > 0 ? 0.063 : 0.042)
        } else shift.multiplyScalar(Math.exp(-dt * 20))
        if (shift.lengthSq() < 1e-8) continue
        // 走路承重時保留膝彎，不讓鎖腳在伸直極限上停住再突然屈膝。
        if(slope){
          foot.getWorldPosition(c)
          shift.y=slope(c.x+shift.x,c.z+shift.z)-slope(c.x,c.z)
        }else shift.y=0
        place(foot, shift, 0, slope ? .001 : walk && !reversing ? 0.015 : 0.001, !!slope)
        if (delta.y && (reversing || transfer > 0)) {
          goal.add(wanted.sub(shift))
          contacts++
        }
      } else {
        const angle = j ? swing : -swing
        foot.getWorldPosition(c)
        shift.subVectors(c, group.position)
        shift.y = 0
        u.copy(shift)
        shift.applyAxisAngle(up, angle * 0.3).sub(u)
        if (mix) place(foot, shift, angle)
        shift.set(0, 0, 0)
      }
    }
    if (contacts) {
      if (!reversing) coast.multiplyScalar(Math.exp(-dt * (walk ? 9 : 3)))
      coast
        .addScaledVector(goal.clampLength(0, dt * 3.6), 1 / contacts)
        .clampLength(0, reversing ? 0.088 : 0.12)
    } else coast.multiplyScalar(Math.exp(-dt * 19))
    if (coast.lengthSq() > 1e-9)
      root.position.add(
        u.copy(coast).applyQuaternion(inv.copy(group.quaternion).invert()).divide(group.scale),
      )
  }
  return {
    apply,
    settle,
    anchor(i, delta, surface) {
      feet[i].getWorldPosition(c)
      delta.y = 0
      delta.clampLength(0, .08)
      delta.y = surface(c.x + delta.x, c.z + delta.z) - surface(c.x, c.z)
      place(feet[i], delta, 0, .001, true)
      shifts[i].add(delta)
    },
    reset,
    get turning() {
      return mix > 0
    },
  }
}
