/* 玩家走路：散在外面的人沿正式地圖的「艾柏環道、法倫谷山徑」與主線地點走（走 5.0、跑 7.2 公尺／秒，走走停停）；
   廣場的人在鐘樓廣場（565,255）25 公尺內閒晃；same＝全部人完全同一點、每拍都送（最壞情況）。座標抄自 map/index.html 的 ROUTES／MAIN。註解只用區塊註解。 */
const RING = [[694, 262], [740, 300], [880, 320], [1050, 585], [1080, 700], [1005, 800], [1045, 880], [975, 953], [925, 950], [810, 957], [700, 930], [620, 1000], [560, 1000], [440, 998], [265, 1005], [170, 900], [125, 805], [215, 762], [335, 605], [310, 330], [420, 255], [488, 245]]
const FALL = [[505, 480], [430, 640], [420, 700], [440, 830], [454, 884], [455, 920], [560, 960], [745, 946], [810, 960], [870, 1005]]
const MAIN = [[420, 250], [290, 120], [585, 352], [440, 545], [628, 592], [688, 465], [322, 580], [300, 262], [385, 215], [330, 150], [480, 420], [360, 285]]
const PATHS = [RING, RING, FALL, MAIN, MAIN]
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
export function walker(i, plaza, always = false) {
  const R = rng(i * 7919 + 1), w = { x: 0, y: 0, f: 0, moving: true, fight: false, left: 0, v: 5, act: 0 }
  let P, k, tx, ty
  const aim = () => { if (plaza) { const a = R() * 6.283, d = Math.sqrt(R()) * 25; tx = 565 + Math.cos(a) * d; ty = 255 + Math.sin(a) * d } else { k = (k + 1) % P.length; tx = P[k][0] + (R() - 0.5) * 8; ty = P[k][1] + (R() - 0.5) * 8 } }
  if (plaza) { aim(); w.x = tx; w.y = ty; aim() } else { P = PATHS[i % PATHS.length]; k = Math.floor(R() * P.length); const a = P[k], b = P[(k + 1) % P.length], u = R(); w.x = a[0] + (b[0] - a[0]) * u; w.y = a[1] + (b[1] - a[1]) * u; aim() }
  const fresh = () => { w.v = R() < 0.5 ? 5 : 7.2; w.moving = always || R() < (plaza ? 0.4 : 0.8); w.fight = !plaza && !always && !w.moving && R() < 0.6; w.left = w.moving ? 4 + R() * 12 : 3 + R() * 6 }
  fresh()
  w.step = dt => {
    if (plaza === 'same') { w.x = 565; w.y = 255; w.f += dt; w.moving = true; return true }
    if ((w.left -= dt) <= 0) fresh()
    if (w.fight) { w.act += dt; return true } /* 打怪：片段時間逐筆改變，走 17 位元組 */
    if (!w.moving) return false
    const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy), s = w.v * dt; if (d <= s) { w.x = tx; w.y = ty; aim() } else { w.x += dx / d * s; w.y += dy / d * s } w.f = Math.atan2(dx, dy); return true
  }
  w.s = () => [Math.round(w.x * 100) / 100, Math.round(w.y * 100) / 100, 5, w.f, w.fight ? 'MH_A' + (1 + (Math.floor(w.act / 0.6) % 3)) : w.moving ? (w.v > 6 ? 'MH_RUN' : 'MH_WALK') : 'MH_IDLE0', w.fight ? Math.round((w.act % 0.6) * 100) / 100 : 0, w.fight ? 0 : 1, w.fight ? 1 : 0, w.fight ? Math.floor(w.act / 0.6) % 1000 : 0, 1000]
  return w
}
/* 一列野獸快照：長度照 mobsync.mjs 的 pack()，約兩百位元組 */
export const mobRow = (id, n, peer) => [id, 1, id === 100 ? 300 : 312.45 + (n % 100) / 10, id === 100 ? 262 : 255.12, 1.57, 210, 1, (n % 50) / 10, 'wolf_snap', 12, 0.55, 310.1, 254.2, 0, 0.42, 0.9, 0.35, 0.61, 1, 310.25, 252.11, 3.2, 0.13, -0.2, [[peer, 122], ['mjk3l0aaa-0001', 61]], [0.3, 0.5, 1.21], [12, 0, 0]]
