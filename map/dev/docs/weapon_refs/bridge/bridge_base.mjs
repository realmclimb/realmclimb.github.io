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
      const t = side > 0 ? t0 : 1 - t0, run = t * long, s0 = len - run, d = down, y = Math.max(rowAt(d, px), STONE.notch + 4), x0 = edgeAt(y, 1)
      let x = x0 + (run + d * LEAN * (1 - t)) * px
      if (x > STONE.mid[1]) x = bounce(x, ...STONE.mid)
      const z = bump(x, y), e = Math.max(0, 1 - run / 0.18)
      return { s: s0 + d * LEAN * (1 - t) + z * e, o: side * (half + d * LEAN + z - 0.06 * e * e), h: top(s0) - d, x, y }
    })
  }
  // 頂面：橋板兩旁露出來的一圈平石
  const n = Math.max(1, Math.round((len - back) / 1.2))
  for (let i = 0; i < n; i++) {
    const s0 = lerp(back, len, i / n), s1 = lerp(back, len, (i + 1) / n), q = []
    for (const [s, o] of [[s0, -half], [s1, -half], [s1, half], [s0, half]]) { const [X, Y] = P(s, o); q.push(S.put(X, Y, top(s) - 0.02, U(bounce(260 + s * 90, ...STONE.mid)), V(lerp(150, 330, (o + half) / (2 * half))))) }
    S.tri(q[0], q[1], q[2]); S.tri(q[0], q[2], q[3])
  }
  return { hTop, seat: SEAT, px }
}
export { Shape }
