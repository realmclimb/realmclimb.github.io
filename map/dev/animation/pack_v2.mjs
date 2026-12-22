// 本機狼群的兩個出手窗。只指定何時可選招和側翼目標，移動仍走原本的掃掠、轉向與地形檢查。
const arc = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (x, max) => Math.max(-max, Math.min(x, max))
const local = (m) => m.sp === 'wolf' && !m.cb?.elite && (!m.net || (!m.net.follow && m.net.solo()))
const pairScale = 0.7
export function createPack() {
  const group = []
  let generation = 0
  let first = null,
    second = null,
    chosen = null,
    clock = 0,
    next = 0,
    began = 0
  // 兩隻以接敵時的正面為中線。保留側撲和假動作，但不在出招前自動繞過玩家的格擋弧。
  let left = null,
    right = null,
    axis = 0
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
      // 以進入圍攻時的方位為中心，避免每次收招又向側面偏一截，最後全繞到背後。
      if (c.v2Seen !== generation - 1) {
        const angle = Math.atan2(m.X - P.X, m.Y - P.Y)
        c.v2Time = c.v2Stuck = c.v2Feint = c.v2X = c.v2Y = c.v2W = 0
        c.v2Slot = angle
        c.v2Wing = arc(angle - P.head) < 0 ? -1 : 1
      }
      c.v2Seen = generation
      group.push(m)
    }
    if (group.length !== 2) left = right = null
    else if (!group.includes(left) || !group.includes(right)) {
      const a = group[0],
        b = group[1]
      const x = Math.atan2(a.X - P.X, a.Y - P.Y),
        y = Math.atan2(b.X - P.X, b.Y - P.Y)
      left = arc(x - y) < 0 ? a : b
      right = left === a ? b : a
      axis = x + arc(y - x) * 0.5
    }
    if (group.length < 2) {
      if (!group.length) {
        first = second = null
        next = clock
      }
      return
    }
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
  // 以接敵時的方位為基準。每 1.1 秒換邊探一步，目標不跟著自身角度無限旋轉。
  function press(m, A, d, dt, face, move, turn, sweep, clear) {
    if (!member(m) || d > 9 || !clear(m, m.X, m.Y, A.X, A.Y)) return false
    const c = m.cb
    const t = (c.v2Time || 0) + dt
    if (!c.v2Time) {
      // 四隻以上保留外圍包抄，三隻小隊在原接敵扇面左右探步，留出防禦方向。
      c.v2Base = group.length > 3 ? arc(face + Math.PI) : c.v2Slot
      c.v2Side = group.length > 3 ? (Math.sin(c.v2Base) > 0 ? 1 : -1) : c.v2Wing
    }
    // 剛輪到牠繞：從原本跑的速度接著走，不先歸零再起步
    if (c.v2Live !== generation && c.v2Live !== generation - 1) {
      c.v2X = Math.sin(m.head) * (m.v1 || 0)
      c.v2Y = Math.cos(m.head) * (m.v1 || 0)
      c.v2W = 0
    }
    c.v2Live = generation
    c.v2Time = t
    const cycle = t / 1.1,
      u = cycle % 1
    const sign = Math.floor(cycle) % 2 ? -1 : 1
    const target = left
      ? axis + (left === m ? -1 : 1) * (0.48 + 0.18 * sign)
      : c.v2Base + c.v2Side * (group.length > 3 ? 0.46 + 0.29 * sign : 0.32 * sign)
    const feint = Math.sin(Math.max(0, Math.min(1, (u - 0.36) / 0.56)) * Math.PI) ** 2
    c.v2Feint = feint
    const r = 3.75 - 1.08 * feint
    const x = A.X + Math.sin(target) * r,
      y = A.Y + Math.cos(target) * r
    if (d > 5.8) {
      move(m, dt, x, y, c.speed * 0.73, 5.2)
      c.v2X = Math.sin(m.head) * (m.v1 || 0)
      c.v2Y = Math.cos(m.head) * (m.v1 || 0)
      return true
    }
    const dx = x - m.X,
      dy = y - m.Y,
      dist = Math.hypot(dx, dy)
    // 速度連同方向一起加減速。原本只限快慢、方向說換就換，換邊那一格等於瞬間反向；
    // 被同伴擋住時快慢還一直往上加，對方一讓開就在一格內衝到全速，四隻腳全部跟不上。
    const speed = Math.min(dist * 5, Math.sqrt(18 * dist), 2.75 + 2.2 * feint) / Math.max(dist, 1e-6),
      gx = dx * speed - c.v2X,
      gy = dy * speed - c.v2Y,
      gain = Math.min(1, (dt * 14) / Math.max(1e-6, Math.hypot(gx, gy)))
    c.v2X += gx * gain
    c.v2Y += gy * gain
    // 第二隻在名額開放前先望向獵物，讓前後兩次撲咬的實際出手重疊。
    const preparing = c.cd < 0.18 && next - clock < 0.2 && !second
    // 往旁邊走時身體偏過去。照側向速度偏，走到定點附近才不會因為目標方位翻面而左右甩頭。
    const side = c.v2X * Math.cos(face) - c.v2Y * Math.sin(face),
      orient = preparing ? face : face + 0.4 * clamp(side / 1.8, 1) * (1 - feint)
    c.v2W += clamp(clamp(arc(orient - m.head) * 12, 5) - c.v2W, dt * 45)
    const head = m.head
    turn(m, c.v2W * dt)
    if (m.head === head) c.v2W = 0
    const step = Math.hypot(c.v2X, c.v2Y) * dt
    const moved = step > 1e-5 ? sweep(m, m.X + c.v2X * dt, m.Y + c.v2Y * dt, m.head) : 0
    if (moved < step * 0.99) {
      c.v2X *= moved / step
      c.v2Y *= moved / step
    }
    // 交給追擊用的是「往前」的速度，側移的那份不能變成往前衝
    m.v1 = Math.max(0, c.v2X * Math.sin(m.head) + c.v2Y * Math.cos(m.head))
    c.v2Stuck = step > 0.002 && moved < 0.001 ? (c.v2Stuck || 0) + dt : 0
    if (c.v2Stuck > 0.32) {
      c.v2Base = arc(face + Math.PI)
      c.v2Side = -c.v2Side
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
