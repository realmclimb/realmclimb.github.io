// 細點碰撞：從走得到的位置往十六向走，身體（膝上到頭頂）陷進三角面 7.8 公分以上，就在最近的那一點放一個細點（中心 29 公分內擋住，兩點之間隔二十公分也漏不進去），馬上生效再繼續走。
// 擺在地面上、沒有前後傾斜的模型存模型座標，全圖同款共用；其他存地圖座標。
// 用法：MODELS=<模型> node pins.mjs --reach 走遍.bin [--range x0,y0,x1,y1] [--slide｜--flood｜--ring｜--space] --out 部分.json ；全部跑完：node pins.mjs --write a.json,b.json…（寫回 index.html 的 PIN）
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { open, collect, Near, MAP } from './solid.mjs'
import { reach, steep, put, settle, go } from './reach.mjs'
import { sweep, KNEE } from './measure.mjs'

const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }, HEAD = 'const PIN=', file = path.join(MAP, 'index.html')
// 地圖座標的點存成緊湊字串：每點三個 16 位元數，X、Y 兩公分一格，高度加十公尺後一公分一格
const unpack = t => { const b = Buffer.from(t, 'base64'), o = []; for (let i = 0; i < b.length; i += 6) o.push(b.readUInt16LE(i) * 2, b.readUInt16LE(i + 2) * 2, b.readUInt16LE(i + 4) - 1000); return o }
const packed = a => { const b = Buffer.alloc(a.length * 2); a.forEach((v, i) => b.writeUInt16LE(i % 3 < 2 ? Math.round(v / 2) : v + 1000, i * 2)); return b.toString('base64') }
const table = html => { const T = JSON.parse(html.split('\n').find(l => l.startsWith(HEAD)).slice(HEAD.length).replace(/;\s*$/, '')); if (typeof T._ === 'string') T._ = unpack(T._); return T }
if (arg('write')) {
  const html = readFileSync(file, 'utf8'), T = table(html), seen = {}
  for (const k in T) { seen[k] = new Set(); for (let i = 0; i < T[k].length; i += 3) seen[k].add(T[k].slice(i, i + 3).join()) }
  for (const f of arg('write').split(',')) { const P = JSON.parse(readFileSync(f)); for (const k in P) { const s = seen[k] ??= new Set(), o = T[k] ??= []; for (let i = 0; i < P[k].length; i += 3) { const q = P[k].slice(i, i + 3), j = q.join(); if (!s.has(j)) { s.add(j); o.push(...q) } } } }
  const n = Object.entries(T).map(([k, v]) => k + ' ' + v.length / 3).join('、'); T._ = packed(T._)
  writeFileSync(file, html.split('\n').map(l => l.startsWith(HEAD) ? HEAD + JSON.stringify(T) + ';' : l).join('\n'))
  console.log('細點', n); process.exit()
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
// 整個空間填滿：不管怎麼走過去的。走得到的位置外擴一公尺，十公分一格、腳高每二十公分一層（到最低地面、到起跳最高處），身體陷進外殼卻沒被擋的都放點
function space(w, near, start, rect, hit) {
  const R = new Map(), K = (a, b) => a * 5000 + b
  for (const n of start) for (let p = -2; p <= 2; p++) for (let q = -2; q <= 2; q++) { const k = K(Math.round(n[0] * 2) + p, Math.round(n[1] * 2) + q), v = R.get(k); if (!v) R.set(k, [n[2], n[2]]); else { v[0] = Math.min(v[0], n[2]); v[1] = Math.max(v[1], n[2]) } }
  for (const [o, oh] of [[0, 0], [.05, .1]]) for (let x = rect[0] + o; x < rect[2]; x += .1) for (let y = rect[1] + o; y < rect[3]; y += .1) {
    const v = R.get(K(Math.round(x * 2), Math.round(y * 2))); if (!v) continue
    const lo = Math.min(w.gridH(x, y), v[0]), hi = v[1] + 1.3; if (near.dist(x, y, lo, .3, .5, hi - lo + 1.8) >= .272) continue
    for (let h = lo + oh; h <= hi; h += .2) { const d = near.dist(x, y, h, .3, KNEE, 1.7); if (d >= .05 && d < .272 && !w.solidHit(x, y, h)) hit.into(x, y, h) }
    const g = w.gridH(x, y); if (near.dist(x, y, g, .3, KNEE, 1.7) < .272 && !w.solidHit(x, y, g)) hit.into(x, y, g)   // 踩在地面上的一律要擋，包括整個人在石頭裡
  }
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
const w = await open(), walkBy = process.argv.includes('--slide') ? glide : (w, near, n, hit) => sweep(w, near, n, hit), LIM = w.PINR; w.WALKERS.length = 0
// 沒有存細點、又直立擺著的模型，才能全圖共用一份
const byAsset = {}, flat = f => Math.abs(f.root.rotation.z) < 1e-6 && Math.abs(f.root.rotation.x) < 1e-6 && Math.abs(f.root.position.x + 600 - f.X) < .01 && Math.abs(550 - f.root.position.z - f.Y) < .01
for (const f of w.FOOT) if (f.asset && f.root) (byAsset[f.asset] ??= []).push(f)
const shared = k => k !== '_' && byAsset[k]?.length && byAsset[k].every(flat), out = {}
function put1(it, x, y, z) {
  const f = shared(it.key) && byAsset[it.key].find(f => Math.hypot(f.X - it.x, f.Y - it.y) < .05)
  if (!f) { const q = [Math.round(x * 50) * 2, Math.round(y * 50) * 2, Math.round(z * 100)]; (out._ ??= []).push(...q); w.pin(q[0] / 100, q[1] / 100, q[2] / 100); return }
  const rot = f.root.rotation.y, k = f.root.scale.x, ky = f.root.scale.y, dx = x - f.X, dz = f.Y - y, c = Math.cos(rot), s = Math.sin(rot), q = [(dx * c - dz * s) / k, (dx * s + dz * c) / k, (z - f.base) / ky].map(v => Math.round(v * 1000)); (out[it.key] ??= []).push(...q)
  for (const g of byAsset[it.key]) { const C = Math.cos(g.root.rotation.y) * g.root.scale.x / 1000, S = Math.sin(g.root.rotation.y) * g.root.scale.x / 1000; w.pin(g.X + q[0] * C + q[1] * S, g.Y + q[0] * S - q[1] * C, g.base + q[2] * g.root.scale.y / 1000) }
}
let nodes; const fr = arg('reach')
if (fr && existsSync(fr)) { const b = readFileSync(fr); nodes = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) } else { nodes = reach(w); if (fr) writeFileSync(fr, Buffer.from(nodes.buffer)) }
const box = arg('range')?.split(',').map(Number) || [0, 0, 1200, 1100], tile = +arg('tile') || 100
for (let y0 = box[1]; y0 < box[3]; y0 += tile) for (let x0 = box[0]; x0 < box[2]; x0 += tile) {
  const x1 = Math.min(box[2], x0 + tile), y1 = Math.min(box[3], y0 + tile), mine = []
  for (let i = 0; i < nodes.length; i += 4) if (nodes[i + 3] < 2 && nodes[i] >= x0 && nodes[i] < x1 && nodes[i + 1] >= y0 && nodes[i + 1] < y1) mine.push(i)
  if (!mine.length) continue
  const soup = await collect(w, { box: [x0 - 6, y0 - 6, x1 + 6, y1 + 6] }), near = new Near(soup); let from = null, miss = 0, todo = mine; const early = new Set()
  for (let round = 0; round < 6; round++) {
    const fresh = []
    if (process.argv.includes('--space')) { from = null; space(w, near, mine.map(i => nodes.subarray(i, i + 4)), [x0, y0, x1, y1], { into(x, y, h) { const b = touch(near, x, y, h, LIM); if (!b) return; if (b[0] < .02) put1({ key: '_' }, x, y, h + 1.1); else put1(soup.items[b[4]], b[1], b[2], b[3]); fresh.push([x, y]); if (!(w.pinHit(x, y, h) > 0)) miss++ } }) }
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
    process.stderr.write(`${x0} ${y0} 第${round + 1}輪 加 ${fresh.length} 沒生效 ${miss}\n`); if (!fresh.length) break
    const cell = new Set(fresh.flatMap(([x, y]) => [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => (Math.floor(x / 1.5) + a) * 5000 + Math.floor(y / 1.5) + b)))); if (process.argv.includes('--space')) continue
    if (process.argv.includes('--ring')) { const near2 = new Set(fresh.flatMap(([x, y]) => [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => (Math.floor(x / 4) + a) * 5000 + Math.floor(y / 4) + b)))); todo = mine.filter(i => near2.has(Math.floor(nodes[i] / 4) * 5000 + Math.floor(nodes[i + 1] / 4))) } else if (!process.argv.includes('--flood')) todo = mine.filter(i => cell.has(Math.floor(nodes[i] / 1.5) * 5000 + Math.floor(nodes[i + 1] / 1.5)))
  }
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(out))
}
console.log(Object.entries(out).map(([k, v]) => k + ' ' + v.length / 3).join('、')); process.exit()
