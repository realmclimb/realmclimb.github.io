// 蜜木獵弓的局部軸為 +Y 朝上、+Z 射出。AR1 的缺口為原點，+Z 向箭頭。
export function archer({ T, model, rig, focus, S }) {
  const { hero, bones: b } = model,
    { gear, R, L, center: C, place, basis } = rig
  const { arrow, bag, bow } = gear
  const V = T.Vector3,
    Q = T.Quaternion,
    X = new V(1, 0, 0),
    Y = new V(0, 1, 0),
    Z = new V(0, 0, 1)
  const a = new V(),
    v = new V(),
    d = new V(),
    q = new Q(),
    r = new Q(),
    h = new Q(),
    head = new V(),
    shot = new V()
  const f = new V(),
    nock = new V(),
    rest = new V(),
    n = new V(),
    quiverAxis = new V(),
    hand = new V(),
    qVector = new V(),
    target = new V(),
    slack = new V()
  const top = new V(),
    bottom = new V(),
    knot = new V(),
    baseArrow = new V()
  const rod = new T.CylinderGeometry(0.0018, 0.0018, 1, 7)
  const thread = new T.MeshBasicMaterial({ color: 0xedded0 })
  const strings = [new T.Mesh(rod, thread), new T.Mesh(rod, thread)]
  hero.add(...strings)
  const vertices = bow.children[0].children[0].geometry.attributes.position
  const original = new Float32Array(vertices.count * 2),
    scale = bow.children[0].children[0].scale
  const amount = new Float32Array(vertices.count)
  for (let i = 0; i < vertices.count; i++) {
    original[2 * i] = vertices.getX(i)
    original[2 * i + 1] = vertices.getY(i)
    amount[i] = S(0.21, 0.88, Math.abs(vertices.getY(i) * scale.y))
  }
  let previous = -1
  // 弓臂自握把以外才彎。掛點採兩端反曲角帽內緣的凹口，跟隨同一變形。
  function bend(amountDraw) {
    if (previous !== amountDraw) {
      for (let i = 0; i < amount.length; i++) {
        const w = amount[i] * amountDraw
        vertices.setXY(i, original[2 * i] + (w * 0.094) / scale.x, original[2 * i + 1] * (1 - w * 0.067))
      }
      vertices.needsUpdate = true
      previous = amountDraw
    }
    const depth = (-(0.148 + 0.174 + 0.094 * amountDraw) * 1.15) / 1.9
    const height = (0.878 * (1 - 0.067 * amountDraw) * 1.15) / 1.9
    top.set(0, height, depth).applyQuaternion(bow.quaternion).add(bow.position)
    bottom.set(0, -height, depth).applyQuaternion(bow.quaternion).add(bow.position)
  }
  function line(mesh, end) {
    mesh.position.lerpVectors(knot, end, 0.5)
    d.subVectors(knot, end)
    mesh.scale.y = d.length()
    mesh.quaternion.setFromUnitVectors(Y, d.normalize())
  }
  const gaze = [b.Neck, b.Head],
    parentInverse = new Q()
  function post(p) {
    const { key, t, pitch, lean, breath, phase } = p
    if (key === 'run') b.Spine1.rotateX(-0.13)
    // 轉回前方看箭路。原片胸口側向站位，不能讓視線也停在左方。
    const aim = p.aim ? 1 : S(0.05, 0.72, p.ready) * (1 - p.returning)
    b.Spine1.updateWorldMatrix(true, true)
    const orient = a.set(0, 0, 1).applyQuaternion(b.Head.getWorldQuaternion(q))
    let look = key === 'scan' ? 0.25 * Math.sin((2 * Math.PI * t) / p.seconds) : 0
    q.setFromUnitVectors(orient, v.set(look, 0.05 + pitch * 0.34, 1).normalize())
    const weight = key === 'idle' || key === 'walk' ? 0.34 : 0.84 + 0.125 * aim
    for (const bone of gaze) {
      bone.parent.getWorldQuaternion(r)
      h.identity().slerp(q, weight * 0.5)
      h.premultiply(parentInverse.copy(r).invert()).multiply(r)
      bone.quaternion.premultiply(h)
    }
    if (p.aim && key !== 'scan') {
      const leg = b.RightUpLeg
      const from = key === 'forward' ? 0.32 : 0.22
      const lift = S(from, 0.5, phase) * (1 - S(0.53, key === 'forward' ? 0.79 : 0.62, phase))
      leg.rotateX(-0.157 * lift)
      b.RightLeg.rotateX(0.27 * lift)
    }
    if (lean || pitch || breath) {
      // 胸廓沿世界橫軸向後。箭雨由軀幹承擔 35 度，其餘交給雙臂。
      const spine = b.Spine1
      spine.getWorldQuaternion(q)
      spine.rotateOnAxis(v.copy(X).applyQuaternion(q.invert()), -lean - (pitch * 35) / 40 + 0.026 * breath)
    }
  }
  const launch = new V(),
    bearing = new V()
  let distanceToBrace = 0,
    cached = ''
  const metrics = { draw: 0, contact: false }
  function capture(id) {
    launch.copy(arrow.position)
    distanceToBrace = launch.distanceTo(slack)
    bearing.copy(Z).applyQuaternion(arrow.quaternion)
    cached = id
  }
  function needs(id) {
    return id !== cached
  }
  function pose(p) {
    const { id, t, key, phase, returning, heavy, pitch, breath } = p
    const on = id.startsWith('bo-')
    for (const s of strings) s.visible = on
    if (!on) return
    const run = key === 'run',
      walk = key === 'walk' || key === 'back'
    const step = Math.sin(phase * 2 * Math.PI),
      bob = Math.cos(phase * 4 * Math.PI)
    const armed = !run && !walk && key !== 'idle' && key !== 'stow'
    const picking = key === 'take' || key === 'charge' || key === 'nock'
    const g = p.ready
    b.Head.getWorldPosition(head)
    // 背負點跟隨肩心，取箭道在右頭側以外，袋口朝上、稍向外。
    quiverAxis.set(-0.253 - 0.014 * step, 0.96, run ? 0.31 : 0.015).normalize()
    bag.position
      .copy(C)
      .add(
        v.set(
          -0.151 - 0.044 * (picking ? S(0, 0.16, g) : armed ? p.quick : 0),
          -0.115 + (run ? 0.037 : 0),
          -0.323 - (run ? 0.089 : 0) - (p.aim ? 0.047 : 0),
        ),
      )
    bag.quaternion.setFromUnitVectors(Y, quiverAxis)
    if (rig.bagPose) {
      rig.bagPose()
      quiverAxis.copy(Y).applyQuaternion(bag.quaternion)
    }
    const aim = armed ? (p.aim ? 1 : S(0.635, 1, g)) : 0
    const at = p.release > 0 ? t - p.release : -10
    const reach = key === 'stow' ? 1 - returning : aim * (1 - returning)
    const pull = aim * (1 - S(0, 0.072, at))
    const shake = breath * 0.006 + p.hold * 0.0025 * Math.sin(27 * t)
    const yaw = key === 'scan' ? 0.27 * Math.sin((t * 2 * Math.PI) / p.seconds) : 0
    const lift = armed
      ? (picking ? S(0.18, 0.746, g) : p.quick) * (1 - returning)
      : key === 'stow'
        ? 1 - returning
        : 0
    // 兩臂使用同一射線。把弓把向正前方送，弦與箭桿從臉的右側經過。
    shot.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))

    f.set(
      0.42 + (run ? 0.11 : key === 'back' ? 0.108 : 0) + 0.025 * step,
      -0.217 + (run ? 0.128 : 0) + 0.025 * bob,
      0.125 + (walk ? 0.125 * step : run ? 0.102 * step : 0.01 * step),
    )
    const carry = key === 'idle' || key === 'stow' || picking || p.release > 0
    const tilt = (run ? -0.95 : walk ? -0.78 : !run && !walk ? 0.27 : -0.48) + 0.06 * step
    bow.quaternion
      .setFromAxisAngle(X, tilt * (1 - lift) - pitch + (!run && !walk ? 0.07 : 0) * Math.sin(lift * Math.PI))
      .multiply(
        q.setFromAxisAngle(
          Z,
          (!run && !walk ? -0.084 : -0.27) * (1 - lift) -
            (carry ? 0.75 * (1 - S(0, 0.61, lift)) : 0) -
            0.29 * Math.sin(Math.PI * lift),
        ),
      )
    bow.quaternion.premultiply(
      q.setFromAxisAngle(Y, yaw + (run || walk ? 0 : 1) * (0.28 * (1 - S(0.68, 1, lift)))),
    )
    // 低持弓跟著步伐。拉滿時固定箭台的相對高度，保留呼吸和後座。
    v.set(
      0.087 - 0.222 * reach + shot.x * 0.48,
      -0.095 + 0.026 * reach + shake + 0.487 * shot.y,
      0.557 + 0.036 * reach - 0.032 * p.recoil - 0.54 * (1 - Math.cos(pitch)),
    )
    if (!run && !walk) {
      f.set(-0.147 + (carry ? 0.105 * (1 - S(0, 0.64, lift)) : 0), -0.283 + 0.016 * bob, 0.486)
    }
    f.lerp(v, lift).add(C)
    f.z += 0.05 * Math.sin(lift * Math.PI)
    if (key === 'scan') bow.quaternion.premultiply(q.setFromAxisAngle(X, 0.24))
    const gripAxis = a.copy(Y).applyQuaternion(bow.quaternion)
    basis(h, gripAxis, v.set(0.18, -0.23, 1), !run && !walk ? -0.37 : -0.37)
    place(L, f, h, 1, !run && !walk ? 0.49 : 0.15)
    bow.position.copy(f)
    bend(pull)
    rest
      .set(
        rig.bagPose ? -0.031 : -0.05,
        rig.bagPose
          ? 0.111 +
              (key === 'rain' ? 0.025 : key === 'scan' ? 0.041 : 0) +
              (picking ? 0.032 : 0.101) * (1 - p.quick) +
              0.028 * Math.abs(pitch)
          : 0.068,
        0,
      )
      .applyQuaternion(bow.quaternion)
      .add(f)
    // 弦中點落在箭台下方一個握把半徑之內。
    slack.lerpVectors(bottom, top, 0.564)
    const nocked = S(0.61, 0.73, g)
    const onString = armed ? (picking ? nocked : p.quick) : 0
    knot.copy(slack)
    if (armed) {
      target.set(head.x - 0.232, C.y - 0.017 + shake - 0.065 * Math.sin(pitch), C.z + 0.092 - 0.066 * heavy)
      if (pitch) target.z -= 0.032 * Math.sin(pitch)
      if (p.aim) target.z += 0.085
      if (yaw) target.x -= 0.052 * Math.sin((t * 2 * Math.PI) / p.seconds)
      knot.lerp(target, Math.max(pull * onString, 0.35 * onString * (1 - S(0, 0.04, at))))
      if (at > 0)
        knot.z += 0.026 * Math.sin((at - 0.072) * 84) * S(0.072, 0.091, at) * (1 - S(0.091, 0.24, at))
    }
    // 取箭時同一支箭沿袋軸抽出。握點先在箭羽下，再滑到箭尾。
    const take = picking ? S(0.07, 0.225, g) : 0,
      pick = picking ? S(0.215, 0.445, g) : 0
    const sweep = S(0.441, 0.666, g)
    nock.copy(knot)
    d.subVectors(rest, knot).normalize()
    if (!armed || (picking && g < 0.73)) {
      baseArrow.copy(bag.position).addScaledVector(quiverAxis, 0.456 + 0.55 * pick)
      // 先讓箭尖離開袋口，再從右邊繞到前方。
      nock.copy(baseArrow).lerp(a.copy(C).add(v.set(-0.387, 0.074, 0.326)), sweep)
      nock.lerp(knot, nocked)
      const m = S(0.442, 0.64, g)
      d.copy(quiverAxis)
        .negate()
        .lerp(v.set(-0.44, -0.28, 0.96), m)
        .normalize()
      // 箭尖清出袋口再轉到右側，避開後腦與披肩。
      if (rig.bagPose) {
        d.x -= 0.23 * S(0.406, 0.473, g) * (1 - S(0.512, 0.592, g))
        d.normalize()
      }
      d.lerp(v.subVectors(rest, knot).normalize(), nocked).normalize()
    } else if (!picking && p.quick < 1) {
      nock.lerp(a.set(C.x - 0.27, C.y - 0.185, C.z + 0.182), 1 - p.quick)
      d.lerp(v.set(0.42, -0.26, 0.866), 1 - p.quick).normalize()
    }
    if (key === 'stow' || !armed) {
      nock.copy(bag.position).addScaledVector(quiverAxis, 0.456)
      d.copy(quiverAxis).negate()
    }
    const pinch = picking
      ? (0.084 + 0.481 * pick - 0.28 * S(0.434, 0.509, g)) * (1 - S(0.453, 0.68, g)) + 0.025
      : 0.025
    hand.copy(nock).addScaledVector(d, pinch)
    const after = S(0, 0.14, at)
    if (at > 0) hand.lerp(a.copy(target).add(v.set(-0.057, 0.022, -0.129)), S(0, 0.087, at))
    const standby = a
      .copy(C)
      .add(
        v.set(
          -0.348 + 0.016 * step,
          -0.31 + 0.016 * bob,
          0.112 - (run ? 0.166 : walk ? 0.139 : 0.023) * step,
        ),
      )
    if (!armed) hand.copy(standby)
    else if (picking && g < 0.225) {
      hand.lerp(standby, 1 - take)
      hand.x -= 0.183 * Math.sin(take * Math.PI)
      hand.y += 0.197 * Math.sin(take * Math.PI)
    } else if (returning) hand.lerp(standby, returning)
    // 勾弦採半握，放箭後鬆指，沿臉側向後帶。
    const reachBack = picking ? take * (1 - S(0.438, 0.65, g)) : 0
    r.setFromAxisAngle(X, 1.17 - reachBack * 2.15).multiply(q.setFromAxisAngle(Z, 0.26 + 0.45 * reachBack))
    if (rig.bagPose && armed) {
      // 勾弦用食指前緣。掌心留在尾槽後方，抽箭時手從箭袋外側向箭桿靠近。
      const tilt = 1 - S(0.42, 0.68, g)
      const offset = picking ? tilt : 0

      const side = a.set(1, 0, 0).applyAxisAngle(Y, yaw)
      const along = v.set(0, 1, 0).applyAxisAngle(X, -pitch)
      rig.basis(r, along, qVector.copy(shot).addScaledVector(side, offset))
      if (at > 0) {
        const pull = S(0, 0.126, at)
        hand.addScaledVector(d, -0.045 * (1 - pull))
        hand.z += 0.089 * (1 - pull)
        hand.x -= (0.019 + 0.089 * pull) * (1 - returning)
      }
      if (at <= 0) {
        hand.z += 0.089 * (1 - offset) * (picking ? take : 1)
        hand.x -= 0.019 * (1 - offset) * (picking ? take : 1)
        if (offset > 0) hand.addScaledVector(side, -0.024 * offset * take)
        hand.addScaledVector(d, -pinch * (picking ? take : 1) * (1 - offset))
        hand.x -= offset * (0.035 + 0.02 * S(0.25, 0.47, g))
      }
    }
    if (rig.bagPose && picking) hand.x -= 0.188 * S(0.382, 0.478, g) * (1 - S(0.564, 0.639, g))
    place(
      R,
      hand,
      r,
      armed ? 0.29 + 0.47 * (picking ? take : 1) * (1 - after) : 0.24,
      1.22 + 0.25 * reachBack,
      0.06 + 0.57 * reachBack,
    )
    if (armed && at < 0 && g < 0.73 && picking) {
      // 以實際手骨為準，遠離頭髮的過肩段不把箭留在空中。
      nock.lerp(v.copy(hand).addScaledVector(d, -pinch), S(0.405, 0.44, g))
      if (rig.bagPose) {
        const sweep = S(0.423, 0.61, g)
        const lateral = a.set(0, 1, 0).cross(d)
        if (lateral.lengthSq() > 1e-6) lateral.normalize()
        nock.x += 0.065 * (1 - sweep) * S(0.405, 0.44, g)
        // 箭尾先往袋口後方抽，再從右腕外側繞到前方，最後回到弦槽。
        nock.x -= 0.252 * S(0.401, 0.464, g) * (1 - S(0.549, 0.632, g))
        nock.z -= 0.13 * S(0.391, 0.43, g) * (1 - S(0.45, 0.497, g))
        nock.z += 0.116 * S(0.49, 0.573, g) * (1 - S(0.59, 0.642, g))
        nock.addScaledVector(lateral, 0.067 * sweep * (1 - S(0.61, 0.724, g)))
        nock.lerp(hand, S(0.607, 0.714, g))
        nock.z += 0.024 * S(0.59, 0.652, g) * (1 - S(0.67, 0.728, g))
      }
    }
    if (rig.bagPose && armed && at <= 0 && !picking && p.quick < 1) {
      nock.copy(hand)
      d.subVectors(rest, nock).normalize()
      knot.copy(hand)
    }
    if (armed && g >= 0.73 && at <= 0 && p.quick >= 1) {
      // 用可達的扣弦點反算弦折角，超過臂長時不把箭尾留在指尖外。
      knot.copy(hand).addScaledVector(d, rig.bagPose ? 0 : -pinch)
      nock.copy(knot)
      d.subVectors(rest, knot).normalize()
    }
    focus.copy(armed ? hand : f)
    arrow.position.copy(nock)
    arrow.quaternion.setFromUnitVectors(Z, d)
    if (at > 0) {
      // 以放箭格固定起點與軸向。弦在第一段推箭，回到原長後才分離。
      const push = 0.064
      const length = distanceToBrace
      const distance = length * (at < push ? (at / push) ** 2 : (2 * at) / push - 1)
      arrow.position.copy(launch).addScaledVector(bearing, distance)
      if (at < push) knot.copy(arrow.position).lerp(slack, S(0.044, push, at))
      arrow.position.y -= 1.75 * Math.max(0, at - push) ** 2
      arrow.quaternion.setFromUnitVectors(Z, bearing)
      arrow.visible = distance < 3
    }
    metrics.flex = pull
    metrics.draw = rest.distanceTo(knot)
    metrics.contact = armed && g >= 0.73 && at <= 0 && onString > 0.999
    line(strings[0], top)
    line(strings[1], bottom)
  }
  // 試裝調整握把後同步未開弓的頂點，避免第一次拉弦時換回舊握把。
  function refit() {
    const a = bow.children[0].children[0].geometry.attributes.position
    vertices.array.set(a.array)
    bow.children[0].children[0].geometry.setAttribute('position', vertices)
    for (let i = 0; i < vertices.count; i++) {
      original[2 * i] = vertices.getX(i)
      original[2 * i + 1] = vertices.getY(i)
    }
    previous = -1
  }
  return { refit, post, pose, needs, capture, knot, rest, top, bottom, strings, metrics, hand, shot }
}
