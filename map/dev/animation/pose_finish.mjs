// 顯示層最後一道。只對頭頸、耳、尾擺姿；下一格原片、碰撞與落腳解算前還原。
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
  const sniff = library[m.sp + '_sniff'],
    hit = library[m.sp + '_hit']
  let seen = -2,
    weight = 0,
    phase = 0
  function restore() {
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
  function show(dt, frame, amount) {
    const c = m.cb,
      dead = c.st === 'dead',
      fresh = seen !== frame - 1
    seen = frame
    const active =
      sniff && c.st === 'roam' && m.st === 'idle' && m.restFor && !m.graze && (pig || m.restSide > 0)
    if (active) phase = 1 - m.t / m.restFor
    weight = active ? 1 : fresh ? 0 : Math.max(0, weight - dt * 11)

    for (const j of rows) {
      const b = j.b
      j.raw.copy(b.quaternion)
      if (weight) clip(b, sniff?.[b.name], phase, weight * amount)
      if (c.st === 'stag') clip(b, hit?.[b.name], c.t / Math.min(0.27, c.stagD || 0.27), amount)
      // 失衡 → 倒下仍有上個姿勢的角速度。角度上限依秒計，禁止把偏差寫回混合器。
      if (!fresh) {
        let speed = 0
        if (dead && c.t < 0.48) speed = j.tail ? 10 : 11
        else if (c.st === 'stag') speed = j.tail ? 9 : 7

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
