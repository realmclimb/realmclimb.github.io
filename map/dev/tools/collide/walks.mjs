// 走路回歸資料：拿舊版本當標準，記下「舊版走得通、身體也沒有穿過石頭」的每一小段，寫成 dev/test/mob/walks.json 給 walks.test.mjs 逐段重走。
// 用法：node map/dev/tools/collide/walks.mjs --old <舊版地圖資料夾> --oldmodels <舊版模型> --tmp <暫存檔>，再跑一次 walks.mjs --check --tmp <暫存檔> --models <現在的模型>（兩個世界分開載入才放得進記憶體；舊版的 world.mjs 要交出 tryMove、walkSlide、jam）
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { put, settle } from './reach.mjs'

const SPEED = 5.04, DT = 1 / 60
// 沿直線走過去，用正式的滑動函式。回傳 [到了沒, 秒數, 停頓秒數, 最大偏離]；each 每一步叫一次
export function walk(w, [x0, y0, h0, x1, y1], { near = .6, slack = 2.2, each } = {}) {
  const P = w.P, J = w.jam, l = Math.hypot(x1 - x0, y1 - y0) || 1, max = l / SPEED * slack + .8; let still = 0, off = 0, t = 0
  put(w, x0, y0, h0, 0); settle(w, h0); J.t = J.glide = 0; J.side = 1; if (w.FREE) { const F = w.FREE; F.ok = false; F.go = F.hold = null; F.t = F.guard = F.rep = F.it = 0; J.n = 0; if (F.at) { F.side = F.loop = 0; F.at.length = F.pt.length = 0 } F.trail.length = 0; for (let i = 0; i < 60 && w.solidHit(P.X, P.Y, P.y, P.y); i++) w.heroFree(DT) }   // 每段獨立；起點剛好在岩面圖的格子邊上時，先照正式遊戲讓開
  for (; t < max; t += DT) {
    const dx = x1 - P.X, dy = y1 - P.Y, d = Math.hypot(dx, dy); if (d < near) return [1, t, still, off]
    const s = Math.min(d, SPEED * DT), h = P.y, x = P.X, y = P.Y; w.walkSlide(dx / d * s, dy / d * s, DT); settle(w, h)
    if (Math.hypot(P.X - x, P.Y - y) < s * .1) still += DT
    off = Math.max(off, Math.abs((P.X - x0) * (y1 - y0) - (P.Y - y0) * (x1 - x0)) / l); each?.(P)
  }
  return [0, t, still, off]
}
export const STEP = 4
export function resample(L, step = STEP) { const o = []; let need = 0; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let t = need; for (; t < l; t += step) o.push([a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]); need = t - l } const e = L[L.length - 1]; if (o.length && Math.hypot(e[0] - o[o.length - 1][0], e[1] - o[o.length - 1][1]) > .8) o.push([e[0], e[1]]); return o }
// 界門谷西側鋪開的山徑（cliff.mjs 岩塊讓開兩側 2.6 公尺的那條）
export const VALLEY = [[868.6, 1004], [842, 984], [836, 975], [831, 967], [820, 958]]
// 民居門廊：模型內座標，[門前要站的位置, 街上的起點距離]
export const DOORS = { A21A: [[0, 1.9, 3.2]], A21B: [[0, 3.3, 2.4]], A21C: [[.1, 2.8, 2]], A16: [[0, 1.9, 3.5]], A14: [[1, 2.9, 2]], A07: [[0, 4.8, 2.4]] }
export const ANGLES = [['正面', 0], ['左斜', .6], ['右斜', -.6]]

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = k => process.argv[process.argv.indexOf('--' + k) + 1], { open, collect, Near, MAP } = await import('./solid.mjs'), { reach } = await import('./reach.mjs')
  process.on('unhandledRejection', () => {})
  if (!process.argv.includes('--check')) {
  const { loadWorld } = await import(pathToFileURL(path.join(arg('old'), 'dev/test/audit/world.mjs')).href)
  const w = await loadWorld({ map: arg('old'), models: arg('oldmodels') }); w.WALKERS.length = 0
  const out = [], add = (name, x0, y0, h0, x1, y1) => { let n = 0; const trail = [], r = walk(w, [x0, y0, h0, x1, y1], { each: P => { if ((n++ % 2 === 0)) trail.push(+P.X.toFixed(2), +P.Y.toFixed(2), +P.y.toFixed(2)) } }); out.push({ name, s: [x0, y0, h0, x1, y1], ok: r[0], trail }) }
  const line = (name, L, offs) => { for (const f of offs) for (const dir of [1, -1]) { const Q = dir > 0 ? L : [...L].reverse(); for (let i = 1; i < Q.length; i++) { const [ax, ay] = Q[i - 1], [bx, by] = Q[i], l = Math.hypot(bx - ax, by - ay); if (l < .8) continue; const u = (bx - ax) / l * dir, v = (by - ay) / l * dir, x = ax - v * f, y = ay + u * f, h = Q[i - 1][2] ?? w.walkTop(x, y, 999); if (!w.blocked(x, y, h, true)) add(name + (dir > 0 ? '' : ' 回') + (f ? ` 偏${f}` : ''), x, y, h, bx - v * f, by + u * f) } } }
  for (const n in w.ROUTES) line('路線 ' + n, resample(w.ROUTES[n].P), [0, 1.3, -1.3])
  line('山徑 界門谷西側', resample(VALLEY, 2), [0, 1.3, -1.3, 2, -2])
  for (const n in w.ROUTES_NPC) line('NPC ' + n, w.ROUTES_NPC[n].pts.map(p => [p[0], p[1]]), [0])
  // 任務點依任務順序相連，在舊版走得到的格子上找路；盡量離牆半公尺以上
  const all = reach(w), NX = 2400, cell = new Int32Array(NX * 2200).fill(-1); for (let i = 0; i < all.length; i += 4) if (!all[i + 3]) { const k = Math.round(all[i + 1] * 2) * NX + Math.round(all[i] * 2); if (cell[k] < 0) cell[k] = i }
  const wide = new Uint8Array(cell.length); for (let k = NX + 1; k < cell.length - NX - 1; k++) if (cell[k] >= 0) wide[k] = [1, -1, NX, -NX, NX + 1, NX - 1, -NX + 1, -NX - 1].every(d => cell[k + d] >= 0 && Math.abs(all[cell[k + d] + 2] - all[cell[k] + 2]) < .7) ? 1 : 0
  const snap = (x, y) => { let b = -1, m = 6; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const k = (Math.round(y * 2) + j) * NX + Math.round(x * 2) + i, d = Math.hypot(i, j) / 2; if (wide[k] && d < m) { m = d; b = k } } return b }
  const from = new Int32Array(cell.length), path2 = (a, b) => { for (const only of [1, 0]) { from.fill(-1); from[a] = a; let Q = [a]; while (Q.length && from[b] < 0) { const N = []; for (const k of Q) for (const d of [1, -1, NX, -NX]) { const q = k + d; if (from[q] < 0 && cell[q] >= 0 && (!only || wide[q]) && Math.abs(all[cell[q] + 2] - all[cell[k] + 2]) < .7) { from[q] = k; N.push(q) } } Q = N } if (from[b] >= 0) { const o = []; for (let k = b; k !== a; k = from[k]) o.push(k); o.push(a); return o.reverse() } } return null }
  // 直線看得過去的就拉直，每段不超過四公尺
  const pull = K => { const o = [K[0]]; for (let i = 0; i < K.length - 1;) { let j = Math.min(K.length - 1, i + 8); for (; j > i + 1; j--) { const a = K[i], b = K[j], ax = a % NX, ay = Math.floor(a / NX), bx = b % NX, by = Math.floor(b / NX), n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); let ok = 1; for (let t = 1; t < n && ok; t++) ok = wide[Math.round(ay + (by - ay) * t / n) * NX + Math.round(ax + (bx - ax) * t / n)]; if (ok) break } o.push(K[j]); i = j } return o.map(k => [k % NX / 2, Math.floor(k / NX) / 2, all[cell[k] + 2]]) }
  const lost = [], dir = path.join(MAP, 'dev/game')
  for (const f of readdirSync(dir).filter(f => /^(quests|bounty|hidden|side).*\.json$/.test(f)).sort()) {
    const P = [], see = (v, k) => { if (!v || typeof v !== 'object') return; if (typeof v.x === 'number' && typeof v.y === 'number') P.push([v.name || k, v.x, v.y]); for (const q in v) see(v[q], q) }; see(JSON.parse(readFileSync(path.join(dir, f), 'utf8')), f)
    for (let i = 1; i < P.length; i++) { const a = snap(P[i - 1][1], P[i - 1][2]), b = snap(P[i][1], P[i][2]); if (a === b) continue; const K = a >= 0 && b >= 0 && path2(a, b); if (!K) { lost.push(P[i - 1][0] + '→' + P[i][0]); continue } line('任務 ' + f.replace('.json', '') + ' ' + P[i - 1][0] + '→' + P[i][0], pull(K), [0]) }
  }
  // 門廊
  const mesh = new Set(); for (const l of w.COLS.values()) for (const c of l) if (c.mesh) mesh.add(c)
  for (const c of mesh) { const k = w.FOOT.find(f => Math.abs(f.X - c.X) + Math.abs(f.Y - c.Y) < .01)?.asset; for (const [px, pz, far] of DOORS[k] || []) for (const [n, a] of ANGLES) for (const side of [-.4, 0, .4]) { const s = Math.sign(pz), at = (x, z) => [c.X + x * c.cr + z * c.sr, c.Y - (-x * c.sr + z * c.cr)], A = at(px + side + Math.sin(a) * far, pz + s * Math.cos(a) * far), B = at(px + side, pz), h = w.gridH(...A); if (w.blocked(...A, h, true)) continue; add(`門廊 ${k} (${c.X.toFixed(0)},${c.Y.toFixed(0)}) ${n}`, ...A, h, ...B) } }
  console.log('試走', out.length, '找不到路', lost.length, lost.slice(0, 12)); writeFileSync(arg('tmp'), JSON.stringify(out)); process.exit()
  }
  // 舊版走的時候身體有沒有穿過現在看得見的石頭
  const out = JSON.parse(readFileSync(arg('tmp'), 'utf8'))
  const now = await open({ models: arg('models') }), T = new Map(), clip = out.map(() => 0); out.forEach((o, i) => { if (!o.ok) return; const k = Math.floor(o.s[0] / 40) + ',' + Math.floor(o.s[1] / 40); (T.get(k) || T.set(k, []).get(k)).push(i) })
  for (const [k, I] of T) { const [a, b] = k.split(',').map(Number), n = new Near(await collect(now, { box: [a * 40 - 6, b * 40 - 6, a * 40 + 46, b * 40 + 46] })); for (const i of I) { const p = out[i].trail; for (let j = 0; j < p.length; j += 3) clip[i] = Math.max(clip[i], .35 - n.dist(p[j], p[j + 1], p[j + 2], .35, .62, 1.7)); clip[i] = Math.max(clip[i], .35 - n.dist(out[i].s[3], out[i].s[4], p[p.length - 1], .35, .62, 1.7)) /* 終點本身在模型裡也不算 */ } }
  // 前後都要穿過石頭的孤段，夾在石頭堆裡，留著沒有意義
  const near = (a, b) => a && b && a.name === b.name && Math.hypot(a.s[3] - b.s[0], a.s[4] - b.s[1]) < .1, bad = i => clip[i] > .08, lone = out.map((o, i) => o.name.startsWith('路線') && !bad(i) && near(out[i - 1], o) && bad(i - 1) && near(o, out[i + 1]) && bad(i + 1))
  const seen = new Set(), keep = {}, through = {}; let same = 0
  out.forEach((o, i) => { if (!o.ok) return; const v = o.s.map(q => +q.toFixed(2)), k = v.join(); if (seen.has(k)) { same++; return } seen.add(k); ((clip[i] <= .08 && !lone[i] ? keep : through)[o.name] ??= []).push(v) })
  const n = o => Object.values(o).reduce((a, b) => a + b.length, 0)
  console.log('試走', out.length, '舊版走得通', out.filter(o => o.ok).length, '重複', same, '記下', n(keep), '舊版穿過石頭才走得通', n(through))
  writeFileSync(path.join(MAP, 'dev/test/mob/walks.json'), '{"keep":{\n' + Object.entries(keep).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n},"through":{\n' + Object.entries(through).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}}\n')
  process.exit()
}
