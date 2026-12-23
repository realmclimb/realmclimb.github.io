// 十二條固定路線：玩家照路線跑，野獸從後面追。每種野獸單隻、三隻狼一起各跑一遍。
// node course.mjs 地圖資料.json.gz [--html 舊版index.html] [--only 路線] [--sp 物種] [--out 檔.json]
// 路線座標是正式地圖的位置；速度 5.04＝平常跑、9.9＝按住衝刺（體力只夠幾秒，所以分段）。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadMap, compile, build } from './world.mjs'
import { play, sum, line, NAME } from './run.mjs'

const R = 5.04, S = 9.9
const ring = (x, y, r, n, v, from = 0) => Array.from({ length: Math.abs(n) * 12 + 1 }, (_, i) => { const a = from + (Math.sign(n) * i * Math.PI) / 6; return [x + r * Math.sin(a), y + r * Math.cos(a), v] })
export const COURSES = {
  直跑: { path: [[250, 226, R], [262, 229, S], [289, 232, R], [312, 228, R], [330, 226, S], [352, 232, R]] },
  繞樹: { path: [[303, 236, R], ...ring(307.6, 233.6, 3.3, 3, R, -1), ...ring(307.6, 233.6, 3.3, -3, R, -1)] },
  繞房子: { path: [[610, 598, R], [610.5, 609.5, R], [623.5, 610, R], [623, 597.8, R], [611, 595.5, R], [610.5, 609.5, S], [623.5, 610, S], [623, 597.8, R], [611, 595.5, R], [610.5, 609.5, R], [604, 606, R]], from: [600, 594] },
  繞民宅: { open: true, path: [[557, 290.5, R], [557, 302, R], [569.5, 302, R], [569.5, 290.5, R], [557, 290.5, R], [557, 302, R], [569.5, 302, S], [569.5, 290.5, R], [557, 290.5, R], [562, 286, R]], from: [556, 278] },
  上下坡: { path: [[343, 743, R], [358, 744, R], [373, 749, R], [377, 746, R], [373, 749, R], [358, 744, S], [341, 741, R], [357, 747, R], [371, 752, R]] },
  過橋: { path: [[430, 253.6, R], [438, 252.3, R], [467, 248, R], [478, 246.6, R], [467, 248, R], [438, 252.3, S], [428, 253.5, R], [438, 252.3, R], [460, 249, R]] },
  折返: { path: [[262, 246, R], [283, 251, R], [262, 247, R], [286, 250, S], [262, 248, R], [276, 249, R], [262, 246, R], [290, 252, R]] },
  棧道: { path: [[756, 552, R], [762, 556.8, R], [800, 574.5, R], [829, 560.2, R], [800, 545.6, R], [772, 545, R]] },
  水邊: { path: [[726, 588, R], [744, 577, R], [762, 569, R], [778, 580, R], [755, 583, S], [735, 590, R], [745, 576, R], [770, 566, R]] },
  柵欄: { path: [[240, 432, R], [227, 430, R], [214, 433, R], [205, 427, R], [214, 424, R], [227, 430, R], [234, 431, R], [234, 445, R], [231, 450, R], [205, 449.5, R], [185, 449, S], [179, 440, R], [179, 418, R]], from: [250, 432] },
  穿林: { path: [[250, 570, R], [241, 588, R], [231, 589, R], [224, 579, R], [215, 590, R], [213, 601, R], [204, 596, R], [212, 579, S], [222, 565, R], [236, 565, R], [246, 577, R]] },
  獸群: { herd: [[276, 246, 1], [281, 249, 2.6], [285, 245, 4], [280, 243, 5.4], [289, 250, 0.4]], path: [[266, 246, R], [294, 247, R], [283, 240, R], [270, 246, R], [292, 252, R], [276, 238, R]] },
}
export const TEAMS = [['wolf', 1], ['boar', 1], ['deer', 1], ['ibex', 1], ['lynx', 1], ['marsh', 1], ['wolf', 3]]
const LABEL = { ...NAME, deer: '野鹿' }
export const team = (sp, n) => LABEL[sp] + (n > 1 ? '×' + n : '')

// 出生點在起跑點後方；離家距離以整條路線的中央算，不會半路放棄
export function course(map, factory, name, sp, n) {
  const C = COURSES[name], [ax, ay] = C.path[0], [bx, by] = C.path[1], W = build(factory, map, { town: !C.open })
  const back = C.from || (() => { const d = Math.hypot(bx - ax, by - ay); return [ax - ((bx - ax) / d) * 9, ay - ((by - ay) / d) * 9] })()
  const mobs = [], dx = ax - back[0], dy = ay - back[1], L = Math.hypot(dx, dy)
  for (let k = 0; k < n; k++) {
    let ok = false
    for (let t = 0; t < 400 && !ok; t++) {
      const r = 0.35 * Math.floor(t / 8), a = (t % 8) * 0.785, x = back[0] - (dy / L) * (k - (n - 1) / 2) * 2.6 + r * Math.sin(a), y = back[1] + (dx / L) * (k - (n - 1) / 2) * 2.6 + r * Math.cos(a)
      const m = W.spawn(sp, x, y, Math.atan2(dx, dy))
      ok = W.slopeAt(x, y) < 0.65 && W.waterAt(x, y) - W.gridH(x, y) < 0.3 && W.mobFree(x, y, m, m.head, W.gridH(x, y) + 0.4)
      if (ok) mobs.push([x, y, m.head])
      else W.MOBS.pop()
    }
  }
  const mid = (i) => (Math.min(...C.path.map((p) => p[i])) + Math.max(...C.path.map((p) => p[i]))) / 2
  let secs = 0
  for (let i = 1; i < C.path.length; i++) secs += Math.hypot(C.path[i][0] - C.path[i - 1][0], C.path[i][1] - C.path[i - 1][1]) / C.path[i][2]
  return { id: Object.keys(COURSES).indexOf(name), seed: 5, tag: name, sp, mobs, px: ax, py: ay, cx: mid(0), cy: mid(1), path: C.path, open: C.open, herd: C.herd, hunt: sp === 'deer', secs: Math.min(26, Math.ceil(secs) + 3) }
}
export const run = (map, factory, name, sp, n, opt = {}) => { const s = course(map, factory, name, sp, n); return play(map, factory, s, { seconds: s.secs, steps: 600, ...opt }) }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] }
  const map = loadMap(process.argv[2]), f = compile(readFileSync(arg('html', fileURLToPath(new URL('../../../../index.html', import.meta.url))), 'utf8')), rows = []
  for (const name of Object.keys(COURSES)) for (const [sp, n] of TEAMS) if ((!arg('only') || arg('only') === name) && (!arg('sp') || arg('sp') === sp + (n > 1 ? n : ''))) rows.push(run(map, f, name, sp, n))
  for (const name of Object.keys(COURSES)) { const l = rows.filter((r) => r.tag === name); if (l.length) console.log(line(name, sum(l))) }
  for (const [sp, n] of TEAMS) { const l = rows.filter((r) => r.sp === sp && r.n === n); if (l.length) console.log(line(team(sp, n), sum(l))) }
  console.log(line('合計', sum(rows)))
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(rows))
}
