// 全圖驗收，照正式重力：起點取走得到、離模型 1.5 公尺內的位置（每塊均勻抽），走、跑、翻滾、跳走、跳跑，十八向錯開 10 度。
// 走跑翻滾不得陷入超過 8 公分；跳撞可以一瞬間超過，但 0.25 秒內要回來；放開後要走得出去（任一方向直走離開一公尺）
// 用法：MODELS=<模型> node audit.mjs --reach 走遍.bin [--n 每塊起點數] [--range x0,y0,x1,y1] [--out 結果.json]
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { open, collect, Near } from './solid.mjs'
import { steep } from './reach.mjs'
import { spawn, jump, tick, WALK, RUN } from './play.mjs'

export const MODES = { 走: [WALK], 跑: [RUN], 翻滾: [7.75, 'roll'], 跳走: [WALK, 'jump'], 跳跑: [RUN, 'jump'] }, LIMIT = 8.2, HOLD = 15
export function trial(w, near, [x, y, h], mode, a) {
  const P = w.P, [v, act] = MODES[mode], u = Math.cos(a), k = Math.sin(a); spawn(w, x, y, h); if (act === 'jump') jump(w)
  let peak = 0, over = 0, late = 0, at = null, frame = 0, sunk = 0
  for (let i = 0; i < 80; i++) {
    tick(w, u, k, i < (act === 'roll' ? 34 : 44) ? v : 0, undefined, act === 'roll')
    if (P.y < w.gridH(P.X, P.Y) - .02) sunk++   // 腳掉到地面以下
    const d = (.35 - near.dist(P.X, P.Y, P.y, .35, .62, 1.7)) * 100
    if (d > LIMIT) { over++; if (d > peak) { peak = d; at = [P.X, P.Y, P.y]; frame = i + 1 } late = Math.max(late, over) } else over = 0
  }
  const rest = [P.X, P.Y, P.y], left = (.35 - near.dist(P.X, P.Y, P.y, .35, .62, 1.7)) * 100
  return { peak, frame, at, late, rest, left, sunk }
}
// 放開後走得出去：先試八方向，都不行再試二十四方向
export function leaves(w, need = 1) {
  const P = w.P, s = { X: P.X, Y: P.Y, y: P.y, vy: P.vy, onG: P.onG, swim: P.swim }; let far = 0
  for (const n of [8, 24]) for (let b = 0; b < n; b++) { Object.assign(P, s); w.jam.t = w.jam.glide = 0; w.FREE.go = null; w.FREE.hold = null; for (let i = 0; i < 90; i++) { tick(w, Math.cos(b * 2 * Math.PI / n), Math.sin(b * 2 * Math.PI / n), WALK); if (Math.hypot(P.X - s.X, P.Y - s.Y) >= need) return true } far = Math.max(far, Math.hypot(P.X - s.X, P.Y - s.Y)) }
  return false
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }, N = +arg('n') || 6, box = arg('range')?.split(',').map(Number) || [0, 0, 1200, 1100]
  const w = await open(); w.WALKERS.length = 0
  const b = readFileSync(arg('reach')), nodes = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), T = {}, bad = []; let s = +arg('seed') || 11, starts = 0, cell = 0; const seed = s, [part, parts] = (arg('part') || '').split('/').map(Number), rnd = () => (s = s * 16807 % 2147483647) / 2147483647
  for (const m in MODES) T[m] = { n: 0, over: 0, late: 0, stuck: 0, max: 0, sunk: 0 }
  for (let x0 = box[0]; x0 < box[2]; x0 += 40) for (let y0 = box[1]; y0 < box[3]; y0 += 40) {
    if (parts && cell++ % parts !== part) continue; if (parts) s = (seed + x0 * 1201 + y0) % 2147483646 + 1   // 每塊自己的亂數，分幾份跑起點都一樣
    const mine = []; for (let i = 0; i < nodes.length; i += 4) if (nodes[i + 3] === 0 && nodes[i] >= x0 && nodes[i] < x0 + 40 && nodes[i + 1] >= y0 && nodes[i + 1] < y0 + 40) mine.push(i)
    if (!mine.length) continue
    const near = new Near(await collect(w, { box: [x0 - 12, y0 - 12, x0 + 52, y0 + 52] })), ok = mine.filter(i => { const [x, y, h] = nodes.subarray(i, i + 3); return near.dist(x, y, h, 1.5, .3, 1.7) < 1.5 && !w.blocked(x, y, h, true) && !steep(w, x, y, h, false) })
    for (let q = Math.min(ok.length, Math.ceil(ok.length / 400 * N)); q > 0; q--) {
      const i = ok[Math.floor(rnd() * ok.length)], S = [nodes[i], nodes[i + 1], nodes[i + 2]]; starts++
      for (const m in MODES) for (let a = 10; a < 360; a += 20) {
        const r = trial(w, near, S, m, a * Math.PI / 180), t = T[m]; t.n++; t.max = Math.max(t.max, r.peak); if (r.peak) t.over++
        const slow = m[0] === '跳' ? r.late > HOLD : r.peak > 0, stuck = (r.left > 5 || !w.tryMove(w.P.X + .1, w.P.Y) || (w.P.X = r.rest[0], false)) && (w.P.X = r.rest[0], w.P.Y = r.rest[1], !leaves(w)); w.P.X = r.rest[0]
        if (slow) t.late++; if (stuck) t.stuck++; if (r.sunk) t.sunk++; if (slow || stuck || r.sunk) bad.push({ m, a, S: S.map(v => +v.toFixed(2)), peak: +r.peak.toFixed(1), frame: r.frame, late: r.late, stuck, at: (r.at || r.rest).map(v => +v.toFixed(2)), key: r.at ? near.items[near.dist(...r.at, .35, .62, 1.7) < .35 ? near.hit : 0]?.key : '' })
      }
    }
  }
  console.log('起點', starts, '次', Object.values(T).reduce((a, t) => a + t.n, 0)); for (const m in T) console.log(m, T[m].n + ' 次', '超過 8 公分', T[m].over, m[0] === '跳' ? '0.25 秒內沒回來' : '不合格', T[m].late, '卡住', T[m].stuck, '掉到地面下', T[m].sunk, '最深', T[m].max.toFixed(1))
  const C = {}; for (const q of bad) { const k = q.key || '（卡住）'; (C[k] ??= []).push(q) } for (const [k, v] of Object.entries(C).sort((a, b) => b[1].length - a[1].length)) console.log(k, v.length, v.sort((a, b) => b.stuck - a.stuck || b.peak - a.peak).slice(0, 4).map(q => `${q.m}${q.a}度(${q.S})→(${q.at}) ${q.peak}公分${q.stuck ? '卡住' : ''}第${q.frame}格${q.late}`).join('；'))
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(parts ? { starts, T, bad } : bad)); process.exit()
}
