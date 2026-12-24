// 貼身死角：主角貼在身側、背後，每格往中心擠六公分（過不去就停在身體外緣），看牠多久出一次招。
// orbit＝另外繞著跑，一直維持在原本那一側；cap＝繞行加貼近合計每秒最多幾公尺（主角走路 5.04），不給就各算各的，turnBack＝看到預警幾秒後反向繞；line＝繞掉多少就從貼近扣多少（不給就按斜邊分）；hz＝每秒幾格；walls＝在牠周圍放牆 [x, y, 半長, 半寬, 角度]，座標相對牠
import { build, rng } from './world.mjs'
const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a)), FLAT = [381.5, 826]
export function hug(map, make, sp, side, { orbit = false, seed = 1, seconds = 30, walls = [], n = 1, hz = 60, cap = 0, line = false, turnBack = 0, probe } = {}) {
  const DT = 1 / hz
  const old = Math.random
  Math.random = rng(seed * 7919 + 1)
  try {
    const W = build(make, map, { town: false, steps: 600 }), { P } = W, h = walls.length ? 0 : rng(seed)() * 6.283
    P.onG = true
    for (const [x, y, hl, hw, a] of walls) W.addCol({ x: FLAT[0] + x, y: FLAT[1] + y, hl, hw, c: Math.cos(a), s: Math.sin(a), top: 1e3 })
    const herd = Array.from({ length: n }, (_, k) => W.spawn(sp, FLAT[0] + (k - (n - 1) / 2) * 2.4, FLAT[1], h)), m = herd[(n - 1) >> 1], c = m.cb
    const free = (x, y) => !W.blocked(x, y, W.walkTop(x, y, P.y + 0.05), true) && !W.mobBlockHero(x, y, P.y)
    const go = (x, y) => (free(x, y) ? ((P.X = x), (P.Y = y), (P.y = W.walkTop(x, y, P.y + 0.05)), true) : false)
    globalThis.heroFloor = (x, y, z) => W.walkTop(x, y, z)
    globalThis.tryMove = go
    const far = Math.max(n > 1 ? 1 : 1.6, (Math.abs(side) > 3 ? c.capB : 0) + c.capW + 0.66)
    P.X = m.X + Math.sin(h + side) * far
    P.Y = m.Y + Math.cos(h + side) * far
    P.y = W.gridH(P.X, P.Y)
    const o = { attacks: 0, hits: 0, first: Infinity, gap: 0, clip: 0, giving: 0, away: 0, each: herd.map(() => 0) }, was = herd.map(() => '')
    let last = 0, way = 1
    for (let i = 0; i < seconds * hz; i++) {
      let left = (cap || 5.04) * DT
      for (const q of herd) (q.hx = q.X), (q.hy = q.Y)
      const t = herd.reduce((a, b) => (Math.hypot(a.X - P.X, a.Y - P.Y) < Math.hypot(b.X - P.X, b.Y - P.Y) ? a : b))
      if (orbit) {
        const at = Math.atan2(P.X - t.X, P.Y - t.Y), back = turnBack && (c.st === 'wind' && c.t > turnBack || c.st === 'strike'), e = back ? -way * 3 : ang(t.head + side - at), s = Math.min(left, Math.abs(e) * Math.hypot(P.X - t.X, P.Y - t.Y)), a = at + (Math.sign(e) * Math.PI) / 2
        const x = P.X, y = P.Y
        if (!back) way = Math.sign(e)
        if (s > 0.3 * DT && !go(P.X + Math.sin(a) * s, P.Y + Math.cos(a) * s)) go(P.X + Math.sin(a - Math.sign(e) * 0.6) * s, P.Y + Math.cos(a - Math.sign(e) * 0.6) * s)
        const go_ = Math.hypot(P.X - x, P.Y - y)
        if (cap) left = line ? Math.max(0, left - go_) : Math.sqrt(Math.max(0, left ** 2 - go_ ** 2))
      }
      const dx = t.X - P.X, dy = t.Y - P.Y, d = Math.hypot(dx, dy) || 1, s = Math.min(3.6 * DT, d, cap ? left : 9)
      go(P.X + (dx / d) * s, P.Y + (dy / d) * s)
      P.head = Math.atan2(t.X - P.X, t.Y - P.Y)
      W.log.length = 0
      W.step(DT)
      probe?.(m, P, W)
      o.hits += W.log.length
      o.giving = Math.max(o.giving, herd.filter((q) => q.cb.give > 0).length)
      herd.forEach((q, k) => {
        if (q.cb.st === 'wind' && was[k] !== 'wind') (o.attacks++, o.each[k]++, (o.first = Math.min(o.first, i * DT)), (o.gap = Math.max(o.gap, i * DT - last)), (last = i * DT))
        was[k] = q.cb.st
        if (!(q.cb.slip > 0) && W.mobClipN(q.X, q.Y, q, q.head)) o.clip++ // 夾死之後滑出來（wedgeOut）本來就准擦到一點邊，不算
        o.away = Math.max(o.away, Math.hypot(q.X - P.X, q.Y - P.Y))
      })
    }
    o.gap = Math.max(o.gap, seconds - last)
    return o
  } finally {
    Math.random = old
  }
}
