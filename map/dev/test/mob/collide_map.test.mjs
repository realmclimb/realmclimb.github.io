// 全圖抽查：橋、棧道、水道、小船、倒木、散石、城塔、燈座。沿著模型走，身體不能陷進去，也不能隔很遠就被擋下。
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const map = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const PLACES = [
  ['北橋與橋底', [535, 125, 545, 142], [538, 145], /^(BR1|橋底石牆)$/],
  ['水道側牆', [650, 795, 668, 812], [655, 800], /^CWC$/],
  ['城外舢舨', [640, 202, 650, 209.5], [645, 201], /^P16$/],
  ['露米的郵船', [641, 238.5, 654, 246], [648, 246], /^A47$/],
  ['散石', [505, 672, 525, 682], [504, 676], /^rock$/],
  ['倒木底下', [425, 700, 440, 720], [432, 700], /^LOG1$/],
  ['城牆東南塔', [624, 312, 640, 330], [628, 314], /^TW1$/],
  ['碼頭樁頂', [631, 236, 646, 243], [640, 234], /^PL1$/],
  ['城塔外梯', [506, 286, 518, 298], [506, 286], /^P28$/],
  ['山坡木箱', [1030, 260, 1039, 269], [1030, 260], /^P2$/, .15],
  ['第二盞燈', [622, 394, 634, 406], [622, 400], /^LP1$/],
]
test('橋、船、散石、倒木、城塔、燈座：陷入不超過 8 公分、空隙不超過 40 公分', { timeout: 600000, skip: !existsSync(path.join(map, 'm')) && '沒有模型資料夾' }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { reach } = await import('../../tools/collide/reach.mjs'), { measure, LIMIT, worst } = await import('../../tools/collide/measure.mjs')
  const w = await open({ map, models: path.join(map, 'm') }); w.WALKERS.length = 0
  const fail = []
  for (const [name, b, [x, y], re, into = LIMIT.into] of PLACES) {
    const box = [Math.min(b[0], x) - 2, Math.min(b[1], y) - 2, Math.max(b[2], x) + 2, Math.max(b[3], y) + 2], nodes = reach(w, { box, seeds: [[x, y, null]], fall: false })
    assert.ok(nodes.length / 4 > 100, `${name} 走不開 ${nodes.length / 4}`)
    const r = await measure(w, { box, nodes, tile: 60 }), at = (p, t) => `${name} ${t} ${p.key} (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.h.toFixed(2)}) ${(p.v * 100).toFixed(1)} 公分`
    fail.push(...worst(r.into.filter(p => !p.low && re.test(p.key) && p.v > into + .005)).map(p => at(p, '陷入')), ...worst(r.gap.filter(p => re.test(p.key ?? '') && p.v > LIMIT.gap + .01)).map(p => at(p, '空隙')))
  }
  assert.deepEqual(fail, [])
})

const skip = !existsSync(path.join(map, 'm')) && '沒有模型資料夾'
// 走路速度直走過去，用正式的滑動函式
const walk = (w, { settle, put }, from, to, sec = 3) => {
  const P = w.P; put(w, ...from, w.walkTop(...from, w.gridH(...from) + .3), 0); w.jam.t = w.jam.glide = 0
  for (let t = 0; t < sec; t += 1 / 60) { const dx = to[0] - P.X, dy = to[1] - P.Y, d = Math.hypot(dx, dy); if (d < .3) return true; const v = Math.min(d, 5.04 / 60), h = P.y; w.walkSlide(dx / d * v, dy / d * v, 1 / 60); settle(w, h) }
  return false
}
test('民居門廊：從街上直走進得去、站得住、走得出來', { skip }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), R = await import('../../tools/collide/reach.mjs')
  const w = await open({ map, models: path.join(map, 'm') }), fail = [], seen = new Set(), n = {}; w.WALKERS.length = 0
  // 模型內座標：起點與門前要站的位置，左右各偏一點都要走得進去
  const DOOR = { A21A: [[4.8, 1.9]], A21B: [[5.4, 3.3]], A21C: [[4.6, 2.8]], A16: [[5.2, 1.9]] }
  for (const list of w.COLS.values()) for (const c of list) {
    if (!c.mesh || seen.has(c)) continue
    seen.add(c); const k = w.FOOT.find(f => Math.abs(f.X - c.X) + Math.abs(f.Y - c.Y) < .01)?.asset; if (!DOOR[k]) continue
    const at = (x, z) => [c.X + x * c.cr + z * c.sr, c.Y - (-x * c.sr + z * c.cr)]
    for (const [out, door] of DOOR[k]) for (const x of [-.2, 0, .2]) {
      const a = at(x, out), b = at(x, door); if (w.blocked(...a, w.gridH(...a), true)) continue   // 門口正前方有別的東西
      n[k] = (n[k] || 0) + 1
      if (!walk(w, R, a, b)) fail.push(`${k} (${c.X.toFixed(0)},${c.Y.toFixed(0)}) 偏 ${x} 進不去`)
      else if (w.blocked(w.P.X, w.P.Y, w.P.y, true)) fail.push(`${k} (${c.X.toFixed(0)},${c.Y.toFixed(0)}) 站不住`)
      else { const p = w.P, h = p.y, X = p.X, Y = p.Y; let ok = false; for (let t = 0; t < 180 && !ok; t++) { const dx = a[0] - p.X, dy = a[1] - p.Y, d = Math.hypot(dx, dy), y = p.y; ok = d < .3; w.walkSlide(dx / d * .084, dy / d * .084, 1 / 60); R.settle(w, y) } if (!ok) fail.push(`${k} (${X.toFixed(1)},${Y.toFixed(1)},${h.toFixed(1)}) 出不來`) }
    }
  }
  // 藥草屋靠大街那面是關著的木門，只能站在門前石階上，不能穿過門板走進屋裡
  for (const x of [517.6, 518, 518.4]) { walk(w, R, [x, 204.4], [x, 208]); assert.ok(w.P.Y < 206.4, `從 ${x} 穿過藥草屋關著的門，走到 ${w.P.Y.toFixed(2)}`) }
  for (const k in DOOR) assert.ok(n[k] >= 3, `${k} 沒量到 ${n[k]}`)
  assert.deepEqual(fail, [])
})
test('A21A 民居：從側前方斜著走上台階，每一棟都進得去、不穿欄杆', { skip }, async () => {
  const { open, collect, Near } = await import('../../tools/collide/solid.mjs'), { walk } = await import('../../tools/collide/walks.mjs'), w = await open({ map, models: path.join(map, 'm') }), fail = []; w.WALKERS.length = 0
  // v0.19.1 進得去、改寬碰撞後一度進不去的斜線
  for (const s of [[543.53, 181.3, 540.9, 183.12], [499.32, 278.04, 501.2, 280.63], [498.22, 303.04, 500.11, 305.63], [542.4, 305.49, 539.69, 307.2], [555.67, 305.11, 553.07, 306.97], [524.15, 265.55, 525.89, 268.23], [584.16, 283.73, 586.87, 282.03], [584.49, 271.75, 587.02, 269.8], [615.42, 252.45, 613.77, 255.19]]) {
    const N = new Near(await collect(w, { box: [s[0] - 6, s[1] - 6, s[0] + 6, s[1] + 6] })); let deep = 0
    if (!walk(w, [s[0], s[1], w.gridH(s[0], s[1]), s[2], s[3]], { each: P => { deep = Math.max(deep, .35 - N.dist(P.X, P.Y, P.y, .35, .62, 1.7)) } })[0]) fail.push(`(${s}) 進不去`)
    if (deep > .08) fail.push(`(${s}) 陷入 ${(deep * 100).toFixed(1)} 公分`)
  }
  assert.deepEqual(fail, [])
})
test('突出的柱子、門框、橫木、崖緣：朝它直走和左右斜走，身體陷入都不超過 8 公分', { skip, timeout: 600000 }, async () => {
  const { open, collect, Near } = await import('../../tools/collide/solid.mjs'), { spawn, tick } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = []; w.WALKERS.length = 0
  // v0.19.2 複審時陷得最深的位置：起點 → 問題點
  for (const [name, x, y, a, b] of [['藥草屋門柱', 518, 205, 517.5, 206.58], ['惠斯崖崖緣', 756.5, 941, 757.17, 939.28], ['攀繩下木架', 455, 883, 454.08, 884.61], ['攀繩上木架一', 456, 916.5, 454.91, 914.8], ['攀繩上木架二', 456, 916.5, 455.04, 918.18], ['棧道側邊', 838.5, 849.5, 839.66, 848.41], ['民居一', 517, 190, 517.09, 188.15], ['民居二', 554.5, 310, 554.36, 308.53], ['民居三', 528.5, 265, 527.51, 267.02], ['A14 門前', 601.5, 287, 601.48, 289.18]]) {
    const N = new Near(await collect(w, { box: [Math.min(x, a) - 5, Math.min(y, b) - 5, Math.max(x, a) + 5, Math.max(y, b) + 5] })), l = Math.hypot(a - x, b - y)
    for (const h of new Set([w.gridH(x, y), w.walkTop(x, y, 999)])) if (!w.blocked(x, y, h, true)) for (const t of [0, .35, -.35, .7, -.7]) {
      const u = ((a - x) * Math.cos(t) - (b - y) * Math.sin(t)) / l * .084, v = ((b - y) * Math.cos(t) + (a - x) * Math.sin(t)) / l * .084; let deep = 0
      spawn(w, x, y, h)
      for (let i = 0; i < (l + .8) / .084 * 1.5; i++) { tick(w, u / .084, v / .084, 5.04); deep = Math.max(deep, .35 - N.dist(P.X, P.Y, P.y, .35, .62, 1.7)) }
      if (deep > .082) fail.push(`${name} 偏 ${t} 陷入 ${(deep * 100).toFixed(1)} 公分`)
    }
  }
  assert.deepEqual(fail, [])
})
test('崖緣：每 20 度往外走一圈，不會滑下去陷進岩石', { skip, timeout: 600000 }, async () => {
  const { open, collect, Near } = await import('../../tools/collide/solid.mjs'), { spawn, tick } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = []; w.WALKERS.length = 0
  // 崖頂、崖腳一整排，都是 v0.19.2 複審前後陷進去過的位置
  for (const [x, y] of [[301.5, 894], [303, 894], [327, 899], [328.5, 899], [350.5, 904], [391, 911.5], [397, 911.5], [404.5, 911.5], [409, 911.5], [523, 912], [524.5, 911.5], [606, 910], [684, 921.5], [687, 921.5], [694.5, 924], [705, 926.5], [756.5, 941], [848, 988], [857, 996]]) {
    const h = w.gridH(x, y), N = new Near(await collect(w, { box: [x - 5, y - 5, x + 5, y + 5] })); assert.ok(!w.blocked(x, y, h, true), `(${x},${y}) 站不住`)
    for (let a = 0; a < 360; a += 20) {
      const u = Math.cos(a * Math.PI / 180) * .084, v = Math.sin(a * Math.PI / 180) * .084; spawn(w, x, y, h)
      for (let i = 0; i < 32; i++) { tick(w, u / .084, v / .084, 5.04); const d = .35 - N.dist(P.X, P.Y, P.y, .35, .62, 1.7); if (d > .082) { fail.push(`(${x},${y}) 朝 ${a} 度陷入 ${(d * 100).toFixed(1)} 公分`); break } }
    }
  }
  assert.deepEqual(fail, [])
})
test('惠斯崖、界門谷：岩殼後面走不進去，崖頂和崖腳照樣站得住', { skip }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), w = await open({ map, models: path.join(map, 'm') }); w.WALKERS.length = 0
  for (const [x, y] of [[317, 886], [317, 888], [340, 893], [800, 939], [800, 941]]) assert.ok(w.blocked(x, y, w.gridH(x, y), true), `(${x},${y}) 會站進石頭裡`)
  for (const [x, y] of [[317, 881], [317, 899], [800, 934]]) assert.ok(!w.blocked(x, y, w.gridH(x, y), true), `(${x},${y}) 應該站得住`)
})
// 按住跑步頂著牆，跳和不跳各一輪（170 格）。側滑脫困每處最多一次（24 格），再多就是來回抖
test('頂著牆跑、跳：不會被推出又走進去來回抖', { skip, timeout: 600000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { shake } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), fail = []; w.WALKERS.length = 0
  for (const [name, x, y, tx, ty, k] of [['民居二', 554.5, 310, 554.36, 308.53, -14], ['A14 門前', 601.5, 287, 601.48, 289.18, 0], ['惠斯崖東', 756.5, 941, 766, 941, 0], ['民居一', 517, 190, 517.09, 188.15, 0], ['攀繩上木架', 456, 916.5, 454.91, 914.8, -7], ['藥草屋', 518, 205, 517.5, 206.58, 8], ['DK2', 838.5, 849.5, 839.66, 848.41, -2], ['惠斯崖西', 327, 899, 327, 898, 0], ['北橋', 540, 131, 543, 131, 0], ['A21A 門廊', 584.4, 269.2, 587.4, 271.5, 0]])
    for (const hop of [true, false]) { const r = shake(w, [x, y, w.walkTop(x, y, w.gridH(x, y) + 1.5)], Math.atan2(ty - y, tx - x) + k * .06, hop); if (r.back > 28 || r.flip > 6 || r.jump > .25) fail.push(`${name}${hop ? ' 跳跑' : ' 跑'} 倒退 ${r.back} 格、左右 ${r.flip} 次、單格 ${r.jump.toFixed(2)}`) }
  assert.deepEqual(fail, [])
})
// 12-25 驗收時抓過的走法（走、跑、翻滾、跳走、跳跑）：停下時陷入不超過 8 公分，跳撞 0.25 秒內回來，不卡住、不掉到地面下
test('驗收抓過的四百多種走法：不陷進去、不卡住、不掉到地面下', { skip, timeout: 900000 }, async () => {
  const { open, collect, Near } = await import('../../tools/collide/solid.mjs'), { trial, leaves, HOLD } = await import('../../tools/collide/audit.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = [], near = new Map(); w.WALKERS.length = 0
  for (const [m, a, ...S] of JSON.parse(readFileSync(new URL('./stops.json', import.meta.url)))) {
    const k = S.slice(0, 2).join(); if (!near.has(k)) { near.clear(); near.set(k, new Near(await collect(w, { box: [S[0] - 14, S[1] - 14, S[0] + 14, S[1] + 14] }))) }
    const r = trial(w, near.get(k), S, m, a * Math.PI / 180), slow = m[0] === '跳' ? r.late > HOLD : r.peak > 0; P.X = r.rest[0]; P.Y = r.rest[1]
    if (slow || r.sunk || !leaves(w)) fail.push(`${m} ${a} 度 (${S})：${r.peak.toFixed(1)} 公分、連續 ${r.late} 格${r.sunk ? '、掉到地面下' : ''}`)
  }
  assert.deepEqual(fail, [])
})
// 全圖矮台、台座、碼頭、棧道、崖緣的邊，走、跑、跳跑，每秒 60、30、20 格。更密的抽樣用 dev/tools/collide/falls.mjs
test('從任何邊上走下來、跳下來都不會穿過地面往下掉（含低幀率）', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { edges, check } = await import('../../tools/collide/falls.mjs'), w = await open({ map, models: path.join(map, 'm') }); w.WALKERS.length = 0
  const all = edges(w), list = all.filter((_, i) => i % 400 === 7); assert.ok(list.length > 500, '邊太少，抽樣方式要檢查')
  assert.deepEqual(check(w, list).bad, [])
})

// 12-25：按住前進頂著牆角，不能一直被推出來又走進去。試過一兩次就站住；放手、轉向、跳起馬上又能走
const spots = () => readFileSync(new URL('./holds.txt', import.meta.url), 'utf8').trim().split('\n').map(l => { const [n, ...v] = l.split('|'); return [n, ...v.map(Number)] })
test('按住前進頂著牆角：最後會站住，不會自己來回走（15、30、60 幀）', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = []; let n = 0; w.WALKERS.length = 0
  for (const [name, x, y, u0, v0, h] of spots()) for (const fps of [15, 30, 60]) for (const ox of [-.2, 0, .2]) for (const oy of [-.2, .2]) for (const da of [-15, 0, 8, 15]) for (const sp of [5.04, 9.94]) {
    const A = Math.atan2(v0, u0) + da * Math.PI / 180, u = Math.cos(A), v = Math.sin(A); spawn(w, x + ox, y + oy, h || w.walkTop(x + ox, y + oy, w.gridH(x + ox, y + oy) + 1.5)); let s = 0, X, Y; n++
    // 沿路一直有新進展（繞過柱子、走到遠處）就繼續；八秒沒有新進展以後還在動，才是來回走
    const X0 = P.X, Y0 = P.Y; let best = 0, at = 0, T = 0
    for (let i = 0; i < fps * 40 && T < 4; i++) { const a = P.X, b = P.Y; tick(w, u, v, sp, 1 / fps); const f = (P.X - X0) * u + (P.Y - Y0) * v; if (f > best + .15) { best = f; at = i; T = s = 0 } else if (i - at > fps * 8) { if (!T) { X = a; Y = b } T += 1 / fps; s += Math.hypot(P.X - a, P.Y - b) } }
    if (s > 1 && Math.hypot(P.X - X, P.Y - Y) < s * .4) fail.push(`${name} ${fps} 幀 偏 ${ox},${oy} ${da} 度 速 ${sp}：八秒沒有新進展以後，四秒內還來回走 ${s.toFixed(1)} 公尺`)
  }
  assert.ok(n >= 700); assert.deepEqual(fail, [])
})
test('站住的規則不誤判：貼牆斜走、樓梯、上坡、窄橋、貼牆跳、被人擠，都和沒有這條規則時走得一樣遠（15、30、60 幀）', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = [], C = []; let n = 0; w.WALKERS.length = 0
  // 道路、棧道、橋、樓梯、山徑、任務路線：每 23 段取一段，直走和左右斜 35 度（斜著就會貼到欄杆、牆、崖壁）
  const keep = JSON.parse(readFileSync(new URL('./walks.json', import.meta.url))).keep; let i = 0
  for (const [k, L] of Object.entries(keep)) for (const [x, y, h, a, b] of L) if (i++ % 23 === 0 || k.startsWith('門廊') && i % 5 === 0) for (const da of [0, 35, -35]) C.push([k, x, y, h, Math.atan2(b - y, a - x) + da * Math.PI / 180])
  for (const [name, x, y, u, v, h] of spots()) for (const da of [40, 60, 75, -40, -60, -75]) C.push([name + ' 斜貼', x, y, h || w.walkTop(x, y, w.gridH(x, y) + 1.5), Math.atan2(v, u) + da * Math.PI / 180])
  const go = (c, fps, mode, off) => { const u = Math.cos(c[4]), v = Math.sin(c[4]); let far = 0; spawn(w, c[1], c[2], c[3])
    for (let i = 0; i < fps * 3; i++) { if (off) w.FREE.rep = 0; if (mode === '跳' && i % Math.round(fps * .8) === 0) jump(w); tick(w, u, v, mode === '跑' ? 9.94 : 5.04, 1 / fps); if (mode === '擠' && i % 3 === 0) { const q = i % 2 ? .03 : -.03; w.tryMove(P.X - v * q, P.Y + u * q) } far = Math.max(far, (P.X - c[1]) * u + (P.Y - c[2]) * v) } return far }
  C.forEach((c, j) => { const fps = [15, 30, 60][j % 3], mode = ['走', '跑', '跳', '擠'][(j / 3 | 0) % 4], a = go(c, fps, mode, true), b = go(c, fps, mode, false); n++; if (b < a - .3) fail.push(`${c[0]} (${c[1]},${c[2]}) ${mode} ${fps} 幀：少走 ${(a - b).toFixed(2)} 公尺`) })
  assert.ok(n > 1500, `只測到 ${n}`); assert.deepEqual(fail, [])
})
test('站住以後：放手再按、轉向、跳起，下一格就解除', { skip, timeout: 600000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE, fail = []; let n = 0; w.WALKERS.length = 0
  for (const [name, x, y, u0, v0, h] of spots()) for (const ox of [-.2, 0, .2]) for (const oy of [-.2, 0, .2]) for (const da of [-15, -8, 0, 8, 15]) for (const how of ['放手', '轉向', '跳起']) {
    const A = Math.atan2(v0, u0) + da * Math.PI / 180, u = Math.cos(A), v = Math.sin(A); spawn(w, x + ox, y + oy, h || w.walkTop(x + ox, y + oy, w.gridH(x + ox, y + oy) + 1.5)); let still = 0
    for (let i = 0; i < 960 && still < 30; i++) { const a = P.X, b = P.Y; tick(w, u, v, 5.04); still = F.rep > 1 && F.rt > 1.5 && !F.go && Math.hypot(P.X - a, P.Y - b) < 1e-6 ? still + 1 : 0 }
    if (still < 30) continue; n++
    if (how === '放手') { tick(w, 0, 0, 0); if (F.rep) fail.push(`${name} 放手一格後沒解除`) }
    else if (how === '轉向') { const a = P.X, b = P.Y; tick(w, -u, -v, 5.04); if (F.rep) fail.push(`${name} 轉身沒解除`); for (let i = 0; i < 29; i++) tick(w, -u, -v, 5.04); if (Math.hypot(P.X - a, P.Y - b) < .3) fail.push(`${name} (${P.X.toFixed(2)},${P.Y.toFixed(2)}) ${da} 度 轉身半秒只走 ${Math.hypot(P.X - a, P.Y - b).toFixed(2)} 公尺 坡 ${w.slopeAt(a, b).toFixed(1)} 帶 ${F.guard.toFixed(2)}`) }
    else { const on = P.onG; jump(w); tick(w, u, v, 5.04); if (on && F.rep > 1) fail.push(`${name} 跳起沒解除 ${P.vy.toFixed(1)}`) }
  }
  assert.ok(n > 20, `只遇到 ${n} 次站住`); assert.deepEqual(fail, [])
})
// 12-25：沿來路退的時候，腳不低於腳下的石面（台階邊），也不會切換成游泳往下沉、不被翻滾帶出去
test('沿來路退：不低於腳下那層面、不下沉、不被翻滾帶走', { skip, timeout: 600000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { fall } = await import('../../tools/collide/falls.mjs'), { spawn, tick, RUN } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE; w.WALKERS.length = 0
  for (const fps of [60, 30, 20]) for (let a = 0; a < 24; a++) assert.equal(fall(w, [564.75, 310.75, 6.582409144823284], a * Math.PI / 12 + .17, RUN, 1, 1 / fps), null, `${fps} 幀 ${a * 15 + 10} 度`)
  const u = Math.cos(50 * Math.PI / 180), v = Math.sin(50 * Math.PI / 180); let n = 0; spawn(w, 916.5, 1013, 11.31)
  for (let i = 0; i < 90; i++) { const back = F.go?.back, h = P.y, to = F.go?.h, X = P.X, Y = P.Y; tick(w, u, v, i < 34 ? 7.75 : 0, undefined, true); if (!back) continue; n++; assert.ok(!P.swim && P.y >= Math.min(h, to) - .02 && Math.hypot(P.X - X, P.Y - Y) < .06, `第 ${i} 格 高 ${h.toFixed(2)}→${P.y.toFixed(2)}`) }
  assert.ok(n > 5, `只退了 ${n} 格`)
})
// 12-25：退路只能走真的到過的地方。走、翻滾、跳跑、被撞退、從水裡觸發都查：每格最多 3 公尺／秒、不到沒去過的高處、不超過 2 秒、退完站在地上或水裡
test('沿來路退：不瞬移、不浮空、不能爬上沒到過的地方（走、翻滾、跳跑、被撞退、水邊）', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE, fail = [], got = {}; w.WALKERS.length = 0
  const below = f => { for (let y = P.y - .1; y > f + .05; y -= .15) if (w.solidHit(P.X, P.Y, y, undefined, 1)) return true; return false }
  const ground = () => w.landingFloor(P.X, P.Y, P.y, w.heroFloor(P.X, P.Y, P.y + .05))   // 和正式一格相同：側邊有支撐也算站住
  const S = JSON.parse(readFileSync(new URL('./stops.json', import.meta.url)))
  S.forEach(([, a, x, y, h], j) => { for (const how of ['走', '翻滾', '跳跑', '撞退', '水']) {
    const fps = [60, 30, 15][(j + how.length) % 3], dt = 1 / fps, A = a * Math.PI / 180, u = Math.cos(A), v = Math.sin(A), H = []; let run = 0, top = -99, air = 0, kx = 9 * u, ky = 9 * v
    spawn(w, x, y, h, how === '水'); if (how === '跳跑') jump(w)
    for (let i = 0; i < fps * 3; i++) {
      const X = P.X, Y = P.Y, y0 = P.y, was = F.go?.back
      if (how === '撞退') { w.tryMoveSwept(P.X + kx * dt, P.Y + ky * dt); kx *= Math.exp(-3 * dt); ky *= Math.exp(-3 * dt) }
      tick(w, u, v, i < fps * 1.5 ? how === '翻滾' ? 7.75 : how === '跳跑' ? 9.94 : 5.04 : 0, dt, how === '翻滾')
      if (was) {
        run += dt; got[how] = (got[how] || 0) + 1; const f = ground(); air = P.y - f > .4 && !P.swim && !w.solidHit(P.X, P.Y, f, f) && !below(f) ? air + dt : 0   // 正下方能一路落到底、站得住，還浮著才算；跨回剛跳過的倒木、矮牆、凸石不算
        const why = Math.hypot(P.X - X, P.Y - Y) > 3 * dt + .001 ? '瞬移' : run > 2 ? '退超過 2 秒' : P.y > top + .02 ? '高過到過的地方' : air > .4 ? '浮空' : !H.some(q => Math.hypot(q[0] - P.X, q[1] - P.Y) < .35 && Math.abs(q[2] - P.y) < .6) ? '走到沒去過的地方' : ''
        if (why) { fail.push(`${how} ${fps} 幀 ${a} 度 (${x},${y},${h}) 第 ${i} 格 ${why}`); break }
      } else { run = 0; air = 0 }
      H.push([P.X, P.Y, P.y]); top = Math.max(top, P.y, y0)
    }
    let X = 0, Y = 0, z = 0; for (let i = 0; i < fps; i++) { X = P.X; Y = P.Y; z = P.y; tick(w, u, v, 0, dt) }
    if (Math.hypot(P.X - X, P.Y - Y, P.y - z) > .001) continue   // 還在陡坡往下滑，不算停下
    const f = ground(); if (!P.swim && P.y - f > .1) fail.push(`${how} ${fps} 幀 ${a} 度 (${x},${y},${h}) 停下後懸空 ${(P.y - f).toFixed(2)} 公尺`)
  } })
  assert.ok(Object.values(got).every(n => n > 20) && Object.keys(got).length === 5, JSON.stringify(got)); assert.deepEqual(fail, [])
})
// 12-25：按住前進邊跑邊跳（14 種間隔、固定與忽快忽慢的格）：脫困不可一格衝太遠，也不可一路往回走
test('按住前進跑跳：單格位移不超過跑速 1.2 倍、脫困倒退不超過 1.2 公尺', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump, RUN } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE, fail = [], S = [[601.5, 287, 6.23, 90.5, 14]]; let n = 0, back = 0; w.WALKERS.length = 0
  S[0][2] = w.walkTop(601.5, 287, w.gridH(601.5, 287) + 1.5)
  JSON.parse(readFileSync(new URL('./stops.json', import.meta.url))).forEach(([, a, x, y, h], j) => S.push([x, y, h, a, 1, j]))
  for (const [x, y, h, a, many, j] of S) for (let q = 0; q < many; q++) for (const pace of many > 1 ? [60, 30, 0] : [[60, 30, 0][j % 3]]) {
    const N = many > 1 ? 44 + q : 44 + j % 14, A = a * Math.PI / 180, u = Math.cos(A), v = Math.sin(A); let s = N * 7919 + 1, gone = 0, worst = 0; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; spawn(w, x, y, h); n++
    for (let i = 0, t = 0; t < 6; i++) {
      const dt = pace ? 1 / pace : Math.min(.05, .008 + rnd() * rnd() * .06), X = P.X, Y = P.Y; t += dt; if (i % N < 4) jump(w)
      tick(w, u, v, RUN, dt); const d = Math.hypot(P.X - X, P.Y - Y), f = (P.X - X) * u + (P.Y - Y) * v
      if (d > RUN * dt * 1.2 + .002) { fail.push(`(${x},${y}) ${a} 度 每 ${N} 格跳 ${pace || '不定'} 幀 第 ${i} 格 走 ${(d * 100).toFixed(0)} 公分，上限 ${(RUN * dt * 120).toFixed(0)}`); break }
      if (F.go && (F.go.back || P.onG)) { gone -= f; back++; worst = Math.max(worst, gone) } else if (f > .001) gone = Math.max(0, gone - f)   // 一段接一段的倒退也累計；半空沿斜面落下時被往外推的不算
    }
    if (worst > 1.2) fail.push(`(${x},${y}) ${a} 度 每 ${N} 格跳 ${pace || '不定'} 幀：脫困倒退 ${worst.toFixed(2)} 公尺`)
  }
  assert.ok(n > 500 && back > 500, `${n} ${back}`); assert.deepEqual(fail, [])
})
// 12-25 Astra 第二輪：脫困的水平與垂直都由 heroFree 一處保證，任何格率一樣；退回中不能再跳；遠端看到的也平順
const HV = 6.05   // 每秒 6 公尺
test('脫困單格位移總保證：全部起點、15／30／60／144 格，升降不超過每秒 6 公尺（自己落下、上台階除外）', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE, fail = [], used = {}; w.WALKERS.length = 0
  // 自己那一步（走、落下）做完、脫困還沒開始時的高度
  const free = w.heroFree; let own = 0, act = false; const spy = Object.create(w, { heroFree: { value: dt => { own = P.y; const x = P.X, y = P.Y; free(dt); act = P.y !== own || P.X !== x || P.Y !== y } } })
  const S = [['跳跑', 130, 414, 713, 18.8896], ...JSON.parse(readFileSync(new URL('./stops.json', import.meta.url)))]
  S.forEach(([m, a, x, y, h], j) => { for (const fps of [15, 30, 60, 144]) {
    const dt = 1 / fps, u = Math.cos(a * Math.PI / 180), v = Math.sin(a * Math.PI / 180), V = m === '走' || m === '跳走' ? 5.04 : m === '翻滾' ? 7.75 : 9.936; spawn(w, x, y, h); if (m[0] === '跳') jump(w)
    for (let i = 0; i < fps * 3; i++) {
      const y0 = P.y, X = P.X, Y = P.Y; tick(spy, u, v, i < fps * 1.5 ? V : 0, dt, m === '翻滾'); if (!act) continue
      used[fps] = (used[fps] || 0) + 1; const hi = Math.max(own, y0 + HV * dt), lo = Math.min(own, y0 - HV * dt), g = w.gridH(P.X, P.Y)
      if (P.y > hi + .002 && P.y > g + .002 || P.y < lo - .002) { fail.push(`${m} ${a} 度 (${x},${y},${h}) ${fps} 格 第 ${i} 格 高 ${y0.toFixed(2)}→${P.y.toFixed(2)}`); break }
      if (P.y > y0 + HV * dt + .7) { fail.push(`${m} (${x},${y}) ${fps} 格 第 ${i} 格 一次升 ${(P.y - y0).toFixed(2)}`); break }
      if (Math.hypot(P.X - X, P.Y - Y) > Math.max(11, V * 1.01 + 5) * dt + .003) { fail.push(`${m} (${x},${y}) ${fps} 格 第 ${i} 格 水平 ${Math.hypot(P.X - X, P.Y - Y).toFixed(2)}`); break }
    }
  } })
  assert.ok([15, 30, 60, 144].every(f => used[f] > 500), JSON.stringify(used)); assert.deepEqual(fail, [])
})
test('退回中一直按跳：跳不起來，不能借脫困在半空再跳一次', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE, fail = []; let n = 0; w.WALKERS.length = 0
  for (const [m, a, x, y, h] of [['跳跑', 130, 414, 713, 18.8896], ...JSON.parse(readFileSync(new URL('./stops.json', import.meta.url)))]) for (const fps of [30, 144]) {
    const u = Math.cos(a * Math.PI / 180), v = Math.sin(a * Math.PI / 180); spawn(w, x, y, h); jump(w)
    for (let i = 0; i < fps * 3; i++) {
      tick(w, u, v, i < fps * 1.5 ? 9.936 : 0, 1 / fps); const go = !!F.go, up = P.y - w.landingFloor(P.X, P.Y, P.y, w.heroFloor(P.X, P.Y, P.y + .05)), vy = P.vy, on = P.onG
      if (!go && up < .36) continue
      n++; jump(w); if (P.vy > vy + 1) { fail.push(`(${x},${y},${h}) ${a} 度 ${fps} 格 第 ${i} 格 離地 ${up.toFixed(2)} 還能跳`); break }
      P.vy = vy; P.onG = on
    }
  }
  assert.ok(n > 2000, `只試到 ${n} 次`); assert.deepEqual(fail, [])
})
test('別人看到的退回也平順：照正式每秒 10 筆、延後 0.15 秒內插', { skip, timeout: 600000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE, fail = []; let n = 0; w.WALKERS.length = 0
  const src = readFileSync(path.join(map, 'mp/mp.js'), 'utf8'), cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j) }, num = k => +src.match(new RegExp('\\b' + k + ' *= *(\\d+)'))[1]
  const { push, interp, NS } = new Function('NS', 'INTERP_MS', 'H', cut('function push(r', '/* 內插：') + cut('let pathAt', 'function playAnim') + 'return{push,interp,NS}')(num('NS'), num('INTERP_MS'), { remotePath: w.remotePath }), send = num('SEND_MS')
  for (const [m, a, x, y, h] of [['跳跑', 130, 414, 713, 18.8896], ...JSON.parse(readFileSync(new URL('./stops.json', import.meta.url))).filter((_, i) => i % 3 === 0)]) for (const fps of [15, 60]) {
    const u = Math.cos(a * Math.PI / 180), v = Math.sin(a * Math.PI / 180), r = { hd: 0, ns: 0, tx: Array(NS), ty: Array(NS), th: Array(NS), tf: Array(NS), tm: Array(NS) }; spawn(w, x, y, h); jump(w); let sent = -1e9, last = null, back = -1e9
    for (let i = 0; i < fps * 3; i++) {
      const t = i * 1000 / fps; if (F.go?.back) back = t; tick(w, u, v, i < fps * 1.5 ? 9.936 : 0, 1 / fps); if (t - sent >= send - 1) { push(r, Math.round(P.X * 100) / 100, Math.round(P.Y * 100) / 100, Math.round(P.y * 100) / 100, 0, t); sent = t }
      interp(r, t); if (last && F.go?.back && t - back < 50) { n++; const up = r.h - last[1], flat = Math.hypot(r.x - last[0], r.y - last[2]); if (up > 6.4 / fps + .02 || flat > 11.2 / fps + .03) { fail.push(`(${x},${y},${h}) ${fps} 格 第 ${i} 格 升 ${(up * 100).toFixed(0)}、平移 ${(flat * 100).toFixed(0)} 公分`); break } }
      last = [r.x, r.h, r.y]
    }
  }
  assert.ok(n > 300, `只看到 ${n} 格`); assert.deepEqual(fail, [])
})
test('傳送、重生、上下繩、對話、上船、劇情移動、切換地點：腳印一定清掉', { skip }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, F = w.FREE; w.WALKERS.length = 0
  spawn(w, 469.5, 243, w.walkTop(469.5, 243, w.gridH(469.5, 243) + 1.5)); for (let i = 0; i < 30; i++) tick(w, 1, 0, 5.04); assert.ok(F.trail.length > 3)
  P.X = 470; w.heroReset(); assert.deepEqual([F.trail.length, F.go, F.hold, F.t, F.rep, F.ex, F.eh], [0, null, null, 0, 0, P.X, P.y])
  // 每個入口都要接到同一個函式；上船、劇情、重生、地圖切換都經過 teleport
  const page = readFileSync(path.join(map, 'index.html'), 'utf8'), body = (a, b) => { const i = page.indexOf(a); assert.ok(i >= 0, a); return page.slice(i, page.indexOf(b, i)) }
  assert.match(body('function teleport(X,Y,same){', '\nconst '), /heroLand\(999\)\}/, '傳送'); assert.match(body('function heroLand(from){', '\n}'), /heroReset\(\)$/, '落地：找到空位之後才清')
  assert.match(body('function useRope(){', '\nconst '), /heroReset\(\)/, '上繩'); assert.match(body('if(u>=1){P.climb=null', '\n'), /heroLand\(/, '下繩')
  assert.match(body('TALKC.t=talkTarget()', '\n'), /heroReset\(\)/, '開始對話')
  assert.match(page, /const q=CB\.reviveSpot;teleport\(q\?q\.x:GROW\.home\[0\],q\?q\.y:GROW\.home\[1\]\)/, '重生'); assert.match(page, /teleport\(LP\[0\],LP\[1\]\)/, '切換地點'); assert.match(page, /teleport:\(X,Y\)=>teleport\(X,Y\)/, '劇情')
  const story = readFileSync(path.join(map, 'dev/game/hidden_game.mjs'), 'utf8'); assert.match(story, /ctx\.teleport\(T\.ferry_far/, '上船')
  assert.equal((page.match(/P\.X=(?!=)/g) || []).length, 17, '多了一處直接改玩家位置：確認要不要清腳印')
})
// 12-25 統籌：按住前進不可以一直來回（重複循環），也不可以黏在轉角、柱子上。量法在 dev/tools/collide/back.mjs，accept.mjs 也用同一支
test('按住前進：28 處實走地點沒有重複循環，單次往後滑開不超過 0.6 公尺', { skip, timeout: 600000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { scan, spots } = await import('../../tools/collide/back.mjs'), w = await open({ map, models: path.join(map, 'm') }); w.WALKERS.length = 0
  const r = scan(w, spots()); assert.ok(r.n >= 100); assert.deepEqual([r.loops, r.again, r.long], [[], [], []])
})
test('按住前進：歷次不合格清單最多繞一次、總後退 1.2 公尺內', { skip, timeout: 600000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { scan, past } = await import('../../tools/collide/back.mjs'), w = await open({ map, models: path.join(map, 'm') }); w.WALKERS.length = 0
  const r = scan(w, past()); assert.ok(r.n >= 1200); assert.deepEqual([r.loops, r.long], [[], []])   // 最多繞一次、總後退 1.2 公尺內
})
test('不黏牆：斜著撞到柱子、轉角要自己繞過去，跑 3 秒至少有正式站 v0.19.1 的八成', { skip, timeout: 300000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, RUN } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = []; w.WALKERS.length = 0
  // x、y、腳高、方向、幀、v0.19.1 走的距離、至少幾成（第二條 v0.19.1 身體擦進招牌 8.6 公分；第九條繞過後走的是另一邊，兩條都沒有停住）
  for (const [x, y, h, deg, fps, old, least = .8] of [[409,242.5,10.04,150.0,30,21.11],[570,228.5,6.15,35.0,30,28.07,0.45],[567.5,282.33,6.2,-214.4271,30,20.42],[613.32,237.9,6.34,-126.64,60,10.97],[615.05,277.92,6.13,144.1682,30,17.57],[601,412,15.59,-125.0,30,18.73],[857.5,326,11.92,145.0,30,20.78],[568.37,295.68,6.16,-144.2838,30,19.64],[536.74,211.61,6.17,-114.1623,30,20.13,0.75],[501.11,213.07,6.19,-18.5308,60,14.36]]) {
    const u = Math.cos(deg * Math.PI / 180), v = Math.sin(deg * Math.PI / 180); let far = 0; spawn(w, x, y, h); for (let i = 0; i < fps * 3; i++) { tick(w, u, v, RUN, 1 / fps); far = Math.max(far, (P.X - x) * u + (P.Y - y) * v) }
    if (far < old * least) fail.push(`(${x},${y}) ${deg.toFixed(0)} 度 走 ${far.toFixed(1)}，正式站 ${old}`)
  }
  assert.deepEqual(fail, [])
})
// 12-25 Astra 複驗①：別人的角色在兩筆封包（100 毫秒）之間走直線，會切過牆角、柱子。中間要沿讓開的路走，頭尾仍是封包位置
test('遠端角色：兩筆封包之間不切過牆角（陷入不超過 8 公分），不抖、跟得上封包', { skip, timeout: 900000 }, async () => {
  const { open, collect, Near } = await import('../../tools/collide/solid.mjs'), { spawn, tick } = await import('../../tools/collide/play.mjs'), { spots, past } = await import('../../tools/collide/back.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = []; let n = 0, cut = 0; w.WALKERS.length = 0
  const src = readFileSync(path.join(map, 'mp/mp.js'), 'utf8'), part = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j) }, num = k => +src.match(new RegExp('\\b' + k + ' *= *(\\d+)'))[1]
  const NS = num('NS'), send = num('SEND_MS'), lag = num('INTERP_MS'), { push, interp } = new Function('NS', 'INTERP_MS', 'H', part('function push(r', '/* 內插：') + part('let pathAt', 'function playAnim') + 'return{push,interp}')(NS, lag, { remotePath: w.remotePath })
  for (const [name, x, y, h, a] of [['Astra 民居右角柱', 584.4, 269.2, null, 37.4762], ...spots(), ...past().filter((_, i) => i % 4 === 0)]) for (const [v, fps] of [[9.936, 60], [5.04, 30]]) {
    const u = Math.cos(a * Math.PI / 180), k = Math.sin(a * Math.PI / 180), r = { hd: 0, ns: 0, tx: Array(NS), ty: Array(NS), th: Array(NS), tf: Array(NS), tm: Array(NS) }, G = []
    spawn(w, x, y, h ?? w.walkTop(x, y, w.gridH(x, y) + 1.5)); let sent = -1e9, last = null, worst = 0
    for (let i = 0; i < fps * 3; i++) {
      const t = i * 1000 / fps; if (i) tick(w, u, k, v, 1 / fps); if (t - sent >= send - 1) { push(r, Math.round(P.X * 100) / 100, Math.round(P.Y * 100) / 100, Math.round(P.y * 100) / 100, 0, t); sent = t }
      interp(r, t); G.push([t, P.X, P.Y, P.y, r.x, r.y, r.h]); if (t < lag + send) continue
      if (last && Math.hypot(r.x - last[0], r.y - last[1]) > 14 / fps + .02) { fail.push(`${name} 第 ${i} 格 一格走 ${Math.hypot(r.x - last[0], r.y - last[1]).toFixed(2)}`); break }
      last = [r.x, r.y]
    }
    const X = G.flatMap(g => [g[1], g[4]]), Y = G.flatMap(g => [g[2], g[5]]), near = new Near(await collect(w, { box: [Math.min(...X) - 2, Math.min(...Y) - 2, Math.max(...X) + 2, Math.max(...Y) + 2] })), pen = (X, Y, z) => (.35 - near.dist(X, Y, z, .35, .62, 1.7)) * 100
    for (const g of G) g.push(pen(g[1], g[2], g[3]))
    for (const g of G) { if (g[0] < lag + send) continue; n++; const p = pen(g[4], g[5], g[6]); if (p > 8.2 && !G.some(e => Math.abs(e[0] - g[0] + lag) <= send && e[7] > 8.2)) { cut++; worst = Math.max(worst, p) } }   // 本機那段沒陷入，遠端卻陷入
    if (worst) fail.push(`${name} (${x},${y}) ${a.toFixed(0)} 度 ${fps} 格：遠端陷入 ${worst.toFixed(1)} 公分`)
    // 停下以後要剛好停在最後一筆封包
    interp(r, 1e6); const e = (r.hd - 1 + NS) % NS; if (Math.hypot(r.x - r.tx[e], r.y - r.ty[e]) > 1e-9) fail.push(`${name} 沒停在封包位置`)
  }
  assert.ok(n > 5000); assert.deepEqual(fail, [], `${cut} 格`)
})
// 12-25 Astra P2：兩筆封包高低不同（台階、門廊、跳上跳下）時，要照畫出來的高度查，不能只用較高那一階判斷成沒碰到。清單是全圖高低差段掃出來的
test('遠端角色：台階、門廊、跳上跳下的兩筆封包之間不穿牆（8.2 公分內），不衝刺', { skip, timeout: 300000 }, async () => {
  const { open, collect, Near } = await import('../../tools/collide/solid.mjs'), w = await open({ map, models: path.join(map, 'm') }), fail = []
  const src = readFileSync(path.join(map, 'mp/mp.js'), 'utf8'), part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a))), NS = +src.match(/\bNS *= *(\d+)/)[1]
  for (const s of [[566.76,294.62,6.18,565.95,294.04,6.56],[933.38,1006.44,11.27,932.63,1006.88,10.52],[932.97,1006.68,11.28,932.75,1006.81,9.66],[932.95,1006.56,11.28,932.75,1006.81,10.2],[933.01,1006.64,11.28,932.61,1006.9,9.85],[933.35,1006.72,11.32,932.78,1006.89,10.56],[933.76,1006.65,11.19,932.83,1007.04,10.59],[933.34,1006.76,11.33,932.77,1006.91,10.57],[933.37,1006.73,11.32,932.82,1006.97,10.56],[933.64,1006.61,11.22,932.74,1007.07,10.61],[932.99,1006.61,11.28,932.76,1006.83,10.48],[813.37,859.86,8.31,813.75,859.53,7.42],[932.99,1006.69,11.28,932.58,1007,9.85],[816.42,848.15,8.31,816.5,848.65,7.42],[642.12,224.6,-0.83,641.42,224.25,-1.04],[641.8,224.57,-0.89,642.52,224.35,-1.07],[933.33,1006.75,11.33,932.92,1007.19,10.57],[933.52,1006.69,11.26,932.53,1006.93,10.6],[921.23,410.77,12.94,921.94,410.06,13.12],[934.33,1007.11,11.09,933.9,1007.92,9.32],[933.34,1006.74,11.33,932.66,1007.49,9.98],[932.76,1006.96,10.88,932.91,1007.9,9.21],[672.18,265.98,-0.8,672.58,265.3,-0.48],[684.73,651.1,4.09,683.83,651.53,4.92],[685.02,650.95,3.78,684.13,651.39,4.66],[684.87,650.75,3.78,684.16,651.38,4.64],[453.44,882.97,14.87,453.63,883.54,15.15],[551,218.5,6.18,550.88,217.51,6.34],[550.43,215.53,6.14,550.24,216.5,6.34],[691.08,518.24,4.44,690.79,519.15,3.51],[636.78,239.64,2.05,636.23,240.3,1.46],[636.75,239.69,2.05,636.14,240.4,1.46],[527.39,198.32,6.38,526.64,198.12,7.33],[514.58,304.55,6.09,513.72,304.56,6.48],[512.6,285.82,6.16,512.92,286.31,6.59]]) {
    const a = s.slice(0, 3), b = s.slice(3), near = new Near(await collect(w, { box: [a[0] - 4, a[1] - 4, a[0] + 4, a[1] + 4] }))
    for (const lag of [150, 80, 250]) {
      const { push, interp } = new Function('NS', 'INTERP_MS', 'H', part('function push(r', '/* 內插：') + part('let pathAt', 'function playAnim') + 'return{push,interp}')(NS, lag, { remotePath: w.remotePath }), r = { hd: 0, ns: 0, tx: Array(NS), ty: Array(NS), th: Array(NS), tf: Array(NS), tm: Array(NS) }; push(r, ...a, 0, 0); push(r, ...b, 0, 100); let last = null
      for (let i = 0; i <= 24; i++) { interp(r, lag + i * 100 / 24); const p = (.35 - near.dist(r.x, r.y, r.h, .35, .62, 1.7)) * 100, v = last ? Math.hypot(r.x - last[0], r.y - last[1]) * 240 : 0; last = [r.x, r.y]; if (p > 8.2 || v > 15.5) { fail.push(`${a} → ${b} 延遲 ${lag} 第 ${i} 格 陷入 ${p.toFixed(1)}、每秒 ${v.toFixed(1)} 公尺`); break } }
    }
  }
  assert.deepEqual(fail, [])
})
// 12-25 Astra：四十人同時擠，一格算不完的人不可以走沒查過的直線
test('遠端角色：四十人同時擠，沒輪到的停在原地、之後沿查過的路線追上，每格耗時有上限', { skip, timeout: 120000 }, async () => {
  const src = readFileSync(path.join(map, 'mp/mp.js'), 'utf8'), part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a))), NS = +src.match(/\bNS *= *(\d+)/)[1]
  let clock = 0, made = 0; const H = { remotePath: (ax, ay, ah, bx, by, bh) => { clock += .3; made++; return [ax, ay, ah, 0, ax, by, ah, 1, bx, by, bh, 2] } }   // 假時鐘：每條 0.3 毫秒；路線先往 Y 再往 X，走直線就會離開它
  const make = () => new Function('NS', 'INTERP_MS', 'H', 'performance', part('function push(r', '/* 內插：') + part('let pathAt', 'function playAnim') + 'return{push,interp,cap:PATH_MAX}')(NS, 150, H, { now: () => clock }), blank = () => ({ hd: 0, ns: 0, tx: Array(NS), ty: Array(NS), th: Array(NS), tf: Array(NS), tm: Array(NS) })
  const A = make(), R = Array.from({ length: 40 }, blank); R.forEach((r, m) => { A.push(r, m, 0, 0, 0, 0); A.push(r, m + 1, 1, 0, 0, 100) })
  let first = 0, was = []; for (let i = 0; i < 40; i++) {
    const t = 150 + i * 1000 / 60, c = clock; R.forEach((r, m) => { A.interp(r, t); assert.ok(Math.abs(r.x - m) < 1e-6 || Math.abs(r.y - 1) < 1e-6, `第 ${i} 格走了沒查過的直線 (${r.x - m},${r.y})`); if (was[m]) assert.ok(Math.hypot(r.x - was[m][0], r.y - was[m][1]) < .7, '追上時瞬移'); was[m] = [r.x, r.y] })
    assert.ok(clock - c <= A.cap + .3 + 1e-9, `一格花了 ${(clock - c).toFixed(1)} 毫秒`); if (!i) first = made
  }
  assert.ok(first < 40 && made === 40, `第一格算 ${first} 條，共 ${made} 條`); R.forEach((r, m) => assert.deepEqual([r.x, r.y], [m + 1, 1]))
  made = 0; const B = make(), S = Array.from({ length: 40 }, blank); for (const r of S) { B.push(r, 0, 0, 0, 0, 0); B.push(r, 1, 1, 0, 0, 100); B.interp(r, 160) } assert.equal(made, 1, '同一段路只算一次')
})
test('遠端角色：四十人真的擠過 A21B 台階與民居柱位，每一格都不超過 8.2 公分，追上時每格位移不超過正常衝刺的 1.5 倍', { skip, timeout: 300000 }, async () => {
  const { open, collect, Near } = await import('../../tools/collide/solid.mjs'), { spawn, tick } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = []; w.WALKERS.length = 0
  const src = readFileSync(path.join(map, 'mp/mp.js'), 'utf8'), part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a))), NS = +src.match(/\bNS *= *(\d+)/)[1]
  for (const [x0, y0, dir] of [[568.37, 295.78, -144.2838], [584.4, 269.2, 37.4762]]) for (const spread of [0, 1]) {
    const near = new Near(await collect(w, { box: [x0 - 24, y0 - 24, x0 + 24, y0 + 24] })), pen = (x, y, z) => (.35 - near.dist(x, y, z, .35, .62, 1.7)) * 100, T = []
    for (let m = 0; m < 40; m++) { const a = (dir + spread * ((m % 8) - 3.5) * 1.5) * Math.PI / 180, x = x0 + spread * ((m % 5) - 2) * .06, y = y0 + spread * ((m >> 3) - 2) * .06, L = []; spawn(w, x, y, w.walkTop(x, y, w.gridH(x, y) + 1.5)); for (let i = 0; i < 90; i++) { if (i) tick(w, Math.cos(a), Math.sin(a), 9.936); L.push([P.X, P.Y, P.y]) } T.push(L) }
    const own = Math.max(...T.flat().map(z => pen(...z))); assert.ok(own <= 8.2, '本機自己就超標')
    for (const lag of [150, 80, 250]) {
      const { push, interp } = new Function('NS', 'INTERP_MS', 'H', part('function push(r', '/* 內插：') + part('let pathAt', 'function playAnim') + 'return{push,interp}')(NS, lag, { remotePath: w.remotePath }), R = T.map(() => ({ hd: 0, ns: 0, tx: Array(NS), ty: Array(NS), th: Array(NS), tf: Array(NS), tm: Array(NS) })), last = []
      for (let i = 0; i < 120; i++) { const t = i * 1000 / 60; R.forEach((r, m) => { if (i < 90 && i % 6 === 0) push(r, ...T[m][i].map(z => Math.round(z * 100) / 100), 0, t) }); R.forEach((r, m) => { interp(r, t); const p = pen(r.x, r.y, r.h), d = last[m] ? Math.hypot(r.x - last[m][0], r.y - last[m][1]) : 0; last[m] = [r.x, r.y]; if (p > 8.2 || d > 9.94 / 60 * 1.5 + .001) fail.push(`(${x0},${y0}) 延遲 ${lag} 第 ${i} 格第 ${m} 人 陷入 ${p.toFixed(1)}、一格走 ${d.toFixed(2)}`) }) }
    }
  }
  assert.deepEqual(fail.slice(0, 20), [], `共 ${fail.length}`)
})
// 12-25 CC1：地圖東緣，跳起來擦到石頭後被推過外圍山的擋線，四面都走不動
test('地圖邊緣：不會被推到擋線外面卡死', { skip, timeout: 300000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { spawn, tick, jump } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P; w.WALKERS.length = 0
  for (const h of [4.526, 4.53, 4.534]) for (const fps of [30, 60]) {
    spawn(w, 1184, 100, h); for (let i = 0; i < fps * 3; i++) { if (i % fps === 0) jump(w); tick(w, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 5.04, 1 / fps) }
    for (let i = 0; i < fps; i++) tick(w, 0, 0, 0, 1 / fps)
    const S = [P.X, P.Y, P.y]; let far = 0; for (let a = 0; a < 8; a++) { spawn(w, ...S); for (let i = 0; i < fps * 2; i++) tick(w, Math.cos(a * Math.PI / 4), Math.sin(a * Math.PI / 4), 5.04, 1 / fps); far = Math.max(far, Math.hypot(P.X - S[0], P.Y - S[1])) }
    assert.ok(far > 1.5, `${h} ${fps} 格：停在 (${S.map(q => q.toFixed(2))})，八方向最遠只走 ${far.toFixed(2)}`)
  }
})
// 12-25 Astra 複驗②：傳送、復活、任務、繩索、進場都用 teleport／heroLand 落地，高度和走路同一套腳底範圍，下一格不會再升降、被推
test('傳送落點：落地後第一格位移不到 1 公分（全圖抽點與所有會傳送的入口）', { skip, timeout: 900000 }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { tick } = await import('../../tools/collide/play.mjs'), w = await open({ map, models: path.join(map, 'm') }), P = w.P, fail = []; let n = 0; w.WALKERS.length = 0
  const page = readFileSync(path.join(map, 'index.html'), 'utf8'), tps = JSON.parse(page.match(/const TP=(\[\[.*?\]\]);/s)[1].replace(/'/g, '"')), S = [['Astra', 585.3, 271.1], ...tps, ['擺渡遠岸', 0, 0], ['鐘樓', 564.4, 255.5], ...w.ROPES.flatMap(r => [['繩 a', ...r.a], ['繩 b', ...r.b]])].filter(q => q[1])
  let s = 20261225; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 6000; i++) S.push(['抽點', 8 + rnd() * 1184, 8 + rnd() * 1084]); for (let i = 0; i < 3000; i++) S.push(['城裡', 480 + rnd() * 160, 165 + rnd() * 165])
  for (const [m, a, x, y] of JSON.parse(readFileSync(new URL('./stops.json', import.meta.url)))) S.push(['歷次清單', x, y])
  const gentle = (x, y) => { for (let r = 0; r <= 3.6; r += .4) for (let a = 0; a < 16; a++) if (w.slopeAt(x + r * Math.cos(a * Math.PI / 8), y + r * Math.sin(a * Math.PI / 8)) <= 1.15) return true }   // 整片陡崖都站不住的，移遠一點才對
  for (const [name, x, y] of S) {
    w.teleport(x, y); if (P.X < 45 || P.X > 1120 || P.Y > 1080) continue   // 地圖外圍的山
    const X = P.X, Y = P.Y, h = P.y; n++; tick(w, 0, 0, 0); const d = Math.hypot(P.X - X, P.Y - Y, P.y - h); if (d >= .01) fail.push(`${name} (${x.toFixed(2)},${y.toFixed(2)}) → (${X.toFixed(2)},${Y.toFixed(2)},${h.toFixed(2)}) 下一格動 ${(d * 100).toFixed(1)} 公分`)
    if (name !== '抽點' && name !== '城裡' && Math.hypot(X - x, Y - y) > 4 && gentle(x, y)) fail.push(`${name} (${x},${y}) 被移到 ${Math.hypot(X - x, Y - y).toFixed(1)} 公尺外`)
  }
  // 進場回到存檔的樓層（橋下、屋簷下）：mp.js 的 placeAt
  const mp = readFileSync(path.join(map, 'mp/mp.js'), 'utf8'), i0 = mp.indexOf('function placeAt(p) {'), placeAt = new Function('H', mp.slice(i0, mp.indexOf('\n}', i0) + 2) + ';return placeAt')({ ...w, P })
  for (const [m, a, x, y, h] of JSON.parse(readFileSync(new URL('./stops.json', import.meta.url)))) { placeAt({ X: x, Y: y, y: h }); const X = P.X, Y = P.Y, z = P.y; n++; tick(w, 0, 0, 0); const d = Math.hypot(P.X - X, P.Y - Y, P.y - z); if (d >= .01) fail.push(`進場 (${x},${y},${h}) 下一格動 ${(d * 100).toFixed(1)} 公分`); if (Math.abs(z - h) > .5 && !P.swim && Math.hypot(X - x, Y - y) < .01) fail.push(`進場 (${x},${y},${h}) 落在 ${z.toFixed(2)} 那一層`) }
  assert.ok(n > 7000, `只量到 ${n}`); assert.deepEqual(fail.slice(0, 40), [], `共 ${fail.length} 筆`)
})

test('坡地貨箱頂斜走、斜跑後能轉向走開，不必跳出箱緣', { skip }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs')
  const { tick } = await import('../../tools/collide/play.mjs')
  const w = await open({ map, models: path.join(map, 'm') }), { P } = w
  w.WALKERS.length = 0
  // 重現敏捷加成角色。每格撞停後按實際位移重新加速，固定全速會直接跳過卡點。
  for (const fps of [30, 60, 120]) for (const speed of [3.168, 10.9296]) {
    let best = 0
    for (let k = 0; k < 8; k++) {
      w.teleport(438.93, 600.26)
      assert.ok(Math.hypot(P.X - 438.93, P.Y - 600.26) < .01)
      let v = 0
      function move(a, b, target) {
        const { X, Y } = P
        v = Math.min(target, v + 30 / fps)
        tick(w, a, b, v, 1 / fps)
        v = Math.min(v, Math.hypot(P.X - X, P.Y - Y) * fps)
      }
      for (let j = 0; j < fps * .9; j++) move(-Math.SQRT1_2, Math.SQRT1_2, speed)
      const { X, Y } = P
      for (let j = 0; j < fps; j++) move(Math.sin(k * Math.PI / 4), Math.cos(k * Math.PI / 4), 3.168)
      best = Math.max(best, Math.hypot(P.X - X, P.Y - Y))
    }
    assert.ok(best > 1, `${fps} 格，速度 ${speed}，轉向一秒最多走 ${best} 公尺`)
  }
})
