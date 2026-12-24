// 首領有沒有在做事。只看位置、朝向、狀態，不讀繞步旗標；survey.test 與 boss_idle 共用。
// 首次：人第一次進到貼身距離（或牠第一次有機會打）之後，幾秒才起手。
// 空檔：上一招收完到下一招起手。兩招一組，短歇後、長歇後分開記；結束時還沒起手的也算一段。
// 沒在做事：半秒窗裡既沒有淨移動 7.5 公分，也沒有把身體往人的方向多轉 3.5 度（掉頭甩尾另給一秒）。原地左右抖、原地打轉都不算在做事。
export const LIMIT = { first: 3, short: 5, long: 7.5, calm: 1, count: 4, detour: 12.5 }
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), WIN = 30, NEAR = 3.6
export function watch() {
  const past = []
  let near = null, first = null, end = null, kind = 'short', n = 0, st = 'chase', lazy = 0, back = 0, calm = 0, away = 0, spin = 0, h, now = 0, at
  const gaps = []
  const close = (open) => gaps.push({ s: now - end, kind, away, open })
  return {
    // m：{X,Y,head,cb:{st,paceN,route}}，A：玩家
    // clear：中間沒有隔著柵欄、牆
    tick(m, A, clear = true) {
      const c = m.cb, d = Math.hypot(A.X - m.X, A.Y - m.Y), off = Math.abs(wrap(Math.atan2(A.X - m.X, A.Y - m.Y) - m.head))
      now += 1 / 60
      if (near === null && d <= NEAR && clear) near = now
      if (h !== undefined) spin = Math.max(spin, Math.abs(wrap(m.head - h)) * 57.3)
      const step = at ? Math.hypot(m.X - at[0], m.Y - at[1]) * 60 : 0
      at = [m.X, m.Y]
      h = m.head
      if (c.st === 'wind' && st !== 'wind') {
        n++
        if (first === null) first = near === null ? 0 : now - near
        else if (end !== null) close(false)
        end = null
      }
      if (c.st === 'chase' && st !== 'chase' && first !== null) (end = now), (away = 0), (kind = c.paceN && c.paceN % 2 === 0 ? 'long' : 'short')
      // 真的在繞路：有路線、而且身體在走
      if (end !== null && c.route && step > 0.3) away += 1 / 60
      st = c.st
      past.push([m.X, m.Y, off])
      if (past.length > WIN) past.shift()
      const o = past[0]
      // 掉頭甩尾：背向人轉也算在做事，但一段最多一秒，一直轉就是原地打轉
      const swing = off - o[2] > 0.06 && (back += 1 / 60) < 1
      if (c.st !== 'chase') back = 0
      const busy = c.st !== 'chase' || past.length < WIN || Math.hypot(m.X - o[0], m.Y - o[1]) > 0.075 || o[2] - off > 0.06 || swing
      lazy = busy ? 0 : lazy + 1 / 60
      if (lazy) calm = Math.max(calm, lazy + WIN / 60)
      if (c.st !== 'chase') past.length = 0
    },
    done() {
      if (end !== null) close(true)
      const top = (k) => Math.max(0, ...gaps.filter((g) => g.kind === k).map((g) => g.s))
      return { n, first: first ?? (near === null ? Infinity : now - near), short: top('short'), long: top('long'), gaps, calm, spin }
    },
  }
}
// 回傳不合格的原因；detour：地形要繞路的場合，超過的時間必須真的花在走路線上
export function faults(r, { detour = false } = {}) {
  const l = [], over = (g) => g.s - (detour ? Math.min(g.away, LIMIT.detour - LIMIT[g.kind]) : 0) > LIMIT[g.kind]
  if (!(r.first <= LIMIT.first)) l.push(`貼身後 ${r.first.toFixed(1)} 秒才第一次起手`)
  for (const g of r.gaps) if (over(g)) l.push(`${g.kind === 'long' ? '長' : '短'}歇後 ${g.s.toFixed(1)} 秒沒出手（繞路 ${g.away.toFixed(1)} 秒）`)
  if (r.calm > LIMIT.calm) l.push(`連續 ${r.calm.toFixed(1)} 秒沒在做事`)
  if (r.n < (detour ? 3 : LIMIT.count)) l.push(`只出手 ${r.n} 次`)
  return l
}
