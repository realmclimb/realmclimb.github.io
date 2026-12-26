// 從城裡出發，用正式的 tryMove 一步一步走遍全圖，記下角色真的到得了的位置和腳高。半公尺一格，橋上橋下各算一層。
// 陡坡（同 step 的下滑條件）只算到離可站地面 2 公尺：再上去會被推下來，往下照滑
export const SLIDE = 2
export const steep = (w, x, y, h, swim) => !swim && h <= w.gridH(x, y) + .05 && w.slopeAt(x, y) > 1.15 && !w.onBridgeEntry(x, y)
const S = .5, NX = 2400, NY = 2200, SWIM = 1.078

export function settle(w, y) {   // 移動後落腳（和 step 的貼地、游泳同一套條件）
  w.P.vy = 0; const P = w.P, g = w.landingFloor(P.X, P.Y, y, w.heroFloor(P.X, P.Y, y + .05)), ws = (w.heroWater || w.waterAt)(P.X, P.Y, y)
  P.swim = ws - g > (P.swim ? 1.028 : 1.108); P.y = P.swim ? Math.max(g, ws - SWIM) : g; P.onG = true; P.vy = 0
}
export function put(w, x, y, h, swim) { const P = w.P; P.X = x; P.Y = y; P.y = h; P.swim = !!swim; P.onG = true; P.vy = 0 }
export function go(w, dx, dy) { const P = w.P, y = P.y; if (!w.tryMove(P.X + dx, P.Y + dy)) return false; settle(w, y); return true }

// fall＝false：不算從陡坡上面滑下來才到得了的地方。box：只走這個範圍；seeds：起點 [x,y,腳高]。回傳 Float32Array 平鋪的 x,y,腳高,旗標（1 游泳、2 陡坡深處，只是滑落途中經過，不量）
export function reach(w, { seeds = [[470, 243, null]], box = [0, 0, 1200, 1100], fall = true } = {}) {
  const first = new Int16Array(NX * NY).fill(-32768), more = new Map(), P = w.P
  let out = new Float32Array(4 << 16), far = new Uint8Array(1 << 16), len = 0, slip = 0
  const add = (i, j, y, swim) => {
    const k = j * NX + i, q = Math.round(y * 5)   // 20 公分一層
    if (first[k] === -32768) first[k] = q
    else { if (Math.abs(first[k] - q) <= 4) return; const m = more.get(k); if (!m) more.set(k, [q]); else { if (m.some(v => Math.abs(v - q) <= 4)) return; m.push(q) } }
    if (len === out.length) { const q = new Float32Array(len * 2); q.set(out); out = q; const f = new Uint8Array(len / 2); f.set(far); far = f }
    far[len / 4] = steep(w, i * S, j * S, y, swim) ? Math.min(250, slip + 1) : 0
    out[len++] = i * S; out[len++] = j * S; out[len++] = y; out[len] = (swim ? 1 : 0) + (far[(len - 3) / 4] * S > SLIDE ? 2 : 0); len++
  }
  for (const [x, y, h, s] of seeds) { const i = Math.round(x / S), j = Math.round(y / S); if (i * S < box[0] || i * S > box[2] || j * S < box[1] || j * S > box[3]) continue; put(w, i * S, j * S, h ?? w.walkTop(i * S, j * S, 999), s & 1); if (w.blocked(P.X, P.Y, P.y, true)) continue; settle(w, P.y); add(i, j, P.y, P.swim) }
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  for (let n = 0; n < len; n += 4) {
    const x = out[n], y = out[n + 1], h = out[n + 2], s = out[n + 3] & 1; slip = far[n / 4]
    for (const [a, b] of D) {
      const X = x + a * S, Y = y + b * S
      if (X < box[0] || Y < box[1] || X > box[2] || Y > box[3]) continue
      const k = Math.round(Y / S) * NX + Math.round(X / S), q = h * 5   // 隔壁同一層已經到過就不重走
      if (Math.abs(first[k] - q) < 4 || more.get(k)?.some(v => Math.abs(v - q) < 4)) continue
      put(w, x, y, h, s)
      if (go(w, a * S / 2, b * S / 2) && go(w, a * S / 2, b * S / 2) && (slip * S <= SLIDE || fall && P.y < h)) add(Math.round(X / S), Math.round(Y / S), P.y, P.swim)
    }
  }
  return out.slice(0, len)
}
