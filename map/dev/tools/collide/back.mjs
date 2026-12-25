// 按住前進不自己往回走：按住同一方向 4 秒（走、跑，每秒 30、60 格），把每一格沿輸入方向後退的距離加起來，每處超過 0.3 公尺算不合格。
// 掃 28 處實走地點（dev/test/mob/back_spots.json）和歷次不合格清單（stops.json）。用法：MODELS=<模型> node back.mjs [--out 結果.json]
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { open } from './solid.mjs'
import { spawn, tick, WALK, RUN } from './play.mjs'

export const BACK = .3
export function backing(w, [x, y, h], deg, v, fps, secs = 4) {
  const P = w.P, u = Math.cos(deg * Math.PI / 180), k = Math.sin(deg * Math.PI / 180); let back = 0; spawn(w, x, y, h ?? w.walkTop(x, y, w.gridH(x, y) + 1.5))
  for (let i = 0; i < fps * secs; i++) { const X = P.X, Y = P.Y; tick(w, u, k, v, 1 / fps); back += Math.max(0, -((P.X - X) * u + (P.Y - Y) * k)) }
  return back
}
export function scan(w, list) {   // list：[名字, x, y, 高, 角度]
  const bad = [], seen = new Set(); let n = 0
  for (const [name, x, y, h, a] of list) for (const [m, v] of [['走', WALK], ['跑', RUN]]) for (const fps of [30, 60]) { const k = [x, y, h, a, m, fps].join(); if (seen.has(k)) continue; seen.add(k); n++; const b = backing(w, [x, y, h], a, v, fps); if (b > BACK) bad.push({ name, m, fps, a, S: [x, y, h], back: +b.toFixed(2) }) }
  return { n, bad: bad.sort((p, q) => q.back - p.back) }
}
const read = f => JSON.parse(readFileSync(new URL('../../test/mob/' + f, import.meta.url)))
export const spots = () => read('back_spots.json'), past = () => read('stops.json').map(([m, a, x, y, h]) => [m, x, y, h, a])
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const w = await open(), out = {}; w.WALKERS.length = 0
  for (const [t, L] of [['實走地點', spots()], ['歷次清單', past()]]) { const r = out[t] = scan(w, L); console.log(t, r.n, '次 倒退超過 0.3 公尺', r.bad.length, '最多', (r.bad[0]?.back || 0).toFixed(2)); for (const q of r.bad.slice(0, 40)) console.log(' ', q.back, q.name, q.m + q.fps, q.a + '度', `(${q.S})`) }
  const i = process.argv.indexOf('--out'); if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(out)); process.exit()
}
