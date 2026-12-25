// 每個 SPAWN 項目一群。地圖座標 +Y 朝北，角度與 mobFree 相同。
import { capyMoves } from './capy_motion.mjs'
const dist = (a, b) => Math.hypot(a.X - b.X, a.Y - b.Y)
const toward = (a, b) => Math.atan2(b.X - a.X, b.Y - a.Y)
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const charge = 'capy_charge',
  bite = 'capy_bite'
const active = (m) => !m.hide && !m.net?.follow && m.cb?.st !== 'dead'
const point = (a, h, d) => ({ X: a.X + Math.sin(h) * d, Y: a.Y + Math.cos(h) * d })
const eps = 1e-7
export function capyHerd(world, random = Math.random) {
  const members = []
  let cooldown = 0,
    inside = false,
    alertGap = 0,
    launchGap = 0
  function add(m) {
    const a = {
      m,
      phase: 'rest',
      t: 0,
      wait: 2 + random() * 5,
      hp: m.cb?.hp,
      st: 'roam',
      index: members.length,
    }
    members.push(a)
    m.capy.state = a
  }
  // 前探也檢查橋面落差。規劃時忽略會一起移動的同伴，落腳前仍逐次檢查。
  function clear(m, x, y, h, plan = false, destination = false) {
    if (!plan)
      for (const b of members) {
        const n = b.m
        if (n === m || n.hide || n.cb?.st === 'dead') continue
        const d = Math.hypot(x - n.X, y - n.Y)
        if (d < 1.76 && d < dist(m, n) - eps) return false
      }
    // 岸線兩側取樣。用水面與實際站面的落差，避免把橋下河床當作入口。
    // 整段都陡就沿岸跑，已在陡岸上的個體仍能往淺處脫離。
    const depth = world.depth(m, x, y)
    if (depth > 0 && depth < 0.88 && depth > world.depth(m, m.X, m.Y)) {
      const rise = (dx, dy) => Math.max(0, world.depth(m, x + dx, y + dy)) - depth
      const dx = Math.max(rise(0.16, 0), rise(-0.16, 0)),
        dy = Math.max(rise(0, 0.16), rise(0, -0.16))
      if (Math.hypot(Math.max(0, dx), Math.max(0, dy)) > 0.16 * 0.42) return false
    }
    return world.free(m, x, y, h, plan, destination)
  }
  function pace(m, p) {
    const water = world.depth(m, p.X, p.Y)
    return 5.5 - 3.9 * Math.max(0, Math.min(1, (water - 0.44) / 0.31))
  }
  function reach(m, h, limit = Infinity, speed = 1) {
    const M = capyMoves[charge]
    let d = 0,
      t = 0
    while (t < M.strike - eps && d < limit) {
      const v = speed * pace(m, point(m, h, d))
      const step = Math.min(0.22, (M.strike - t) * v)
      const p = point(m, h, d + step)
      if (!clear(m, p.X, p.Y, h, true)) break
      d += step
      t += step / v
    }
    return d
  }
  function phase(a, name) {
    a.phase = name
    a.t = 0
    a.st = ['wind', 'strike', 'recover'].includes(name) ? name : 'roam'
    a.m.st = name === 'rest' ? 'idle' : 'move'
    a.m.v1 = 0
  }
  function alarm(group, source, dt) {
    const center = { X: 0, Y: 0 }
    for (const { m } of group) {
      center.X += m.X / group.length
      center.Y += m.Y / group.length
    }
    const away = toward(source, center)
    let best = -Infinity,
      heading = away,
      paths
    // 先選能讓最多成員一起通過的方向，平手時優先遠離來者。
    for (const offset of [0, 0.43, -0.43, 0.86, -0.86, 1.32, -1.32, Math.PI / 2, -Math.PI / 2, 1.85, -1.85]) {
      let score = -Math.abs(offset) * 0.45,
        full = true
      const candidate = new Map()
      for (const { m } of group) {
        const d = reach(m, away + offset, 3)
        candidate.set(m, d)
        score += Math.min(3, d) + (d >= 1 ? 4 : 0)
        if (d < 3) full = false
        if (score + 7 * (group.length - candidate.size) <= best) break
      }
      if (score > best) {
        heading = away + offset
        best = score
        paths = candidate
      }
      if (full && candidate.size === group.length) break
    }
    const lead = (m) => m.X * Math.sin(heading) + m.Y * Math.cos(heading)
    group.sort((a, b) => lead(b.m) - lead(a.m))
    // 依橫向站位向外分流，沿同伴前後順序出發。預警亮起後鎖線。
    const lateral = (m) => m.X * Math.cos(heading) - m.Y * Math.sin(heading)
    const lanes = group.slice().sort((a, b) => lateral(a.m) - lateral(b.m))
    const gap = ((8.5 + random() * 1.4) * Math.PI) / 180
    group.forEach((a, i) => {
      const offset = (lanes.indexOf(a) - (group.length - 1) / 2) * gap
      a.speed = 1 - (i % 2 ? 0.094 : 0) - random() * 0.009
      a.corner = heading
      a.heading = heading + offset
      a.leader = i ? group[0] : null
      a.locked = false
      a.lane = offset
      if (reach(a.m, a.heading, 3) < Math.min(2.4, paths.get(a.m))) a.heading = heading
      a.pause = (i % 2) * 0.69 + random() * 0.74
      a.returnSpeed = 1.15 + random() * 0.95
      a.look = heading + Math.PI + (random() - 0.5) * 2.9
      for (
        let retry = 0;
        retry < 6 && group.slice(0, i).some((b) => Math.abs(angle(a.look - b.look)) < 0.47);
        retry++
      )
        a.look += 0.76
      a.delay = 0.1 + i * 0.1
      a.path = paths.get(a.m)
      a.start = { X: a.m.X, Y: a.m.Y }
      a.stuck = 0
      a.side = random() < 0.5 ? 1 : -1
      a.phase = 'delay'
      a.t = -dt
    })
    cooldown = 5
  }
  function turn(m, h, dt) {
    const diff = angle(h - m.head),
      next = m.head + Math.sign(diff) * Math.min(Math.abs(diff), dt * 6)
    if (world.free(m, m.X, m.Y, next, false)) m.head = next
    return Math.abs(angle(h - m.head)) < 0.001
  }
  function move(m, h, d, dt) {
    if(m.cb.skillFx && m.cb.st==='roam')d*=globalThis.__cast20?.slow?.speed(m)??1
    const p = point(m, h, d)
    if (!clear(m, p.X, p.Y, m.head)) return false
    m.X = p.X
    m.Y = p.Y
    m.v1 = d / dt
    return true
  }
  function rest(a) {
    phase(a, 'rest')
    a.wait = 3 + random() * 5
    a.goal = null
    a.stuck = 0
  }
  // 先沿原路回來，受阻時沿固定側繞行，避免每格左右換邊。
  function walk(a, dt) {
    const { m, goal } = a
    const d = dist(m, goal),
      home = a.phase === 'return'
    if (
      d < 0.28 &&
      !(home && d > 0.02 && world.depth(m, m.X, m.Y) > 0 && world.depth(m, goal.X, goal.Y) <= 0)
    ) {
      if (home && a.t < 10 && !turn(m, a.look, dt)) return
      rest(a)
      return
    }
    let h = toward(m, goal)
    const speed = home ? Math.min(a.returnSpeed, pace(m, m)) : m.v
    if (a.detour > 0) {
      a.detour -= dt
      h = a.detourH
    } else {
      for (const off of [0, 0.7, -0.7, 1.4, -1.4, 1.9, -1.9]) {
        const k = h + off * a.side,
          p = point(m, k, Math.min(0.38, d))
        if (!clear(m, p.X, p.Y, k)) continue
        if (off) {
          a.detour = 0.38
          a.detourH = k
        }
        h = k
        break
      }
    }
    if (turn(m, h, dt) && move(m, h, Math.min(speed * dt, d), dt)) a.stuck = 0
    else a.stuck += dt
    if (a.stuck > 1.25 || a.t > 12) {
      a.side *= -1
      if (home && Math.hypot(m.X - m.hx, m.Y - m.hy) > m.rad) {
        a.goal = { X: m.hx, Y: m.hy }
        a.stuck = a.t = 0
        a.detour = 0
      } else rest(a)
    }
  }
  function wander(a) {
    const { m, index } = a
    // 群中心周圍各自散開覓食，輪流找淺水或乾地。
    const wet = world.depth(m, m.X, m.Y) < 0.1
    const radius = Math.min(m.rad * 0.7, 4)
    const h = (2 * Math.PI * index) / members.length + random() * 0.7 - 0.35
    for (let i = 0; i < 6; i++) {
      const p = point({ X: m.hx, Y: m.hy }, h + (i % 2 ? -0.35 : 0.35), radius * (0.55 + 0.45 * random()))
      if (!clear(m, p.X, p.Y, h, true, true)) continue
      const depth = world.depth(m, p.X, p.Y)
      if (depth > 0.65) continue
      a.goal = p
      if (wet ? depth > 0.1 : depth <= 0) break
    }
    if (!a.goal) {
      rest(a)
      return
    }
    a.stuck = a.detour = 0
    a.side = random() < 0.5 ? 1 : -1
    phase(a, 'walk')
  }
  function back(a) {
    const { m } = a
    a.goal = a.start
    // 取不同落腳點，過於靠近同伴的已選目標時換一處。
    for (let i = 0; i < 6; i++) {
      const p = point(a.start, a.look + i * 1.9, 0.65 + random() * 0.8)
      if (
        (i < 5 && world.depth(m, p.X, p.Y) > 0) ||
        Math.hypot(p.X - m.hx, p.Y - m.hy) > m.rad ||
        !clear(m, p.X, p.Y, a.look, true, true)
      )
        continue
      if (members.some((b) => b !== a && active(b.m) && dist(p, b.goal || b.start || b.m) < 1.92)) continue
      a.goal = p
      break
    }
    a.detour = a.stuck = 0
    phase(a, 'return')
  }
  function act(a, dt, P) {
    const m = a.m
    a.t += dt
    if (a.phase === 'rest') {
      if (a.t >= a.wait) wander(a)
      return
    }
    if (a.phase === 'walk' || a.phase === 'return') {
      walk(a, dt)
      return
    }
    if (a.phase === 'delay') {
      if (a.t + eps >= a.delay && alertGap <= eps) {
        phase(a, 'alert')
        alertGap = 0.1
      } else if (a.goal) {
        const d = dist(m, a.goal)
        if (d > 0.2) move(m, m.head, Math.min(m.v * dt, d), dt)
      }
      return
    }
    if (a.phase === 'pause') {
      if (a.t >= a.pause) back(a)
      return
    }
    if (a.phase === 'alert') {
      if (a.leader && active(a.leader.m) && a.leader.phase === 'wind' && !a.locked) {
        a.locked = true
        const lead = a.leader
        const adjustment = angle(lead.m.head - lead.corner - lead.lane)
        const desired = a.corner + a.lane + Math.max(-0.12, Math.min(0.12, adjustment))
        if (reach(m, desired, 3) >= Math.min(2.4, a.path)) a.heading = desired
      }
      const stuck = a.path < 0.7
      const fight = P && (dist(m, P) < 1.15 || (stuck && dist(m, P) <= capyMoves[bite].max))
      const facing = turn(m, fight ? toward(m, P) : a.heading, dt)
      if (fight && facing && dist(m, P) < 0.94)
        move(m, m.head + Math.PI, Math.min(1.6 * dt, 1 - dist(m, P)), dt)
      if (a.t + eps < 0.65) return
      if (!facing && a.t < 1.25) return
      if (!facing || (!fight && stuck)) {
        back(a)
        return
      }
      // 硬直或橋邊轉向可能讓兩隻同時準備好，仍要錯開起跑。
      if (!fight && launchGap > eps) return
      if (!fight) launchGap = 0.1
      a.mv = fight ? bite : charge
      a.limit = fight ? 0 : reach(m, m.head, Infinity, a.speed)
      a.traveled = 0
      a.hit = false
      phase(a, 'wind')
      world.warn(a)
      return
    }
    const M = capyMoves[a.mv]
    if (a.phase === 'wind') {
      if (a.t + eps >= M.wind) phase(a, 'strike')
      world.warn(a)
    } else if (a.phase === 'strike') {
      const x = m.X,
        y = m.Y
      if (M.dash) {
        const step = Math.min(a.speed * pace(m, m) * Math.min(dt, M.strike - a.t + dt), a.limit - a.traveled)
        if (step > eps && move(m, m.head, step, dt)) a.traveled += step
        else a.limit = a.traveled
      }
      if (!a.hit && P && (M.dash || a.t + eps >= M.at)) {
        a.hit = world.strike(a, P, x, y) || !M.dash
      }
      if (a.t + eps >= M.strike) {
        world.hide(a)
        phase(a, 'recover')
      }
    } else if (a.t + eps >= M.recover) phase(a, 'pause')
  }
  function step(dt, player) {
    if (!(dt > 0)) return
    // 主控選離任何存活成員最近的玩家。跟隨端完全交給快照。
    const players = members[0]?.m.net?.herdPlayers
    if (players) {
      let best = Infinity
      player = null
      for (const { m } of members) {
        if (!active(m)) continue
        for (const p of players) {
          if (p.safe) continue
          const d = dist(m, p)
          if (d < best) {
            best = d
            player = p
          }
        }
      }
    }
    cooldown -= dt
    alertGap -= dt
    launchGap -= dt
    let hurt = false,
      close = false,
      pressed = false,
      within = false
    const group = []
    for (const a of members) {
      const { m } = a,
        c = m.cb
      if (c && c.hp < (a.hp ?? c.max) && !m.net?.follow) hurt = true
      a.hp = c?.hp
      if (!active(m)) {
        if (a.phase !== 'rest') {
          world.hide(a)
          rest(a)
        }
        continue
      }
      if (player) {
        const d = dist(m, player)
        if (d < 5) close = true
        if (d < 6) within = true
        if (d < 1.15) pressed = true
      }
      if (['rest', 'walk', 'return'].includes(a.phase)) group.push(a)
    }
    // 四隻共用主控。跟隨時保留快照的剩餘冷卻，換手不能把原地的玩家當成新來者。
    // 先經過上面的血量更新及舊動作清理，接手後的新傷害仍可立刻驚動整群。
    if (members[0]?.m.net?.follow) {
      const source = members.find(({ m }) => m.net?.seen && m.cb?.st !== 'dead')
      if (source) {
        cooldown = source.m.cb.cd
        inside = source.m.cb.herdInside || cooldown > 0
      }
      return
    }
    // 玩家站在河灘上不動不會讓回巢者循環受驚。離開後再進入、貼身或受擊才重啟。
    if (!within) inside = false
    if (player && (hurt || ((pressed || (close && !inside)) && cooldown <= 0)) && group.length) {
      alarm(group, player, dt)
      inside = close
    }

    for (const a of members) {
      const { m } = a
      if (!active(m)) continue
      if (m.net && m.cb) {
        m.cb.cd = Math.max(0, cooldown)
        m.cb.herdInside = inside
      }
      if (m.cb?.st === 'stag' && a.phase !== 'delay') {
        if (a.phase === 'strike' || a.phase === 'wind') {
          world.hide(a)
          back(a)
        }
        continue
      }

      act(a, dt, player)
    }
  }
  return { add, step }
}
