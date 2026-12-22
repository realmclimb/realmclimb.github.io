// 本機狼群的兩個出手窗。只指定何時可選招和側翼目標，移動仍走原本的掃掠、轉向與地形檢查。
const arc = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (x, max) => Math.max(-max, Math.min(x, max))
const local = (m) => m.sp === 'wolf' && !m.cb?.elite && (!m.net || (!m.net.follow && m.net.solo()))
const pairScale = 0.7
const SLIDE = [0, 0.8, -0.8, 1.5, -1.5]
export function createPack() {
  const group = []
  let generation = 0
  let first = null,
    second = null,
    chosen = null,
    clock = 0,
    next = 0,
    began = 0
  // 扇形站位：中線慢慢跟著狼群實際的方位，每隻照左右順序各占一格，彼此留得下身體。
  // 12-23 原本三隻各自記住接敵時的方位，從同一邊跑來就擠在同一格，互相頂著左右抖。
  // 三隻展開到左右各四十五度，仍在玩家的格擋弧內；不在出招前自動繞到背後。
  const order = []
  let axis = 0,
    seen = -9
  const bearing = (m, P) => Math.atan2(m.X - P.X, m.Y - P.Y)
  function fan(dt, P) {
    let x = 0,
      y = 0
    for (let i = 0; i < group.length; i++) {
      const a = bearing(group[i], P)
      x += Math.sin(a)
      y += Math.cos(a)
    }
    const mean = Math.atan2(x, y)
    axis = seen === generation - 1 ? arc(axis + clamp(arc(mean - axis), dt * 0.9)) : mean
    seen = generation
    order.length = 0
    for (let i = 0; i < group.length; i++) {
      const m = group[i],
        c = m.cb
      // 差一點點不換位子，免得兩隻來回對調
      c.v2Key = arc(bearing(m, P) - axis) + (c.v2Rank || 0) * 0.12
      let k = order.length
      order.push(m)
      for (; k > 0 && order[k - 1].cb.v2Key > c.v2Key; k--) order[k] = order[k - 1]
      order[k] = m
    }
    const n = order.length,
      gap = n === 2 ? 0.96 : Math.min(0.78, (2 * Math.PI) / n)
    for (let i = 0; i < n; i++) {
      order[i].cb.v2Rank = i
      order[i].cb.v2Slot = arc(axis + (i - (n - 1) / 2) * gap)
    }
  }
  function member(m) {
    return group.length > 1 && group.includes(m) && local(m)
  }
  function prepare(dt, mobs, P, paused) {
    group.length = 0
    chosen = null
    if (paused) return
    clock += dt
    generation++
    let other = false
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i],
        c = m.cb
      if (!c || !c.agg || c.returning || c.st === 'dead' || m.hide || c.timid || c.hp <= 0 || c.introT > 0)
        continue
      if (!local(m)) {
        if (c.st === 'wind' || c.st === 'strike') other = true
        continue
      }
      if (Math.hypot(m.X - P.X, m.Y - P.Y) > 16) continue
      if (c.v2Seen !== generation - 1) {
        c.v2Time = c.v2Stuck = c.v2Feint = c.v2X = c.v2Y = 0
        c.v2Rank = 0
      }
      c.v2Seen = generation
      group.push(m)
    }
    if (group.length < 2) {
      if (!group.length) {
        first = second = null
        next = clock
      }
      return
    }
    fan(dt, P)
    if (first && (!group.includes(first) || !attacking(first))) first = null
    if (second && (!group.includes(second) || !attacking(second))) second = null
    if (!first && second) {
      first = second
      second = null
    }
    // 也辨識獨狼起手後才加入的同伴，不能突然多放一個名額。
    for (let i = 0; i < group.length; i++) {
      const m = group[i]
      if (!attacking(m) || first === m || second === m) continue
      if (!first) {
        first = m
        began = clock
        next = clock + 0.205
      } else second = m
    }
    if (other || second || clock < next || (first && (first.cb.st !== 'wind' || clock - began > 0.58))) return
    let best = -Infinity
    if (!first && group.length === 2) {
      const a = group[0].cb,
        b = group[1].cb
      if (
        (a.st === 'chase' && a.cd <= 0 && a.waitT < 0.66 && (b.st === 'recover' || b.cd > 0.21)) ||
        (b.st === 'chase' && b.cd <= 0 && b.waitT < 0.66 && (a.st === 'recover' || a.cd > 0.21))
      )
        return
    }
    for (let i = 0; i < group.length; i++) {
      const m = group[i],
        c = m.cb
      if (c.st !== 'chase' || c.cd > 0 || c.jam > 0.25 || c.guard || c.searchT > 0.5) continue
      const d = Math.hypot(P.X - m.X, P.Y - m.Y)
      if (d > 10 || (d > 6.2 && c.mcd.wolf_leap > 0)) continue
      const a = Math.atan2(m.X - P.X, m.Y - P.Y)
      const flank = first ? Math.abs(arc(a - Math.atan2(first.X - P.X, first.Y - P.Y))) : 0
      const score =
        (c.waitT || 0) +
        (first ? 0 : 0.48 * Math.cos(a - P.head)) +
        Math.min(1.4, flank) * 0.42 -
        Math.abs(arc(a + Math.PI - m.head)) * 0.12
      if (score > best) {
        chosen = m
        best = score
      }
    }
  }
  function attacking(m) {
    return m.cb.st === 'wind' || m.cb.st === 'strike'
  }
  function start(m) {
    if (m.sp !== 'wolf') return
    const c = m.cb
    c.v2Dmg = 1
    c.v2Feint = c.v2Time = 0
    if (!member(m)) return
    if (!first) {
      first = m
      began = clock
      next = clock + 0.205
    } else if (first !== m) {
      second = m
      c.v2Dmg = first.cb.v2Dmg = group.length === 2 ? 0.74 : group.length > 3 ? 0.75 : pairScale
      next = began + 1.78
    }
    chosen = null
  }
  // 守在自己那一格左右探步、假裝要撲，等輪到自己。每 1.1 秒換邊一次。
  function press(m, A, d, dt, face, move, turn, sweep, clear) {
    if (!member(m) || d > 9 || !clear(m, m.X, m.Y, A.X, A.Y)) return false
    const c = m.cb
    const t = (c.v2Time || 0) + dt
    c.v2Time = t
    const cycle = t / 1.1,
      u = cycle % 1
    // 擠不過去就先守在原地的方位，過一秒再回自己的位子
    c.v2Hold = Math.max(0, (c.v2Hold || 0) - dt)
    const target = c.v2Hold ? arc(face + Math.PI) : c.v2Slot + (Math.floor(cycle) % 2 ? -0.15 : 0.15)
    const feint = Math.sin(Math.max(0, Math.min(1, (u - 0.36) / 0.56)) * Math.PI) ** 2
    c.v2Feint = feint
    const r = 3.75 - 1.08 * feint
    const x = A.X + Math.sin(target) * r,
      y = A.Y + Math.cos(target) * r
    if (d > (c.v2Go === generation - 1 ? 6.4 : 5.6)) {
      c.v2Go = 0
      move(m, dt, x, y, c.speed * 0.73, 5.2)
      return true
    }
    const dx = x - m.X,
      dy = y - m.Y,
      dist = Math.hypot(dx, dy)
    // 快到位時照煞得住的速度收，不會衝過頭再折回來
    const speed = Math.min(dist * 5, Math.sqrt(18 * dist), 2.75 + 2.2 * feint)
    // 從跑過來接到側身遊走時帶著原本的速度，再慢慢轉向。原本速度從零重算，每次進到 5.8 公尺都會定住一格
    if (c.v2Go !== generation - 1) {
      const v = m.v1 || 0
      c.v2X = Math.sin(m.head) * v
      c.v2Y = Math.cos(m.head) * v
    }
    c.v2Go = generation
    const goal = dist > 0.001 ? speed / dist : 0,
      ax = dx * goal - c.v2X,
      ay = dy * goal - c.v2Y,
      gain = Math.min(1, (dt * 16) / (Math.hypot(ax, ay) || 1))
    c.v2X += ax * gain
    c.v2Y += ay * gain
    // 第二隻在名額開放前先望向獵物，讓前後兩次撲咬的實際出手重疊。
    const preparing = c.cd < 0.18 && next - clock < 0.2 && !second
    // 往旁邊走時身體偏過去。照側向速度偏，走到定點附近才不會因為目標方位翻面而左右甩頭
    const side = c.v2X * Math.cos(face) - c.v2Y * Math.sin(face),
      orient = preparing ? face : face + 0.4 * clamp(side / 1.8, 1) * (1 - feint)
    turn(m, arc(orient - m.head), 5, dt, A.X, A.Y)
    if (c.man) return true
    const want = Math.hypot(c.v2X, c.v2Y) * dt
    // 被同伴或樹擋住就沿著邊緣滑過去，不停在原地等換邊
    let moved = 0
    if (want > 0.0005)
      for (let i = 0; i < SLIDE.length && moved < want * 0.2; i++) {
        const a = SLIDE[i],
          k = dt * Math.max(0.4, Math.cos(a)),
          co = Math.cos(a) * k,
          si = Math.sin(a) * k
        moved += sweep(m, m.X + c.v2X * co - c.v2Y * si, m.Y + c.v2Y * co + c.v2X * si, m.head)
      }
    // 被擋下來就照實際走的速度算，下一格不會又用滿速往上撞
    const real = moved / Math.max(0.0001, dt),
      full = Math.hypot(c.v2X, c.v2Y)
    if (full > 0.3 && real < full * 0.7) {
      c.v2X *= Math.max(0.35, real / full)
      c.v2Y *= Math.max(0.35, real / full)
    }
    // 交給追擊用的是「往前」的速度，側移的那份不能變成往前衝
    m.v1 = Math.max(0, Math.min(real, c.v2X * Math.sin(m.head) + c.v2Y * Math.cos(m.head)))
    c.v2Stuck = moved < 0.001 && dist > 0.35 ? (c.v2Stuck || 0) + dt : 0
    if (c.v2Stuck > 0.32) {
      c.v2Hold = 1
      c.v2Stuck = 0
    }
    return true
  }
  return {
    prepare,
    member,
    start,
    press,
    ready: (m) => m === chosen,
    damage(m, guard, P, arcLimit) {
      if (!local(m)) return 1
      // 只補償三狼配對後從格擋弧外命中的傷害，不把背擊改判成成功格擋。
      const factor = m.cb.v2Dmg || 1
      if (
        guard &&
        factor === pairScale &&
        Math.abs(arc(Math.atan2(m.X - P.X, m.Y - P.Y) - P.head)) > arcLimit
      )
        return 0.38
      return factor
    },
  }
}
