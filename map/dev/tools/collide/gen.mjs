// 從三角面產生碰撞盒：在拿掉舊盒子的地圖上，沿模型表面一圈算「身體離面多遠」，取離面固定距離的等距線，折線每一段放一個盒子。
import { collect, Near } from './solid.mjs'
import { put, go, settle, steep, SLIDE, reach } from './reach.mjs'

const FOOT = .22   // 腳踝以下的凹凸直接走過去
const PR = .35, C = .1, NEAR = 1.3   // 身體半徑、格距、只展開離表面這麼近的地方
export const LEVEL = .45, IN = .1, OUT = .22  // 人停在離面 45 公分（空 10 公分）；折線往石頭裡最多偏 10 公分、往外最多 22 公分

export function without(w, pred) {   // 拿掉舊碰撞，回傳拿掉了哪些
  const gone = new Set()
  for (const [k, list] of w.COLS) { const keep = list.filter(c => !pred(c) || (gone.add(c), false)); if (keep.length !== list.length) w.COLS.set(k, keep) }
  return gone
}
export function insert(w, x, y, ang, hl, hw, top = 99, bot) {
  const c = { x, y, c: Math.cos(ang), s: Math.sin(ang), hl, hw, top, bot, made: 1, src: 0 }, r = PR + Math.hypot(hl, hw), q = w.CELL
  for (let i = Math.floor((x - r) / q); i <= Math.floor((x + r) / q); i++) for (let j = Math.floor((y - r) / q); j <= Math.floor((y + r) / q); j++) { const k = i * 1000 + j; if (!w.COLS.has(k)) w.COLS.set(k, []); w.COLS.get(k).push(c) }
  return c
}

// 從範圍邊緣往裡連，離面夠遠、連得到的才算外面。模型肚子裡和岩塊之間的空洞不必再圍一圈
export function outside(near, nodes, [x0, y0, x1, y1], level = LEVEL) {
  const at = new Map(), Q = [], ok = new Uint8Array(nodes.length / 4), k = (x, y) => Math.round(x * 2) * 5000 + Math.round(y * 2)
  for (let n = 0; n < nodes.length; n += 4) { const q = k(nodes[n], nodes[n + 1]), m = at.get(q); if (m) m.push(n); else at.set(q, [n]); if (nodes[n + 3] < 2 && Math.min(nodes[n] - x0, x1 - nodes[n], nodes[n + 1] - y0, y1 - nodes[n + 1]) < 1 && near.dist(nodes[n], nodes[n + 1], nodes[n + 2], level, FOOT) >= level) { ok[n / 4] = 1; Q.push(n) } }
  for (let i = 0; i < Q.length; i++) { const n = Q[i]; for (const [a, b] of [[.5, 0], [-.5, 0], [0, .5], [0, -.5]]) for (const m of at.get(k(nodes[n] + a, nodes[n + 1] + b)) || []) if (!ok[m / 4] && Math.abs(nodes[m + 2] - nodes[n + 2]) < .8 && near.dist(nodes[m], nodes[m + 1], nodes[m + 2], level, FOOT) >= level) { ok[m / 4] = 1; Q.push(m) } }
  const out = []; for (const n of Q) out.push(nodes[n], nodes[n + 1], nodes[n + 2], nodes[n + 3]); return out
}

// 走得到的地方，記每一格的腳高與離面距離。同一格上下兩層分開記
export function field(w, near, seeds, box, level = LEVEL, climb = 8, stop = () => false) {   // climb：衝刺比下滑快，陡坡上還衝得上去幾公尺，盒子要跟著往上圍
  const P = w.P, at = new Map(), E = [], pack = (i, j) => i * 20000 + j
  const find = (i, j, h, t = .8) => at.get(pack(i, j))?.find(e => Math.abs(e.h - h) < t)
  // 陡坡上旁邊那塊石頭比頭頂還高，往上走半公尺就撞到：判斷要不要展開時，上下多看 1.6 公尺
  const beside = (x, y, h) => near.dist(x, y, h, NEAR + .2, -1.6, 3.3)
  const add = (i, j, h, swim, open, slip = 0) => { const e = { i, j, h, swim, open, slip: steep(w, i * C, j * C, h, swim) ? slip + 1 : 0, d: near.dist(i * C, j * C, h, NEAR + .2, FOOT), id: E.length }; e.ground = Math.abs(h - w.gridH(i * C, j * C)) < .1; e.by = e.d <= NEAR ? e.d : beside(i * C, j * C, h); const k = pack(i, j), m = at.get(k); if (m) m.push(e); else at.set(k, [e]); E.push(e); return e }
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  for (let n = 0; n < seeds.length; n += 4) {
    const i = Math.round(seeds[n] / C), j = Math.round(seeds[n + 1] / C), h = seeds[n + 2]
    if (find(i, j, h)) continue
    if (near.dist(i * C, j * C, h, level, FOOT) < level || beside(i * C, j * C, h) > NEAR || stop(i * C, j * C, h)) continue
    put(w, i * C, j * C, h, seeds[n + 3] & 1); if (w.blocked(P.X, P.Y, h, true)) continue
    add(i, j, h, P.swim, true, seeds[n + 3] > 1 ? SLIDE / C : 0)
  }
  for (let n = 0; n < E.length; n++) {
    const e = E[n]; if (!e.open || e.d < level || e.by > NEAR || e.slip * C > climb) continue
    for (const [a, b] of D) {
      const i = e.i + a, j = e.j + b, x = i * C, y = j * C
      if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue
      if (find(i, j, e.h)?.open) continue
      put(w, e.i * C, e.j * C, e.h, e.swim)
      const ok = go(w, a * C, b * C) && !stop(x, y, P.y)
      if (!ok) { P.X = x; P.Y = y; P.swim = e.swim; settle(w, e.h) }   // 走不過去的格子也量，等距線才接得到底
      const old = find(i, j, P.y)
      if (old) { if (ok && !old.open) { old.open = true; if (old.id <= n) E.push(old) } continue }
      if (Math.abs(P.y - e.h) < .9 || ok) add(i, j, P.y, P.swim, ok, e.slip)
    }
  }
  // 等距線走方格，走得到的格子旁邊八格都要有值，缺的補量
  for (let n = 0, m = E.length; n < m; n++) {
    const e = E[n]; if (!e.open || e.d < level || e.d > level + 3 * C) continue
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && !find(e.i + a, e.j + b, e.h, .7)) {
      P.X = (e.i + a) * C; P.Y = (e.j + b) * C; P.swim = e.swim; settle(w, e.h)
      if (Math.abs(P.y - e.h) > .65) P.y = e.h
      if (!find(e.i + a, e.j + b, P.y, .3)) add(e.i + a, e.j + b, P.y, P.swim, false)
    }
  }
  return { E, at, find }
}

// 等距線（marching squares），接成折線。左手邊是走得到的一側
export function contours({ E, find }, level = LEVEL) {
  const seg = new Map(), start = [], seen = new Set(), pt = (p, q) => { let t = (level - p.d) / (q.d - p.d); if (Math.abs(q.d - p.d) > 2.5 * C) t = p.d >= level ? Math.min(t, .15) : Math.max(t, .85); /* 一步之內石頭突然冒到身上：線貼著外面那一格 */ return { x: (p.i + (q.i - p.i) * t) * C, y: (p.j + (q.j - p.j) * t) * C, h: p.h + (q.h - p.h) * t, open: p.open && p.d >= level || q.open && q.d >= level, ground: p.ground && q.ground, k: p.id < q.id ? p.id + '_' + q.id : q.id + '_' + p.id } }
  for (const a of E) {
    const b = find(a.i + 1, a.j, a.h, .7), c = b && find(a.i + 1, a.j + 1, b.h, .7), d = c && find(a.i, a.j + 1, a.h, .7)
    if (!d || seen.has(a.id)) continue
    seen.add(a.id)
    const q = [a, b, c, d], cut = []
    for (let i = 0; i < 4; i++) { const u = q[i], v = q[(i + 1) % 4]; if (u.d >= level !== v.d >= level) cut.push({ ...pt(u, v), down: u.d >= level }) }   // 逆時針走，由外進到內的切點＝down
    if (cut.length === 2) { const [s, e] = cut[0].down ? [cut[0], cut[1]] : [cut[1], cut[0]]; if (s.open || e.open) seg.set(s.k, [s, e]) }
    else if (cut.length === 4) for (let i = 0; i < 4; i++) if (cut[i].down) { const e = cut[(i + 1) % 4]; if (cut[i].open || e.open) seg.set(cut[i].k, [cut[i], e]) }
  }
  const ends = new Set([...seg.values()].map(s => s[1].k)), out = []
  const walk = k => { const line = []; let s; while (s = seg.get(k)) { seg.delete(k); if (!line.length) line.push(s[0]); line.push(s[1]); k = s[1].k } return line }
  for (const k of [...seg.keys()]) if (!ends.has(k)) out.push(walk(k))
  while (seg.size) { const l = walk(seg.keys().next().value); l.loop = true; out.push(l) }
  return out
}
function simplify(p, tol, tall) {   // Douglas–Peucker
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1
  const st = [[0, p.length - 1]]
  while (st.length) {
    const [a, b] = st.pop(), A = p[a], B = p[b], dx = B.x - A.x, dy = B.y - A.y, l = dx * dx + dy * dy; let m = tol, k = -1
    for (let i = a + 1; i < b; i++) { const t = l ? Math.max(0, Math.min(1, ((p[i].x - A.x) * dx + (p[i].y - A.y) * dy) / l)) : 0, X = p[i].x - A.x - dx * t, Y = p[i].y - A.y - dy * t, off = Math.hypot(X, Y), d = Math.max(dx * Y - dy * X > 0 ? off * OUT / IN : off, Math.abs(p[i].h - A.h - (B.h - A.h) * t) * tall); if (d > m) { m = d; k = i } }
    if (k > 0) { keep[k] = 1; st.push([a, k], [k, b]) }
  }
  return p.map((q, i) => i).filter(i => keep[i])
}

export function boxes(f, near, { level = LEVEL, tol = OUT, min = .4, deep = 1.6, top: limit = 99, slab = false, tall = .1 } = {}) {
  const out = []
  for (let line of contours(f, level)) {
    let len = 0; for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y)
    if (len < (line.loop ? min : 2 * min)) continue
    line.ground = line.every(p => p.ground)
    if (line.loop) { let far = 0, k = 0; line.forEach((p, i) => { const d = Math.hypot(p.x - line[0].x, p.y - line[0].y); if (d > far) { far = d; k = i } }); const g = line.ground; line = [...line.slice(k, -1), ...line.slice(0, k + 1)]; line.loop = true; line.ground = g }
    const id = simplify(line, tol, tall), n = id.length - 1, dir = i => { const a = line[id[i]], b = line[id[i + 1]]; return Math.atan2(b.y - a.y, b.x - a.x) }
    // 相鄰兩段的轉角：正＝往走得到的一側凹進去（房間內角），盒子可以往裡多伸；負＝外凸角，不能多伸
    const turn = i => { if (i <= 0 || i >= n) { if (!line.loop) return null; const d = dir(0) - dir(n - 1); return Math.atan2(Math.sin(d), Math.cos(d)) } const d = dir(i) - dir(i - 1); return Math.atan2(Math.sin(d), Math.cos(d)) }
    for (let i = 0; i < n; i++) {
      const a = line[id[i]], b = line[id[i + 1]], L = Math.hypot(b.x - a.x, b.y - a.y), ang = dir(i), ux = Math.cos(ang), uy = Math.sin(ang)
      const ext = t => t === null ? .3 : t > .05 ? .3 : .02, ea = ext(turn(i)), eb = ext(turn(i + 1))
      let l0 = -ea, l1 = L + eb; const lack = .74 - (l1 - l0)
      if (lack > 0) { const ta = turn(i) ?? 0, tb = turn(i + 1) ?? 0, wa = ta > -.05 ? 1 : .25 / (1 + 4 * Math.abs(ta)), wb = tb > -.05 ? 1 : .25 / (1 + 4 * Math.abs(tb)); l0 -= lack * wa / (wa + wb); l1 += lack * wb / (wa + wb) }
      let h0 = 1e9, h1 = -1e9; for (let k = id[i]; k <= id[i + 1]; k++) { h0 = Math.min(h0, line[k].h); h1 = Math.max(h1, line[k].h) }
      // 走得到的一側在左手邊，盒子往右手邊長。同一層的人站得到的地方不能蓋到；上面、下面那一層的人用頂和底讓開
      const cover = T => {
        let over = Infinity, under = -Infinity
        for (let u = l0 + .03; u < l1; u += .08) for (let v = .1; v < T; v += .08) for (const e of f.at.get(Math.round((a.x + ux * u + uy * v) / C) * 20000 + Math.round((a.y + uy * u - ux * v) / C)) || []) {
          if (!e.open || e.d < level + .06) continue
          if (e.ground && line.ground) return null   // 同一片坡地高低不同，不是上下兩層
          if (e.h > h1 + .75) over = Math.min(over, e.h); else if (e.h < h0 - 1.2) under = Math.max(under, e.h); else return null
        }
        return { over, under }
      }
      let T = deep, z = cover(T); while (!z && T > .74) z = cover(T = Math.max(.74, T - .15))
      z ??= { over: Infinity, under: -Infinity }
      const top = Math.min(limit, slab ? h1 + 2 : Infinity, z.over + .25), low = Math.max(slab ? h0 + (line.ground ? 1 : .6) : -Infinity, z.under + 1.75), bot = low > -99 ? low : undefined
      const m = (l0 + l1) / 2, x = a.x + ux * m + uy * T / 2, y = a.y + uy * m - ux * T / 2
      out.push({ x, y, ang, hl: (l1 - l0) / 2 - PR, hw: T / 2 - PR, top, bot, h0, h1, a: [a.x, a.y], b: [b.x, b.y] })
    }
  }
  return out
}
// 鄰居已經擋住整段的盒子拿掉：盒子少，也不會在轉角多凸出一塊。放進地圖之後再做
export function prune(w, list) {
  const has = (q, x, y, h) => h < q.top - .3 && (q.bot === undefined || h + 1.7 >= q.bot) && Math.abs((x - q.x) * Math.cos(q.ang) + (y - q.y) * Math.sin(q.ang)) < q.hl + PR && Math.abs((y - q.y) * Math.cos(q.ang) - (x - q.x) * Math.sin(q.ang)) < q.hw + PR
  const grid = new Map(), cell = (x, y) => Math.floor(x / 3) * 4096 + Math.floor(y / 3), kept = new Set(list)
  for (const q of list) for (const a of [-3, 0, 3]) for (const b of [-3, 0, 3]) { const k = cell(q.x + a, q.y + b); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q) }
  for (const q of [...list].sort((a, b) => a.hl - b.hl)) {
    if (!q.a) continue
    const c = Math.cos(q.ang), s = Math.sin(q.ang), l = q.hl + PR, v0 = q.hw + PR; let need = false
    for (let u = -l + .02; u <= l && !need; u += .06) for (const v of [.07, .3, .7]) for (const h of [q.h0, (q.h0 + q.h1) / 2, q.h1]) {
      const x = q.x + c * u - s * (v0 - v), y = q.y + s * u + c * (v0 - v)
      if (Math.abs(u) > Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) / 2 + .1) continue
      if (!(grid.get(cell(x, y)) || []).some(o => o !== q && kept.has(o) && has(o, x, y, h))) { need = true; break }
    }
    if (!need) kept.delete(q)
  }
  return list.filter(q => kept.has(q))
}

// 從崖頂跳下來會落在岩面後面，被圍在裡頭出不來。找出這些口袋，墊高到能走出去：回傳補的盒子
export function plugs(w, out, box) {
  const S = .5, key = (x, y, h) => Math.round(x / S) * 1e6 + Math.round(y / S) * 100 + Math.round(h / 1.2), P = w.P, open = new Set()
  for (let i = 0; i < out.length; i += 4) for (const d of [-1, 0, 1]) open.add(key(out[i], out[i + 1], out[i + 2] + d * 1.2))
  const seeds = []; for (let i = 0; i < out.length; i += 4) seeds.push([out[i], out[i + 1], out[i + 2], out[i + 3] & 1])
  const all = reach(w, { box, seeds }), id = new Map(), N = [], back = []
  for (let i = 0; i < all.length; i += 4) { const k = key(all[i], all[i + 1], all[i + 2]); if (!open.has(k) && !id.has(k)) { id.set(k, N.length); N.push([all[i], all[i + 1], all[i + 2], all[i + 3] & 1]); back.push([]) } }
  const ok = new Uint8Array(N.length), Q = []
  N.forEach(([x, y, h, s], n) => {
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      put(w, x, y, h, s); if (!go(w, a * S / 2, b * S / 2) || !go(w, a * S / 2, b * S / 2)) continue
      const k = key(P.X, P.Y, P.y), at = [0, -1, 1].map(d => id.get(k + d)).find(v => v !== undefined)
      if (open.has(k) || P.X <= box[0] + 1 || P.X >= box[2] - 1 || P.Y <= box[1] + 1 || P.Y >= box[3] - 1) { if (!ok[n]) { ok[n] = 1; Q.push(n) } } else if (at !== undefined) back[at].push(n)
    }
  })
  while (Q.length) for (const m of back[Q.pop()]) if (!ok[m]) { ok[m] = 1; Q.push(m) }
  const stuck = new Map(); N.forEach((q, n) => { if (!ok[n]) stuck.set(Math.round(q[0] / S) * 1e4 + Math.round(q[1] / S), q[2]) })
  const list = [], n = stuck.size, at = (i, j) => stuck.get(i * 1e4 + j)
  for (const k of [...stuck.keys()].sort((a, b) => a - b)) {
    if (!stuck.has(k)) continue
    const i = Math.floor(k / 1e4), j = k % 1e4; let lo = at(i, j), hi = lo, a = i, b = j
    const fits = (i0, i1, j0, j1) => { let l = lo, h = hi; for (let u = i0; u <= i1; u++) for (let v = j0; v <= j1; v++) { const z = at(u, v); if (z === undefined) return false; l = Math.min(l, z); h = Math.max(h, z) } if (h - l > 1.2) return false; lo = l; hi = h; return true }
    while (fits(i, a, b + 1, b + 1)) b++
    while (fits(a + 1, a + 1, j, b)) a++
    for (let u = i; u <= a; u++) for (let v = j; v <= b; v++) stuck.delete(u * 1e4 + v)
    list.push({ x: (i + a) / 2 * S, y: (j + b) / 2 * S, ang: 0, hl: Math.max(.02, ((a - i + 1) * S) / 2 - .33), hw: Math.max(.02, ((b - j + 1) * S) / 2 - .33), top: hi + 2 })
  }
  return { list, n }
}

// 岩殼後面的空洞：從崖頂滑下來會掉進去，人就站在石頭裡。身體陷進石頭的、和外面連不通的位置全部填實，
// 崖頂邊緣自然就走不下去；沒有岩塊的土坡照樣滑得下來。回傳補的盒子和這一輪填了幾格
export function hollow(w, near, nodes, box, { deep = .08, knee = .62, wide = .9, shell = true, lane = 1.5, ray = +(process.env.RAY || 2.5) } = {}) {
  const S = .5, n = nodes.length / 4, at = new Map(), k = (x, y) => Math.round(x / S) * 1e4 + Math.round(y / S), good = new Uint8Array(n), seen = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const x = nodes[i * 4], y = nodes[i * 4 + 1], h = nodes[i * 4 + 2], q = k(x, y), m = at.get(q), r = w.slopeAt(x, y) > 1.15 ? lane : wide, d = near.dist(x, y, h, r, knee); if (m) m.push(i); else at.set(q, [i])
    good[i] = d >= r ? 2 : d >= PR - deep ? 1 : 0
  }
  const beside = i => { const o = [], x = nodes[i * 4], y = nodes[i * 4 + 1]; for (const [a, b] of [[S, 0], [-S, 0], [0, S], [0, -S]]) for (const j of at.get(k(x + a, y + b)) || []) if (Math.abs(nodes[j * 4 + 2] - nodes[i * 4 + 2]) < 5) o.push(j); return o }
  // 先只走寬敞的地方，岩塊之間不到兩個 wide 寬的縫不算通（陡坡是兩個 lane）；再往岩邊補回幾步
  let Q = []; for (let i = 0; i < n; i++) if (good[i] === 2 && Math.min(nodes[i * 4] - box[0], box[2] - nodes[i * 4], nodes[i * 4 + 1] - box[1], box[3] - nodes[i * 4 + 1]) < 1) { seen[i] = 1; Q.push(i) }
  while (Q.length) for (const j of beside(Q.pop())) if (good[j] === 2 && !seen[j]) { seen[j] = 1; Q.push(j) }
  for (let r = 0; r < Math.ceil(lane / S); r++) { Q = []; for (let i = 0; i < n; i++) if (seen[i]) for (const j of beside(i)) if (good[j] && !seen[j]) Q.push(j); for (const j of Q) seen[j] = 1 }
  // 夾層也有寬到兩公尺的：往下坡方向八公尺內（陡坡上兩公尺半）還有岩面擋在身前，就是在殼的後面
  if (shell) for (let i = 0; i < n; i++) if (seen[i]) {
    const x = nodes[i * 4], y = nodes[i * 4 + 1], h = nodes[i * 4 + 2], e = 6, gx = w.gridH(x - e, y) - w.gridH(x + e, y), gy = w.gridH(x, y - e) - w.gridH(x, y + e), g = Math.hypot(gx, gy)
    if (g < e || w.gridH(x - gx / g * e, y - gy / g * e) < h + 3) continue   // 不在崖邊；背後沒有山坡的是崖頂平臺，前面有岩石也照樣站
    for (let t = .4, far = w.slopeAt(x, y) > 1.15 ? ray : 8; t <= far; t += .4) if (near.dist(x + gx / g * t, y + gy / g * t, h, .3, .4, 1.6) < .2) { seen[i] = 0; break }
  }
  const bad = new Map(); let count = 0
  for (let i = 0; i < n; i++) if (!seen[i]) { count++; const q = k(nodes[i * 4], nodes[i * 4 + 1]), h = nodes[i * 4 + 2], v = bad.get(q); if (v) { v[0] = Math.min(v[0], h); v[1] = Math.max(v[1], h) } else bad.set(q, [h, h, -Infinity, Infinity]) }
  // 上面或下面另有一層板面，用頂和底讓開；陡坡上隔壁格高好幾公尺，那不是另一層
  for (const [q, v] of bad) { const i = Math.floor(q / 1e4), j = q % 1e4; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of at.get((i + a) * 1e4 + j + b) || []) if (seen[m] && nodes[m * 4 + 2] > w.gridH(nodes[m * 4], nodes[m * 4 + 1]) + 1) { const h = nodes[m * 4 + 2]; if (h > v[1] + 5) v[3] = Math.min(v[3], h); else if (h < v[0] - 5) v[2] = Math.max(v[2], h) } }
  const list = [], get = (i, j) => bad.get(i * 1e4 + j)
  for (const q of [...bad.keys()].sort((a, b) => a - b)) {
    if (!bad.has(q)) continue
    const i = Math.floor(q / 1e4), j = q % 1e4; let lo = -Infinity, hi = Infinity, a = i, b = j
    const fits = (i0, i1, j0, j1) => { let l = lo, t = hi; for (let u = i0; u <= i1; u++) for (let v = j0; v <= j1; v++) { const z = get(u, v); if (!z) return false; l = Math.max(l, z[2]); t = Math.min(t, z[3]) } if ((l > -Infinity || t < Infinity) && (i1 - i0 + 1) * (j1 - j0 + 1) + (a - i + 1) * (b - j + 1) > 4) return false; lo = l; hi = t; return true }
    fits(i, i, j, j); while (fits(i, a, b + 1, b + 1)) b++
    while (fits(a + 1, a + 1, j, b)) a++
    for (let u = i; u <= a; u++) for (let v = j; v <= b; v++) bad.delete(u * 1e4 + v)
    list.push({ x: (i + a) / 2 * S, y: (j + b) / 2 * S, ang: 0, hl: Math.max(.02, (a - i + 1) * S / 2 - .33), hw: Math.max(.02, (b - j + 1) * S / 2 - .33), top: Math.min(99, hi + .25), bot: lo > -Infinity ? lo + 1.75 : undefined })
  }
  return { list, n: count }
}
// 崖頂邊緣：半公尺格站得住，再踏一小步就跟著陡坡落進石頭裡。沿十六向小步試走，陷進去的落點放小擋塊
export function rims(w, near, nodes, { deep = .08, knee = .62 } = {}) {
  const list = [], P = w.P
  for (let i = 0; i < nodes.length; i += 4) {
    if (nodes[i + 3] > 1) continue
    const x = nodes[i], y = nodes[i + 1], h = nodes[i + 2]
    if (near.dist(x, y, h, 1.2, -4, 4) >= 1.2) continue
    for (let a = 0; a < 16; a++) {
      put(w, x, y, h, nodes[i + 3] & 1)
      for (let u = 0; u < .45; u += .05) {
        if (!go(w, .05 * Math.cos(a * Math.PI / 8), .05 * Math.sin(a * Math.PI / 8))) break
        if (steep(w, P.X, P.Y, P.y, P.swim) || near.dist(P.X, P.Y, P.y, PR, knee) >= PR - deep) continue
        if (!list.some(q => Math.hypot(q.x - P.X, q.y - P.Y) < .15)) { const q = { x: P.X, y: P.Y, ang: 0, hl: .02, hw: .02, top: 99 }; list.push(q); insert(w, q.x, q.y, 0, q.hl, q.hw, q.top).site = 'RIM' }
        break
      }
    }
  }
  return list
}
export { collect, Near }
