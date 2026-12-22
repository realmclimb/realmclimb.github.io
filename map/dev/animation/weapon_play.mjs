// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 只做四件事：依遊戲目前的片段與時間取出手臂角度、讓武器跟著手或掛在背上、手指照握柄的斜度握緊、換動作時短暫交接。
// 拿著武器的站姿與跑步前傾另有腰腿的差值，要在貼地之前套上（body），其餘在貼地之後（play）。
// 不再用程式反推手臂。沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
import { FOLD } from './weapon_strap.mjs'
import { HOOK, stringer } from './weapon_bow.mjs'
const SAME = { MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
export const FADE = 0.1, SETTLE = 0.2 // 出招要快接；站走跑之間、出招收回待機慢一點，重的武器才不會瞬間換位
export const BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((k) => s + k))]
export const BODY_WIDTH = 3 + 4 * BODY.length
export const SLANT = { gs: 24, tw: 30 } // 手指可以跟著斜握的最大角度
const calm = (id) => /^(up|dn):?(Idle|Sword_Idle|MH_WALK|MH_RUN)$/.test(id)
const full = (n) => SAME[n] || n
// 片段名＋拔收進度 → 資料段名與段內時間。沒有對應的段回傳空字串
export function pick(ranges, p, n, time, dur) {
  if (p > 0 && p < 1) return ['draw', p]
  const key = (p ? 'up:' : 'dn:') + full(n)
  return [Object.hasOwn(ranges, key) ? key : '', Math.max(0, Math.min(1, time / Math.max(0.001, dur)))]
}
// 腰腿：data 裡存的是相對原動作的差值，所以遊戲自己的呼吸、轉身、傾身都還在
export function stance(T, clip, bones) {
  if (!clip.body) return null
  const { data } = clip, { at, ranges } = clip.body, list = BODY.map((k) => bones[k]), hips = bones.Hips
  const q = new T.Quaternion(), r = new T.Quaternion(), one = new T.Quaternion(), v = new T.Vector3(), m = new T.Matrix4()
  const layers = Object.keys(ranges).map((key) => ({ key, w: 0, u: 0 }))
  let first = true
  return (p, n, action, dt, hero) => {
    const now = 'up:' + full(n), out = T.MathUtils.smoothstep(p, 0.3, 1)
    let used = false
    for (const L of layers) {
      const on = L.key === now ? out : 0, step = dt / (on ? 0.17 : 0.11)
      if (on) L.u = Math.max(0, Math.min(1, (action?.time || 0) / (action?.getClip().duration || 1)))
      L.w = first ? on : L.w < on ? Math.min(on, L.w + step) : Math.max(on, L.w - step)
      if (!L.w) continue
      used = true
      const [from, count] = ranges[L.key], x = count * L.u, row = Math.min(count - 1, Math.floor(x)), f = x - row
      const a = at + (from + row) * BODY_WIDTH, b = a + BODY_WIDTH, k = L.w * L.w * (3 - 2 * L.w)
      hips.parent.updateWorldMatrix(true, false)
      m.copy(hips.parent.matrixWorld).invert().multiply(hero.matrixWorld).setPosition(0, 0, 0)
      hips.position.add(v.set(data[a] + (data[b] - data[a]) * f, data[a + 1] + (data[b + 1] - data[a + 1]) * f, data[a + 2] + (data[b + 2] - data[a + 2]) * f).multiplyScalar(k).applyMatrix4(m))
      list.forEach((bone, j) => {
        const o = 3 + 4 * j
        q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
        bone.quaternion.multiply(q.slerp(one, 1 - k)).normalize()
      })
    }
    first = false
    return used
  }
}
export function playback(T, clip, bones, objects, palms, slant = 0) {
  const arms = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[s + k]))
  const hands = { L: bones.LeftHand, R: bones.RightHand }, chest = bones.Spine2
  const { data, width, ranges, hold } = clip
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), M = () => new T.Matrix4(), one = V().set(1, 1, 1)
  const shown = arms.map(Q), from = arms.map(Q), r = Q(), inv = M(), mat = M(), axis = V()
  const gear = objects.map((o, i) => ({ o, side: clip.hand[i], grip: clip.grip[i], stow: clip.stow[i], on: '', p: V(), q: Q(), fromOn: '', fromP: V(), fromQ: Q(), strap: o.getObjectByName('shieldStrap'), fold: 0 }))
  const close = [0, 0], start = [0, 0]
  // 弓專用：箭只在 show 的格數出現；nock 的格數裡箭尾跟著右手、箭身搭在弓把旁，弦也拉到箭尾
  const shaft = clip.show && gear[clip.gear.indexOf('arrow')], bow = shaft && gear[0], cord = bow?.o.getObjectByName('bowString'), pull = cord ? stringer(T, cord) : () => {}, tail = V(), rest = V(), rest2 = V(), ahead = V().set(0, 0, 1)
  const within = (list, key, row) => (list[key] || []).some(([a, b]) => row >= a && row <= b)
  let seen = false
  function archery(key, row, k, dt) {
    const show = within(clip.show, key, row), hooked = show && within(clip.nock, key, row)
    shaft.o.visible = show
    if (hooked) {
      inv.copy(chest.matrixWorld).invert()
      tail.fromArray(HOOK.hand).applyMatrix4(hands.R.matrixWorld)
      rest.set(HOOK.side, HOOK.lift, 0).applyMatrix4(bow.o.matrixWorld)
      shaft.o.position.copy(rest2.copy(tail).applyMatrix4(inv))
      shaft.o.quaternion.setFromUnitVectors(ahead, rest.applyMatrix4(inv).sub(shaft.o.position).normalize())
      shaft.p.copy(shaft.o.position); shaft.q.copy(shaft.o.quaternion)
      shaft.o.updateMatrixWorld(true)
      tail.applyMatrix4(inv.copy(bow.o.matrixWorld).invert())
    }
    pull(hooked && k > 0.9 ? tail : null, dt)
    seen = show
  }
  let old = null, age = FADE, fade = FADE, first = true
  // 換到另一個掛點（手 ↔ 背）時，把舊位置換算到新掛點的座標，交接才不會跳
  const holder = (on) => hands[on] || chest
  function rebase(g, on) {
    if (g.fromOn === on) return
    mat.compose(g.fromP, g.fromQ, one).premultiply(holder(g.fromOn).matrixWorld)
    mat.premultiply(inv.copy(holder(on).matrixWorld).invert()).decompose(g.fromP, g.fromQ, V())
    g.fromOn = on
  }
  // 握柄在這隻手裡斜了幾成（0＝與指根平行，1＝斜到 slant 度）。雙手劍的左手也量同一把劍
  function lean(side) {
    const g = gear.find((g) => g.on === side) || (gear.length === 1 && gear[0].on ? gear[0] : null)
    if (!g || !slant) return 0
    axis.set(0, 0, 1).transformDirection(g.o.matrixWorld).transformDirection(inv.copy(hands[side].matrixWorld).invert())
    return Math.max(0, Math.min(1.1, (Math.atan2(axis.y, axis.z) * 180) / Math.PI / slant))
  }
  return (p, n, action, dt) => {
    const [key, u] = pick(ranges, p, n, action?.time || 0, action?.getClip().duration || 1), id = key || (p ? 'up' : 'dn') + n
    if (old !== id) {
      if (!first) {
        age = 0
        fade = calm(id) && old !== 'draw' ? SETTLE : FADE
        from.forEach((q, j) => q.copy(shown[j]))
        for (const g of gear) { g.fromP.copy(g.p); g.fromQ.copy(g.q); g.fromOn = g.on }
        start[0] = close[0]; start[1] = close[1]
      }
      old = id
    }
    age += dt
    const k = first ? 1 : T.MathUtils.smoothstep(age, 0, fade)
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
    chest.updateWorldMatrix(true, true)
    gear.forEach((g, i) => {
      const h = key ? hold[key][i] : p && g.side ? [0, g.side] : null
      const on = h && row >= h[0] ? h[1] : ''
      if (a < 0) { const s = on ? g.grip : g.stow; g.p.fromArray(s); g.q.fromArray(s, 3) }
      else {
        // 拔收時握住的那一格前後座標不同，不能跨過去內插
        const o = 34 + 7 * i, gone = g === shaft && within(clip.show, key, row) !== within(clip.show, key, row + 1), step = gone || (h && !on && row + 1 >= h[0]) ? 0 : f, keep = f
        f = step
        g.p.set(data[a + o] + (data[b + o] - data[a + o]) * f, data[a + o + 1] + (data[b + o + 1] - data[a + o + 1]) * f, data[a + o + 2] + (data[b + o + 2] - data[a + o + 2]) * f)
        quat(o + 3, g.q)
        f = keep
      }
      g.on = on
      if (k < 1 && (g !== shaft || seen)) { rebase(g, on); g.p.lerpVectors(g.fromP, g.p.clone(), k); g.q.slerpQuaternions(g.fromQ, g.q.clone(), k) }
      mat.compose(g.p, g.q, one)
      if (on) mat.premultiply(holder(on).matrixWorld).premultiply(inv.copy(chest.matrixWorld).invert())
      mat.decompose(g.o.position, g.o.quaternion, V())
      if (g.strap) g.strap.scale.z = FOLD + (1 - FOLD) * (g.fold += ((on ? 1 : 0) - g.fold) * Math.min(1, dt * 16)) // 盾背皮件：掛著時壓平，握住時撐開
      g.o.updateMatrixWorld(true)
    })
    if (shaft) archery(key, row, k, dt)
    for (let j = 0; j < 2; j++) {
      const held = gear.some((g) => g.side === 'LR'[j])
      const to = a < 0 ? (p && held ? 1 : 0.25) : data[a + 32 + j] + (data[b + 32 + j] - data[a + 32 + j]) * f
      close[j] = start[j] + (to - start[j]) * k
      palms[j](close[j], lean('LR'[j]))
    }
    return key
  }
}
