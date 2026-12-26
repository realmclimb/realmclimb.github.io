// 單手劍的右臂：劍的位置完全照舊，只改手臂怎麼握到它。
// 手腕折、前臂擰超過人做得到的範圍時，依序用手肘繞「肩到腕」轉、前臂分擔、手在握柄上微斜來化解；沒超過就一點都不動。
const DEG = Math.PI / 180
const GRIP = [-0.046, 0.084, -0.017] // 掌心，握柄穿過的地方
const FREE = [70, 40, 70, 34, 26].map((a) => a * DEG)
const over = (x, a, w) => (x > a ? ((x - a) / w) ** 2 : 0)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// tight：武器跟著手走（雙刀拔收），不在握柄上斜握；left：左手
export function swordArm(T, [collar, arm, fore, hand], { tight = false, left = false } = {}) {
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), Y = V().set(0, 1, 0)
  const S = V(), E0 = V(), G = V(), grip = V(), cq = Q(), ci = Q(), hq = Q(), n = V(), n0 = V(), side = V(), side0 = V(), a = V(), b = V(), c = V(), E = V(), H = V(), q = Q(), t = Q(), sw = Q(), h0 = Q(), hs = Q()
  const raw = [Q(), Q(), Q()], put = [Q(), Q(), Q()], out = [Q(), Q(), Q()], last = [Q(), Q(), Q()], bones = [arm, fore, hand]
  const world = new T.Matrix4(), inv = new T.Matrix4(), base = { p: V(), q: Q(), s: V() }, mine = { p: V(), q: Q() }
  let x = [0, 0, 0, 0, 0], total = 0, known = false, busy = false, shownBy = null, L1 = 0, L2 = 0, az0 = 0, fr0 = 0, sum0 = 0
  const rollOf = (g) => 2 * Math.atan2(g.y, g.w)
  const cut = (g, s) => { s.setFromUnitVectors(Y, a.copy(Y).applyQuaternion(g)); return wrap(rollOf(t.copy(s).invert().multiply(g))) }
  // 這一格原本的手臂 → 之後每次試算共用的量
  function read() {
    collar.getWorldQuaternion(cq); ci.copy(cq).invert(); hand.getWorldQuaternion(hq)
    S.setFromMatrixPosition(arm.matrixWorld); E0.setFromMatrixPosition(fore.matrixWorld); H.setFromMatrixPosition(hand.matrixWorld)
    grip.fromArray(GRIP); if (left) grip.x *= -1; grip.multiplyScalar(hand.matrixWorld.getMaxScaleOnAxis())
    G.copy(grip).applyQuaternion(hq).add(H)
    L1 = S.distanceTo(E0); L2 = E0.distanceTo(H)
    fr0 = cut(raw[1], sw); az0 = Math.atan2(a.x, a.z)
    const all = fr0 + cut(raw[2], hs)
    total = known && busy ? total + wrap(all - total) : wrap(all) // 接著上一格算，過了半圈也不跳號
    if (Math.abs(total) > 240 * DEG) total = wrap(total) // 繞太遠就認最近的那一圈，不然會一直覺得擰過頭、越轉越遠
    sum0 = all
    n0.subVectors(H, S).normalize(); side0.subVectors(E0, S); side0.addScaledVector(n0, -side0.dot(n0)).normalize()
  }
  function solve(v) {
    // 手：先繞柄轉，再在掌面裡斜
    q.copy(hq)
    if (v[4]) q.multiply(t.setFromAxisAngle(b.set(0, 0, 1), v[4]))
    if (v[3]) q.multiply(t.setFromAxisAngle(b.set(1, 0, 0), v[3]))
    H.copy(G).sub(c.copy(grip).applyQuaternion(q))
    n.subVectors(H, S); const d = Math.min(n.length(), (L1 + L2) * 0.9995); n.normalize()
    side.copy(side0).applyQuaternion(t.setFromUnitVectors(n0, n)).applyAxisAngle(n, v[0])
    const k = T.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)
    E.copy(S).addScaledVector(n, L1 * k).addScaledVector(side, L1 * Math.sqrt(1 - k * k)); H.copy(S).addScaledVector(n, d)
    a.subVectors(E, S).normalize().applyQuaternion(ci); b.subVectors(H, E).normalize().applyQuaternion(ci)
    const up = out[0].setFromUnitVectors(Y, a); c.copy(b).applyQuaternion(t.copy(up).invert())
    up.multiply(t.setFromAxisAngle(Y, Math.atan2(c.x, c.z) - az0 - v[1]))
    c.copy(b).applyQuaternion(t.copy(up).invert()); sw.setFromUnitVectors(Y, c)
    out[1].copy(sw).multiply(t.setFromAxisAngle(Y, fr0 + v[2]))
    h0.copy(cq).multiply(up).multiply(out[1]).invert().multiply(q); out[2].copy(h0)
    // 量：手腕兩個方向、前臂與手腕各擰多少
    c.set(0, 0, 1).applyQuaternion(h0); const dev = Math.asin(T.MathUtils.clamp(c.y, -1, 1)), cos = Math.cos(dev), m = Math.hypot(c.x, c.z) || 1
    a.set((-c.x / m) * Math.sin(dev), cos, (-c.z / m) * Math.sin(dev)); b.crossVectors(c, a); c.set(0, 1, 0).applyQuaternion(h0)
    const flex = Math.atan2(c.dot(b), c.dot(a)), hr = cut(h0, hs), part = fr0 + v[2]
    const tw = total + wrap(part + hr - sum0)
    return { dev: Math.abs(dev) / DEG, flex: Math.abs(flex) / DEG, tw: Math.abs(tw) / DEG, hr: Math.abs(hr) / DEG, part: Math.abs(part) / DEG }
  }
  const limits = (r, v) => over(r.dev, 34, 8) + over(r.flex, 30, 8) + over(r.tw, 70, 9) + over(Math.abs(v[1]) / DEG, 48, 8) + over(r.hr, 62, 16) + over(r.part, 80, 16)
  let loose = false // 只看角度合不合理，不管離上一格多遠
  function cost(v, step) {
    const r = solve(v)
    let k = limits(r, v)
    if (busy && !loose && k > 60) k = 60 + 0.05 * (k - 60) // 超很多時也不准一格硬拗回來，照單格上限慢慢收
    if (busy && !loose) k += 10 * (over(r.dev, 41, 3) + over(r.flex, 41, 3)) // 手腕看得出折斷的角度，寧可多用一點單格轉角
    if (loose) { for (let j = 0; j < 5; j++) k += (v[j] / FREE[j]) ** 2; return k }
    if (k === 0 && !busy) return 0
    for (let j = 0; j < 5; j++) k += (v[j] / FREE[j]) ** 2 + 0.5 * ((v[j] - x[j]) / (22 * DEG * step)) ** 2
    if (busy) for (let j = 0; j < 3; j++) { const d = out[j].angleTo(last[j]) / DEG; k += 5 * over(d, 27 * step, 4) + 40 * over(d, 32 * step, 1.5) }
    return k
  }
  const TRY = [0.35, 0.2, 0.35, 0.18, 0.16]
  const NUDGE = [[0.5, 0, 0], [-0.5, 0, 0], [0, 0.4, 0], [0, -0.4, 0], [0, 0, 0.5], [0, 0, -0.5], [0.4, -0.3, 0.3], [-0.4, 0.3, -0.3]]
  function descend(step, from = x) {
    let v = from.slice(), k = cost(v, step)
    for (let h = 1; h > 0.03; h /= 2) for (let g = 0; g < 5; g++) {
      let hit = false
      for (let j = 0; j < (tight ? 3 : 5); j++) for (const u of [1, -1]) { const z = v.slice(); z[j] += u * h * TRY[j]; const e = cost(z, step); if (e < k - 1e-6) { k = e; v = z; hit = true; break } }
      if (!hit) break
    }
    return v
  }
  // 每格動畫更新之前先還原：姿勢停住時動畫系統不會重寫骨頭，前面的接招與命中停頓也要看到原本的手臂
  function restore() {
    if (!shownBy) return
    if (shownBy.position.equals(mine.p) && shownBy.quaternion.equals(mine.q)) { shownBy.position.copy(base.p); shownBy.quaternion.copy(base.q) }
    bones.forEach((o, j) => { if (o.quaternion.equals(put[j])) o.quaternion.copy(raw[j]) })
    shownBy = null
  }
  // 動作啟動的瞬間，動畫系統會把骨頭當下的角度記成「原始值」，之後沒有軌道的骨頭就用它：讓它記到的是原本的手臂
  function guard(mixer) {
    const start = mixer._activateAction
    mixer._activateAction = function (action) {
      const on = shownBy && bones.map((o, j) => o.quaternion.equals(put[j]) && o.quaternion.copy(raw[j]))
      start.call(this, action)
      if (on) bones.forEach((o, j) => on[j] && o.quaternion.copy(put[j]))
    }
  }
  // 找出這一格的手臂並寫到骨頭上。moved：手要去的地方已經改過，就算沒超過範圍也要重解
  function settle(dt, moved) {
    const step = T.MathUtils.clamp(dt * 60, 0.05, 3)
    known = true
    if (!moved && x.every((v) => v === 0) && cost(x, step) === 0) { busy = false; raw.forEach((r, j) => last[j].copy(r)); return false }
    if (!busy) raw.forEach((r, j) => last[j].copy(r))
    busy = true
    let y = descend(step), k = cost(y, step)
    // 單格仍轉太快（剛換動作的那幾格）：多從幾個起點找，把轉動分給三個關節
    const fast = () => out.some((q, j) => q.angleTo(last[j]) > 33 * DEG * step)
    if (fast()) for (const [a, b, c] of NUDGE) { const z = x.slice(); z[0] += a; z[1] += b; z[2] += c; const w = descend(step, z), e = cost(w, step); if (e < k) { k = e; y = w } }
    x = y
    // 走進死角（附近每個方向都更差，但角度明顯不合理）：從原姿勢重新找，照單格上限走過去
    if (limits(solve(x), x) > 3) {
      loose = true; y = descend(step, [0, 0, 0, 0, 0]); loose = false
      if (limits(solve(y), y) < 0.6 * limits(solve(x), x)) {
        const from = x, mix = (f) => from.map((v, j) => v + wrap(y[j] - v) * f), fits = (f, most = 29) => { solve(mix(f)); return out.every((q, j) => q.angleTo(last[j]) <= most * DEG * step) }
        let lo = 0, hi = 1
        if (fits(1)) lo = 1; else for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m }
        x = mix(lo > 0.06 || !fits(0.06, 33) ? lo : 0.06)
      }
    }
    x[0] = wrap(x[0]); if (x.every((v) => Math.abs(v) < 0.4 * DEG)) x.fill(0)
    solve(x)
    bones.forEach((o, j) => { put[j].copy(o.quaternion.copy(out[j].normalize())); last[j].copy(out[j]) })
    arm.updateWorldMatrix(false, true)
    return true
  }
  const start = () => { bones.forEach((o, j) => raw[j].copy(o.quaternion)); collar.updateWorldMatrix(true, false); arm.updateWorldMatrix(false, true) }
  const stop = () => { busy = known = false; x.fill(0); return false }
  // on：劍握在手上、右臂由動作片段控制
  function update(dt, sword, on) {
    restore()
    if (!on || !sword || sword.parent !== hand) return stop()
    start(); read()
    world.copy(sword.matrixWorld)
    if (!settle(dt, false)) return false
    base.p.copy(sword.position); base.q.copy(sword.quaternion); base.s.copy(sword.scale)
    // 劍回到原來的世界位置
    world.premultiply(inv.copy(hand.matrixWorld).invert()).decompose(sword.position, sword.quaternion, b); sword.scale.copy(base.s)
    mine.p.copy(sword.position); mine.q.copy(sword.quaternion); sword.updateMatrixWorld(true)
    shownBy = sword
    return true
  }
  // 手改去別的地方：move(手的世界朝向, 掌心的世界位置) 直接改這兩個值。呼叫的人負責每格先把骨頭還原
  function reach(dt, move) {
    start(); read(); move(hq, G)
    return settle(dt, true)
  }
  return { update, reach, stop, restore, guard, get state() { return busy ? x.map((v) => Math.round(v / DEG)) : null } }
}
