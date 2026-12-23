// 城鎮地面遮罩只用到單色的多邊形、圓、粗線和模糊。這裡照畫布規格算同一張灰階圖，樹和蕨的位置才會跟遊戲一樣。
export function liteCanvas(other) {
  const cv = { width: 300, height: 150 }
  let px = null, W = 0, M = [1, 0, 0, 1, 0, 0], path = [], ring = null
  const buf = () => { if (!px || px.length !== cv.width * cv.height) { W = cv.width; px = new Uint8ClampedArray(cv.width * cv.height) } return px }
  const map = (x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]
  const level = s => { const t = String(s); return t.startsWith('#') ? parseInt(t.length < 7 ? t[1] + t[1] : t.slice(1, 3), 16) : 255 }
  const span = (row, a, b, v, k) => {
    const i0 = Math.max(0, Math.ceil(a - .5)), i1 = Math.min(W - 1, Math.floor(b - .5))
    for (let i = i0; i <= i1; i++) px[row + i] = k === 1 ? v : px[row + i] + (v - px[row + i]) * k
  }
  const fillRings = (rings, v, k) => {
    let lo = Infinity, hi = -Infinity
    for (const r of rings) for (const p of r) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]) }
    for (let j = Math.max(0, Math.floor(lo)); j <= Math.min(cv.height - 1, Math.ceil(hi)); j++) {
      const y = j + .5, c = []
      for (const r of rings) for (let i = 0, q = r.length - 1; i < r.length; q = i++) {
        const a = r[i], b = r[q]
        if (a[1] > y !== b[1] > y) c.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]))
      }
      c.sort((a, b) => a - b)
      for (let i = 0; i + 1 < c.length; i += 2) span(j * W, c[i], c[i + 1], v, k)
    }
  }
  const x = {
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, filter: 'none',
    setTransform(...a) { M = a }, beginPath() { path = []; ring = null },
    moveTo(a, b) { path.push(ring = [map(a, b)]) }, lineTo(a, b) { ring ? ring.push(map(a, b)) : x.moveTo(a, b) }, closePath() {},
    arc(cx, cy, r, a, b) { x.ellipse(cx, cy, r, r, 0, a, b) },
    ellipse(cx, cy, rx, ry, rot) {
      path.push(ring = [])
      for (let i = 0; i < 64; i++) { const t = i / 64 * 2 * Math.PI, u = rx * Math.cos(t), v = ry * Math.sin(t); ring.push(map(cx + u * Math.cos(rot) - v * Math.sin(rot), cy + u * Math.sin(rot) + v * Math.cos(rot))) }
    },
    fillRect(a, b, w, h) { buf(); fillRings([[map(a, b), map(a + w, b), map(a + w, b + h), map(a, b + h)]], level(x.fillStyle), x.globalAlpha) },
    fill() { buf(); fillRings(path, level(x.fillStyle), x.globalAlpha) },
    stroke() {
      buf()
      const r = x.lineWidth / 2 * Math.hypot(M[0], M[1]), v = level(x.strokeStyle)
      for (const p of path) for (let i = 1; i < p.length; i++) {
        const [ax, ay] = p[i - 1], [bx, by] = p[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
        for (let j = Math.max(0, Math.floor(Math.min(ay, by) - r)); j <= Math.min(cv.height - 1, Math.max(ay, by) + r); j++)
          for (let q = Math.max(0, Math.floor(Math.min(ax, bx) - r)); q <= Math.min(W - 1, Math.max(ax, bx) + r); q++) {
            const X = q + .5 - ax, Y = j + .5 - ay, t = l ? Math.max(0, Math.min(1, (X * dx + Y * dy) / l)) : 0
            if ((X - t * dx) ** 2 + (Y - t * dy) ** 2 <= r * r) px[j * W + q] = v
          }
      }
    },
    drawImage(from) {
      const s = from.lite?.()
      buf(); if (!s) return
      const m = /blur\(([\d.]+)px\)/.exec(x.filter)
      if (!m) { px.set(s); return }
      const sg = +m[1], R = Math.ceil(sg * 3), K = []; let sum = 0
      for (let i = -R; i <= R; i++) { K.push(Math.exp(-i * i / (2 * sg * sg))); sum += K[i + R] }
      const H = cv.height, t = new Float32Array(W * H)
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let a = 0; for (let k = -R; k <= R; k++) { const q = i + k; if (q >= 0 && q < W) a += s[j * W + q] * K[k + R] } t[j * W + i] = a / sum }
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let a = 0; for (let k = -R; k <= R; k++) { const q = j + k; if (q >= 0 && q < H) a += t[q * W + i] * K[k + R] } px[j * W + i] = a / sum }
    },
    getImageData(a, b, w, h) { buf(); const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = px[i]; d[i * 4 + 3] = 255 } return { data: d, width: w, height: h } },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h } },
  }
  const ctx = new Proxy(x, { get: (t, k) => k in t ? t[k] : other[k], set: (t, k, v) => { t[k] = v; return true } })
  cv.lite = () => px
  cv.getContext = kind => kind === '2d' ? ctx : other
  return new Proxy(cv, { get: (t, k) => k in t ? t[k] : other[k], set: (t, k, v) => { t[k] = v; return true } })
}
