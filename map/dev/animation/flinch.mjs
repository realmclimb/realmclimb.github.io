import { limbFeet, limbReach } from './limb_reach.mjs'
import { ease } from './timing.mjs'
// 挨打的身體反應：軀幹往受力方向一頓、胸口跟著擰，頭頸慢半拍甩過去再彈回來，最後接回原動作。
// 只改這一格的畫面：不碰位移、招式計時、判定與硬直。四隻腳先記住位置，身體動完再解回去，所以踩著的腳不會被推著滑。
// 每次命中由戰鬥那邊累加 c.hitN（第幾下）和 c.hitX／c.hitY（還沒畫出來的那幾下，力道乘方向的總和）；這裡畫過就記 c.hitSeen。
// 合併規則：照向量相加，總量封頂 1.2。剛走進近景、骨架還沒建好就挨的第一下，0.12 秒內建好就補上（c.hitAge 由 motion_v2 計時）。
const LATE = 0.12
const BODY = { w: 21, z: 0.62 }, // 軀幹：約 0.05 秒頂到底、0.2 秒回正，回來時微微過頭一點
  HEAD = { w: 15, z: 0.42 } // 頭頸：慢半拍、甩得比較開
const clamp = (x, a) => Math.max(-a, Math.min(a, x))
export function flinch(T, m, skin) {
  const { bones } = skin.skeleton, find = (...n) => n.map((k) => bones.find((b) => b.name === k)).find(Boolean),
    V = () => new T.Vector3(), Q = () => new T.Quaternion()
  const hip = find('hips', 'Hips'), back = find('spine2', 'spine_03', 'spine_02', 'spine_01'), chest = find('chest', 'spine_04'), neck = find('neck_01', 'neck1'), head = find('head'), tail = find('tail1', 'tail_02', 'tail2')
  const legs = hip && head && ['L', 'R'].every((k) => find('frontHorselink' + k) && find('rearHorselink' + k)) ? limbFeet(T, skin, 1).map((f) => ({ end: f.end, upper: f.upper, lowest: f.lowest, at: V(), turn: Q(), hold: 0 })) : []
  if (!legs.length) return null
  const touched = [...new Set([hip, back, chest, neck, head, tail, ...legs.flatMap((f) => [f.end, f.end.parent, f.upper])].filter(Boolean))].map((b) => ({ b, q: Q() }))
  for (const f of legs) f.joints = [f.upper, f.end.parent, f.end].map((b) => ({ raw: touched.find((o) => o.b === b), add: Q() }))
  const reach = limbReach(T), model = m.g.children[0], base = V(), up = V().set(0, 1, 0), axis = V(), p = V(), q = Q(), inv = Q(), ahead = V(), a = V(), from = V(), to = V(), goal = V()
  // 受力方向上的位移、速度（世界 x、z），軀幹與頭頸各一組彈簧
  const body = { x: 0, z: 0, vx: 0, vz: 0 }, nod = { x: 0, z: 0, vx: 0, vz: 0 }
  let used = false, live = false, frame = -2
  const long = m.spec?.len || 1.7, whip = m.sp === 'deer' || m.sp === 'ibex' ? 0.72 : 1 // 鹿羊脖子長，同樣角度頭會甩掉半公尺
  function spring(s, k, dt) {
    for (let n = Math.ceil(dt * 120), i = 0; i < n; i++) {
      const h = dt / n
      s.vx += (-k.w * k.w * s.x - 2 * k.z * k.w * s.vx) * h
      s.vz += (-k.w * k.w * s.z - 2 * k.z * k.w * s.vz) * h
      s.x += s.vx * h
      s.z += s.vz * h
    }
  }
  function tilt(b, a, angle) {
    if (!b || Math.abs(angle) < 1e-4) return
    b.parent.getWorldQuaternion(inv).invert()
    b.quaternion.premultiply(q.setFromAxisAngle(p.copy(a).applyQuaternion(inv).normalize(), angle))
  }
  function restore() {
    if (!used) return
    for (const o of touched) o.b.quaternion.copy(o.q)
    model.position.copy(base)
    used = false
  }
  // dt 用真實時間：命中停頓那幾格別的動作都停住，只有身體往裡讓，停頓才看得出受力
  function show(dt, stamp, floor) {
    const c = m.cb, fresh = frame !== stamp - 1
    frame = stamp
    if (fresh) {
      live = false
      body.x = body.z = body.vx = body.vz = nod.x = nod.z = nod.vx = nod.vz = 0
      // 站著沒事就挨打的那一下不能漏；太久以前的不補演
      if ((c.hitN || 0) === (c.hitSeen || 0) || !(c.hitAge <= LATE)) return void (c.hitSeen = c.hitN || 0)
    }
    // 倒下的動作自己會帶身體，只把手上這一下的餘力放完，不一格歸零
    if (c.st === 'dead') c.hitSeen = c.hitN || 0
    else if ((c.hitN || 0) !== (c.hitSeen || 0)) {
      c.hitSeen = c.hitN
      // 量測腳本只給方向和力道，沒有總和
      const hx = c.hitX ?? (c.rcX || 0) * (c.hitK || 0.45), hy = c.hitY ?? (c.rcY || 0) * (c.hitK || 0.45), power = Math.hypot(hx, hy)
      // 輕擊一格刀也要看得到；重擊大一截。硬直另有受擊片段，這裡只補方向，不疊滿
      const k = (0.3 + 0.95 * Math.min(1.2, power)) * (c.st === 'stag' ? 0.6 : 1) * Math.min(1, power / 0.1), x = hx / (power || 1), z = -hy / (power || 1)
      for (const [s, o] of [[body, BODY], [nod, HEAD]]) {
        s.vx += x * k * o.w * 2.1
        s.vz += z * k * o.w * 2.1
        const v = Math.hypot(s.vx, s.vz), most = 1.35 * o.w * 2.1
        if (v > most) (s.vx *= most / v), (s.vz *= most / v)
      }
    }
    if (Math.hypot(body.x, body.z, nod.x, nod.z) < 0.004 && Math.hypot(body.vx, body.vz, nod.vx, nod.vz) < 0.05) return void (live = false)
    spring(body, BODY, dt)
    spring(nod, HEAD, dt)
    const begin = !live
    live = true
    if (begin) for (const f of legs) for (const o of f.joints) o.add.identity()
    for (const o of touched) o.q.copy(o.b.quaternion)
    base.copy(model.position)
    used = true
    m.g.updateMatrixWorld(true)
    // 站在橋面、平台上時用站面高度，不然腳會被當成抬在半空
    const flat = Math.abs(m.y - floor(m.g.position.x, m.g.position.z)) > 0.04, land = m.rig?.floor || (flat ? () => m.y : floor)
    for (const f of legs) {
      f.at.setFromMatrixPosition(f.end.matrixWorld)
      f.end.getWorldQuaternion(f.turn)
      // 踩著的釘住；抬在半空的跟著身體走，硬拉回去膝蓋會折
      // 離地、落地是漸漸的，不在一格之內從釘住變成放開
      f.low = f.lowest(land)
      const hold = 1 - ease((f.low - 0.045) / 0.12)
      f.hold = begin ? hold : f.hold + Math.max(-0.22 * dt * 60, Math.min(0.5 * dt * 60, hold - f.hold))
    }
    const size = 0.115 * Math.min(1.5, Math.max(0.75, (long * m.g.scale.x) / 2.4)), off = Math.hypot(body.x, body.z)
    // 整個軀幹平移，稍微沉一下
    p.set(body.x * size, -0.3 * size * Math.min(1, off), body.z * size)
    model.position.add(p.applyQuaternion(inv.copy(m.g.quaternion).invert()).divide(m.g.scale))
    // 上身往受力方向倒，胸口、頭頸轉向受力那一側
    const yaw = (s) => { ahead.set(0, 0, 1).applyQuaternion(m.g.quaternion); return ahead.z * s.x - ahead.x * s.z }
    axis.set(body.z, 0, -body.x)
    const lean = clamp(off, 1.3)
    if (off > 1e-4) {
      axis.divideScalar(off)
      tilt(hip, axis, 0.05 * lean)
      hip.updateMatrixWorld(true)
      tilt(back, axis, 0.07 * lean)
      back?.updateMatrixWorld(true)
      tilt(chest, axis, 0.08 * lean)
      chest?.updateMatrixWorld(true)
    }
    tilt(back, up, clamp(0.1 * yaw(body), 0.14))
    tilt(chest, up, clamp(0.12 * yaw(body), 0.16))
    ;(back || hip).updateMatrixWorld(true)
    const snap = Math.hypot(nod.x, nod.z), wide = (k, most) => whip * clamp(k * yaw(nod), most)
    if (snap > 1e-4) {
      axis.set(nod.z, 0, -nod.x).divideScalar(snap)
      tilt(neck, axis, 0.27 * whip * clamp(snap, 1.4))
      tilt(neck, up, wide(0.3, 0.42))
      neck?.updateMatrixWorld(true)
      tilt(head, axis, 0.18 * whip * clamp(snap, 1.4))
      tilt(head, up, wide(0.18, 0.26))
      tilt(tail, up, clamp(-0.22 * yaw(nod), 0.3))
    }
    m.g.updateMatrixWorld(true)
    // 踩著的腳放回原來的地方。先整條腿轉過去再調長短：直接解的話，快打直的腿膝蓋會翻到另一面
    for (const f of legs) {
      if (f.hold <= 0) continue
      a.setFromMatrixPosition(f.upper.matrixWorld)
      from.setFromMatrixPosition(f.end.matrixWorld)
      to.copy(from).lerp(f.at, f.hold)
      goal.copy(to)
      f.upper.parent.getWorldQuaternion(inv).invert()
      f.upper.quaternion.premultiply(q.setFromUnitVectors(from.sub(a).applyQuaternion(inv).normalize(), to.sub(a).applyQuaternion(inv).normalize()))
      f.upper.updateMatrixWorld(true)
      f.end.parent.getWorldQuaternion(inv).invert()
      f.end.quaternion.slerp(inv.multiply(f.turn), f.hold)
      f.end.updateMatrixWorld(true)
      p.setFromMatrixPosition(f.end.matrixWorld)
      reach(f, goal.x - p.x, goal.y - p.y, goal.z - p.z, ahead, 0)
    }
    // 半空收得很緊或快打直的腿，腳差幾公分膝蓋就折幾十度：離地十公分以上的，多加上去的轉角一格最多變十一度；快落地和踩著的不限，免得滑
    for (const f of legs)
      for (const o of f.joints) {
        const add = inv.copy(o.raw.q).invert().multiply(o.raw.b.quaternion), far = add.angleTo(o.add), most = 0.2 * dt * 60
        if (f.low > 0.1 && far > most) (o.raw.b.quaternion.copy(o.raw.q).multiply(add.slerp(o.add, 1 - most / far)))
        o.add.copy(add)
      }
  }
  return { show, restore, get used() { return used } }
}
