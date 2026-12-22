// 千羽的命中要求按施放累積，不能放進只保留最近 16 筆、首次收包跳過的特效佇列。
// 主控的收據與生命、傷害帳放在同一份 w72 快照，接手者沿用已選好的爆裂名單。
import { V2 } from '../dev/game/stats_v2_table.mjs'

const C = V2.senba
// 與 mobsync 的離房玩家保留期限相同。離線太久的要求不可帶進另一個房間。
export const PEER_TTL = 30000
const uint = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max
const coord = (n) => Number.isFinite(n) && Math.abs(n) < 2000
const live = (m) => m && m.cb.st !== 'dead' && m.cb.hp > 0
const validRow = (r) =>
  Array.isArray(r) &&
  uint(r[0], C.cranes - 1) &&
  (r[1] === -1
    ? uint(r[2], 1e6) && coord(r[3]) && coord(r[4])
    : uint(r[1], 199) && uint(r[2], 1e9) && uint(r[3], 1e6) && r[3] > 0)

export function createSenbaSync(me, mobs, world, damage) {
  // 每人僅留最後一輪。出手者送 [施放號, [[紙鶴序號, 野獸, 重生代, 傷害], ...]]。
  // 私有野獸以 -1、施放者的本機編號及座標表示，主控只算波及共享野獸的部分。
  const casts = new Map()
  let outgoing = null,
    sentAt = 0,
    shown = 0,
    shownSeq = 0
  function submit(seq, k, d) {
    const m = k.m
    if (!requests(performance.now()) || seq !== outgoing[0]) outgoing = [seq, []]
    outgoing[1].push(m.net ? [k.i, m.net.id, k.gen, d] : [k.i, -1, world.MOBS.indexOf(m), m.X, m.Y])
    sentAt = performance.now()
    return !!m.net
  }
  function requests(now) {
    if (now - sentAt >= PEER_TTL) outgoing = null
    return outgoing
  }
  function show(who, seq, row, burst) {
    if (who !== me || seq < shownSeq) return
    if (seq > shownSeq) {
      shownSeq = seq
      shown = 0
    }
    const bit = 1 << row[0]
    if (shown & bit) return
    shown |= bit
    const m = mobs[row[1]]
    if (m?.net.gen === row[2]) world.senbaHit?.(m, row[3], false)
    if (!burst) return
    const [x, y, victims] = burst
    for (const [id, gen] of victims) {
      const v = mobs[id]
      if (v?.net.gen === gen) world.senbaHit?.(v, C.burstDmg, true)
    }
    // 私有中心在本機已播放爆裂、扣過私有目標的血。
    if (row[1] !== -1) world.senbaBurst?.(x, y)
  }
  // gid／inScope：單一世界每群各有主控，收據也按群分開記，只結算自己主持的那群。沒帶時照舊全部結算。
  function settle(who, packet, gid, inScope = () => true) {
    if (!Array.isArray(packet)) return
    const [seq, rows] = packet
    if (!uint(seq, 1e12) || !Array.isArray(rows) || !rows.length || rows.length > C.cranes) return
    const key = gid === undefined ? who : who + '|' + gid
    let cast = casts.get(key)
    if (cast && seq < cast.seq) return
    if (!cast || seq > cast.seq) {
      cast = { seq, hits: [], last: -1, who, gid }
      casts.set(key, cast)
    }
    // 同一發的要求永遠依發射順序累加。已處理序號即使被改成別的目標也不再入帳。
    for (const row of rows) {
      if (!validRow(row) || row[0] <= cast.last) continue
      const [i, id, gen, d] = row
      cast.last = i
      const center = mobs[id]
      if (id !== -1) {
        if (!live(center) || center.net.gen !== gen || !inScope(center)) continue
        damage(center, who, d, true)
      }
      let n = 1,
        bursts = 0
      for (const [hit, blast] of cast.hits) {
        if (hit[1] === id && hit[2] === gen) n++
        if (blast) bursts++
      }
      let burst = null
      if (n % C.burstEvery === 0 && bursts < C.burstMax) {
        const x = center ? center.X : row[3],
          y = center ? center.Y : row[4]
        const victims = []
        for (const v of mobs) {
          if (!live(v) || !inScope(v) || Math.hypot(v.X - x, v.Y - y) > C.burstR) continue
          victims.push([v.net.id, v.net.gen])
          damage(v, who, C.burstDmg, true, v === center ? C.burstPoise : 0)
        }
        burst = [x, y, victims]
      }
      cast.hits.push([row, burst])
      show(who, seq, row, burst)
    }
  }
  function pack(rows) {
    for (const [key, c] of casts) if (c.last >= 0) rows.push(c.gid === undefined ? ['senba', key, c.seq, c.last, c.hits] : ['senba', c.who, c.seq, c.last, c.hits, c.gid])
  }
  function adopt(r) {
    const [, who, seq, last, hits, gid] = r
    const key = gid === undefined ? who : who + '|' + gid
    const previous = casts.get(key)
    if (previous && previous.seq === seq && previous.last === last) return
    if (
      typeof who !== 'string' ||
      !uint(seq, 1e12) ||
      !uint(last, C.cranes - 1) ||
      !Array.isArray(hits) ||
      hits.length > C.cranes
    )
      return
    for (const pair of hits) {
      if (!Array.isArray(pair) || !validRow(pair[0])) return
      const b = pair[1]
      if (
        b &&
        (!Array.isArray(b) ||
          !coord(b[0]) ||
          !coord(b[1]) ||
          !Array.isArray(b[2]) ||
          b[2].length > 200 ||
          b[2].some((v) => !Array.isArray(v) || !uint(v[0], 199) || !uint(v[1], 1e9)))
      )
        return
    }
    // 收到的是主控在這份生命快照已結算的部分，不再重扣。未確認的命中由施放者重送。
    casts.set(key, { seq, last, hits: hits.slice(), who, gid })
    for (const [row, burst] of hits) show(who, seq, row, burst)
  }
  return { submit, requests, settle, pack, adopt, forget: (who) => { for (const [key, c] of casts) if (key === who || c.who === who) casts.delete(key) } }
}
