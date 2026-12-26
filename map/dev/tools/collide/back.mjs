// 按住前進不自己往回走：按住同一方向 4 秒（走、跑，每秒 30、60 格），看沿輸入方向後退的每一段。
// 重複循環：又從先前後退過的地方（四十公分內）開始後退，而中間沒有到過更前面的位置（十五公分以上）。最多繞一次就要站住，而且 4 秒內總共後退不超過 1.2 公尺；超過的一筆都不准。
// 單次滑開：繞過轉角、柱子時往後讓一段，一段 0.6 公尺內算合格，超過的另外列出。陡坡滑落（人在坡度 1.15 以上往下滑）不算。
// 掃 28 處實走地點（dev/test/mob/back_spots.json）和歷次不合格清單（stops.json）。用法：MODELS=<模型> node back.mjs [--out 結果.json]
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { open } from './solid.mjs'
import { spawn, tick, WALK, RUN } from './play.mjs'

export const SLIP = .6, TOTAL = 1.2, LOOP = +process.env.LOOP || .1   // 十公分以下是落下、擦邊時的小推擠，由抖動回歸另外管
export function backing(w, [x, y, h], deg, v, fps, secs = 4) {   // 回傳 { loop 循環次數, most 最長一段, sum 總和, segs 段數 }
  const P = w.P, u = Math.cos(deg * Math.PI / 180), k = Math.sin(deg * Math.PI / 180), from = []; let best = 0, cur = 0, at = null, idle = 0, loop = 0, most = 0, sum = 0, segs = 0; spawn(w, x, y, h ?? w.walkTop(x, y, w.gridH(x, y) + 1.5)); const X0 = P.X, Y0 = P.Y
  const end = () => { if (cur > .05) { segs++; most = Math.max(most, cur); if (cur > LOOP && from.some(q => Math.hypot(q[0] - at[0], q[1] - at[1]) < .4)) loop++; if (cur > LOOP) from.push(at) } cur = 0; at = null }
  for (let i = 0; i < fps * secs; i++) {
    const X = P.X, Y = P.Y, slope = P.onG && !w.FREE.go && w.jam.glide <= 0 && w.slopeAt(X, Y) > 1.15 && P.y < w.gridH(X, Y) + .1; tick(w, u, k, v, 1 / fps); const d = (P.X - X) * u + (P.Y - Y) * k, now = (P.X - X0) * u + (P.Y - Y0) * k
    if (d < -1e-4 && !slope) { at ??= [X, Y]; cur -= d; sum -= d; idle = 0 } else if (cur && (d > 1e-3 || (idle += 1 / fps) > .2)) end()
    if (now > best + .15) { best = now; from.length = 0 }
  }
  end(); return { loop, most, sum, segs }
}
export function scan(w, list) {   // list：[名字, x, y, 高, 角度]
  const loops = [], long = [], seen = new Set(), again = []; let n = 0, once = 0
  for (const [name, x, y, h, a] of list) for (const [m, v] of [['走', WALK], ['跑', RUN]]) for (const fps of [30, 60]) { const k = [x, y, h, a, m, fps].join(); if (seen.has(k)) continue; seen.add(k); n++; const b = backing(w, [x, y, h], a, v, fps), q = { name, m, fps, a, S: [x, y, h], loop: b.loop, most: +b.most.toFixed(2), sum: +b.sum.toFixed(2) }; if (b.loop > 1 || b.loop && b.sum > TOTAL) loops.push(q); else if (b.loop) again.push(q); if (b.most > SLIP) long.push(q); else if (b.segs && !b.loop) once++ }
  return { n, loops: loops.sort((p, q) => q.loop - p.loop), long: long.sort((p, q) => q.most - p.most), once, again }
}
const read = f => JSON.parse(readFileSync(new URL('../../test/mob/' + f, import.meta.url)))
export const spots = () => read('back_spots.json'), past = () => read('stops.json').map(([m, a, x, y, h]) => [m, x, y, h, a])
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const w = await open(), out = {}; w.WALKERS.length = 0
  for (const [t, L] of [['實走地點', spots()], ['歷次清單', past()]]) { const r = out[t] = scan(w, L); console.log(t, r.n, '次 重複循環', r.loops.length, '單次超過 0.6 公尺', r.long.length, '合格的單次滑開', r.once, '合格的繞一次', r.again.length); for (const [z, L] of [['循環', r.loops], ['過長', r.long]]) for (const q of L.slice(0, 30)) console.log(' ', z, q.loop + ' 次', '最長', q.most, '共', q.sum, q.name, q.m + q.fps, q.a + '度', `(${q.S})`) }
  const i = process.argv.indexOf('--out'); if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(out)); process.exit()
}
