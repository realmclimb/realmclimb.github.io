// 掉穿地面回歸：全圖所有「站得住、旁邊有落差」的邊（矮台、台座、欄杆頂、碼頭、棧道、屋簷），從邊上往八個方向走、跑、跳跑，每秒 60、30、20 格都試（遊戲一格最長 0.05 秒）。
// 任何一格：腳低於地形，或穿過正下方那層踩得住的面，都算掉穿。另記整段走完卡住不動、比地面高卻停在半空的
// 用法：MODELS=<模型> node falls.mjs [--range x0,y0,x1,y1] [--every 每幾個邊取一個] [--seed 起始]
import { pathToFileURL } from 'node:url'
import { open } from './solid.mjs'
import { spawn, jump, tick, WALK, RUN } from './play.mjs'

const FPS = [60, 30, 20], MODES = [['走', WALK, 0], ['跑', RUN, 0], ['跳跑', RUN, 1]]
// 每半公尺一格，列出每一層站得住的高度；四周 45 公分內有低 25 公分以上的就是邊
export function edges(w, [x0, y0, x1, y1] = [0, 0, 1200, 1100]) {
  const out = [], cells = new Set()
  for (const k of w.COLS.keys()) { const i = Math.floor(k / 1000), j = k % 1000; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cells.add((i + a) * 1000 + j + b) }
  for (const q of w.WALK) for (let u = -q.hl; u <= q.hl; u += 4) cells.add(Math.floor((q.x + q.c * u) / w.CELL) * 1000 + Math.floor((q.y + q.s * u) / w.CELL))
  for (const k of [...cells].sort((a, b) => a - b)) {
    const X = Math.floor(k / 1000) * w.CELL, Y = k % 1000 * w.CELL; if (X + w.CELL <= x0 || Y + w.CELL <= y0 || X >= x1 || Y >= y1) continue
    for (let x = X + .25; x < X + w.CELL; x += .5) for (let y = Y + .25; y < Y + w.CELL; y += .5) {
      if (x < 5 || y < 5 || x > 1195 || y > 1095) continue
      const g = w.gridH(x, y); let last = -99
      for (let h = g; h < g + 9; h += .5) {
        const f = w.heroFloor(x, y, h); if (f < last + .2) continue; last = f
        if (w.waterAt(x, y) - f > 1 || w.blocked(x, y, f, true, f) || f + w.CLEAR > w.deckCeiling(x, y, f)) continue
        if ([[.45, 0], [-.45, 0], [0, .45], [0, -.45]].some(([a, b]) => w.heroFloor(x + a, y + b, f + .05) < f - .25)) out.push([x, y, f])
      }
    }
  }
  return out
}
// 回傳掉穿的第一格 [腳高, 應有高度] 或 null
export function fall(w, [x, y, h], a, v, hop, dt) {
  const P = w.P, u = Math.cos(a), k = Math.sin(a), n = Math.round(1.4 / dt); spawn(w, x, y, h); if (hop) jump(w)
  for (let i = 0; i < n; i++) {
    const y0 = P.y; tick(w, u, k, i < n * .6 ? v : 0, dt); const low = w.gridH(P.X, P.Y); if (P.y < low - .03) return [i, P.X, P.Y, P.y, low]
    if (!P.swim) { const f = w.heroFloor(P.X, P.Y, y0 - .55); if (f <= y0 + .02 && P.y < f - .06) return [i, P.X, P.Y, P.y, f] }   // 上一格腳下（不含要抬腳才踩得上的）那一層
  }
  return null
}
export function check(w, list) {
  const bad = []; let n = 0
  for (const s of list) for (const fps of FPS) for (const [m, v, hop] of MODES) for (let a = 0; a < 8; a++) { n++; const r = fall(w, s, a * Math.PI / 4 + .17, v, hop, 1 / fps); if (r) bad.push({ m, fps, a: a * 45 + 10, s: s.map(q => +q.toFixed(2)), r: r.map(q => +q.toFixed(2)) }) }
  return { n, bad }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }, w = await open(); w.WALKERS.length = 0
  const all = edges(w, arg('range')?.split(',').map(Number)), e = +arg('every') || 1, list = all.filter((_, i) => i % e === (+arg('seed') || 0) % e), { n, bad } = check(w, list)
  console.log('邊', all.length, '取', list.length, '次', n, '掉穿', bad.length); for (const q of bad.slice(0, 25)) console.log(`${q.m} ${q.fps}格 ${q.a}度 (${q.s}) 第${q.r[0]}格 (${q.r[1]},${q.r[2]}) 腳 ${q.r[3]} 應在 ${q.r[4]}`); process.exit()
}
