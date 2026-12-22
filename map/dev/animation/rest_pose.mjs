// 只在顯示層調整姿態。以本格已解好的腕關節為支點，保留腳掌位置與方向。
import clips from './rest_clips.mjs'
import { ease } from './timing.mjs'
export function restPose(T, m, clip, skin) {
  const pig = m.sp === 'boar',
    rig = m.g,
    get = (n) => rig.getObjectByName(n)
  const back = get('spine2'),
    neck = get(pig ? 'neck_01' : 'neck1'),
    lower = get(pig ? 'neck1' : 'neck2'),
    head = get('head'),
    chest = get('chest')
  const up = new T.Vector3(0, 1, 0),
    xyz = new T.Vector3(),
    p = new T.Vector3(),
    q = new T.Quaternion(),
    parent = new T.Quaternion(),
    inv = new T.Quaternion(),
    world = new T.Quaternion()
  const limbs = ['L', 'R'].map((s) => ({
    top: get((pig ? 'clavicle' : 'frontUpr') + s),
    mid: get('frontLwr' + s),
    end: get('frontHorselink' + s),
    pos: new T.Vector3(),
    clavPos: new T.Vector3(),
    pole: new T.Vector3(),
    rot: new T.Quaternion(),
    hind: get('rearLeg' + s + '_01'),
    knee: get('rearLwr' + s),
    hock: get('rearHorselink' + s),
    rear: get('rearToe' + s),
    paw: get('frontToe' + s),
  }))
  const chain = [back, neck, lower, head],
    touched = [...chain, chest]
  for (const l of limbs)
    touched.push(l.top, l.mid, l.end, ...(pig ? [l.hind, l.knee, l.hock] : [l.top.parent]))
  const saved = touched.map(() => new T.Quaternion())
  // 由實際鼻尖的四個蒙皮權重取樣，包含個體縮放。
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  let nose = 0
  for (let i = 1; i < position.count; i++) if (position.getZ(i) > position.getZ(nose)) nose = i
  const probes = []
  for (let j = 0; j < 4; j++) {
    const k = skinIndex.array[4 * nose + j],
      w = skinWeight.array[4 * nose + j]
    if (w)
      probes.push({
        b: skin.skeleton.bones[k],
        w: w / 255,
        point: new T.Vector3()
          .fromBufferAttribute(position, nose)
          .applyMatrix4(skin.bindMatrix)
          .applyMatrix4(skin.skeleton.boneInverses[k]),
      })
  }
  function reach(weight, floor) {
    if (weight <= 0) return
    p.set(0, 0, 0)
    for (const v of probes) {
      v.b.updateWorldMatrix(true, false)
      p.addScaledVector(xyz.copy(v.point).applyMatrix4(v.b.matrixWorld), v.w)
    }
    back.getWorldPosition(A)
    xyz.subVectors(p, A).applyQuaternion(inv.copy(world).invert())
    // 短暫停步快速嗅兩次，其餘先嗅兩下，再抬頭、重探。
    const pause =
      m.restFor > 1.2
        ? 0.036 * Math.exp(-(((phase - 0.385) / 0.045) ** 2)) +
          0.17 * Math.exp(-(((phase - 0.635) / 0.062) ** 2))
        : 0.068 * Math.exp(-(((phase - 0.43) / 0.063) ** 2)) +
          0.12 * Math.exp(-(((phase - 0.655) / 0.065) ** 2))
    const ground =
      floor && Math.abs(floor(rig.position.x, rig.position.z) - m.y) < 0.04 ? floor(p.x, p.z) : m.y
    const h = ground + 0.052 + pause - A.y
    const pitch =
      Math.atan2(xyz.y, xyz.z) - Math.asin(Math.max(-1, Math.min(1, h / Math.hypot(xyz.y, xyz.z))))
    applyWorld(
      back,
      q.setFromAxisAngle(
        axis.set(1, 0, 0).applyQuaternion(world),
        weight * Math.max(-0.4, Math.min(0.24, pitch)),
      ),
    )
  }
  const idle = clips[m.sp + '_idle'],
    bend = clips[m.sp + '_sniff']
  let changed = false,
    amount = 0,
    phase = 0,
    smell = 0,
    stagger = 0,
    fall = 0,
    previous = -1
  function restore() {
    if (!changed) return
    for (let i = 0; i < saved.length; i++) touched[i].quaternion.copy(saved[i])
    if (stagger) for (const l of limbs) l.top.parent.position.copy(l.clavPos)
    changed = false
  }
  function applyWorld(b, turn) {
    b.parent.getWorldQuaternion(parent).invert()
    b.quaternion.premultiply(inv.copy(parent).multiply(turn).multiply(parent.invert())).normalize()
  }
  const A = new T.Vector3(),
    B = new T.Vector3(),
    C = new T.Vector3(),
    ab = new T.Vector3(),
    bc = new T.Vector3(),
    axis = new T.Vector3(),
    knee = new T.Vector3(),
    side = new T.Vector3()
  function pin(l) {
    l.top.getWorldPosition(A)
    l.mid.getWorldPosition(B)
    l.end.getWorldPosition(C)
    ab.subVectors(B, A)
    bc.subVectors(C, B)
    axis.subVectors(l.pos, A)
    const a = ab.length(),
      b = bc.length(),
      d = Math.max(Math.abs(a - b) + 1e-5, Math.min(axis.length(), a + b - 1e-5))
    axis.normalize()
    const h = (a * a - b * b + d * d) / (2 * d)
    side.copy(l.pole).addScaledVector(axis, -l.pole.dot(axis)).normalize()
    knee
      .copy(A)
      .addScaledVector(axis, h)
      .addScaledVector(side, Math.sqrt(Math.max(0, a * a - h * h)))
    applyWorld(l.top, q.setFromUnitVectors(ab.normalize(), xyz.subVectors(knee, A).normalize()))
    l.mid.getWorldPosition(B)
    l.end.getWorldPosition(C)
    applyWorld(
      l.mid,
      q.setFromUnitVectors(bc.subVectors(C, B).normalize(), xyz.subVectors(l.pos, B).normalize()),
    )
    l.mid.getWorldQuaternion(parent).invert()
    l.end.quaternion.copy(parent).multiply(l.rot)
  }
  const tip = get('tail_07'),
    tail = get('tail1')
  function drop(top, end, target, w) {
    top.getWorldPosition(A)
    end.getWorldPosition(B)
    ab.subVectors(B, A)
    const h = target - B.y
    if (h >= 0 || ab.lengthSq() < 1e-7) return
    axis.copy(ab)
    axis.y = 0
    const dy = Math.max(-ab.length() * 0.93, ab.y + h)
    axis.setLength(Math.sqrt(Math.max(0, ab.lengthSq() - dy * dy)))
    axis.y = dy
    q.setFromUnitVectors(ab.normalize(), axis.normalize())
    q.slerp(identity, 1 - w)
    applyWorld(top, q)
  }
  const identity = new T.Quaternion()
  if (!pig) {
    touched.push(tail)
    saved.push(new T.Quaternion())
  }
  function show(dt, frame, fade, floor) {
    const c = m.cb,
      fresh = previous !== frame - 1
    previous = frame
    const rest =
      c.st === 'roam' && !c.agg && !c.returning && m.st === 'idle' && !m.net?.follow && (m.va || 0) < 0.3
    const sniff = rest && m.restFor && !m.graze && (pig || m.restSide > 0)
    if (sniff) phase = 1 - m.t / m.restFor
    amount = fresh ? +rest : Math.min(1, Math.max(0, amount + dt * (rest ? 5 : -11)))
    smell = sniff ? 1 : fresh ? 0 : Math.max(0, smell - 11 * dt)
    stagger =
      !pig && c.st === 'stag' && c.stagD >= 0.35
        ? ease(c.t / 0.13) * (1 - ease((c.t - c.stagD + 0.14) / 0.14))
        : 0
    fall = c.st === 'dead' ? ease((c.t - 0.38) / 0.53) : 0
    if (!amount && !stagger && !fall) return
    for (let i = 0; i < saved.length; i++) saved[i].copy(touched[i].quaternion)
    changed = true
    if (amount || stagger) {
      for (const l of limbs) {
        l.end.getWorldPosition(l.pos)
        l.end.getWorldQuaternion(l.rot)
        // 用原片的肘面，避免肩胛越過腕部時解到另一側。
        l.top.getWorldPosition(A)
        l.mid.getWorldPosition(B)
        axis.subVectors(l.pos, A).normalize()
        l.pole.subVectors(B, A)
        l.pole.addScaledVector(axis, -l.pole.dot(axis)).normalize()
      }
      if (amount) {
        const down = smell * ease(phase / 0.29) * ease((1 - phase) / 0.22)
        for (const b of chain) {
          // 灰狼平常已改用站直的原片（M_wolf_rest），只補一點抬頭
          clip(b, idle[b.name], 0.99999, fade * ease(amount) * (1 - down) * (pig ? 1 : 0.3))
          clip(b, bend[b.name], phase, fade * smell * ease(amount))
        }
        rig.getWorldQuaternion(world)
        reach(fade * smell * ease(amount) * ease((phase - 0.17) / 0.12) * ease((0.87 - phase) / 0.11), floor)
        if (!pig)
          for (const l of limbs) {
            l.top.getWorldPosition(A)
            const gap = xyz.subVectors(l.pos, A).applyQuaternion(inv.copy(world).invert()).z
            applyWorld(
              l.top.parent,
              q.setFromAxisAngle(
                axis.set(1, 0, 0).applyQuaternion(world),
                -Math.min(0.43, Math.max(-0.25, gap * 1.8)) * fade * ease(amount),
              ),
            )
          }
      }
      if (stagger) {
        rig.getWorldQuaternion(world)
        neck.getWorldPosition(p)
        head.getWorldPosition(xyz).sub(p).applyQuaternion(inv.copy(world).invert())
        const angle = Math.atan2(xyz.x, xyz.z),
          turn = Math.max(-0.8, Math.min(0.8, angle)) * stagger * fade
        up.set(0, 1, 0).applyQuaternion(world)
        // 失衡時胸廓在肩胛之間轉。抵消胸廓對肩胛的局部變換，避免伸直的肘穿過 IK 奇點。
        const rotation = world.copy(chest.quaternion)
        applyWorld(chest, q.setFromAxisAngle(up, turn * 0.16))
        q.copy(chest.quaternion).invert().multiply(rotation)
        for (const l of limbs) {
          const clav = l.top.parent
          l.clavPos.copy(clav.position)
          clav.position.applyQuaternion(q)
          clav.quaternion.premultiply(q)
        }
        applyWorld(neck, q.setFromAxisAngle(up, -turn * 0.53))
        applyWorld(lower, q.setFromAxisAngle(up, -turn * 0.39))
        applyWorld(head, q.setFromAxisAngle(up, -turn * 0.15))
      }
      if (amount) for (const l of limbs) pin(l)
    }
    if (fall && pig) {
      const l = limbs[0].top.getWorldPosition(A).y > limbs[1].top.getWorldPosition(B).y ? limbs[0] : limbs[1]
      const t = Math.min(0.99999, fall),
        lie = clips.boar_lie
      clip(l.mid, lie.frontLwrR, t, fade)
      clip(l.end, lie.frontHorselinkR, t, fade)
      clip(l.knee, lie.rearLwrR, t, fade)
      clip(l.hock, lie.rearHorselinkR, t, fade)
      drop(l.top, l.paw, m.y + 0.265, fade * fall)
      drop(l.hind, l.rear, m.y + 0.255, fade * fall)
    } else if (fall) drop(tail, tip, m.y + 0.155, fade * ease((c.t - 0.5) / 0.48))
  }
  return { show, restore }
}
