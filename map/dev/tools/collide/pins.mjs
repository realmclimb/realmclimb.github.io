// 細點碰撞：從走得到的位置往十六向走，身體（膝上到頭頂）陷進三角面 7.8 公分以上，就在最近的那一點放一個細點（中心 29 公分內擋住，兩點之間隔二十公分也漏不進去），馬上生效再繼續走。
// 擺在地面上、沒有前後傾斜的模型存模型座標，全圖同款共用；其他存地圖座標。
// 用法：MODELS=<模型> node pins.mjs --reach 走遍.bin [--range x0,y0,x1,y1] [--mask（只重做崖壁覆蓋圖，給 --range 就只算並只留那一塊，要自己併回）｜--carve（最後讓路）] [--slide｜--flood｜--ring｜--space｜--play（補掃）] --out 部分.json ；全部跑完：node pins.mjs --write a.json,b.json…（寫回 dev/game/solid.bin；--fresh 從空的開始）
import { readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync, renameSync, statSync } from 'node:fs'
import path from 'node:path'
import { open, collect, Near, MAP, blockers } from './solid.mjs'
import { readTable, writeTable, packRock } from './solidbin.mjs'
import { reach, steep, put, settle, go } from './reach.mjs'
import { sweep, KNEE } from './measure.mjs'
import { spawn, jump, tick, WALK, RUN } from './play.mjs'

const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }
if (arg('write')) {
  const { T: old, rock } = readTable(), T = process.argv.includes('--fresh') ? { _: [] } : old, seen = {}
  for (const k in T) { seen[k] = new Set(); for (let i = 0; i < T[k].length; i += 3) seen[k].add(T[k].slice(i, i + 3).join()) }
  for (const f of arg('write').split(',').flatMap(f => statSync(f).isDirectory() ? readdirSync(f).filter(n => n.endsWith('.json')).map(n => path.join(f, n)) : [f])) { const P = JSON.parse(readFileSync(f)); for (const k in P) { if (k === 'A') { const a = T.A ??= []; for (const v of P.A) a.push(v); continue } const s = seen[k] ??= new Set(), o = T[k] ??= []; for (let i = 0; i < P[k].length; i += 3) { const q = P[k].slice(i, i + 3), j = q.join(); if (!s.has(j)) { s.add(j); o.push(...q) } } } }
  const n = Object.entries(T).map(([k, v]) => k + ' ' + v.length / 3).join('、')
  console.log(writeTable(T, rock), '細點', n); process.exit()
}

// 身體這一段高度裡，離中心最近的一點 [距離, x, y, z, 第幾件]。同樣近的取中間高度，站高一點低一點都還擋得到
export function touch(near, x, y, h, R = .4, lo = KNEE, hi = 1.7) {
  const { C, NX, V, who, start, list } = near, z0 = h + lo, z1 = h + hi, seen = new Set(), clip = (P, z, s) => { const o = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length], da = (a[2] - z) * s, db = (b[2] - z) * s; if (da >= 0) o.push(a); if (da >= 0 !== db >= 0) { const u = da / (da - db); o.push(a.map((v, k) => v + (b[k] - v) * u)) } }); return o }
  let best = null
  for (let j = Math.floor((y - R) / C); j <= Math.floor((y + R) / C); j++) for (let i = Math.floor((x - R) / C); i <= Math.floor((x + R) / C); i++) for (let k = start[j * NX + i]; k < start[j * NX + i + 1]; k++) {
    const t = list[k]; if (seen.has(t)) continue; seen.add(t); const o = t * 9; let P = [0, 3, 6].map(a => [V[o + a], V[o + a + 1], V[o + a + 2]])
    P = clip(P, z0, 1); if (P.length) P = clip(P, z1, -1); if (!P.length) continue
    let m = 9, zs = [], at = null, pos = 0, neg = 0
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1], l = ex * ex + ey * ey, u = l ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l)) : .5, q = [a[0] + ex * u, a[1] + ey * u, a[2] + (b[2] - a[2]) * u], d = Math.hypot(q[0] - x, q[1] - y), c = ex * (y - a[1]) - ey * (x - a[0]); if (c > 1e-12) pos++; else if (c < -1e-12) neg++; if (d < m - .001) { m = d; zs = [q[2]]; at = q } else if (d < m + .001) zs.push(q[2]) })
    if (!(pos && neg) && pos + neg) { m = 0; at = [x, y]; zs = P.map(a => a[2]) }
    if (!at) continue   // 壞掉的三角面
    const z = (Math.min(...zs) + Math.max(...zs)) / 2; if (!best || m < best[0] - .003 || m < best[0] + .003 && Math.abs(z - (z0 + z1) / 2) < Math.abs(best[3] - (z0 + z1) / 2)) best = [m, at[0], at[1], z, who[t]]
  }
  return best
}

// 照遊戲的走法（貼著滑、每步 8.4 公分）再走一輪：沿崖邊、欄杆滑過去才到得了的位置，直線走量不到
function glide(w, near, n, hit) {
  const [x, y, h, s] = n, P = w.P, J = w.jam; if (near.dist(x, y, h, 1.2, -1.2, 2.5) >= 1.2) return
  for (let i = 0; i < 16; i++) {
    const a = (i + .5) * Math.PI / 8, u = Math.cos(a) * .084, v = Math.sin(a) * .084; put(w, x, y, h, s & 1); J.t = J.glide = 0; J.side = 1
    for (let k = 0; k < 11; k++) { const H = P.y, X = P.X, Y = P.Y; w.walkSlide(u, v, 1 / 60); settle(w, H); if (Math.hypot(P.X - X, P.Y - Y) < .004) break; if (near.dist(P.X, P.Y, P.y, .3, KNEE, 1.7) < .272) hit.into(P.X, P.Y, P.y) }
  }
}
// 每 10 公分一格、八方向，把靠近模型的地方全部鋪滿。陡坡往下鋪 --deep 格（預設半公尺）；崖壁一帶用 30，人從崖緣多踏一步就會掉進岩石裡
// 崖緣驗收的同一種走法：站得住、離岩面兩公尺內的每一點，每 20 度走 2.7 公尺；掉進岩石的那一步，在落點胸口高度放點
function ringWalk(w, near, start, hit) {
  const P = w.P, J = w.jam
  for (const [x, y, h] of start) {
    if (steep(w, x, y, h, false) || near.dist(x, y, h, 2, -3, 2) >= 2) continue
    for (let a = 0; a < 18; a++) {
      const u = Math.cos(a * Math.PI / 9) * .084, v = Math.sin(a * Math.PI / 9) * .084; put(w, x, y, h, 0); J.t = J.glide = 0; J.side = 1
      for (let i = 0; i < 32; i++) { const H = P.y, X = P.X, Y = P.Y; w.walkSlide(u, v, 1 / 60); settle(w, H); if (Math.hypot(P.X - X, P.Y - Y) < .004 && i > 28) break; if (near.dist(P.X, P.Y, P.y, .35, KNEE, 1.7) < .27) { hit.deep(P.X, P.Y, P.y); break } }
    }
  }
}
// 身體到得了的高度：頭會先撞到板底的、沉在最低潮海面 1.2 公尺以下的都到不了（崖頂的河不算，河床照放）
const ebb = new Map(), low = (w, x, y) => { const k = Math.round(x * 2) * 5000 + Math.round(y * 2); let v = ebb.get(k); if (v === undefined) { const t = w.tide; w.setTide('low', true); v = w.waterAt(x, y) - 1.2; if (v > 5) v = -1e9; w.setTide(t, true); ebb.set(k, v) } return v }
export const fits = (w, x, y, h) => h >= low(w, x, y) && h + w.CLEAR <= w.deckCeiling(x, y, h)
// 整個空間淹一遍：從走得到的位置出發，十公分一格、腳高每二十公分一層。身體碰不到模型就往旁邊、往下淹（墜落），站得住的地方再往上一公尺（起跳）。
// 淹到的邊界上，身體陷進模型卻沒被擋的都放點；裡面進不去，不必管。走法、速度、方向都不影響結果
// 不同版本的 Node 三角函數可能差最後一位：距離、高度、座標都先取到百萬分之一再比，邊界兩邊才會一致
const Z = v => Math.round(v * 1e6) / 1e6
// 崖壁這種大片自由形狀，懸空的部分（離落腳處一公尺以上）不放點，記成一格一段高度。站得到、跳得到的地方仍放點
const CLIFF = /^(惠斯崖|界門谷岩壁|谷口散石)$/
function airLayer(w, list, freeAt) {
  const ok = new Map(), on = new Map(), high = (i, j, b) => { const k = i * 1e7 + j * 1e3 + b; let v = ok.get(k); if (v === undefined) { const h = b / 5 - 9.9; v = true; for (let a = 0; a < 5 && v; a++) { const x = i / 4 + [.125, .02, .23, .02, .23][a], y = j / 4 + [.125, .02, .02, .23, .23][a]; v = Z(h - w.heroFloor(x, y, h + .05)) > 1 } ok.set(k, v) } return v }
  const rest = [], bin = h => Math.floor(Z(h * 5)) + 50, mark = (i, j, b) => { const k = i * 1e4 + j; (on.get(k) || on.set(k, new Set()).get(k)).add(b) }
  for (const s of list) {
    const [x, y, h] = s, i = Math.floor(Z(x * 4)), j = Math.floor(Z(y * 4)), B = [bin(h - .1), bin(h + .1)]; let gap = false
    if (!B.every(b => high(i, j, b))) { rest.push(s); continue }
    for (const e of new Set([i, Math.floor(Z(x * 4 - .2)), Math.floor(Z(x * 4 + .2))])) for (const f of new Set([j, Math.floor(Z(y * 4 - .2)), Math.floor(Z(y * 4 + .2))])) for (const b of B) if (high(e, f, b)) mark(e, f, b); else gap = true
    if (gap) rest.push(s)   // 隔壁那格走得到、不能記圖層：交界改放細點
  }
  // 岩石裡面：從記到的地方往下、往上填到又有人到得了的高度為止，掉得很快也不會從薄殼穿過去
  const out = []; for (const [k, set] of on) {
    const i = Math.floor(k / 1e4), j = k % 1e4, empty = b => { for (let x = Math.ceil(Z(i * 2.5)); x < (i + 1) * 2.5; x++) for (let y = Math.ceil(Z(j * 2.5)); y < (j + 1) * 2.5; y++) if (freeAt(x / 10, y / 10, b / 5 - 9.9)) return false; return high(i, j, b) }
    for (const b of [...set]) { for (let q = b - 1; q > 0 && !set.has(q) && empty(q); q--) set.add(q); for (let q = b + 1; q < b + 150 && !set.has(q) && empty(q); q++) set.add(q) }
    const s = [...set].sort((a, b) => a - b); for (let q = 0; q < s.length;) { let e = q; while (s[e + 1] === s[e] + 1) e++; out.push(i, j, s[q], s[e]); q = e + 1 }
  }
  return { A: out, rest }
}
const VX = .1, VH = .2, LEAP = 1.05, MARGIN = 8
function space(w, near, start, rect, hit) {
  const X0 = rect[0] - MARGIN, Y0 = rect[1] - MARGIN, NI = Math.round((rect[2] - rect[0] + 2 * MARGIN) / VX), NJ = Math.round((rect[3] - rect[1] + 2 * MARGIN) / VX), C = new Array(NI * NJ), Q = []
  let top = -99; for (const n of start) top = Math.max(top, n[2]); top = Z(top + LEAP + .3)
  // 一欄：lo＝最低能到的腳高；open＝整欄都碰不到模型，只記淹到多高；否則一層一層記（1 空、2 實心）
  const col = (i, j) => C[j * NI + i] ??= (() => { const x = X0 + i * VX, y = Y0 + j * VX, lo = Z(Math.max(w.gridH(x, y), low(w, x, y))), open = lo >= top || Z(near.dist(x, y, lo, .3, KNEE, top - lo + 1.7)) >= .272; return { x, y, lo, open, up: -99, s: open ? null : new Uint8Array(Math.max(1, Math.ceil((top - lo) / VH) + 1)), v: null } })()
  const free = (c, k) => { if (!c.s[k]) { const h = c.lo + k * VH, d = Z(near.dist(c.x, c.y, h, .3, KNEE, 1.7)); c.s[k] = d >= .272 ? 1 : 2; if (d < .272) { edge(c.x, c.y, h); for (const [a, b] of [[.05, .05], [-.05, .05], [.05, -.05], [-.05, -.05]]) edge(c.x + a, c.y + b, h + VH / 2) } } return c.s[k] === 1 }
  // 放點門檻比驗收的 7.8 公分緊（6.4 公分），兩點之間才不會剩一條縫。只認細點、岩面圖、實心盒（SPOT 是舊的小補塊，不算）。格網是一圈探點，擋得有洞（格點上擋、旁邊兩公分就不擋），看到它擋就跳過會漏
  // 實心盒、岩面圖都要連旁邊七公分（取樣格對角線的一半）一起擋得住才算蓋住，不然邊角外面剛好漏一條
  const boxed = (w, x, y, h) => [[0, 0], [.07, 0], [-.07, 0], [0, .07], [0, -.07]].every(([a, b]) => blockers(w, x + a, y + b, h).some(c => !c.mesh && !c.soft && c.site !== 'SPOT' && c.site !== '細點'))
  // 除了每 20 公分一層，也查真正站得住的高度（矮台、台座頂常落在兩層中間）
  const edge = (x, y, h) => { one(x, y, h); w.P.vy = 0; w.P.swim = false; const g = Z(w.landingFloor(x, y, h + .12, w.heroFloor(x, y, h + .12))); if (Math.abs(g - h) > .015 && Math.abs(g - h) < .13) one(x, y, g) }
  const one = (x, y, h) => {
    if (x < rect[0] || y < rect[1] || x >= rect[2] || y >= rect[3] || [[0, 0], [.07, 0], [-.07, 0], [0, .07], [0, -.07]].every(([a, b]) => w.inRock(x + a, y + b, h)) || ![[0, 0], [.1, 0], [-.1, 0], [0, .1], [0, -.1]].some(([a, b]) => fits(w, x + a, y + b, h))) return   // 板底的位置到不了，但板邊外面一格內還是要放
    const d = Z(near.dist(x, y, h, .3, KNEE, 1.7)); if (d >= .286 || Z(w.pinHit(x, y, h) - over) >= Math.min(.04, LIM - d - .01) || boxed(w, x, y, h)) return   // 只被鄰點擦到一兩公分不算蓋住，往旁邊挪一點就漏了
    hit.into(x, y, h)
  }
  const visit = (i, j, h) => {   // 腳高 h 以下（含）都到得了
    if (i < 0 || j < 0 || i >= NI || j >= NJ) return; const c = col(i, j); if (h < c.lo - .35) return
    if (c.open) { h = Math.min(top, Math.max(h, c.lo + LEAP)); if (h > c.up + .05) { c.up = h; Q.push(i, j, h) } return }
    const k0 = Math.min(c.s.length - 1, Math.max(0, Math.round((h - c.lo) / VH))); c.v ??= new Uint8Array(c.s.length)
    for (let k = k0; k >= 0 && !c.v[k]; k--) { if (!free(c, k)) break; c.v[k] = 1; Q.push(i, j, c.lo + k * VH); if (!k) for (let u = 1; u <= LEAP / VH && u < c.s.length && !c.v[u] && free(c, u); u++) { c.v[u] = 1; Q.push(i, j, c.lo + u * VH) } }
  }
  for (const n of start) { const i = Math.round((n[0] - X0) / VX), j = Math.round((n[1] - Y0) / VX); for (let u = 0; u <= LEAP; u += VH) visit(i, j, n[2] + u) }
  for (let q = 0; q < Q.length; q += 3) {
    const i = Q[q], j = Q[q + 1], h = Q[q + 2], c = col(i, j); if (c.open && h < c.up) continue
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!c.open) { visit(i + a, j + b, h); continue }
      const e = i + a < 0 || j + b < 0 || i + a >= NI || j + b >= NJ ? null : col(i + a, j + b); if (!e) continue
      if (e.open) visit(i + a, j + b, h); else for (let g = h; g > e.lo - VH; g -= VH) visit(i + a, j + b, g)
    }
    if (Q.length > 9e6) { Q.splice(0, q + 3); q = -3 }
  }
  hit.end?.((x, y, h) => { const i = Math.round((x - X0) / VX), j = Math.round((y - Y0) / VX), c = i < 0 || j < 0 || i >= NI || j >= NJ ? null : C[j * NI + i]; return c ? c.open ? h <= c.up : !!c.v?.[Math.round((h - c.lo) / VH)] : false })
}
const EARLY = +arg('early') || 0, DEEP = +arg('deep') || 5, CELL = +arg('cell') || .1   // 崖緣一步會掉好幾公尺，用 --cell .05
function flood(w, near, start, hit) {
  const seen = new Set(), Q = [], P = w.P, key = (x, y, h) => (Math.round(x / CELL) * 24000 + Math.round(y / CELL)) * 1000 + Math.round((h + 20) * 3)
  const add = (x, y, h, s, slip) => { const k = key(x, y, h); if (seen.has(k)) return; seen.add(k); if (near.dist(x, y, h, .9, -.6, 2.3) < .9) Q.push(x, y, h, s, slip) }
  for (const n of start) if (!steep(w, n[0], n[1], n[2], n[3] & 1)) add(n[0], n[1], n[2], n[3] & 1, 0)
  for (let q = 0; q < Q.length; q += 5) for (let i = 0; i < 8; i++) {
    put(w, Q[q], Q[q + 1], Q[q + 2], Q[q + 3]); const d = i & 1 ? CELL * Math.SQRT2 : CELL; if (!go(w, Math.cos(i * Math.PI / 4) * d, Math.sin(i * Math.PI / 4) * d)) continue
    const x = P.X, y = P.Y, h = P.y, sw = P.swim, slip = steep(w, x, y, h, sw) ? Q[q + 4] + 1 : 0; if (slip > DEEP) continue
    // 岩頂快到膝上就先放點，不然剛好跨過 62 公分那條線的窄縫會漏掉
    if (EARLY && near.dist(x, y, h, .3, EARLY, 1.7) < .272) hit.early(x, y, h)
    if (near.dist(x, y, h, .3, KNEE, 1.7) < .272) { hit.into(x, y, h); continue }
    add(x, y, h, sw ? 1 : 0, slip)
  }
}
// 照正式一格實際玩：每一公尺取一個起點，十八向走、跑、跳跑。站定（或騰空超過 0.2 秒）還陷入 7.8 公分以上就補
function play(w, near, nodes, hit) {
  const P = w.P, got = new Set()
  for (const n of nodes) {
    const key = Math.floor(n[0]) + ',' + Math.floor(n[1]) + ',' + Math.round(n[2]); if (got.has(key) || near.dist(n[0], n[1], n[2], 1.1, .2, 2.6) >= 1.1 || w.blocked(n[0], n[1], n[2], true) || steep(w, n[0], n[1], n[2], n[3] & 1)) continue
    got.add(key); const odd = got.size % 2
    for (const [v, hop] of [[odd ? WALK : RUN, 0], [RUN, 1]]) for (let a = odd ? 0 : 10; a < 360; a += 20) {
      const u = Math.cos(a * Math.PI / 180), k = Math.sin(a * Math.PI / 180); spawn(w, n[0], n[1], n[2], n[3] & 1); if (hop) jump(w); let air = 0, still = 0
      for (let i = 0; i < 44 && still < 9; i++) {
        const X = P.X, Y = P.Y, H = P.y; tick(w, u, k, v); air = P.onG ? 0 : air + 1; still = Math.hypot(P.X - X, P.Y - Y) + Math.abs(P.y - H) < .003 ? still + 1 : 0
        if ((P.onG || air > 12) && near.dist(P.X, P.Y, P.y, .3, KNEE, 1.7) < .272) hit.into(P.X, P.Y, P.y)
      }
    }
  }
}
globalThis.rcPinFlat = 1   // 要能逐點增減，全部攤開到地圖上
const w = await open(), walkBy = process.argv.includes('--slide') ? glide : (w, near, n, hit) => sweep(w, near, n, hit), LIM = .29, over = w.PINR - LIM; w.WALKERS.length = 0   // 取點時一個點當 29 公分用；遊戲裡再多 7 公釐，補掉格點之間的縫
if (process.argv.includes('--dir') || process.argv.includes('--rebuild') && !process.argv.includes('--keep')) w.PINC.clear(), w.rockAir.clear()   // 全圖重算從沒有細點開始，不受檔案裡現有的影響
// 沒有存細點、又直立擺著的模型，才能全圖共用一份
const byAsset = {}, flat = f => Math.abs(f.root.rotation.z) < 1e-6 && Math.abs(f.root.rotation.x) < 1e-6 && Math.abs(f.root.position.x + 600 - f.X) < .01 && Math.abs(550 - f.root.position.z - f.Y) < .01
for (const f of w.FOOT) if (f.asset && f.root) (byAsset[f.asset] ??= []).push(f)
const shared = k => k !== '_' && byAsset[k]?.length && byAsset[k].every(flat), out = {}
function put1(it, x, y, z) {
  const f = shared(it.key) && byAsset[it.key].find(f => Math.hypot(f.X - it.x, f.Y - it.y) < .05)
  if (!f) { const q = [Math.round(Z(x) * 50) * 2, Math.round(Z(y) * 50) * 2, Math.round(Z(z) * 100)]; (out._ ??= []).push(...q); w.pin(q[0] / 100, q[1] / 100, q[2] / 100); return }
  const rot = f.root.rotation.y, k = f.root.scale.x, ky = f.root.scale.y, dx = x - f.X, dz = f.Y - y, c = Math.cos(rot), s = Math.sin(rot), q = [(dx * c - dz * s) / k, (dx * s + dz * c) / k, (z - f.base) / ky].map(v => Math.round(Z(v) * 1000)); (out[it.key] ??= []).push(...q)
  place(it.key, q)
}
function place(key, q) { if (key === 'A') return; if (key === '_') return w.pin(q[0] / 100, q[1] / 100, q[2] / 100); for (const g of byAsset[key] || []) { const C = Math.cos(g.root.rotation.y) * g.root.scale.x / 1000, S = Math.sin(g.root.rotation.y) * g.root.scale.x / 1000; w.pin(Z(g.X + q[0] * C + q[1] * S), Z(g.Y + q[0] * S - q[1] * C), Z(g.base + q[2] * g.root.scale.y / 1000)) } }
// --dir：每塊一個結果檔，可以中斷續跑、幾支一起領（由 fill.mjs 啟動）。領走的塊有鎖（內容是行程編號），行程不在了就重做。
// 每塊只看開工前就在的點（前一輪的 base*.json），算完把自己放的點收回，所以結果和順序、幾支一起跑都無關
const dir = arg('dir'), alive = p => { try { process.kill(p, 0); return true } catch { return false } }, only = arg('jobs') && JSON.parse(readFileSync(arg('jobs')))   // 工作清單 [{n 名稱, r 範圍, own 只放這一款}]
if (dir) for (const f of readdirSync(dir).filter(f => /^base\d+\.json$/.test(f)).sort()) { const o = JSON.parse(readFileSync(path.join(dir, f))); for (const k in o) for (let i = 0; i < o[k].length; i += 3) place(k, o[k].slice(i, i + 3)) }
const before = new Map([...w.PINC].map(([k, a]) => [k, a.length])), undo = () => { for (const [k, a] of w.PINC) a.length = before.get(k) || 0 }
function claim(n) { if (existsSync(path.join(dir, n + '.json'))) return false; const l = path.join(dir, n + '.lock'); try { if (existsSync(l) && !alive(+readFileSync(l, 'utf8'))) unlinkSync(l); writeFileSync(l, String(process.pid), { flag: 'wx' }); return true } catch { return false } }
// 補點：驗收清單（audit.mjs 的 --out）裡停下時還超標、而那裡沒有任何點的，在接觸處補一個，存進 fix.json（--brief：跳撞的瞬間也補）；全圖重算後和 pins.json 一起 --write
if (arg('fix')) {
  const { trial } = await import('./audit.mjs'), f = path.join(MAP, 'dev/tools/collide/fix.json'), had = existsSync(f) ? JSON.parse(readFileSync(f)) : {}; for (const k in had) for (let i = 0; i < had[k].length; i += 3) place(k, had[k].slice(i, i + 3))
  for (const q of JSON.parse(readFileSync(arg('fix')))) { const soup = await collect(w, { box: [q.S[0] - 14, q.S[1] - 14, q.S[0] + 14, q.S[1] + 14] }), near = new Near(soup); for (let n = 0; n < 6; n++) { const r = trial(w, near, q.S, q.m, q.a * Math.PI / 180); if (!r.at || q.m[0] === '跳' && r.late < 6 && !process.argv.includes('--brief') || w.pinHit(...r.at) > 0 || w.inRock(...r.at)) break; const b = touch(near, ...r.at, LIM); if (!b) break; put1(soup.items[b[4]], b[1], b[2], Math.min(r.at[2] + 1.68, Math.max(r.at[2] + .67, b[3]))) } }
  for (const k in out) (had[k] ??= []).push(...out[k]); writeFileSync(f, JSON.stringify(had) + '\n'); console.log('補點', Object.entries(out).map(([k, v]) => k + ' ' + v.length / 3).join('、') || '無'); process.exit()
}
// 讓路：walks.json 裡走得通的每一段重走一次，被細點或岩面圖擋住的，把擋到的那幾個拿掉，直到走得通
if (process.argv.includes('--carve')) {
  const { walk } = await import('./walks.mjs'), J = JSON.parse(readFileSync(path.join(MAP, 'dev/test/mob/walks.json'), 'utf8')).keep, { T } = readTable(), P = w.P, dead = new Set(), cells = new Map(); let cut = 0, bad = []
  const world = []   // 每個細點在地圖上的位置與來源
  for (const k in T) for (let i = 0; i < T[k].length; i += 3) { const q = [T[k][i], T[k][i + 1], T[k][i + 2]]; if (k === '_') world.push([q[0] / 100, q[1] / 100, q[2] / 100, k, i]); else for (const g of byAsset[k] || []) { const C = Math.cos(g.root.rotation.y) * g.root.scale.x / 1000, S = Math.sin(g.root.rotation.y) * g.root.scale.x / 1000; world.push([g.X + q[0] * C + q[1] * S, g.Y + q[0] * S - q[1] * C, g.base + q[2] * g.root.scale.y / 1000, k, i]) } }
  const at = new Map(); for (const q of world) { const k = Math.floor(q[0]) * 4096 + Math.floor(q[1]); (at.get(k) || at.set(k, []).get(k)).push(q) }
  const drop = (x, y, h) => { let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of at.get((Math.floor(x) + a) * 4096 + Math.floor(y) + b) || []) { const id = q[3] + q[4]; if (dead.has(id) || Math.hypot(q[0] - x, q[1] - y) >= w.PINR || q[2] - h < .62 || q[2] - h > 1.7) continue; dead.add(id); n++; for (const r of world) if (r[3] === q[3] && r[4] === q[4]) for (const [k, l] of w.PINC) if (Math.abs(Math.floor(k / 4096) - r[0]) < 3) for (let i = 0; i < l.length; i += 3) if (Math.abs(l[i] - r[0]) < .004 && Math.abs(l[i + 1] - r[1]) < .004 && Math.abs(l[i + 2] - r[2]) < .006) { l.splice(i, 3); i -= 3 } }
    if (w.inRock(x, y, h)) { const i = Math.floor(x / 8), j = Math.floor(y / 8), k = i * 140 + j, c = Math.floor((y - j * 8) * 4) * 32 + Math.floor((x - i * 8) * 4); w.rockMask.get(k)[c] = 0; n++; cells.set(k + ':' + c, 1) } return n }
  for (const name in J) for (const s of J[name]) for (let r = 0; r < 60; r++) {
    if (walk(w, s)[0]) break
    if (!r) {   // 先沿直線看：尺量沒超標卻被擋的位置，讓開
      const n = new Near(await collect(w, { box: [Math.min(s[0], s[3]) - 1, Math.min(s[1], s[4]) - 1, Math.max(s[0], s[3]) + 1, Math.max(s[1], s[4]) + 1] })), L = Math.hypot(s[3] - s[0], s[4] - s[1]); let h = s[2], c = 0
      for (let d = 0; d <= L; d += .04) { const x = s[0] + (s[3] - s[0]) * d / L, y = s[1] + (s[4] - s[1]) * d / L; h = w.heroFloor(x, y, h + .05); if (n.dist(x, y, h, .3, KNEE, 1.7) >= .272) c += drop(x, y, h) }
      if (c) { cut += c; continue }
    }
    const X = P.X, Y = P.Y, H = P.y, l = Math.hypot(s[3] - X, s[4] - Y) || 1; let n = 0
    for (const d of [.03, .084, .14]) { const x = X + (s[3] - X) / l * d, y = Y + (s[4] - Y) / l * d, f = w.heroFloor(x, y, H + .05); for (const h of [H, f]) n += drop(x, y, h) }
    cut += n; if (!n || r === 59) { bad.push(name + ' ' + s.join()); break }
  }
  for (const k in T) T[k] = T[k].filter((_, i) => !dead.has(k + (i - i % 3)))
  writeTable(T, packRock(w.rockMask))
  console.log('拿掉細點', dead.size, '岩面格', cells.size, '仍不通', bad.length, bad.slice(0, 6)); process.exit()
}
// 岩面覆蓋圖：每格取九個點，從腳踩地面一路往上追到石頭頂（中空的岩殼裡面也算），任一點身體會陷進岩面就算。石頭要從膝蓋以下的高度就碰得到才記；懸在頭上的交給細點
if (process.argv.includes('--mask')) {
  const box = arg('range')?.split(',').map(Number) || [256, 816, 1096, 1100], key = /惠斯崖|界門谷岩壁|谷口散石/, mask = new Map(); let cells = 0
  for (let bx = box[0]; bx < box[2]; bx += 40) for (let by = box[1]; by < box[3]; by += 40) {
    const near = new Near(await collect(w, { box: [bx - 2, by - 2, bx + 42, by + 42], only: k => key.test(k) })); if (!near.items.some(i => i.n)) continue
    for (let X = bx; X < bx + 40; X += 8) for (let Y = by; Y < by + 40 && Y < 1100; Y += 8) {
      const a = new Uint8Array(1024); let any = 0
      for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
        const cx = X + i / 4 + .125, cy = Y + j / 4 + .125, g0 = w.gridH(cx, cy); if (near.dist(cx, cy, g0, .6, -1.5, 5.8) >= .5) continue
        let t = 0
        for (const [p, q] of [[0, 0], [.1, .1], [-.1, .1], [.1, -.1], [-.1, -.1], [.1, 0], [-.1, 0], [0, .1], [0, -.1]]) { const x = cx + p, y = cy + q, g = w.gridH(x, y); let foot = false, miss = 0; for (let u = 0; u <= 24; u += .3) if (near.dist(x, y, g + u, .3, KNEE, 1.7) < .272) { if (u <= .4) foot = true; if (!foot) break; miss = 0; t = Math.max(t, u + .3) } else if (!foot && u > .4 || ++miss > 8) break }
        if (t) { a[j * 32 + i] = Math.min(255, Math.round(t / .3) * 3); any = 1; cells++ }
      }
      if (!any) continue
      mask.set(X / 8 * 140 + Y / 8, a)
    }
  }
  const rock = packRock(mask); console.log('岩面格', cells, '壓縮後', rock.length); writeTable(readTable().T, rock, arg('out')); process.exit()
}
let nodes; const fr = arg('reach')
if (process.argv.includes('--rebuild')) { nodes = reach(w); writeFileSync(fr, Buffer.from(nodes.buffer, nodes.byteOffset, nodes.byteLength)); console.log('走得到的位置', nodes.length / 4); process.exit() }
if (fr && existsSync(fr)) { const b = readFileSync(fr); nodes = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) } else { nodes = reach(w); if (fr) writeFileSync(fr, Buffer.from(nodes.buffer)) }
const seedsOf = (x0, y0, x1, y1) => { const o = []; for (let i = 0; i < nodes.length; i += 4) if (nodes[i] > x0 - MARGIN && nodes[i] < x1 + MARGIN && nodes[i + 1] > y0 - MARGIN && nodes[i + 1] < y1 + MARGIN) o.push(nodes.subarray(i, i + 4)); return o }
const box = arg('range')?.split(',').map(Number) || [0, 0, 1200, 1100], tile = +arg('tile') || 100
const work = only || []; if (!only) for (let y0 = box[1]; y0 < box[3]; y0 += tile) for (let x0 = box[0]; x0 < box[2]; x0 += tile) work.push({ n: x0 + '_' + y0, r: [x0, y0, Math.min(box[2], x0 + tile), Math.min(box[3], y0 + tile)] })
for (const { n: name, r: [x0, y0, x1, y1], own } of work) {
  const mine = []
  for (let i = 0; i < nodes.length; i += 4) if (nodes[i + 3] < 2 && nodes[i] >= x0 && nodes[i] < x1 && nodes[i + 1] >= y0 && nodes[i + 1] < y1) mine.push(i)
  if (!dir && !mine.length && !(process.argv.includes('--space') && seedsOf(x0, y0, x1, y1).length)) continue
  if (dir) { if (!claim(name)) continue; undo(); for (const k in out) delete out[k] }
  const soup = await collect(w, { box: [x0 - 9, y0 - 9, x1 + 9, y1 + 9] }), near = new Near(soup); let from = null, miss = 0, todo = mine; const early = new Set()
  for (let round = 0; round < 6; round++) {
    const fresh = []
    if (process.argv.includes('--space')) { from = null; const wall = []; space(w, near, seedsOf(x0, y0, x1, y1), [x0, y0, x1, y1], {
      into(x, y, h, again) { const b = touch(near, x, y, h, LIM); if (!b || own && (b[0] < .02 || !shared(own) || soup.items[b[4]].key !== own)) return; if (!again && CLIFF.test(soup.items[b[4]].key)) return void wall.push([x, y, h]); const z = Math.min(h + 1.68, Math.max(h + .67, b[3])); if (b[0] < .02) put1({ key: '_' }, x, y, h + 1.1); else put1(soup.items[b[4]], b[1], b[2], z); fresh.push([x, y]); if (!(w.pinHit(x, y, h) > 0)) miss++ },
      end(freeAt) { if (!wall.length) return; const { A, rest } = airLayer(w, wall, freeAt); if (A.length) out.A = A; for (const [x, y, h] of rest) if (!(Z(w.pinHit(x, y, h) - over) >= .04)) this.into(x, y, h, 1) }
    }) }
    else if (process.argv.includes('--play')) { from = null; if (round > 1) break; play(w, near, mine.map(i => nodes.subarray(i, i + 4)), { into(x, y, h) { if (w.pinHit(x, y, h) > 0) return; const b = touch(near, x, y, h, LIM); if (!b || b[0] >= .272) return; if (b[0] < .02) put1({ key: '_' }, x, y, h + 1.1); else put1(soup.items[b[4]], b[1], b[2], Math.min(h + 1.68, Math.max(h + .67, b[3]))); fresh.push([x, y]); if (!(w.pinHit(x, y, h) > 0)) miss++ } }) }
    else if (process.argv.includes('--ring')) { from = null; ringWalk(w, near, todo.map(i => nodes.subarray(i, i + 4)).filter(n => !n[3] && !w.blocked(n[0], n[1], n[2], true)), { deep(x, y, h) { const b = touch(near, x, y, h, .3); if (!b) return; put1({ key: '_' }, b[1], b[2], Math.max(b[3], h + 1)); fresh.push([x, y]); if (!(w.pinHit(x, y, h) > 0)) miss++ } }) }
    else if (process.argv.includes('--flood')) { from = null; flood(w, near, todo.map(i => nodes.subarray(i, i + 4)).filter(n => !w.blocked(n[0], n[1], n[2], true)), { early(x, y, h) { const b = touch(near, x, y, h, LIM, EARLY); if (!b) return; const k = Math.floor(b[1] / .1) + ',' + Math.floor(b[2] / .1) + ',' + Math.floor(b[3] / .1); if (early.has(k)) return; early.add(k); put1(soup.items[b[4]], b[1], b[2], b[3]); fresh.push([x, y]) }, into(x, y, h) { if (w.pinHit(x, y, h) > 0) return; const b = touch(near, x, y, h, LIM); if (!b || b[0] >= .272) return; put1(soup.items[b[4]], b[1], b[2], b[3]); fresh.push([x, y]); if (!(w.pinHit(x, y, h) > 0)) miss++ } }) }
    else for (const i of todo) {
      const n = nodes.subarray(i, i + 4); if (w.blocked(n[0], n[1], n[2], true)) continue
      from = steep(w, n[0], n[1], n[2], n[3] & 1)
      walkBy(w, near, n, { gap() {}, into(x, y, h) {
        if (w.pinHit(x, y, h) > 0 || from && steep(w, x, y, h, w.P.swim)) return   // 正在陡坡上往下滑的不管
        const b = touch(near, x, y, h, LIM); if (!b || b[0] >= .272) return
        put1(soup.items[b[4]], b[1], b[2], b[3]); fresh.push([x, y]); if (!(w.pinHit(x, y, h) > 0)) miss++
      } })
    }
    process.stderr.write(`${name} 第${round + 1}輪 加 ${fresh.length} 沒生效 ${miss}\n`); if (!fresh.length) break
    const cell = new Set(fresh.flatMap(([x, y]) => [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => (Math.floor(x / 1.5) + a) * 5000 + Math.floor(y / 1.5) + b)))); if (process.argv.includes('--space')) break
    if (process.argv.includes('--ring')) { const near2 = new Set(fresh.flatMap(([x, y]) => [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => (Math.floor(x / 4) + a) * 5000 + Math.floor(y / 4) + b)))); todo = mine.filter(i => near2.has(Math.floor(nodes[i] / 4) * 5000 + Math.floor(nodes[i + 1] / 4))) } else if (!process.argv.includes('--flood')) todo = mine.filter(i => cell.has(Math.floor(nodes[i] / 1.5) * 5000 + Math.floor(nodes[i + 1] / 1.5)))
  }
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(out))
  if (dir) { const n = path.join(dir, name); writeFileSync(n + '.tmp', JSON.stringify(out)); renameSync(n + '.tmp', n + '.json'); unlinkSync(n + '.lock') }
  ebb.clear()
}
console.log(Object.entries(out).map(([k, v]) => k + ' ' + v.length / 3).join('、')); process.exit()
