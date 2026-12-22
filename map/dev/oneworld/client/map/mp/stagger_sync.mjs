// v9：每隻野獸、每一代、每個出手者各自編號。主控的生命帳、最後一擊編號與條狀態一起交棒。
// 只把尚未確認的逐擊資料放在 d72 尾端，不能靠最多 16 筆、初見會跳過的特效事件補帳。
import { G, poiseNew, poiseImpact, poiseGain, poiseFixed, staggerMul } from '../dev/game/stagger.mjs'

const uint = (v, max = 1e6) => Number.isSafeInteger(v) && v >= 0 && v <= max
const within = (v, max) => Number.isFinite(v) && v >= 0 && v <= max

export function packPoise(c) {
  const s = c.pz
  return s && c.st !== 'dead' ? [s.v, s.idle, s.stun, s.half, s.D] : null
}

export function restorePoise(m, row) {
  const c = m.cb, spec = G.species[m.sp]
  if (!spec || !Array.isArray(row) || row.length !== 5 || c.st === 'dead') {
    c.pz = null
    return
  }
  const [v, idle, stun, half, D] = row
  if (!within(v, spec.max) || !within(idle, Number.MAX_SAFE_INTEGER) ||
      !within(D, 2) || !within(stun, D) || !within(half, G.recovery.seconds) ||
      (stun > 0 && v !== spec.max)) {
    c.pz = null
    return
  }
  const s = c.pz || (c.pz = poiseNew(m.sp))
  s.v = v
  s.idle = idle
  s.stun = stun
  s.half = half
  s.D = D
  // 一般姿勢快照以百分秒傳送；破綻期間不能把野豬的溢出秒數也一起捨入。
  if (stun > 0 && c.st === 'stag') {
    c.stagD = D
    c.t = D - stun
  }
}

// 只供主控在非致死傷害之後呼叫。原始招式力為零也要重置 idle。
export function sharedPoise(world, m, force, P, T, fraction = 0) {
  const c = m.cb
  if (!G.species[m.sp] || m.net.follow || c.st === 'dead' || c.hp <= 0) return false
  const s = c.pz || (c.pz = poiseNew(m.sp))
  const gain = fraction ? poiseFixed(fraction, s) : poiseGain(force, staggerMul(m.sp, P, T), s)
  const dur = poiseImpact(c, s, gain, force)
  if (!dur) return false
  world.stagger(m, dur)
  return true
}

// 首次確認前反覆送出同一批。主控自己已經扣過血，仍保留最近一批供切到背景時交接。
export function queueStrike(n, me, row, before, blade = 0) {
  const q = n.outgoing || (n.outgoing = { base: before, seq: n.accepted.get(me) || 0, hits: [] })
  q.at = performance.now()
  const hit = { row, blade }
  q.hits.push(hit)
  if (!n.follow) n.accepted.set(me, q.seq + q.hits.length)
  return hit
}

export function acknowledge(n, me) {
  const q = n.outgoing
  if (!q) return
  const seq = n.accepted.get(me) || 0
  if (seq <= q.seq) return
  if (seq >= q.seq + q.hits.length) n.outgoing = null
  else {
    q.hits.splice(0, seq - q.seq)
    q.seq = seq
    q.base = (n.book.get(me) || 0) - (n.senba.get(me) || 0)
  }
}

// 第三欄是逐擊清單之前已確認的普攻／技能總傷害（不含千羽），第四欄為相應序號。
export function directRow(n, me, ordinary, blades) {
  const q = n.outgoing
  if (q) {
    // 傷害列固定十欄，舊 v9 也能立即接手。特效另按野獸編號、重生代與首擊序號對齊。
    const hits = q.hits.slice(0, 64)
    if (blades && hits.some(h => h.blade)) blades[n.id] = [n.gen, q.seq, ...hits.map(h => h.blade)]
    return [n.id, n.gen, q.base, q.seq, hits.map(h => h.row)]
  }
  const seq = n.accepted?.get(me)
  return seq ? [n.id, n.gen, ordinary, seq, []] : [n.id, n.gen, ordinary]
}

// 一擊確認之後，主控在本機算擊退、推條與打斷（不碰血量）。單一世界由世界扣血，主控只跑這一段。
export function strikeEffect(world, m, force, P, T, stag, vx, vy) {
  const c = m.cb
  c.vx += vx
  c.vy += vy
  if (!sharedPoise(world, m, force, P, T) && !(c.pz?.stun > 0) &&
      (stag < 0 || (stag > 0 && !(c.timid && c.st === 'chase' && stag < 0.4) &&
       c.immune <= 0 && c.st !== 'wind' && c.st !== 'strike'))) world.stagger(m, Math.abs(stag))
}

// 每擊帶未套破綻和必暴兩種最終取整傷害。天生暴擊、反擊等已在出手端擲一次。
// 主控依收到這一刀前的狀態選值，隨後才處理推條、一般打斷和擊退。
export function settleStrikes(m, who, row, world, damage, feedback, blades) {
  const n = m.net, c = m.cb, [, , base, seq, hits] = row
  if (!uint(seq) || !Array.isArray(hits) || hits.length > 64) return
  const fx = Array.isArray(blades) && blades[0] === n.gen && blades[1] === seq && blades.length === hits.length + 2
  let last = n.accepted.get(who) || 0
  if (seq > last) {
    const prior = (n.book.get(who) || 0) - (n.senba.get(who) || 0)
    if (base <= prior) return
    n.accepted.set(who, last = seq)
    damage(m, who, base - prior)
  }
  for (let i = last - seq; i < hits.length && c.st !== 'dead'; i++) {
    const r = hits[i]
    if (!Array.isArray(r) || r.length !== 10) return
    const [normal, forced, force, P, T, stag, vx, vy, grade, rolled] = r
    if (!uint(normal) || !normal || !uint(forced) || forced < normal || !within(force, 6) ||
        !uint(T) || !uint(P, T) || !within(Math.abs(stag), 2) || !Number.isFinite(stag) ||
        !Number.isFinite(vx) || !Number.isFinite(vy) || Math.hypot(vx, vy) > 20 ||
        !uint(grade, 3) || !uint(rolled, 1)) return
    const crit = !!rolled || c.pz?.stun > 0, d = crit ? forced : normal
    n.accepted.set(who, seq + i + 1)
    damage(m, who, d)
    if (c.hp > 0) strikeEffect(world, m, force, P, T, stag, vx, vy)
    feedback(m, who, d, grade, crit, fx && uint(blades[i + 2], 4) ? blades[i + 2] : 0)
  }
}
