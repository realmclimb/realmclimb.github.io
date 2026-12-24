// 橋底：石砌橋台＋木排架。外形照製作人的設定圖，每一座依當地地形和橋寬砌出來。
// 石面的顏色、法線、起伏都由設定圖量出（dev/tools/bridge_base），真的起伏，不是一張平的貼圖。
// 座標一律用地圖座標 X,Y（公尺）、高度 h；輸出時才換成場景座標。
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const scene3 = (X, Y, h) => [X - 600, h, 550 - Y]

// 石面圖（像素）：寬高、一公尺幾像素、轉角石外緣、可以左右來回接續的中段、可以上下來回接續的段落
export const STONE = { w: 809, h: 413, ppm: 122, seat: 100, notch: 50, mid: [250, 636], band: [142, 340], edges: [[48, 76, 733], [136, 69, 740], [205, 45, 752], [290, 34, 768], [345, 14, 795], [409, 3, 806]] }
const edgeAt = (y, k) => { const E = STONE.edges; let i = 1; while (i < E.length - 1 && E[i][0] < y) i++; const t = clamp((y - E[i - 1][0]) / (E[i][0] - E[i - 1][0]), 0, 1); return lerp(E[i - 1][k], E[i][k], t) + (k === 1 ? 5 : -5) }
export const bounce = (v, a, b) => { const n = b - a, q = (((v - a) % (2 * n)) + 2 * n) % (2 * n); return a + (q > n ? 2 * n - q : q) }
// 從頂面往下 d 公尺，對到圖上的哪一列；比圖更深就在中段來回
export const rowAt = (d, ppm = STONE.ppm) => { const y = 22 + d * ppm; return y < STONE.band[1] ? y : bounce(y, ...STONE.band) }

// 起伏圖：雙線性取樣，單位公尺
export function relief(bytes, w, h) {
  return (x, y) => {
    const u = clamp((x / STONE.w) * w - 0.5, 0, w - 1.001), v = clamp((y / STONE.h) * h - 0.5, 0, h - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (p, q) => bytes[q * w + p]
    return (lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b) / 255) * 0.17 - 0.03
  }
}
class Shape {
  constructor() { this.pos = []; this.uv = []; this.idx = [] }
  get n() { return this.pos.length / 3 }
  put(X, Y, h, u, v) { this.pos.push(...scene3(X, Y, h)); this.uv.push(u, v); return this.n - 1 }
  tri(a, b, c) { this.idx.push(a, b, c) }
}

// 一座橋台。at＝橋端 [X,Y]，dir＝往河心的方向，len＝長，half＝半寬，top(s)＝離橋端 s 公尺處的橋面底高度，ground(X,Y)＝地面
export function abutment(stone, bump, { at, dir, len, half, top, ground, step }) {
  const [ux, uy] = dir, nx = -uy, ny = ux, LEAN = 0.15, back = -0.6
  // 寬橋整面放大：石頭跟著大一點，不拉扁也沒有接縫
  const px = STONE.ppm * 5.44 / (2 * half)
  const P = (s, o) => [at[0] + ux * s + nx * o, at[1] + uy * s + ny * o]
  const S = stone, U = (x) => x / STONE.w, V = (y) => 1 - y / STONE.h
  // 一面牆：沿牆走 a（公尺）、往下 d 公尺 → [沿橋 s, 橫向 o, 圖上 x, 圖上 y, 朝外方向]
  function face(width, place) {
    const cols = Math.max(2, Math.round(width / step)), rowsMax = 90, ids = []
    let alive = true
    for (let j = 0; j <= rowsMax && alive; j++) {
      const row = []
      alive = false
      for (let i = 0; i <= cols; i++) {
        const q = place(i / cols, j * step), [X, Y] = P(q.s, q.o), g = ground(X, Y)
        row.push(S.put(X, Y, q.h, U(q.x), V(q.y)))
        if (q.h > g - 0.45) alive = true
      }
      ids.push(row)
    }
    for (let j = 0; j + 1 < ids.length; j++) for (let i = 0; i < cols; i++) { const a = ids[j][i], b = ids[j][i + 1], c = ids[j + 1][i], d = ids[j + 1][i + 1]; S.tri(a, c, b); S.tri(b, c, d) }
    return ids[0]
  }
  // 正面（朝河心）。頂端到樑座，兩端是大塊的轉角石
  const hTop = top(len), SEAT = (STONE.seat - 22) / px
  face(2 * half, (t, down) => {
    const d = SEAT + down, y = rowAt(d, px), wide = half + d * LEAN, off = (t * 2 - 1) * wide, x = lerp(edgeAt(y, 1), edgeAt(y, 2), t)
    const z = bump(x, y), e = Math.max(0, 1 - (wide - Math.abs(off)) / 0.18)
    return { s: len + d * LEAN + z - 0.06 * e * e, o: off + Math.sign(off) * z * e, h: hTop - d, x, y }
  })
  // 兩側：從轉角石接到中段，一路砌進岸坡
  for (const side of [-1, 1]) {
    const long = len - back
    face(long, (t0, down) => {
      const t = side > 0 ? t0 : 1 - t0, run = t * long, s0 = len - run, d = down, row = rowAt(d, px), y = run * px < 175 ? Math.max(row, STONE.notch + 4) : row, x0 = edgeAt(y, 1)   // 轉角石上面沒有圖，中段一路砌到頂
      let x = x0 + (run + d * LEAN * (1 - t)) * px
      if (x > STONE.mid[1]) x = bounce(x, ...STONE.mid)
      const z = bump(x, y), e = Math.max(0, 1 - run / 0.18)
      return { s: s0 + d * LEAN * (1 - t) + z * e, o: side * (half + d * LEAN + z - 0.06 * e * e), h: top(s0) - d, x, y }
    })
  }
  // 背面：引道比橋台窄，沒有這面牆會從兩旁的縫看穿到河面。左右緣和側牆最後一行同一條線
  const run = len - back
  const rear = face(2 * half, (t, down) => {
    const y = rowAt(down, px), edge = bounce(edgeAt(y, 1) + run * px, ...STONE.mid), wide = half + down * LEAN + bump(edge, y), off = (1 - t * 2) * wide
    const x = bounce(260 + (off + half) * px, ...STONE.mid)
    return { s: back - bump(x, y) * Math.min(1, (wide - Math.abs(off)) / 0.2), o: off, h: top(back) - down, x, y }
  })
  // 背牆由右至左建，反向後就是頂面的岸側邊。直接沿用索引，連起伏與轉角一起接上。
  const n = Math.max(1, Math.round(run / 1.2)), cols = rear.length - 1
  let row = rear.reverse()
  for (let i = 1; i <= n; i++) {
    const s = lerp(back, len, i / n), next = []
    for (let j = 0; j <= cols; j++) {
      const [X, Y] = P(s, lerp(-half, half, j / cols))
      next.push(S.put(X, Y, top(s) - 0.02, U(bounce(260 + s * 90, ...STONE.mid)), V(lerp(150, 330, j / cols))))
    }
    for (let j = 0; j < cols; j++) {
      S.tri(row[j], next[j], next[j + 1])
      S.tri(row[j], next[j + 1], row[j + 1])
    }
    row = next
  }
  return { hTop, seat: SEAT, px }
}

// ───── 木排架 ─────
// 木料圖集：每一塊 [左, 上, 寬, 高, 橫向公尺, 縱向公尺]
export const TIMBER = { w: 1024, h: 1536, dry: [0, 0, 512, 1536, 1.9, 5.7], wet: [512, 0, 512, 768, 1.9, 2.85], beam: [512, 768, 512, 512, 1.9, 1.9], iron: [512, 1280, 256, 256, 0.9, 0.9], end: [768, 1280, 128, 128, 1, 1], rope: [768, 1408, 256, 64, 0.5, 0.125] }
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), size = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const rand = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }
// 圖集座標：u 橫向 0～1、v 縱向（公尺，來回接續）；往內縮一點，遠看不會吸到隔壁那塊
const tex = (name, u, v) => { const [x, y, w, h, , H] = TIMBER[name], q = bounce(v / H, 0, 1); return [(x + 3 + u * (w - 6)) / TIMBER.w, 1 - (y + 3 + q * (h - 6)) / TIMBER.h] }
const frame = (axis) => { const n = Math.abs(axis[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1], a = unit(cross(n, axis)); return [a, cross(axis, a)] }

// 圓木：一節一節微微粗細不同，不是標準圓柱。wet 以下換成泡過水的木面，交界高低參差
function log(S, A, B, r0, r1, { sides, ring, seed, wet = -1e9, v = 0, cap = false }) {
  const D = sub(B, A), len = size(D), axis = unit(D), [a, b] = frame(axis), n = Math.max(1, Math.round(len / ring)), spin = rand(seed) * 6.28
  const stops = Array.from({ length: n + 1 }, (_, i) => i / n), cut = D[2] < -0.01 ? (wet - A[2]) / D[2] : D[2] > 0.01 ? (wet - A[2]) / D[2] : -1
  const split = cut > 0.02 && cut < 0.98
  if (split) { stops.push(cut); stops.sort((p, q) => p - q) }
  let prev = null
  const row = (t, name) => {
    const ids = [], jag = split && t === cut
    for (let i = 0; i <= sides; i++) {
      const w = (i / sides) * 6.28318 + spin, q = i % sides, lump = 1 + 0.05 * Math.sin(w * 2 + seed + t * 5) + 0.045 * (rand(seed + q * 3.1 + Math.round(t * 97) * 0.77) - 0.5) + 0.03 * Math.sin(t * len * 2.3 + seed)
      const r = lerp(r0, r1, t) * lump, off = jag ? (rand(seed + q * 7.7) - 0.5) * 0.24 : 0
      const p = add(add(add(A, axis, len * t + off), a, Math.cos(w) * r), b, Math.sin(w) * r)
      ids.push(S.put(p[0], p[1], p[2], ...tex(name, i / sides, name === 'wet' && split ? len * (t - cut) + off + 0.02 : v + len * t + off)))
    }
    return ids
  }
  const side = (t) => (wet > -1e8 && A[2] + D[2] * t < wet ? 'wet' : 'dry')
  for (let i = 0; i + 1 < stops.length; i++) {
    const name = side((stops[i] + stops[i + 1]) / 2), top = prev && prev.name === name ? prev.ids : row(stops[i], name), low = row(stops[i + 1], name)
    for (let k = 0; k < sides; k++) { S.tri(top[k], top[k + 1], low[k]); S.tri(top[k + 1], low[k + 1], low[k]) }
    prev = { name, ids: low }
  }
  if (cap) for (const [P, r, o] of [[A, r0, 1], [B, r1, -1]]) {
    const c = S.put(...P, ...tex('end', 0.5, 0.5)), e = []
    for (let i = 0; i <= sides; i++) { const w = (i / sides) * 6.28318, p = add(add(P, a, Math.cos(w) * r), b, Math.sin(w) * r); e.push(S.put(...p, ...tex('end', 0.5 + 0.48 * Math.cos(w), 0.5 + 0.48 * Math.sin(w)))) }
    for (let i = 0; i < sides; i++) o > 0 ? S.tri(c, e[i + 1], e[i]) : S.tri(c, e[i], e[i + 1])
  }
}
// 方料：四角削邊，兩端露年輪。up＝高的方向
function plank(S, A, B, wide, tall, up, { name = 'beam', bevel = 0.04, v = 0, cuts = 1, rough = 0, seed = 1, ends = true }) {
  const D = sub(B, A), len = size(D), axis = unit(D), a = unit(cross(up, axis)), b = cross(axis, a), x = wide / 2, y = tall / 2, c = Math.min(bevel, x * 0.6, y * 0.6)
  const P = [[x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c], [-x + c, -y], [x - c, -y]], span = 2 * (wide + tall), M = TIMBER[name]
  const rows = []
  for (let j = 0; j <= cuts; j++) {
    const t = j / cuts, line = []
    let run = 0
    for (let i = 0; i <= 8; i++) {
      const q = P[i % 8]
      if (i) run += Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1])
      const k = 1 + rough * (rand(seed + (i % 8) * 5.3 + j * 11.9) - 0.5), p = add(add(add(A, axis, len * t), a, q[0] * k), b, q[1] * k)
      line.push([p, run / M[4], v + len * t])
    }
    rows.push(line)
  }
  // 每一面各自一組點，削邊的稜線才利
  for (let i = 0; i < 8; i++) for (let j = 0; j < cuts; j++) {
    const q = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]].map(([p, u, w]) => S.put(...p, ...tex(name, bounce(u, 0, 1), w)))
    S.tri(q[0], q[2], q[1]); S.tri(q[1], q[2], q[3])
  }
  if (ends) for (const [line, o] of [[rows[0], 1], [rows[cuts], -1]]) {
    const e = P.map((q, i) => S.put(...line[i][0], ...tex(name === 'iron' ? 'iron' : 'end', 0.5 + q[0] / wide * 0.96, 0.5 + q[1] / tall * 0.96)))
    for (let i = 1; i < 7; i++) o > 0 ? S.tri(e[0], e[i], e[i + 1]) : S.tri(e[0], e[i + 1], e[i])
  }
  return span
}
function rivet(S, at, out, r) {
  const [a, b] = frame(out), rows = [0, 0.55, 0.9].map((k, j) => Array.from({ length: 7 }, (_, i) => { const w = (i / 6) * 6.28318, rr = r * Math.sqrt(1 - k * k), p = add(add(add(at, out, r * k * 0.8), a, Math.cos(w) * rr), b, Math.sin(w) * rr); return S.put(...p, ...tex('iron', 0.3 + 0.1 * Math.cos(w) * (1 - k * 0.6), 0.3 + 0.1 * Math.sin(w) * (1 - k * 0.6))) }))
  const tip = S.put(...add(at, out, r * 0.8), ...tex('iron', 0.3, 0.3))
  for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) { S.tri(rows[j][i], rows[j][i + 1], rows[j + 1][i]); S.tri(rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]) }
  for (let i = 0; i < 6; i++) S.tri(rows[2][i], rows[2][i + 1], tip)
}
// 繩圈：繞著交叉處的橢圓一圈圈纏上去
function rope(S, path, r, steps) {
  const sides = 6, rows = []
  let run = 0
  for (let i = 0; i <= steps; i++) {
    const p = path(i / steps), q = path((i + 0.5) / steps), dir = unit(sub(q, p)), [a, b] = frame(dir)
    if (i) run += size(sub(p, path((i - 1) / steps)))
    rows.push(Array.from({ length: sides + 1 }, (_, k) => { const w = (k / sides) * 6.28318, v = add(add(p, a, Math.cos(w) * r), b, Math.sin(w) * r), R = TIMBER.rope; return S.put(...v, (R[0] + 3 + bounce(run / 0.5, 0, 1) * (R[2] - 6)) / TIMBER.w, 1 - (R[1] + 3 + bounce((k / sides) * 2, 0, 1) * (R[3] - 6)) / TIMBER.h) }))
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < sides; k++) { S.tri(rows[i][k], rows[i][k + 1], rows[i + 1][k]); S.tri(rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]) }
}
// 近看用的麻繩：三股真的絞在一起（截面三瓣、沿路旋轉），不是一根貼著繩紋的圓管。total＝長度（公尺）
function cord(S, path, r, total, { pitch = 0.27, per = 6, sides = 9 } = {}) {
  const steps = Math.max(6, Math.round((total / pitch) * per)), rows = [], R = TIMBER.rope
  let run = 0, last = null, keep = null
  for (let i = 0; i <= steps; i++) {
    const p = path(i / steps), dir = unit(sub(path(Math.min(1, (i + 0.5) / steps)), path(Math.max(0, (i - 0.5) / steps))))
    if (last) run += size(sub(p, last))
    last = p
    // 沿路延續同一個方位，轉彎時絞紋才不會忽然跳一格
    let a = keep || frame(dir)[0]
    a = unit(add(a, dir, -(a[0] * dir[0] + a[1] * dir[1] + a[2] * dir[2])))
    keep = a
    const b = [dir[1] * a[2] - dir[2] * a[1], dir[2] * a[0] - dir[0] * a[2], dir[0] * a[1] - dir[1] * a[0]]
    rows.push(Array.from({ length: sides + 1 }, (_, k) => {
      const w = (k / sides) * 6.28318, lobe = Math.abs(Math.sin(1.5 * w)), q = w + (run / pitch) * 6.28318, rad = r * (0.7 + 0.36 * lobe), v = add(add(p, a, Math.cos(q) * rad), b, Math.sin(q) * rad)
      return S.put(...v, (R[0] + 8 + bounce(run / 0.42 + Math.floor(k / (sides / 3)) * 0.37, 0, 1) * (R[2] - 16)) / TIMBER.w, 1 - (R[1] + R[3] * (0.70 - 0.40 * lobe)) / TIMBER.h)
    }))
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < sides; k++) { S.tri(rows[i][k], rows[i][k + 1], rows[i + 1][k]); S.tri(rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]) }
}
// 腳邊的卵石：取設定圖裡同一塊石頭的石面
function rock(S, X, Y, h, r, seed) {
  const R = 5, C = 8, ids = [], cx = 250, cy = 335
  for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) {
    const v = (j / R) * Math.PI, u = (i / C) * 6.28318, q = i % C, k = 1 + 0.32 * (rand(seed + (j % R ? q : 0) * 2.3 + j * 7.1) - 0.5), a = [Math.sin(v) * Math.cos(u) * k, Math.sin(v) * Math.sin(u) * (0.75 + 0.3 * rand(seed)) * k, Math.cos(v) * 0.68 * k]
    ids.push(S.put(X + a[0] * r, Y + a[1] * r, h + a[2] * r, (cx + a[0] * 62 + a[2] * 12) / STONE.w, 1 - (cy + a[1] * 30 - a[2] * 18) / STONE.h))
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const a = ids[j * (C + 1) + i], b = ids[j * (C + 1) + i + 1], c = ids[(j + 1) * (C + 1) + i], d = ids[(j + 1) * (C + 1) + i + 1]; S.tri(a, c, b); S.tri(b, c, d) }
}
// 樑：橋台和排架共用。橫跨橋寬，兩頭各一道鐵箍
export function crossbeam(S, C, n, u, reach, tall, deep, straps, fine, seed) {
  const up = [0, 0, 1], L = [...n, 0], F = [...u, 0]
  plank(S, add(C, L, -reach), add(C, L, reach), deep, tall, up, { cuts: fine ? 6 : 1, rough: fine ? 0.05 : 0, bevel: 0.05, seed, v: rand(seed) * 1.5 })
  if (!fine) return
  for (const o of straps) {
    const P = add(C, L, o), t = 0.03, w = 0.26
    for (const f of [-1, 1]) {
      const m = add(P, F, f * (deep / 2 + t / 2 + 0.012))
      plank(S, add(m, up, -tall / 2 - 0.02), add(m, up, tall / 2 + 0.012), w, t, F.map((q) => q * f), { name: 'iron', bevel: 0.012, v: rand(o + seed) })
      for (const q of [-0.24, 0.24]) rivet(S, add(add(m, up, tall * q), F, f * t * 0.6), F.map((e) => e * f), 0.06)
    }
  }
}
// 一組排架的骨架：柱腳、橫撐高度。畫木頭和登記碰撞用同一份。
// 一組排架。at＝中心 [X,Y]，u＝沿橋方向，n＝橫向，under＝橋面底高度，half＝半寬；wet(X,Y)＝高潮水面（沒有水回傳很低的值）
export function frame4({ at, n, under, half, ground, wet }) {
  const LEAN = 0.04, bottom = under - 0.44, legs = [-1, 1].map((k) => {
    const o0 = k * (half - 0.42)
    // 陡坡上柱腳一側會懸空：以柱腳周圍最低的地面為準往下埋
    const under0 = (x, y) => Math.min(...[[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]].map(([p, q]) => ground(x + p, y + q)))
    let g = 0, o = o0
    for (let i = 0; i < 4; i++) { g = under0(at[0] + n[0] * o, at[1] + n[1] * o); o = o0 + k * LEAN * Math.max(0, bottom - g) }
    const water = wet(at[0] + n[0] * o, at[1] + n[1] * o), spot = (h) => { const d = bottom - h, q = o0 + k * LEAN * d; return [at[0] + n[0] * q, at[1] + n[1] * q, h] }
    return { k, g, spot, o0, under0, wetAt: water, water: Math.max(water, g) }
  })
  const low = Math.max(legs[0].water, legs[1].water) + 0.75, room = bottom - low, head = Math.min(1.35, room), tiers = Math.floor((room - head) / 3.1), each = tiers > 0 ? (room - head) / tiers : 0
  return { legs, bottom, room, ties: room > 1.9 ? [bottom - head, ...Array.from({ length: Math.max(0, tiers) }, (_, i) => bottom - head - each * (i + 1))] : [], reach: room > 1.1 ? Math.min(1.05, room * 0.6) : 0, top: bottom - head, tiers, each }
}
// 排架上會碰到人的橫木：樑、橫撐、交叉斜木、短斜撐。只留低到身體高度的那幾段，回傳有上下界的細長盒子，橋下其餘地方照樣走得過去
export function bars(p, { ground, wet }) {
  const { at, u, n, half, under } = p, f = frame4({ ...p, ground, wet }), F = [...u, 0], out = [], L = f.legs, up = [0, 0, 1]
  const put = (A, B, thick, tall) => {
    const D = sub(B, A), run = Math.hypot(D[0], D[1]), rise = Math.abs(D[2] / (run || 1)), m = Math.max(1, Math.ceil(run / (rise > 0.2 ? 0.35 : 0.9)))
    let last = null
    for (let i = 0; i < m; i++) {
      const a = add(A, D, i / m), b = add(A, D, (i + 1) / m), lo = Math.min(a[2], b[2]) - tall / 2, hi = Math.max(a[2], b[2]) + tall / 2
      let need = false
      for (const t of [0, 0.5, 1]) for (const s of [-0.6, 0, 0.6]) { const x = lerp(a[0], b[0], t) + u[0] * s, y = lerp(a[1], b[1], t) + u[1] * s; if (lo < Math.max(ground(x, y), wet(x, y) - 1.078) + 1.75) need = true }
      if (!need) { last = null; continue }
      if (last && rise < 0.2) { last.b = b; last.lo = Math.min(last.lo, lo); last.hi = Math.max(last.hi, hi) } else out.push(last = { a, b, lo, hi, thick })
    }
  }
  const C = [at[0], at[1], under - 0.23], N = [...n, 0]
  put(add(C, N, -half - 0.35), add(C, N, half + 0.35), 0.46, 0.44)
  for (const h of f.ties) { const a = L[0].spot(h), b = L[1].spot(h), d = unit(sub(b, a)); put(add(add(a, d, -0.36), F, 0.29), add(add(b, d, 0.36), F, 0.29), 0.17, 0.3) }
  if (f.reach) for (const l of L) { const o = l.o0 - l.k * f.reach; put(l.spot(f.bottom - f.reach), [at[0] + n[0] * o, at[1] + n[1] * o, f.bottom], 0.17, 0.2) }
  for (let i = 0; i < f.tiers; i++) {
    const h0 = f.top - f.each * i, h1 = h0 - f.each
    put(add(L[0].spot(h0 - 0.12), F, 0.06), add(L[1].spot(h1 + 0.12), F, 0.06), 0.3, 0.3)
    put(add(L[1].spot(h0 - 0.12), F, -0.2), add(L[0].spot(h1 + 0.12), F, -0.2), 0.3, 0.3)
  }
  return out.map(({ a, b, lo, hi, thick }) => ({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), hl: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, hw: thick / 2 + .05, top: hi, bot: lo }))
}
export function trestle(S, stones, { at, u, n, under, half, ground, wet, fine, seed }) {
  const up = [0, 0, 1], sides = fine ? 14 : 6, tall = 0.44, F = [...u, 0], f4 = frame4({ at, n, under, half, ground, wet }), legs = f4.legs
  const C = [at[0], at[1], under - tall / 2 - 0.01], bottom = f4.bottom
  for (const { k, g, spot, under0, wetAt: water } of legs) {
    const drop = Math.max(0.3, bottom - g), line = water > g + 0.05 ? water + 0.22 : g + Math.min(0.35, drop * 0.2)
    log(S, spot(bottom + 0.02), spot(g - 1.2), 0.25, 0.25 + 0.007 * drop + 0.02, { sides, ring: fine ? 0.55 : 3, seed: seed + k * 3.7, wet: line, v: rand(seed + k) * 5 })
    if (fine) {
      // 樑和柱頭之間的鐵圈
      const c = spot(bottom - 0.09)
      log(S, add(c, up, 0.11), add(c, up, -0.07), 0.3, 0.3, { sides: 14, ring: 1, seed: 2, v: 0 })
      let r = 0
      for (let i = S.uv.length - 2 * 30; i < S.uv.length; i += 2) { const q = tex('iron', (r % 15) / 14, r < 15 ? 0.1 : 0.32); S.uv[i] = q[0]; S.uv[i + 1] = q[1]; r++ }
      const num = 3 + Math.floor(rand(seed + k * 9) * 3)
      for (let i = 0; i < num; i++) { const w = rand(seed + i * 4.1 + k) * 6.28, R = 0.18 + 0.2 * rand(seed + i * 1.7 + k * 5), f = spot(g), x = f[0] + Math.cos(w) * (0.34 + R * 0.55), y = f[1] + Math.sin(w) * (0.34 + R * 0.55); const q = ground(x, y), steep = q - under0(x, y) > 0.35; rock(stones, x, y, q + R * (steep ? -0.05 : 0.1), steep ? R * 1.25 : R, seed + i * 13 + k) }
    }
  }
  crossbeam(S, C, n, u, half + 0.35, tall, 0.46, [legs[0].o0, legs[1].o0], fine, seed)
  const room = f4.room
  const tie = (h) => { const a = legs[0].spot(h), b = legs[1].spot(h), d = unit(sub(b, a)); for (const f of fine ? [1] : [1]) { plank(S, add(add(a, d, -0.36), F, 0.29 * f), add(add(b, d, 0.36), F, 0.29 * f), 0.17, 0.3, up, { cuts: fine ? 4 : 1, rough: fine ? 0.06 : 0, seed: seed + h, v: rand(h) * 2 }); if (fine) for (const [q, s] of [[a, 1], [b, 1]]) { const p = add(q, F, 0.29 + 0.085 + 0.018); plank(S, add(p, up, -0.21), add(p, up, 0.21), 0.42, 0.036, F, { name: 'iron', bevel: 0.012, v: rand(h + s) }); rivet(S, add(p, F, 0.018), F, 0.085) } } }
  if (room > 1.1) {
    // 樑下兩支短斜撐
    const reach = f4.reach
    for (const l of legs) { const a = l.spot(bottom - reach), o = l.o0 - l.k * reach, b = [at[0] + n[0] * o, at[1] + n[1] * o, bottom + 0.03]; plank(S, a, b, 0.17, 0.2, up, { cuts: fine ? 2 : 1, rough: fine ? 0.06 : 0, seed: seed + l.k, ends: false }) }
  }
  const { tiers, each } = f4, head = Math.min(1.35, room)
  if (room > 1.9) tie(bottom - head)
  for (let i = 0; i < tiers; i++) {
    const h0 = bottom - head - each * i, h1 = h0 - each
    tie(h1)
    const a0 = legs[0].spot(h0 - 0.12), a1 = legs[1].spot(h1 + 0.12), b0 = legs[1].spot(h0 - 0.12), b1 = legs[0].spot(h1 + 0.12)
    log(S, add(a0, F, 0.06), add(a1, F, 0.06), 0.145, 0.15, { sides: fine ? 10 : 5, ring: fine ? 0.9 : 9, seed: seed + i + 5, v: i * 1.3 })
    log(S, add(b0, F, -0.2), add(b1, F, -0.2), 0.15, 0.145, { sides: fine ? 10 : 5, ring: fine ? 0.9 : 9, seed: seed + i + 8, v: i * 2.1 + 1 })
    if (fine) {
      // 兩根斜木並不等長，交叉點要算出來才綁得準
      const d = sub(a1, a0), e = sub(b1, b0), ox = (p) => (p[0] - at[0]) * n[0] + (p[1] - at[1]) * n[1], dx = ox(a1) - ox(a0), ex = ox(b1) - ox(b0), t = ((ox(b0) - ox(a0)) * e[2] - (b0[2] - a0[2]) * ex) / (dx * e[2] - d[2] * ex), M = add(add(a0, d, t), F, -0.07), L = [...n, 0]
      const slope = Math.abs(d[2] / dx), rx = 0.24 / Math.max(0.55, Math.min(1.4, slope)) + 0.05
      const loop = (dh, tilt, grow) => rope(S, (q) => { const w = q * 6.28318, c = Math.cos(w), v = Math.sin(w); return add(add(add(M, L, c * (rx + grow)), F, v * (0.3 + grow * 0.6)), up, dh + c * tilt) }, 0.034, 16)
      for (const [dh, tilt, grow] of [[-0.13, 0.012, 0.03], [-0.065, -0.01, 0.012], [0, 0.008, 0], [0.066, -0.014, 0.012], [0.132, 0.01, 0.03], [0.01, 0.2, 0.035], [0, -0.21, 0.04]]) loop(dh, tilt, grow)
    }
  }
}
// 引道：橋端比地面高時往外接的石坡。頂面平整（要走路），兩側是同一種石牆
export function rampway(S, bump, { at, dir, len, half, top, ground, step }) {
  const [ux, uy] = dir, nx = -uy, ny = ux, px = STONE.ppm, U = (x) => x / STONE.w, V = (y) => 1 - y / STONE.h, P = (s, o) => [at[0] + ux * s + nx * o, at[1] + uy * s + ny * o]
  const cols = Math.max(2, Math.round(len / step))
  for (const side of [-1, 1]) {
    const ids = []
    for (let j = 0; j < 60; j++) {
      const line = []
      let alive = false
      for (let i = 0; i <= cols; i++) {
        const s = ((side < 0 ? i : cols - i) / cols) * len, d = j * step, y = rowAt(d + 0.9), x = bounce(260 + s * px, ...STONE.mid), z = j ? bump(x, y) : 0.02, [X, Y] = P(s, side * (half + d * 0.12 + z)), h = top(s) - d + (j === 0 ? 0.012 : 0)
        line.push(S.put(X, Y, h, U(x), V(y)))
        if (h > ground(X, Y) - 0.4) alive = true
      }
      ids.push(line)
      if (!alive) break
    }
    for (let j = 0; j + 1 < ids.length; j++) for (let i = 0; i < cols; i++) { S.tri(ids[j][i], ids[j + 1][i], ids[j][i + 1]); S.tri(ids[j][i + 1], ids[j + 1][i], ids[j + 1][i + 1]) }
  }
  const n = cols, m = Math.max(1, Math.round(half * 2 / 1.2)), rows = []
  for (let i = 0; i <= n; i++) rows.push(Array.from({ length: m + 1 }, (_, k) => { const s = (i / n) * len, o = lerp(-half - 0.02, half + 0.02, k / m), [X, Y] = P(s, o); return S.put(X, Y, top(s) + 0.012, U(bounce(260 + (o + half) * 88, ...STONE.mid)), V(bounce(150 + s * 88, ...STONE.band))) }))
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k], d = rows[i + 1][k + 1]; S.tri(a, c, b); S.tri(b, c, d) }
}

// 攀繩點：上下各一根打進地裡的木樁，粗繩沿著坡面垂下來，每隔一段打一個結讓人踩
export function climb(S, stones, { low, high, line, ground, fine, seed }) {   // line(t)＝人攀爬時跟著走的那條繩（index.html 的 cliffCable），木樁退到兩端後面 0.9 公尺
  const D = [high[0] - low[0], high[1] - low[1]], len = Math.hypot(...D), d = [D[0] / len, D[1] / len], sides = fine ? 12 : 6
  const post = (P, tall, r, tilt) => {
    const g = ground(...P), A = [P[0] + d[0] * tilt, P[1] + d[1] * tilt, g + tall], B = [P[0], P[1], g - 0.7]
    log(S, A, B, r, r * 1.08, { sides, ring: fine ? 0.4 : 3, seed: seed + tall, v: tall * 1.7, cap: true })
    if (fine) for (let i = 0; i < 5; i++) { const w = seed + i * 1.35, R = 0.16 + 0.14 * rand(seed + i * 3), x = P[0] + Math.cos(w) * (r + R * 0.6), y = P[1] + Math.sin(w) * (r + R * 0.6); rock(stones, x, y, ground(x, y) + R * 0.1, R, seed + i * 7 + tall) }
    return [A, B]
  }
  const back = line ? 0.9 : 0, [A] = post([high[0] + d[0] * back, high[1] + d[1] * back], 1.45, 0.2, 0.18), [C] = post([low[0] - d[0] * back, low[1] - d[1] * back], 1.1, 0.17, -0.12)
  const wrap = (P, h, r) => { if (fine) for (let i = 0; i < 5; i++) cord(S, (q) => { const w = q * 6.28318 + i; return [P[0] + Math.cos(w) * r, P[1] + Math.sin(w) * r, P[2] - h - i * 0.066 + Math.sin(w + i) * 0.012] }, 0.036, r * 6.28318, { pitch: 0.2, per: 6, sides: 9 }) }
  wrap(A, 0.42, 0.235); wrap(C, 0.32, 0.2)
  const a = [A[0] - d[0] * 0.22, A[1] - d[1] * 0.22, A[2] - 0.5], b = [C[0] + d[0] * 0.18, C[1] + d[1] * 0.18, C[2] - 0.4]
  // 繩子拉緊但會垂一點，貼到坡面就順著坡面走
  const free = (t) => { const x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t), h = lerp(a[2], b[2], t) - Math.sin(t * Math.PI) * 0.6; return [x + d[1] * 0.05 * Math.sin(t * 19), y - d[0] * 0.05 * Math.sin(t * 19), Math.max(h, ground(x, y) + 0.1 * Math.hypot(1, (ground(x + d[0] * 0.25, y + d[1] * 0.25) - ground(x - d[0] * 0.25, y - d[1] * 0.25)) * 2))] }
  // 有共用的繩路時，兩頭各接一小段到木樁上（a 在上、b 在下）
  let total = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), path = free
  if (line) {
    const pts = [[...a.slice(0, 2), A[2] - 0.45]]
    for (let i = 0; i <= 160; i++) pts.push(line(1 - i / 160))
    pts.push([C[0] + d[0] * 0.18, C[1] + d[1] * 0.18, C[2] - 0.4])
    const run = [0]; for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + size(sub(pts[i], pts[i - 1])))
    total = run[run.length - 1]
    path = (t) => { const q = clamp(t, 0, 1) * total; let i = 1; while (i < run.length - 1 && run[i] < q) i++; return add(pts[i - 1], sub(pts[i], pts[i - 1]), (q - run[i - 1]) / (run[i] - run[i - 1] || 1)) }
  }
  if (fine) cord(S, path, 0.046, total)
  else rope(S, path, 0.042, Math.max(8, Math.round(total * 0.4)))
  if (fine) for (let q = 1.6; q < total - 1; q += 1.5) {
    const P = path(q / total), N = path(Math.min(1, (q + 0.1) / total)), v = unit(sub(N, P)), [m, n] = frame(v)
    // 繩結：同一條粗繩繞兩圈半，頭尾收回繩身，再斜壓一道
    cord(S, (t) => { const w = t * 15.7 + q, k = 0.03 + 0.042 * Math.min(1, Math.sin(t * Math.PI) * 2.6); return add(add(add(P, v, lerp(-0.075, 0.075, t)), m, Math.cos(w) * k), n, Math.sin(w) * k) }, 0.036, 1.05, { pitch: 0.21, per: 5, sides: 9 })
    cord(S, (t) => { const w = t * 3.6 + q + 2, k = 0.05 + 0.052 * Math.sin(t * Math.PI); return add(add(add(P, v, lerp(0.085, -0.085, t)), m, Math.cos(w) * k), n, Math.sin(w) * k) }, 0.033, 0.34, { pitch: 0.21, per: 6, sides: 9 })
  }
}

// 一整座橋的橋底：石材一份、木料一份。plan 由 index.html 的 bridgeBase 算好（橋台、引道、排架的位置）
export function assemble(plan, bump, { ground, wet, fine, landing = null }) {
  const stone = new Shape(), timber = new Shape(), step = fine ? 0.16 : 0.6
  for (const e of plan.ends) {
    const r = landing?.has(e) ? { seat: seatHeight(e) } : abutment(stone, bump, { ...e, ground, step }), n = [-e.dir[1], e.dir[0]], tall = r.seat * 0.94, s = e.len - 0.24, C = [e.at[0] + e.dir[0] * s, e.at[1] + e.dir[1] * s, e.top(s) - 0.012 - tall / 2]
    crossbeam(timber, C, n, e.dir, e.half - 0.32, tall, 0.6, [-e.half * 0.62, e.half * 0.62], fine, plan.seed + s)
  }
  for (const e of plan.ramps) if (!landing?.has(e)) rampway(stone, bump, { ...e, ground, step })
  for (const e of plan.climbs || []) climb(timber, stone, { ...e, ground, fine, seed: plan.seed })
  plan.piers.forEach((p, i) => trestle(timber, stone, { ...p, ground, wet, fine, seed: plan.seed + i * 3.3 }))
  return { stone, timber }
}

const seatHeight = e => (STONE.seat - 22) * (2 * e.half) / (STONE.ppm * 5.44)
// at, direction, seat length & half-width, heights, ramp length & heights, file.
const landings = [
  [626,262,1,0,3,3.85,4.083540229797352,4.183579816818226,2,4.563540229797352,4.563540229797352,"Abut626.bin?v=b14fc6f9d7"],
  [692,262,-1,-0.0,14,3.85,6.284411144256591,5.817559738159177,2,6.7644111442565915,6.424909763336185,"AbutBank1.bin?v=a3b8e0163d"],
  [540,130,0,1,10,3.35,4.171192665100097,4.682148838951473,2,4.651192665100098,4.145991344451906,"AbutBank2.bin?v=aa3d17c066"],
  [540,172,-0.0,-1,10.5,3.35,6.317208595275879,5.780704612731934,2,6.79720859527588,6.3491324424743665,"AbutBank3.bin?v=9af4848ba9"],
  [552,852,1,0,3.5,2.85,18.391711349487288,18.023445035861073,2,18.87171134948729,18.87171134948729,"AbutBank4.bin?v=257b5d978f"],
  [604,852,-1,-0.0,5,2.85,12.92032611846924,13.446420852220976,2.5,13.400326118469241,12.660105285644544,"AbutBank5.bin?v=171413da43"],
  [911.6136692651293,950.8148201316878,-0.9981525800951074,0.06075711357100633,7.5,3.35,7.937529552596139,7.980758645418991,2,8.41752955259614,8.212449431735182,"AbutBank6.bin?v=a1d2d2aef2"],
  [883.6653970224662,952.516019311676,0.9981525800951074,-0.06075711357100633,8,3.35,8.098918165801452,8.052807133457076,2,8.578918165801452,8.578918165801452,"AbutBank7.bin?v=837465da75"],
  [516.592041200982,999.2765340200164,-0.9998611400395999,-0.01666435233399416,4.5,2.85,74.26390428382085,74.35333674351543,2,74.74390428382085,74.47652130992226,"AbutBank8.bin?v=f6d217f018"],
  [484.5547876435011,998.7425797940583,0.9998611400395999,0.01666435233399416,3.5,2.85,74.90069723942199,74.83113865965953,2,75.38069723942199,75.38069723942199,"AbutBank9.bin?v=8d9ac8c538"],
  [332.76750044459527,580.4425048905479,-0.09053574604251821,-0.9958932064677037,7.5,2.85,12.66089387119412,11.981303791822103,2.5,13.14089387119412,12.487126180089973,"AbutBank10.bin?v=e953dd275f"],
  [329.71076042497,546.8183646746695,0.09053574604251821,0.9958932064677037,8,2.85,9.601578947368422,10.326475032031905,6.5,10.081578947368422,8.051578947368423,"AbutBank11.bin?v=cdcd47e62f"],
  [438.5902691604269,252.26613688817253,0.9893591353648531,-0.14549399049483147,6,2.85,6.289164308161242,6.0253798497228885,2,6.769164308161242,6.488177625603959,"AbutBank12.bin?v=25081511c8"],
  [466.2923249506428,248.19230515431724,-0.9893591353648531,0.14549399049483147,6.5,2.85,5.05817016878226,5.343936665423809,2,5.53817016878226,5.015461483058447,"AbutBank13.bin?v=e0fe071de7"],
  [428.0910595064855,651.4536429610869,-0.16439898730535732,0.9863939238321439,11.759999999999994,2.85,11.648947368421053,11.648947368421053,2.5,12.128947368421054,11.495419235593639,"AbutBank14.bin?v=a9f42916f9"],
  [423.4878878619355,679.0726728283869,0.16439898730535732,-0.9863939238321439,11.759999999999994,2.85,11.648947368421053,11.648947368421053,5.5,12.128947368421054,10.441219634780305,"AbutBank15.bin?v=588c2b2804"],
  [446.5138218632751,855.1247414726324,0.25096215878372546,0.967996898165801,11.033430656934279,2.85,15.061970802919708,15.061970802919708,8,15.541970802919709,13.031970802919709,"AbutBank16.bin?v=bc5a6f2ebd"],
  [453.1066160929293,880.5540906441558,-0.25096215878372546,-0.967996898165801,11.033430656934279,2.85,15.061970802919708,15.061970802919708,2.5,15.541970802919709,14.791970802919709,"AbutBank17.bin?v=2f9b46f547"],
  [513.8502300726714,942.4191352657796,0.9344877349289685,0.3559953275919866,5,2.85,72.63101796529652,72.59405480744856,2,73.11101796529653,73.11101796529653,"AbutBank18.bin?v=b7e6d55dae"],
  [545.7801600710658,954.5829181223107,-0.9344877349289685,-0.3559953275919866,5.5,2.85,72.37842373671744,72.4190832103502,2,72.85842373671744,72.78351894264665,"AbutBank19.bin?v=817c799f8c"]
]
function findBank(e,r) {
  if (!r) return
  const input = [...e.at,...e.dir,e.len,e.half,e.top(0),e.top(e.len),r.len,r.top(0),r.top(r.len)]
  return landings.find(row=>input.every((v,i)=>Math.abs(v-row[i])<.001))
}

// WebGLObjects uploads all attributes before clipping. Use a single triangle
// per geometry so the index buffer is uploaded too, even for distant LODs.
export function uploadBanks(T,renderer,banks) {
  if (!renderer || !banks.length) return
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,.1,2)
  const mat = new T.MeshBasicMaterial(), target = new T.WebGLRenderTarget(1,1)
  const old = renderer.getRenderTarget()
  try {
    for (const bank of banks) for (const {object} of bank.levels) {
      const proxy = new T.Mesh(object.geometry,mat)
      proxy.frustumCulled=false
      proxy.geometry.setDrawRange(0,3)
      scene.add(proxy)
    }
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
  } finally {
    renderer.setRenderTarget(old)
    for (const o of scene.children) o.geometry.setDrawRange(0,Infinity)
    mat.dispose()
    target.dispose()
  }
}

// 14 bytes per vertex: signed 0.2 or 0.5 mm positions, 1/32 atlas pixel UVs, RGB, pad.
export function landingGeometry(T, bytes, resources, scale = 5000) {
  const view = new DataView(bytes), levels = []
  let k = 0
  for (const distance of [0, 6, 13]) {
    const n = view.getUint32(k,true), count = view.getUint32(k+4,true)
    k += 8
    const Index = n>65535 ? Uint32Array : Uint16Array
    const size = count*Index.BYTES_PER_ELEMENT
    if (!n || !count || count%3 || k+n*14+size>view.byteLength) throw Error('invalid bank')
    const pos = new Float32Array(n*3), uv = new Float32Array(n*2), color = new Float32Array(n*3)
    for (let i=0;i<n;i++,k+=14) {
      for (let c=0;c<3;c++) {
        pos[i*3+c] = view.getInt16(k+c*2,true)/scale
        color[i*3+c] = view.getUint8(k+10+c)/150
      }
      uv[i*2] = view.getUint16(k+6,true)/65536
      uv[i*2+1] = 1-view.getUint16(k+8,true)/32768
    }
    const g = new T.BufferGeometry()
    resources.push(g)
    g.setAttribute('position',new T.BufferAttribute(pos,3))
    g.setAttribute('uv',new T.BufferAttribute(uv,2))
    g.setAttribute('color',new T.BufferAttribute(color,3))
    g.setIndex(new T.BufferAttribute(new Index(bytes,k,count),1))
    k += size
    g.computeVertexNormals()
    g.computeBoundingSphere()
    levels.push({g,distance})
  }
  return levels
}

const reachByTier = { low: 24, mid: 40, high: 65, ultra: 95, extreme: 130 }
export function setBridgeQuality(list, tier) {
  for (const lod of list) {
    const far = lod.levels[1]
    far.distance = lod.bridgeReach + (reachByTier[tier] ?? reachByTier.high)
  }
}

export async function createBridgeBases(T, scene, plans, { ground, wet, material, renderer, quality = () => "high" }) {
  const url = (f) => new URL('./' + f, import.meta.url).href, load = new T.TextureLoader()
  const [sc, sn, tc, tn, raw] = await Promise.all([...['bridge_stone.webp', 'bridge_stone_n.webp', 'bridge_timber.webp', 'bridge_timber_n.webp'].map((f) => load.loadAsync(url(f))), fetch(url('bridge_stone.bin')).then((r) => { if (!r.ok) throw new Error('bridge_stone.bin ' + r.status); return r.arrayBuffer() })])
  const resources = [sc, sn, tc, tn], list = [], banks = []
  try {
    const bump = relief(new Uint8Array(raw), 256, 130), stoneM = material({ map: sc, normalMap: sn })
    resources.push(stoneM)
    const timberM = material({ map: tc, normalMap: tn })
    resources.push(timberM)
    stoneM.color.setHex(0xe2ded8)
    const landing = new Set(), jobs = []
    let mat
    for (const plan of plans) for (const e of plan.ends) {
      const ramp = plan.ramps.find(r=>r.at[0]===e.at[0] && r.at[1]===e.at[1])
      const spec = findBank(e,ramp)
      if (spec) jobs.push({e,ramp,file:spec[11]})
    }
    // Four requests at a time. Isolate bad/missing assets to their own end.
    async function loadBank() {
      while (jobs.length) {
        const {e,ramp,file} = jobs.shift(), local = []
        try {
          const r = await fetch(url('../../m/'+file))
          if (!r.ok) throw Error(r.status)
          const west = file.startsWith('Abut626.')
          const levels = landingGeometry(T,await r.arrayBuffer(),local,west ? 5000 : 2000)
          if (!mat) {
            mat = material({ map: sc, normalMap: sn })
            resources.push(mat)
            mat.color.setHex(0xe2ded8)
            mat.vertexColors = true
          }
          const bank = new T.LOD(), [u,v] = e.dir
          bank.name = west ? '西橋台與引道' : '橋台與引道 '+file.split('.')[0]
          bank.position.set(...scene3(e.at[0]+u,e.at[1]+v,ramp.top(0)))
          for (const {g,distance} of levels) {
            const mesh = new T.Mesh(g,mat)
            mesh.position.set(-u,0,v)
            mesh.rotation.y = Math.atan2(v,u)
            mesh.castShadow = mesh.receiveShadow = true
            bank.addLevel(mesh,distance)
          }
          const far = new Shape()
          abutment(far,bump,{ ...e, ground, step: .6 })
          rampway(far,bump,{ ...ramp, ground, step: .6 })
          const g = new T.BufferGeometry()
          local.push(g)
          g.setAttribute('position',new T.BufferAttribute(new Float32Array(far.pos),3))
          g.setAttribute('uv',new T.BufferAttribute(new Float32Array(far.uv),2))
          g.setIndex(far.idx)
          g.computeVertexNormals()
          g.translate(-bank.position.x,-bank.position.y,-bank.position.z)
          g.computeBoundingSphere()
          const distant = new T.Mesh(g,stoneM)
          distant.castShadow = distant.receiveShadow = true
          bank.addLevel(distant,48)
          resources.push(...local)
          banks.push(bank)
          landing.add(e)
          landing.add(ramp)
        } catch (err) {
          for (const g of local) g.dispose()
          console.warn('橋台沿用原版',file,err)
        }
      }
    }
    await Promise.all(Array.from({length:4},loadBank))
    uploadBanks(T,renderer,banks)
    for (const plan of plans) {
      const lod = new T.LOD(), c = scene3(plan.at[0], plan.at[1], plan.at[2])
      lod.bridgeReach = plan.reach
      lod.position.set(...c)
      lod.name = '橋底'
      for (const fine of [true, false]) {
        const g = new T.Group(), parts = assemble(plan, bump, { ground, wet, fine, landing })
        for (const [shape, m] of [[parts.stone, stoneM], [parts.timber, timberM]]) {
          if (!shape.idx.length) continue
          const geo = new T.BufferGeometry(), pos = new Float32Array(shape.pos)
          for (let i = 0; i < pos.length; i += 3) { pos[i] -= c[0]; pos[i + 1] -= c[1]; pos[i + 2] -= c[2] }
          resources.push(geo)
          geo.setAttribute('position', new T.BufferAttribute(pos, 3))
          geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(shape.uv), 2))
          geo.setIndex(shape.n > 65535 ? new T.BufferAttribute(new Uint32Array(shape.idx), 1) : new T.BufferAttribute(new Uint16Array(shape.idx), 1))
          geo.computeVertexNormals()
          geo.computeBoundingSphere()
          const mesh = new T.Mesh(geo, m)
          mesh.castShadow = mesh.receiveShadow = true
          g.add(mesh)
        }
        lod.addLevel(g, fine ? 0 : plan.reach + reachByTier.high)
        await new Promise((r) => setTimeout(r, 0)) // 一座一座蓋，不讓畫面停住
      }
      list.push(lod)
    }
    setBridgeQuality(list, quality())
    for (const lod of list) scene.add(lod)
    for (const bank of banks) scene.add(bank)
    return list
  } catch (error) {
    for (const lod of [...list,...banks]) if (lod.parent === scene) scene.remove(lod)
    for (const obj of resources) obj.dispose()
    throw error
  }
}
export { Shape }
