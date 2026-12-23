// 在顯示層套用單手劍的換邊曲線。母骨座標每格重算，從任何朝向切入都走角色的外側。
import { first, second, brace, retain, lift } from './hero_turns.mjs'

function sample(track, time) {
  const x = Math.min(track.length - 1, Math.max(0, time))
  const i = Math.floor(x)
  return track[i] + (track[Math.min(i + 1, track.length - 1)] - track[i]) * (x - i)
}

export function swordLinks(T, root) {
  const arm = root.getObjectByName('mixamorigRightArm')
  const fore = root.getObjectByName('mixamorigRightForeArm')
  const hand = root.getObjectByName('mixamorigRightHand')
  if (!arm || !fore || !hand) return null
  const rev = new T.Quaternion(),
    delta = rev.clone(),
    frame = rev.clone(),
    wrist = rev.clone()
  const axis = new T.Vector3(),
    upper = rev.clone(),
    lower = rev.clone()
  let run = 0,
    carry = 0,
    swing,
    recorded = false,
    wind = false
  function turn(node, rad, forward = false) {
    if (!rad) return
    root.parent.getWorldQuaternion(frame)
    node.parent.getWorldQuaternion(rev).invert().multiply(frame)
    axis.set(0, forward ? 0 : 1, forward ? 1 : 0).applyQuaternion(rev)
    node.quaternion.premultiply(delta.setFromAxisAngle(axis, rad)).normalize()
  }
  // 刀刃離開頭部要先抬前臂，腕只負責調劍尖方向。補償肘與腕轉軸間的距離。
  function raise(rad) {
    turn(fore, rad * 0.73, true)
    turn(hand, rad * 0.44, true)
  }
  function reset() {
    swing = null
    run = carry = 0
    recorded = wind = false
  }
  function play(dt, c, name, hold) {
    if (c.weaponFX || c.sword?.parent !== hand || c.sword.userData.pick || c.dead || c.cast || c.dodge)
      return reset()
    const a = c.atk
    const running = !a && !c.hurt && !c.guard && !c.charge && name === 'MH_RUN'
    if (running) {
      run = Math.min(1, run + 15 * dt)
      hand.updateWorldMatrix(true, false)
      const dy = hand.matrixWorld.elements[13] - arm.matrixWorld.elements[13]
      carry = T.MathUtils.smoothstep(run, 0, 1) * T.MathUtils.smoothstep(dy, -0.29, -0.1)
      raise(lift[0] * carry)
      turn(arm, -0.078 * (1 - T.MathUtils.smoothstep(dy, -0.285, -0.15)) * run, true)
    } else {
      run = 0
      if (a?.code === 12 && name === 'MH_JUMP') raise(sample(lift, a.t * 60) * carry)
      else if (name === 'MH_WALK' && !a && carry) {
        carry = Math.max(0, carry - dt * 12)
        raise(lift[0] * carry)
      } else carry = 0
    }
    const early = a?.code === 0 && name === 'MH_A1' && a.t < a.hit
    if (early) turn(arm, sample(first, a.t * 60))
    if (a?.code === 1 && name === 'MH_A2' && a.t > a.hit) turn(arm, sample(second, 60 * (a.t - a.hit) - 1))
    if (wind && Number.isFinite(c.hurt?.t)) {
      const at = c.hurt.t * 60 - 1
      turn(arm, sample(retain, at))
      turn(fore, sample(brace, at))
      // 受擊後前三格保留部分出刀慣性。低幀率使用等效時間常數。
      const trail = Math.pow(0.4, dt * 60) * T.MathUtils.clamp(1 - at / 3, 0, 1)
      arm.quaternion.slerp(upper, trail)
      fore.quaternion.slerp(lower, trail)
      hand.quaternion.slerp(wrist, trail)
    }
    if (!c.hurt) wind = early
    // 命中格保留原軌道。只平順同一招的回腕及接招，停頓期間保持上一格。
    if (recorded && a && Number.isFinite(a.hit)) {
      if (hold) hand.quaternion.copy(wrist)
      else if (a.t < a.hit - 0.04 || (a.done && a === swing && a.t >= a.hit + dt)) {
        hand.quaternion.rotateTowards(wrist, Math.max(0, wrist.angleTo(hand.quaternion) - dt * 18))
      }
    }
    upper.copy(arm.quaternion)
    lower.copy(fore.quaternion)
    wrist.copy(hand.quaternion)
    swing = a
    recorded = true
  }
  return { play, reset }
}

// 入水、划水停下、踩水再起游與上岸，保留進入下一姿勢時的動量。離水後先混合再求腳底。
export function waterLinks(T, skin) {
  const items = skin.skeleton.bones
    .filter((b) => /Hips$|Leg$|Arm$|Spine\d?$|Head$/.test(b.name))
    .map((b) => ({ q: b.quaternion, before: new T.Quaternion(), last: new T.Quaternion() }))
  const hips = skin.skeleton.bones.find((b) => b.name.endsWith('Hips'))
  let wet = false,
    active = false,
    elapsed = 0,
    previous = '',
    height = 0,
    rawHeight = 0
  function restore() {
    if (active) {
      for (const b of items) b.q.copy(b.before)
      if (hips) hips.position.y = rawHeight
    }
    active = false
  }
  function reset() {
    restore()
    previous = ''
    wet = false
    elapsed = 0
  }
  function play(dt, swim, name) {
    if (!swim && !wet && elapsed <= 0) {
      for (const b of items) b.last.copy(b.q)
      height = hips?.position.y || 0
      previous = name
      return
    }
    if (swim !== wet) elapsed = 0.44
    const blend = previous ? Math.exp(-dt * 38) * (swim ? 1 : T.MathUtils.smoothstep(elapsed, 0, 0.15)) : 0
    if (hips) {
      rawHeight = hips.position.y
      height = hips.position.y = T.MathUtils.lerp(rawHeight, height, blend)
    }
    active = true
    for (const b of items) {
      b.before.copy(b.q)
      if (blend) b.q.slerp(b.last, blend)
      b.last.copy(b.q)
    }
    wet = swim
    previous = name
    elapsed = Math.max(0, elapsed - dt)
    if (!wet && !elapsed) previous = ''
  }
  return { play, restore, reset }
}
