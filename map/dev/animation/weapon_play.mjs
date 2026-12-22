// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 只做三件事：依遊戲目前的片段與時間取出手臂角度、讓武器跟著手或掛在背上、換動作時短暫交接。
// 不再用程式反推手臂。沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
const SAME = { U_Block: 'Sword_Block', MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
export const FADE = 0.1
// 片段名＋拔收進度 → 資料段名與段內時間。沒有對應的段回傳空字串
export function pick(ranges, p, n, time, dur) {
  if (p > 0 && p < 1) return ['draw', p]
  const key = (p ? 'up:' : 'dn:') + (SAME[n] || n)
  return [Object.hasOwn(ranges, key) ? key : '', Math.max(0, Math.min(1, time / Math.max(0.001, dur)))]
}
export function playback(T, clip, bones, objects, palms) {
  const arms = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[s + k]))
  const hands = { L: bones.LeftHand, R: bones.RightHand }, chest = bones.Spine2
  const { data, width, ranges, hold } = clip
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), M = () => new T.Matrix4(), one = V().set(1, 1, 1)
  const shown = arms.map(Q), from = arms.map(Q), r = Q(), inv = M(), mat = M()
  const gear = objects.map((o, i) => ({ o, side: clip.hand[i], grip: clip.grip[i], stow: clip.stow[i], on: '', p: V(), q: Q(), fromOn: '', fromP: V(), fromQ: Q() }))
  const close = [0, 0], start = [0, 0]
  // 雙刀只疊加 Blender 匯出的站姿差值和跑步前傾。身體原片的韻律與腳底修正仍在。
  const balance = bones.Hips && clip.balance ? Object.entries(clip.balance).map(([key, row]) => ({
    key, drop:row.drop, w:0, prev:0,
    parts:Object.entries(row.local).map(([name,v])=>({bone:bones[name], q:Q().fromArray(v).normalize()})),
  })) : []
  const gait = key => key === 'up:Idle' || key === 'up:MH_WALK' || key === 'up:MH_RUN'
  let old = null, age = FADE, fade = FADE, first = true
  // 換到另一個掛點（手 ↔ 背）時，把舊位置換算到新掛點的座標，交接才不會跳
  const holder = (on) => hands[on] || chest
  function rebase(g, on) {
    if (g.fromOn === on) return
    mat.compose(g.fromP, g.fromQ, one).premultiply(holder(g.fromOn).matrixWorld)
    mat.premultiply(inv.copy(holder(on).matrixWorld).invert()).decompose(g.fromP, g.fromQ, V())
    g.fromOn = on
  }
  return (p, n, action, dt) => {
    const [key, u] = pick(ranges, p, n, action?.time || 0, action?.getClip().duration || 1), id = key || (p ? 'up' : 'dn') + n
    if (old !== id) {
      if (!first) {
        // 雙刀走跑對側擺幅大。讓步態切換的手速不超過正常跑步的峰值。
        // 攻擊、拔收、格擋及其他武器仍用原本的過渡長度。
        fade = clip.balance && gait(old) && gait(id) ? .18 : FADE
        age = 0
        for (const b of balance) b.prev = b.w
        from.forEach((q, j) => q.copy(shown[j]))
        for (const g of gear) { g.fromP.copy(g.p); g.fromQ.copy(g.q); g.fromOn = g.on }
        start[0] = close[0]; start[1] = close[1]
      }
      old = id
    }
    age += dt
    const k = first ? 1 : T.MathUtils.smoothstep(age, 0, fade)
    for (const b of balance) {
      const w = b.w = b.prev + ((key === b.key ? 1 : 0) - b.prev) * k
      if (!w) continue
      bones.Hips.position.y -= b.drop * w
      for (const part of b.parts) part.bone.quaternion.multiply(r.identity().slerp(part.q,w))
    }
    first = false
    let a = -1, b = -1, f = 0, row = 0
    if (key) {
      const [s, c] = ranges[key], x = c * u
      row = Math.min(c - 1, Math.floor(x)); f = x - row; a = (s + row) * width; b = a + width
    }
    const quat = (o, q) => q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
    arms.forEach((bone, j) => {
      const q = a < 0 ? shown[j].copy(bone.quaternion) : quat(4 * j, shown[j])
      if (k < 1) q.slerpQuaternions(from[j], r.copy(q), k)
      bone.quaternion.copy(q)
    })
    for (let j = 0; j < 2; j++) {
      const held = gear.some((g) => g.side === 'LR'[j])
      const to = a < 0 ? (p && held ? 1 : 0.25) : data[a + 32 + j] + (data[b + 32 + j] - data[a + 32 + j]) * f
      close[j] = start[j] + (to - start[j]) * k
      palms[j](close[j])
    }
    chest.updateWorldMatrix(true, true)
    gear.forEach((g, i) => {
      const h = key ? hold[key][i] : p && g.side ? [0, g.side] : null
      const on = h && row >= h[0] ? h[1] : ''
      if (a < 0) { const s = on ? g.grip : g.stow; g.p.fromArray(s); g.q.fromArray(s, 3) }
      else {
        // 拔收時握住的那一格前後座標不同，不能跨過去內插
        const o = 34 + 7 * i, step = h && !on && row + 1 >= h[0] ? 0 : f, keep = f
        f = step
        g.p.set(data[a + o] + (data[b + o] - data[a + o]) * f, data[a + o + 1] + (data[b + o + 1] - data[a + o + 1]) * f, data[a + o + 2] + (data[b + o + 2] - data[a + o + 2]) * f)
        quat(o + 3, g.q)
        f = keep
      }
      g.on = on
      if (k < 1) { rebase(g, on); g.p.lerpVectors(g.fromP, g.p.clone(), k); g.q.slerpQuaternions(g.fromQ, g.q.clone(), k) }
      mat.compose(g.p, g.q, one)
      if (on) mat.premultiply(holder(on).matrixWorld).premultiply(inv.copy(chest.matrixWorld).invert())
      mat.decompose(g.o.position, g.o.quaternion, V())
      g.o.updateMatrixWorld(true)
    })
    return key
  }
}
