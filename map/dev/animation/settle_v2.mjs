import { legSolver } from './hoof_charge.mjs'
// 四肢收尾。起步換承重腳、出招鬆開鎖腳、膝彎換面時，前面幾層的解算可能一格就換到另一個解，腿單格掃掉半公尺。
// 這裡限制顯示姿勢的加速度：每格最多比上一格快六成，約四格就追上解算結果；本來就連續的快動作碰不到上限，完全不改。
// 先逐關節限轉角，再看整條腿的蹄尖。蹄尖要「相對地面」和「相對身體」都突然變快才算跳：
// 踩住的腳在身體衝出去時相對身體很快，擺出去的腳相對地面很快，都是正常的。
// 只改畫面，不回授給鎖腳、混合器與判定；下一格取樣前由外層整組還原。
const TURN = { start: 12.6, add: 4.2, slow: 6 }, // 弧度／秒
  MOVE = { start: 1.6, add: 0.6, slow: 0.6 }, // 體長／秒
  GROW = 1.6
// 這格最多走多少。追趕中每格走剩下的一半多，快追上時自然減速
function pace(r, gap, dt, k, late) {
  const max = dt * Math.max(k.start, r * GROW + k.add)
  return gap > max || late ? Math.min(gap, max, Math.max(gap * 0.55, dt * k.slow)) : gap
}
export function settle(T, bones, length) {
  const rows = bones.map((b) => ({ b, q: b.quaternion, last: new T.Quaternion(), speed: 0, late: false, wide: 1 }))
  const legs = []
  for (const r of rows) {
    if (!/Horselink[LR]$/.test(r.b.name)) continue
    const toe = r.b.children[0]?.children[0] || r.b.children[0] || r.b
    // 這條腿自己的關節：從最上面的腿骨到蹄尖
    const chain = [], over = (o) => o && (over(o.parent), chain.push(o))
    over(toe)
    legs.push({ toe, end: r.b, knee: r.b.parent, hip: r.b.parent.parent, rows: rows.filter((o) => chain.includes(o.b)), at: new T.Vector3(), rel: new T.Vector3(), speed: 0, late: false, low: 0, up: 0 })
  }
  const p = new T.Vector3(),
    v = new T.Vector3()
  const a = new T.Vector3(), b = new T.Vector3(), d = new T.Vector3(), pole = new T.Vector3(), from = new T.Vector3()
  const keep = new T.Quaternion(), spin = new T.Quaternion(), inv = new T.Quaternion()
  // 把關節 o 從 from 方向轉到 to 方向（世界座標）
  function aim(o, x, to) {
    o.parent.getWorldQuaternion(inv).invert()
    spin.setFromUnitVectors(x.applyQuaternion(inv).normalize(), to.applyQuaternion(inv).normalize())
    o.quaternion.premultiply(spin)
    o.updateMatrixWorld(true)
  }
  function bend(f, up) {
    const { hip, knee, end } = f
    a.setFromMatrixPosition(hip.matrixWorld)
    b.setFromMatrixPosition(knee.matrixWorld)
    d.setFromMatrixPosition(end.matrixWorld)
    end.getWorldQuaternion(keep)
    const l = a.distanceTo(b),
      m = b.distanceTo(d)
    if (l < 1e-3 || m < 1e-3) return
    from.subVectors(d, a).normalize()
    pole.subVectors(b, a)
    d.sub(a)
    d.y += up
    const len = Math.max(Math.abs(l - m) + 1e-4, Math.min(l + m - 1e-4, d.length()))
    d.normalize()
    pole.addScaledVector(from, -pole.dot(from)).addScaledVector(d, -pole.dot(d))
    if (pole.lengthSq() < 1e-10) return
    const k = (l * l - m * m + len * len) / (2 * len)
    pole.setLength(Math.sqrt(Math.max(0, l * l - k * k))).addScaledVector(d, k)
    from.subVectors(b, a)
    d.multiplyScalar(len).sub(pole)
    aim(hip, from, pole)
    b.setFromMatrixPosition(knee.matrixWorld)
    from.setFromMatrixPosition(end.matrixWorld).sub(b)
    aim(knee, from, d)
    end.quaternion.copy(knee.getWorldQuaternion(inv).invert()).multiply(keep)
    end.updateMatrixWorld(true)
  }
  // loose：放寬倍數。穩定走跑的擺腿本來就快，只攔真正的跳；換動作、出招、受擊的接點才收緊
  // ground：撲咬落地時給，腿慢半拍還伸著的那隻腳自己屈起來，不讓後面貼地把整隻一格頂高十公分
  // x、z 是身體中心的渲染座標，y 是站面高度，h 是朝向
  return function step(dt, fresh, group, x, y, z, h, loose = 1, ground = null, stance = null) {
    if (dt <= 0) return
    const s = Math.sin(h),
      c = Math.cos(h)
    const local = (a, out) => out.set((a.x - x) * c - (a.z - z) * s, a.y - y, (a.x - x) * s + (a.z - z) * c)
    group.updateMatrixWorld(true)
    // 解算結果裡蹄尖幾乎沒動＝正踩著地。這條腿放寬，不然膝蓋慢半拍會把蹄子拖著走
    for (let i = 0; i < legs.length; i++) {
      const f = legs[i],
        still = p.setFromMatrixPosition(f.toe.matrixWorld).distanceTo(f.at) < dt * length * 0.6
      f.low = fresh ? p.y : Math.min(p.y, f.at.y)
      for (let j = 0; j < f.rows.length; j++) f.rows[j].wide = still && (!stance || stance.supports(f.end)) ? 4 : 1
    }
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (fresh) r.speed = r.late = 0
      else {
        const gap = r.q.angleTo(r.last),
          go = pace(r.speed, gap, dt * loose * r.wide, TURN, r.late)
        if (go < gap) r.q.slerp(r.last, 1 - go / gap)
        r.late = go < gap - 1e-4
        r.speed = go / dt
      }
    }
    group.updateMatrixWorld(true)
    for (let i = 0; i < legs.length; i++) {
      const f = legs[i]
      p.setFromMatrixPosition(f.toe.matrixWorld)
      local(p, v)
      if (fresh) f.speed = f.late = f.up = 0
      else {
        const gap = Math.min(p.distanceTo(f.at), v.distanceTo(f.rel)) / length,
          go = pace(f.speed, gap, dt * loose, MOVE, f.late)
        if (go < gap) {
          for (let j = 0; j < f.rows.length; j++) {
            const r = f.rows[j]
            r.q.slerp(r.last, 1 - go / gap)
          }
          f.rows[0].b.updateMatrixWorld(true)
          p.setFromMatrixPosition(f.toe.matrixWorld)
          local(p, v)
        }
        // 幾個關節各自慢半拍，蹄尖可能繞過兩端都低的弧線、鑽進地面，後面貼地會把整隻墊高。屈膝把蹄尖抬回來，掌的朝向不變
        // 只管貼近地面的腳，和舉高去抓人的爪子；撲擊、奔跑擺在半空的不用管。抬的量也限速，不然膝蓋會在一格內折起來
        const sunk = Math.max(0, ground ? Math.min(ground(p.x, p.z) + 0.022 - p.y, 0.14 * length) : 0, Math.min((f.low > y + 0.2 * length ? f.low : Math.min(f.low, y + 0.05 * length)) - p.y, 0.14 * length)),
          rate = dt * 1.5 * length
        f.up += Math.max(-rate, Math.min(rate, sunk - f.up))
        if (f.up > 1e-4) {
          bend(f, f.up)
          p.setFromMatrixPosition(f.toe.matrixWorld)
          local(p, v)
        }
        f.late = go < gap - 1e-4
        f.speed = Math.min(p.distanceTo(f.at), v.distanceTo(f.rel)) / length / dt
      }
      f.at.copy(p)
      f.rel.copy(v)
    }
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (!fresh) r.speed = r.q.angleTo(r.last) / dt
      r.last.copy(r.q)
    }
  }
}

// 接觸片段用世界座標，支撐期固定同一片蹄底。換腳前先判斷新落點能不能接住重心。
// 使用最後混合的骨架，四足原有的 restore 會在下一格還原，沒有狀態寫回戰鬥。
export function footwork(T, m, skin) {
  const { bones, boneInverses } = skin.skeleton
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const V = () => new T.Vector3()
  const delta = V(),
    point = V(),
    tmp = V()
  const adjust = legSolver(T, delta)
  const feet = [],
    rows = [],
    links = new Map()
  for (const c of bones) {
    if (!/Horselink[LR]$/.test(c.name)) continue
    let a = c.parent
    const joints = []
    while (/^(front|rear|clav)/.test(a.name)) {
      joints.push({ b: a, l: V() })
      if (!/^(front|rear|clav)/.test(a.parent.name)) break
      a = a.parent
    }
    const f = { a, c, joints, rows: [], samples: [], low: Infinity, swing: 0, hold: false }
    a.traverse((b) => {
      if (!b.isBone) return
      const row = {
        b,
        at: V(),
        speed: 0,
        last: new T.Quaternion(),
        source: new T.Quaternion(),
        budget: /^clav/.test(b.name) ? 0.105 : 0.23,
      }
      rows.push(row)
      f.rows.push(row)
      if (/^(front|rear)(Toe|Foot|Horselink)/.test(b.name)) links.set(b, f)
    })
    feet.push(f)
  }
  const idx = skinIndex.array,
    weights = skinWeight.array
  for (let i = 0; i < position.count; i++) {
    const k = 4 * i
    let best = k
    for (let j = k + 1; j < k + 4; j++) if (weights[j] > weights[best]) best = j
    const f = links.get(bones[idx[best]])
    if (!f) continue
    const parts = []
    point.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix)
    let sum = 0
    for (let j = k; j < k + 4; j++)
      if (weights[j]) {
        const b = idx[j]
        parts.push({ mat: bones[b].matrixWorld, p: point.clone().applyMatrix4(boneInverses[b]), w: weights[j] })
        sum += weights[j]
      }
    for (const p of parts) p.w /= sum
    f.samples.push({ parts, now: V(), anchor: V(), gap: Infinity })
  }
  let stamp = -2,
    lastX = 0,
    lastY = 0,
    gx = 0,
    gz = 0,
    limit = 0
  const g = m.g
  function read(f) {
    let low = Infinity,
      dx = 0,
      dz = 0,
      n = 0,
      slip = 0
    for (let i = 0; i < f.samples.length; i++) {
      const s = f.samples[i],
        p = s.now.setScalar(0)
      for (let j = 0; j < s.parts.length; j++) {
        const a = s.parts[j]
        p.addScaledVector(tmp.copy(a.p).applyMatrix4(a.mat), a.w)
      }
      const h = p.y - m.y - gx * (p.x - g.position.x) - gz * (p.z - g.position.z)
      if (h < low) {
        low = h
        f.bottom = p
      }
      if (s.gap < 0.016) {
        slip = Math.max(slip, Math.hypot(s.x - p.x, s.z - p.z))
        dx += s.anchor.x - p.x
        dz += s.anchor.z - p.z
        n++
      }
    }
    f.slip = slip
    f.low = low
    f.x = n ? dx / n : 0
    f.z = n ? dz / n : 0
    f.error = Math.hypot(f.x, f.z)
  }
  let free = false,
    charging = false,
    shoulder
  function constrain(list, ik = false) {
    for (let j = 0; j < list.length; j++) {
      const r = list[j],
        q = r.b.quaternion
      if (ik && !free) {
        const gap = q.angleTo(r.source)
        if (gap > r.budget) q.slerp(r.source, 1 - r.budget / gap)
      }
      const d = q.angleTo(r.last)
      const maxTurn =
        limit < Math.PI && r.b.name.startsWith('clavicle') && m.sp === 'deer' ? Math.min(limit, shoulder) : limit
      if (d > maxTurn) q.slerp(r.last, 1 - maxTurn / d)
    }
  }
  const axis = V(),
    shin = V(),
    across = V()
  function bendSide(f) {
    const b = f.c.parent
    tmp.setFromMatrixPosition(b.matrixWorld)
    axis.setFromMatrixPosition(b.parent.matrixWorld).sub(tmp).normalize()
    shin.setFromMatrixPosition(f.c.matrixWorld).sub(tmp).normalize()
    return shin.cross(axis).dot(across)
  }
  function hinge(f) {
    if (f.bend * bendSide(f) < 0 && Math.abs(f.bend) > 0.11) {
      for (let k = 0; k < 3 && f.bend * bendSide(f) < 0; k++) {
        for (const r of f.rows) r.b.quaternion.slerp(r.last, 0.5)
        f.a.updateMatrixWorld(true)
      }
    }
  }
  function place(f, dx, dz, height) {
    delta.set(dx, height - f.low + dx * gx + dz * gz, dz)
    if (delta.lengthSq() < 0.000001) return
    adjust(f, 5)
    constrain(f.rows, true)
    f.a.updateMatrixWorld(true)
    hinge(f)
    read(f)
  }
  const up = V(),
    spin = new T.Quaternion(),
    local = new T.Quaternion()
  function roll(f, target) {
    up.set(-gx, 1, -gz).normalize()
    for (let j = 0; j < 3 && f.low < target; j++) {
      const b = j === 0 ? f.c : j === 1 ? f.c.parent : f.c.parent.parent
      axis.setFromMatrixPosition(b.matrixWorld).sub(f.bottom).negate().cross(up)
      const radius = axis.length()
      if (radius < 0.02) continue
      b.parent.getWorldQuaternion(local).invert()
      axis.divideScalar(radius).applyQuaternion(local)
      b.quaternion.premultiply(spin.setFromAxisAngle(axis, Math.min(0.18, (target - f.low) / radius)))
      constrain(f.rows)
      f.a.updateMatrixWorld(true)
      hinge(f)
      read(f)
    }
  }
  let land, loose, spare
  function classify() {
    land = loose = Infinity
    spare = null
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i]
      if (f.slip > 0.026) loose = Math.min(loose, f.low)
      else if (f.low < land) {
        land = f.low
        spare = f
      }
    }
  }
  function step(dt, frame, fade, floor, pivot) {
    const c = m.cb
    if (dt <= 0 || fade > 0 || c.st === 'stag' || (c.st === 'roam' && m.st === 'idle')) return
    const line = c.st === 'strike' && c.moves[c.mv]?.shape === 'line'
    charging =
      (m.sp === 'ibex' || m.sp === 'deer') && (c.st === 'wind' || c.st === 'recover' || c.st === 'strike')
    free = m.sp === 'ibex' || (m.sp === 'deer' && !charging)
    const dist = Math.hypot(m.X - lastX, m.Y - lastY)
    const fresh = stamp !== frame - 1 || dist > 2
    lastX = m.X
    lastY = m.Y
    stamp = frame
    // 60 Hz 時每格上限 34.76 度。另限肩胛速度，避免鹿肩帶動整條腿跳動。
    limit = fresh ? Math.PI : Math.min(Math.PI, dt * 36.4)
    const dash = charging && c.moves[c.mv]?.shape === 'line'
    shoulder = line || pivot ? limit : dt * (dash && c.st === 'recover' ? 20 : 10)
    if (!fresh) constrain(rows)
    for (const r of rows) r.source.copy(r.b.quaternion)
    g.updateMatrixWorld(true)
    across.set(Math.cos(g.rotation.y), 0, -Math.sin(g.rotation.y))
    const { x, z } = g.position
    const deck = Math.abs(m.y - floor(x, z)) > 0.04
    gx = deck ? 0 : floor(x + 0.5, z) - floor(x - 0.5, z)
    gz = deck ? 0 : floor(x, z + 0.5) - floor(x, z - 0.5)
    if (Math.abs(gx) > 0.7) gx = 0
    if (Math.abs(gz) > 0.7) gz = 0
    const gallop = !fresh && dist > dt * 3.8
    let best,
      cost = Infinity,
      low = Infinity
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i]
      if (fresh) {
        f.hold = false
        f.swing = 0
        for (const s of f.samples) s.gap = Infinity
      }
      if (
        !fresh &&
        (((m.sp === 'deer' || m.sp === 'ibex') && !dash && !pivot) || (m.sp === 'wolf' && c.st === 'recover'))
      ) {
        let ratio = 1
        for (const r of f.rows) {
          const dist = point.setFromMatrixPosition(r.b.matrixWorld).distanceTo(r.at)
          if (dist > dt * 3) ratio = Math.min(ratio, Math.max(dt * 2.7, (r.speed * 1.55 + 0.7) * dt) / dist)
        }
        if (ratio < 1) {
          for (const r of f.rows) r.b.quaternion.slerp(r.last, 1 - ratio)
          f.a.updateMatrixWorld(true)
        }
      }
      if (!fresh) hinge(f)
      else f.bend = 0
      read(f)
      // 撲咬已停止位移，後掌仍在高速前擺。先收掌，避免輕擦地面一格又彈起。
      if (line && !gallop && m.sp === 'wolf' && !fresh && f.low < 0.05) {
        for (const r of f.rows) {
          if (r.b !== f.c) continue
          point.setFromMatrixPosition(f.c.matrixWorld)
          if (Math.hypot(point.x - r.at.x, point.z - r.at.z) > 6 * dt) {
            roll(f, 0.045)
            f.swing = 0.075
          }
          break
        }
      }
      low = Math.min(low, f.low)
      const score = f.low + Math.min(0.25, f.error * 1.8) + f.swing - (f.hold ? 0.018 : 0)
      if (score < cost) {
        cost = score
        best = f
      }
    }
    if (line && charging) {
      // 鹿羊衝刺已有踏點。限角後只在模型上補償同一片接觸面的殘差，避免二次解腿。
      let sx = 0,
        sz = 0,
        n = 0
      for (const f of feet)
        for (const s of f.samples) {
          const p = s.now
          if (s.gap < 0.025 && p.y - m.y - gx * (p.x - x) - gz * (p.z - z) < 0.025) {
            sx += s.x - p.x
            sz += s.z - p.z
            n++
          }
        }
      if (n && Math.hypot(sx, sz) > 0.005 * n) {
        delta.set(sx / n, 0, sz / n).clampLength(0, 0.025)
        for (const f of feet) for (const s of f.samples) s.now.add(delta)
        g.children[0].position.add(delta.applyQuaternion(local.copy(g.quaternion).invert()).divide(g.scale))
      }
      remember(0, fresh, dt, true)
      return
    }
    // 疾跑與撲擊保留原片騰空相，慢步和停轉必須先找到下一隻支撐腳。
    const flight = c.lift > 0 || ((line || gallop) && low > 0.025)
    let support = Infinity,
      next,
      price = Infinity
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i],
        old = !fresh && f.hold
      f.swing = Math.max(0, f.swing - dt)
      const stay = old && f.low < 0.024 && f.error < 0.046
      let plant = !flight && (f === best || stay || (f.low < 0.009 && !f.swing && f.error < 0.018))
      if (plant && f.error > 0.14) plant = false
      if (plant) {
        if (!charging || f.slip > 0.016 || f.low > 0.019) place(f, f.x, f.z, 0.003)
        if (f.error > 0.017 || f.slip > 0.024) plant = false
      }
      if (plant) support = Math.min(support, f.low)
      else if (old) f.swing = 0.075
      if (!plant && f.slip < 0.026 && f.low + f.swing < price) {
        price = f.low + f.swing
        next = f
      }
      if (!plant && (f.swing || f.error > 0.018) && f.low < 0.028 && (!charging || f.slip > 0.02))
        place(f, 0, 0, (pivot ? 0.055 : 0.026) + 0.016 * Math.sin((Math.PI * f.swing) / 0.075))
      f.hold = plant
    }
    // 交替換重心。前一隻腳的落點已超出腿長時，先讓另一隻能接地的腳落下。
    if (!flight && support > 0.008 && next && next.low < 0.15) {
      place(next, next.x, next.z, 0.003)
      support = Math.min(support, next.low)
      next.swing = 0
    }
    const transferring = (line || gallop) && support > 0.02
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i]
      if (f.slip > 0.022 && f.low < 0.02 + Math.min(0.06, support)) {
        const clearance = 0.036 + (transferring ? 0 : Math.min(0.06, support))
        place(f, 0, 0, clearance)
      }
    }
    // 腿長用盡時，把支撐交給距離地面最近、落點沒有飄走的腳。
    classify()
    if (loose < land + 0.017 && !flight && !transferring && spare && land < 0.18) {
      place(spare, 0, 0, Math.min(0.003, loose - 0.023))
      land = spare.low
      for (let i = 0; i < feet.length; i++) {
        const f = feet[i]
        if (f.slip > 0.026 && f.low < land + 0.018) place(f, 0, 0, land + 0.036)
      }
      classify()
    }
    // 腕到落點的水平距離夠長時，滾掌離地；不能讓整副身體被擺腿頂上去。
    if (!flight && !transferring && loose < land + 0.005) {
      for (let i = 0; i < feet.length; i++) {
        const f = feet[i]
        if (f.slip > 0.026 && f.low < land + 0.005) {
          // 原地換步時不可讓腿突然從錨點掃到片段另一側。保留上一格的彎曲，先滾掌再交接。
          if (dist < dt * 2.5 && f.slip > 0.08 && !charging && (m.sp === 'ibex' || m.sp === 'deer')) {
            for (const r of f.rows) r.b.quaternion.slerp(r.last, 0.8)
            f.a.updateMatrixWorld(true)
            read(f)
          }
          if (f.slip > 0.026) roll(f, land + 0.018)
        }
      }
      classify()
    }
    const dy = Math.max(0.0135 - loose, flight || transferring ? 0 : Math.max(-0.42, 0.003 - land), 0.001 - land)
    g.children[0].position.y += dy / g.scale.y
    remember(dy, fresh, dt, false)
  }
  function remember(dy, fresh, dt, dash) {
    const { x, z } = g.position
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i]
      if (dash) f.swing = 0
      f.bend = bendSide(f)
      f.hold = f.low + dy < 0.012
      for (let j = 0; j < f.samples.length; j++) {
        const s = f.samples[j],
          p = s.now
        s.x = p.x
        s.z = p.z
        s.gap = p.y + dy - m.y - gx * (p.x - x) - gz * (p.z - z)
        if (dash || !f.hold || s.gap >= 0.015 || !s.planted) s.anchor.copy(p)
        s.planted = f.hold && s.gap < 0.015
      }
    }
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      r.last.copy(r.b.quaternion)
      point.setFromMatrixPosition(r.b.matrixWorld)
      point.y += dy
      r.speed = fresh ? 0 : point.distanceTo(r.at) / dt
      r.at.copy(point)
    }
  }
  return { step, supports: (end) => !!links.get(end)?.hold }
}
