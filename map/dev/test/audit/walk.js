// 尋路只產生按鍵方向，主角的位置、碰撞、戰鬥反推與潮水都交給正式 frame。
(tide) => {
  const d = __dbg,
    { P, cam, keys, renderer: r, walkTop, waterAt, blocked } = d,
    a = routeData
  d.setTide(tide, true)
  const b = __v6.TOWN.find((v) => v.id === 'A-07'),
    [x, y, u, v, width, deck] = a.DKSEG[1]
  const gate = d.ROUTES.ring.P.at(-2)
  const goals = [
    ['郵管站西門', b.x - b.w / 2, b.y, 2],
    ['西門外環道', ...gate, 3],
    ['梅朵原掘獸巢', ...a.MAIN[1], 1.6],
    ['薩洛坡信號柱', ...a.SIG[0].slice(0, 2), 7],
    ['退潮路石碑', ...a.MAIN[2], 2],
    ['第一盞導航燈柱', ...a.LAMPS[0].slice(0, 2), 3],
    ['碼頭岸側', d.ROUTES.water.P[0][0] - 3, y - width / 2 - 1, 3],
    ['碼頭', (x + u) / 2, (y + v) / 2, 2],
  ]
  const dist = (x, y) => Math.hypot(x - P.X, y - P.Y)
  let avoid = []
  // 加權 A*，以沿途可踏面傳遞高度，避免從橋下直接切到橋上。
  function plan([name, X, Y, R]) {
    const queue = [],
      best = new Map()
    function push(x, y, h, g, parent) {
      const k = (x * 2000 + y) * 2048 + Math.round(h * 2)
      if (best.get(k) <= g) return
      best.set(k, g)
      let n = { x, y, h, g, parent, k, f: g + 1.16 * Math.hypot(x - X, y - Y) },
        i = queue.length
      while (i && queue[(i - 1) >> 1].f > n.f) {
        queue[i] = queue[(i - 1) >> 1]
        i = (i - 1) >> 1
      }
      queue[i] = n
    }
    function pop() {
      const n = queue[0],
        z = queue.pop()
      if (queue.length) {
        let i = 0
        while (2 * i + 1 < queue.length) {
          let j = 2 * i + 1
          if (queue[j + 1]?.f < queue[j].f) j++
          if (queue[j].f >= z.f) break
          queue[i] = queue[j]
          i = j
        }
        queue[i] = z
      }
      return n
    }
    push(Math.round(P.X), Math.round(P.Y), P.y, 0, null)
    while (queue.length && best.size < 90000) {
      const n = pop()
      if (n.g !== best.get(n.k)) continue
      if (Math.hypot(n.x - X, n.y - Y) <= R && (name !== '碼頭' || Math.abs(n.h - deck) < 0.2)) {
        const path = []
        for (let q = n; q; q = q.parent) path.push([q.x, q.y])
        return path.reverse()
      }
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const x = n.x + i,
            y = n.y + j,
            l = Math.hypot(i, j)
          if (!l || x < 3 || y < 3 || x > 1197 || y > 1097) continue
          const h = walkTop(x, y, n.h),
            water = waterAt(x, y) - h
          if (
            best.get((x * 2000 + y) * 2048 + Math.round(h * 2)) <= n.g + l ||
            h - n.h > 1.25 ||
            blocked(x, y, n.h, true) ||
            blocked(x - i / 2, y - j / 2, n.h, true)
          )
            continue
          const cost = avoid.some((p) => Math.hypot(p[0] - x, p[1] - y) < 2) ? 12 : 0
          push(
            x,
            y,
            h,
            n.g + cost + l * (water > 1.1 ? 2.4 : water > 0.3 ? 1.3 : 1) + Math.abs(h - n.h) * 0.25,
            n,
          )
        }
    }
    return []
  }
  const trace = [],
    legs = [],
    render = r.render
  let frame = 0,
    leg = 0,
    path = [],
    history = [],
    attempt = 0,
    start = 0,
    last = {},
    meters = 0,
    wet = 0
  const here = () => [P.X, P.Y, P.y]
  const spawn = here()
  const section = Array.from({ length: 12 }, (_, i) => {
    const X = x - 8 + i
    return [X, y, d.gridH(X, y), walkTop(X, y, deck), waterAt(X, y)]
  })
  function obstruction(X, Y) {
    const npc = __v6.WALKERS.find((w) => Math.hypot(X - w.X, Y - w.Y) < 0.8 && P.y < w.y + 1.5)
    if (npc) return '巡走 NPC ' + npc.n
    if (blocked(X, Y, P.y, true)) {
      const { c } = d.whoBlocks(X, Y)
      const near = c.filter((q) => q.top > P.y + 0.3)
      return near.length
        ? '碰撞體中心約 ' + near.map((q) => [q.x, q.y].join(',')).join('／')
        : '樹木或模型碰撞格'
    }
    // 身體長度不等於舊半徑。沿用正式碰撞的最近點，避免把頭尾誤報成地形。
    for (const m of d.MOBS) {
      if (!m.o || m.hide || !(P.y < m.y + m.r) || (m.net?.follow && !m.net.seen) || m.cb?.st === 'dead') continue
      const cap = a.bodyCap(m)
      if (cap && m.cb.lift > .3) continue
      const gap = cap ? a.heroGapAt(m, X, Y) : Math.hypot(m.X - X, m.Y - Y) - m.r - a.PR
      if (gap < 0) return '生物 ' + m.sp + '，重疊 ' + (-gap * 1000).toFixed(2) + ' mm'
    }
    return '前方可站面高差 ' + (walkTop(X, Y, P.y) - P.y).toFixed(2) + ' m'
  }

  function shot() {
    r.info.reset()
    render.call(r, d.scene, d.camera)
    if (r.getContext().isContextLost()) throw Error('繪圖環境遺失')
    return r.domElement.toDataURL('image/jpeg', 0.9).split(',')[1]
  }
  function run() {
    const events = []
    keys.KeyW = true
    r.render = () => {}
    try {
      for (let t = 0; t < 240 && leg < goals.length; t++) {
        const goal = goals[leg],
          [name, X, Y, R] = goal
        function report(kind, level, detail) {
          if (frame - (last[kind] ?? -1000) < 60) return
          last[kind] = frame
          events.push({
            kind,
            level,
            key: name,
            pos: here(),
            frame,
            detail,
            ground: walkTop(P.X, P.Y, P.y),
            water: waterAt(P.X, P.Y),
            image: shot(),
          })
        }
        if (
          dist(X, Y) <= R + 0.45 &&
          (name !== '碼頭' || (!P.swim && P.onG && Math.abs(P.y - deck) < 0.2))
        ) {
          legs.at(-1).end = here()
          legs.at(-1).finish = frame
          leg++
          path = []
          history = []
          avoid = []
          attempt = 0
          start = frame
          last = {}
          continue
        }
        if (!path.length) {
          if (!attempt) legs.push({ name, target: [X, Y], radius: R + 0.45, start: frame, plans: [] })
          path = plan(goal)
          legs
            .at(-1)
            .plans.push({
              at: frame,
              length: path.length,
              bad: path.length > 1 ? d.checkRoute(path).length : null,
            })
          if (!path.length && name === '碼頭' && !attempt) {
            // 尋路無法跨越斷面時仍實走至碼頭下方，分開記錄平面抵達與甲板可達性。
            path = plan(['碼頭投影', X, Y, R])
            legs
              .at(-1)
              .plans.push({
                at: frame,
                length: path.length,
                bad: path.length > 1 ? d.checkRoute(path).length : null,
                projection: true,
              })
          }
          if (!path.length || ++attempt > 10 || frame - start > 12000) {
            report(
              'unreached',
              1,
              '尋路或重試上限，停止連續走測' +
                (name === '碼頭'
                  ? '，甲板高 ' + deck.toFixed(2) + ' m，主角高 ' + P.y.toFixed(2) + ' m'
                  : ''),
            )
            return { events, done: true, failed: true }
          }
        }
        while (path.length > 1 && dist(...path[0]) < 0.52) path.shift()
        const [x, y] = path[0]
        cam.yaw = Math.atan2(x - P.X, y - P.Y)
        const prev = here()
        d.frame(1, 1 / 30)
        frame++
        meters += dist(...prev)
        if (P.swim) wet++
        if (d.CB.dead) {
          report('death', 1, '主角倒下，停止以免重生跳點')
          return { events, done: true, failed: true }
        }
        const g = walkTop(P.X, P.Y, P.y),
          depth = waterAt(P.X, P.Y) - g
        if (frame % 15 === 0) trace.push([frame, ...here(), P.swim])
        if (!here().every(Number.isFinite) || P.X < 3 || P.Y < 3 || P.X > 1197 || P.Y > 1097) {
          report('outside', 1, '超出 tryMove 界線')
          return { events, done: true, failed: true }
        }
        if (g - P.y > 0.001) report('below', 1, '腳底低於可站面 ' + (g - P.y).toFixed(3) + ' m')
        if (!P.swim && P.vy < -7 && P.y - g > 1)
          report('fall', 2, '下墜速度 ' + P.vy.toFixed(2) + ' m/s，離地 ' + (P.y - g).toFixed(2) + ' m')
        if (blocked(P.X, P.Y, P.y))
          report('inside', 2, obstruction(P.X, P.Y) + '，上格腳高 ' + prev[2].toFixed(2) + ' m')
        history.push(prev)
        if (history.length === 60) {
          const displacement = dist(...history.shift())
          if (displacement < 0.3) {
            const tx = P.X + 0.2 * Math.sin(cam.yaw),
              ty = P.Y + 0.2 * Math.cos(cam.yaw)
            const reason = obstruction(tx, ty)
            report(
              depth > 0 || P.swim ? 'water' : 'stuck',
              reason.startsWith('生物') ? 3 : 2,
              '2 秒移動 ' + displacement.toFixed(3) + ' m，往 ' + [x, y] + '，' + reason,
            )
            avoid.push([x, y])
            path = []
            history = []
          }
        }
        if (path.length === 1 && dist(x, y) < 0.18) path = []
        if (name === '碼頭' && dist(X, Y) <= R + 0.45 && P.y < deck - 1) {
          report(
            'unreached',
            1,
            '到達碼頭投影下方，甲板高 ' + deck.toFixed(2) + ' m，主角高 ' + P.y.toFixed(2) + ' m',
          )
          return { events, done: true, failed: true }
        }
        if (events.length) break
      }
      return { events, done: leg === goals.length }
    } finally {
      keys.KeyW = false
      r.render = render
    }
  }
  window.walkAudit = { run, summary: () => ({ spawn, goals, legs, frame, meters, wet, trace, section }) }
  return { spawn, goals }
}
