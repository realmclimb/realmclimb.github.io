// 顯示層最後一道。頭頸、耳尾及放鬆姿勢；下一格原片、碰撞與落腳解算前還原。
import { restPose } from './rest_pose.mjs'
import { grazeReach } from './graze_reach.mjs'
import { hoofCharge } from './hoof_charge.mjs'
import library from './pose_clips.mjs'
import { ease } from './timing.mjs'

export function poseFinish(T, m, skin) {
  const wolf = m.sp === 'wolf',
    pig = m.sp === 'boar'
  const rows = skin.skeleton.bones
    .filter((b) => /^(neck|head$|tail|ear[LR]$)/.test(b.name))
    .map((b) => ({
      b,
      raw: new T.Quaternion(),
      last: new T.Quaternion(),
      tail: b.name.startsWith('tail'),
    }))
  const q = new T.Quaternion(),
    r = new T.Quaternion(),
    parent = new T.Quaternion(),
    unit = new T.Quaternion()
  const a = new T.Vector3(),
    v = new T.Vector3(),
    target = new T.Vector3()
  const tail = rows.find((j) => j.b.name === 'tail2')?.b,
    tip = rows.find((j) => j.b.name === 'tail_07')?.b
  const hit = library[m.sp + '_hit']
  const idle = library[m.sp + '_idle']
  let clock = Math.abs((m.X * 1.307 + m.Y * 0.915) % 3.8),
    rest = 0,
    after = 0
  let seen = -2
  const body = wolf || pig ? restPose(T, m, clip, skin) : null
  const eat = m.sp === 'deer' || m.sp === 'ibex' ? grazeReach(T, m, skin) : null
  const hoof = eat ? hoofCharge(T, m, skin) : null
  function restore() {
    eat?.restore()
    body?.restore()
    for (const j of rows) j.b.quaternion.copy(j.raw)
  }
  // Blender 在角色正面座標烘焙，不能直接繞 Meshy 的本地 X。
  function clip(b, track, t, w) {
    if (!track || w <= 0 || t <= 0 || t >= 1) return
    const f = t * 32,
      k = Math.floor(f)
    q.fromArray(track, k * 4)
      .normalize()
      .slerp(r.fromArray(track, k * 4 + 4).normalize(), f - k)
      .slerp(unit, 1 - w)
    b.parent.getWorldQuaternion(parent).invert().multiply(m.g.quaternion)
    b.quaternion.premultiply(q.premultiply(parent).multiply(parent.invert())).normalize()
  }
  function show(dt, frame, amount, floor) {
    const c = m.cb,
      dead = c.st === 'dead',
      fresh = seen !== frame - 1
    seen = frame
    after = c.st === 'stag' ? 0.2 : Math.max(0, after - dt)
    // 左右耳獨立的聲音反應，不在受驚後重新計時。
    clock = (clock + dt) % 3.8
    const still = idle && c.st === 'roam' && m.st === 'idle'
    rest = Math.min(1, Math.max(0, rest + (still ? 6 : -10) * dt))
    const swipe = m.sp === 'lynx' && c.mv === 'tiger_swipe' && c.st === 'strike'
    for (const j of rows) {
      const b = j.b
      j.raw.copy(b.quaternion)
      if (rest) clip(b, idle[b.name], clock / 3.8, rest * amount)
      if (swipe) clip(b, library.lynx_tiger_swipe_strike[b.name], c.t / c.moves.tiger_swipe.strike, amount)
      if (c.st === 'stag') clip(b, hit?.[b.name], c.t / Math.min(0.27, c.stagD || 0.27), amount)
    }
    body?.show(dt, frame, amount, floor)
    eat?.show(dt, fresh, amount, floor)
    hoof?.(dt, frame, amount, floor)
    for (const j of rows) {
      const b = j.b
      // 失衡 → 倒下仍有上個姿勢的角速度。角度上限依秒計，禁止把偏差寫回混合器。
      if (!fresh) {
        let speed = 0
        if (dead && c.t < 0.48) speed = j.tail ? 10 : 11
        else if (c.st === 'stag') speed = j.tail ? 9 : 7
        // 硬直一結束就整個放開，慢半拍的頭會在那一格補上 20 公分；再跟 0.2 秒、越放越快
        else if (after > 0) speed = (j.tail ? 9 : 7) + 45 * (0.2 - after)

        if (speed) {
          const d = b.quaternion.angleTo(j.last)
          const fade = dead ? 1 - ease((c.t - 0.33) / 0.15) : 1
          if (d > dt * speed) b.quaternion.slerp(j.last, amount * fade * (1 - (dt * speed) / d))
        }
      }
      j.last.copy(b.quaternion)
    }
    // 側倒後，尾根按實際倒向放鬆。控制尾尖距地，左右倒皆適用。
    if (pig && dead && c.t > 0.48 && tail && tip) {
      tail.getWorldPosition(a)
      tip.getWorldPosition(v).sub(a)
      target.copy(v)
      target.y = 0
      const drop = Math.max(0, Math.min(v.length() * 0.78, a.y - m.y - 0.12))
      if (target.lengthSq() < 1e-8 || v.y <= -drop) return
      target.setLength(Math.sqrt(v.lengthSq() - drop * drop))
      target.y = -drop
      tail.parent.getWorldQuaternion(parent).invert()
      q.setFromUnitVectors(v.normalize().applyQuaternion(parent), target.normalize().applyQuaternion(parent))
      tail.quaternion.premultiply(q.slerp(unit, 1 - amount * ease((c.t - 0.48) / 0.62)))
    }
  }
  return { restore, show }
}
