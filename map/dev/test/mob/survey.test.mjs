// 12-23 製作人：「地圖物件不能穿模，也不能讓怪物的動作判定、執行程式卡住」。
// 真地圖上每一類實體物件各一處，六種野獸單隻與三隻狼貼著它追打一回，正式的尋路與戰鬥程式逐格跑，不開瀏覽器。
// 全圖普查：node navsim/survey.mjs 地圖.json.gz（用 navsim/dump.js 從網頁倒出）；整理：node navsim/tally.mjs 結果.json --list
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadMap, compile, build } from './navsim/world.mjs'
import { survey, objects, scene } from './navsim/survey.mjs'
import { play } from './navsim/run.mjs'
import { watch, faults } from './navsim/idle.mjs'
import { packFoot, footOf } from '../../../mp/mobsync.mjs'

const here = (f) => new URL(f, import.meta.url)
const map = loadMap(here('navsim/pins.json.gz')), pins = JSON.parse(readFileSync(here('navsim/pins.json')))
const make = compile(readFileSync(process.env.PAGE || here('../../../index.html'), 'utf8'))   // PAGE：拿舊版網頁來跑，確認這些測試真的抓得到
const rows = survey(map, make, { n: 1, pins }), all = (k) => rows.flatMap((r) => r[k].map((e) => ({ kind: r.kind, ...e })))
const say = (l) => l.map((e) => `${e.kind} ${e.who} (${e.x}, ${e.y}) ${e.cm ? e.cm + ' 公分 ' + e.n + ' 格' : e.s ? e.s.toFixed(1) + ' 秒' : e.mv}`).join('；')

test('每一類物件都真的跑到了，六種野獸都有出招', () => {
  for (const r of rows) assert.ok(r.runs >= 3, `${r.kind} 只跑了 ${r.runs} 場`)
  assert.ok(rows.reduce((a, r) => a + r.wind, 0) > 180)
})
test('身體不插進物件：一次都不超過 15 公分，超過 5 公分的最多幾格', () => {
  const l = all('deep')
  assert.ok(l.length <= 6 && l.every((e) => e.cm <= 15), say(l))
})
test('追擊不卡住、招式不被物件擋掉、不隔著物件出招', () => {
  assert.ok(all('stall').length <= 4 && all('stall').every((e) => e.s < 1.5), say(all('stall')))
  assert.equal(all('wasted').length, 0, say(all('wasted')))
  assert.ok(all('through').length <= 1, say(all('through')))
})
test('穿模計數抓得到：直接把沼背獸擺進岩石裡，要數得到；正式程式也要說那裡不能站', async () => {
  const { hull } = await import('./navsim/survey.mjs'), W = build(make, map), [, x, y] = pins.find((p) => p[3] === '大岩石')
  for (const sp of ['wolf', 'boar', 'deer', 'ibex', 'lynx', 'marsh']) {
    const m = W.spawn(sp, x, y - 1, 0)
    assert.ok(hull(W, m).length > 0, sp + ' 沒數到')
    assert.equal(W.mobFree(x, y - 1, m, 0), false, sp + ' 被當成可以站')
    W.MOBS.length = 0
  }
})
test('玩家貼著樹、樁屋站著不動三十秒：打得到才出手，不會一直揮空', () => {
  for (const name of ['杉樹', '樁屋板下', '長凳']) {
    const [k, x, y] = pins.find((p) => p[3] === name), o = objects(map, 1).filter((K) => K.kind.startsWith(k)).flatMap((K) => K.list).find((o) => Math.hypot(o.x - x, o.y - y) < 0.3)
    for (const sp of ['wolf', 'boar', 'lynx']) {
      const S = scene(build(make, map, { town: false }), o, sp, 1, 1)
      if (!S) continue
      S.path = [[S.px, S.py, 5, 99]]
      let st = '', got = 0, wind = 0, run = 0, worst = 0, W
      play(map, make, S, { seconds: 30, steps: 600, world: (w) => (W = w), after(i, [m]) { const c = m.cb; if (c.st === 'wind' && st !== 'wind') (got = 0), wind++; if (W.log.length) got = 1; if (c.st === 'recover' && st === 'strike') (run = got ? 0 : run + 1), (worst = Math.max(worst, run)); st = c.st } })
      assert.ok(worst <= 2, `${name} ${sp} 連續揮空 ${worst} 次（出手 ${wind}）`)
      assert.ok(wind > 3, `${name} ${sp} 三十秒只出手 ${wind} 次`)
    }
  }
})
test('人在樁屋板上、野獸在板下（同一個平面座標）：不隔著樓板出招', () => {
  const o = objects(map, 1).find((K) => K.kind === '樁屋 板上').list[0], W = build(make, map, { town: false }), m = W.spawn('lynx', o.x, o.y, 0), A = { X: o.x, Y: o.y + 3, y: W.walkTop(o.x, o.y, 99) }
  m.y = W.gridH(m.X, m.Y)
  assert.ok(A.y - m.y > 1.8)
  assert.equal(W.canHit(m, 'tiger_swipe', A), false)
  A.y = m.y
  assert.equal(W.canHit(m, 'tiger_swipe', A), W.contactClear(m, m.X, m.Y, A.X, A.Y, 3))
})
test('多人第一份快照：橋上、橋下、樁屋板上板下都落在主控那一層（原本只看座標，最多差十二公尺）', () => {
  const W = build(make, map, { town: false }), m = W.spawn('boar', 0, 0, 0)
  let n = 0
  for (const d of map.WALK) for (let u = -d.hl; u <= d.hl; u += 1) {
    const x = d.x + u * d.c, y = d.y + u * d.s, g = W.gridH(x, y), top = W.walkTop(x, y, 99)
    if (g === 0 || top - g < 0.8) continue
    for (const z of [W.walkTop(x, y, g + 0.55), top]) { m.X = x; m.Y = y; m.y = 0; W.mobLand(m, footOf(packFoot(1919, z - g))); assert.ok(Math.abs(m.y - z) < 0.5, `(${x.toFixed(1)}, ${y.toFixed(1)}) 該在 ${z.toFixed(1)}，落在 ${m.y.toFixed(1)}`); n++ }
  }
  assert.ok(n > 20)
  assert.equal(Math.trunc(packFoot(1919, 40)), 1919); assert.ok(packFoot(1919, 40) < 2000)   // 舊版只讀整數、上限 2000
  assert.equal(footOf(1919), undefined)
})
test('首領不停在灌木裡出招（實機：夜鉤猞胸口與前腳被大灌木蓋住）；玩家自己躲在草叢裡的那幾叢不算', () => {
  const W = build(make, map, { town: false }), [, x, y] = pins.find((p) => p[3] === '灌木'), m = W.spawn('lynx', x, y, 0)
  assert.ok(W.bushHit(m, x, y, 0, { X: x, Y: y + 6 }) > 0.2)
  assert.ok(W.bushHit(m, x, y, 0, { X: x, Y: y }) < W.bushHit(m, x, y, 0, { X: x, Y: y + 6 }))
})
// 站著不動的玩家。沒在做事、首次起手、短歇長歇的算法都在 navsim/idle.mjs
function idle(sp, at, secs = 30) {
  let W
  const w = watch()
  play(map, make, at, { seconds: secs, steps: 600, world: (o) => (W = o), after: (i, [m]) => w.tick(m, W.P, W.contactClear(m, m.X, m.Y, W.P.X, W.P.Y, Math.hypot(W.P.X - m.X, W.P.Y - m.Y))) })
  const r = w.done()
  return { ...r, gap: Math.max(0, ...r.gaps.map((g) => g.s)) }
}
test('不呆站的算法抓得到：前十二秒都不出手、原地左右抖、原地打轉、朝向跨過正負一百八十度站著', () => {
  const run = (f, secs = 30) => { const w = watch(); for (let i = 0; i < secs * 60; i++) w.tick(...f(i)); return faults(w.done()) }
  const P = { X: 0, Y: 2 }, beat = (t) => { const u = t % 5; return u < 0.5 ? 'wind' : u < 0.8 ? 'strike' : u < 1.4 ? 'recover' : 'chase' }
  const walk = (i, st) => ({ X: Math.sin(i / 60), Y: 0, head: Math.atan2(-Math.sin(i / 60), 2), cb: { st, paceN: 1 } })
  assert.deepEqual(run((i) => [walk(i, beat(i / 60)), P]), [], '正常的打法要過')
  assert.match(run((i) => [walk(i, i < 720 ? 'chase' : beat(i / 60)), P]).join(), /才第一次起手/)
  for (const turn of [(i) => 0.006 * (i % 2), (i) => 0.006 * i, (i) => Math.PI + 0.001 * (i % 2 ? 1 : -1)])
    assert.match(run((i) => [{ X: 0, Y: 0, head: turn(i), cb: { st: beat(i / 60), paceN: 1 } }, P]).join(), /沒在做事/)
})
test('沼背獸：人貼在正面也有事做——轉身甩尾、收招後繞步，不呆站（原本近招都要人在背後，最長停四秒）', () => {
  const [, x, y] = pins.find((p) => p[3] === '灌木'), W = build(make, map, { town: false }), m = W.spawn('marsh', x, y, 0)
  assert.ok(m.cb.moves[W.chooseMove(m, 2, { X: x, Y: y + 2 })]?.behind, '正面兩公尺選不到招')
  assert.equal(W.chooseMove(m, 7, { X: x, Y: y + 7 }), 'boar_charge')
  // 12-23 近身收招後改成繞步喘息：兩招一組，歇 3 秒、歇 5.7 秒，再加 0.6 秒掉頭。出手率由勝率表定死（每 6.6 秒一招，再快新手就打不贏），所以看兩件事：
  // 一、不出手時一定在動，連續站著不超過 1 秒（12-23 之前在木箱、長凳、水岸、灌木旁會站 4 秒，燈座旁 2 秒）
  // 二、最長不出手 7.5 秒＝長歇 5.7 ＋ 原本冷卻最多 0.85 ＋ 轉身對準 0.4 ＋ 讓開物件 0.5，超過就是卡住
  for (const name of ['灌木', '大燈座', '木箱堆', '長凳']) {
    const [k, x, y] = pins.find((p) => p[3] === name), o = objects(map, 1).filter((K) => K.kind.startsWith(k)).flatMap((K) => K.list).find((o) => Math.hypot(o.x - x, o.y - y) < 0.3)
    // 每種三個站位。灌木第二個站位在凹角，牠的尾巴要對準人就得先繞到另一側，那一場准許繞路
    for (const id of [1, 2, 3]) {
      const s = scene(build(make, map, { town: false }), o, 'marsh', 1, id)
      assert.ok(s, name + ' 沒有擺出場景')
      s.path = [[s.px, s.py, 5, 99]]
      assert.deepEqual(faults(idle('marsh', s), { detour: name === '灌木' && id === 2 }), [], name + id)
    }
  }
})
test('沼背獸巢穴旁的棧道、石牆、小溪：人站對岸或貼著牆，三十秒內一定出招（原本過不了八十公分深的溪，站在岸邊一招都不出）', async () => {
  const { sites, stand, reachable } = await import('./navsim/boss_idle.mjs'), lair = loadMap(here('navsim/lair.json.gz'))
  Object.assign(lair, { caps: map.caps, MOBS: map.MOBS })
  const flat = build(make, lair, { town: false })
  lair.floorAt = flat.gridH
  map.floorAt = build(make, map, { town: false }).gridH
  let runs = 0
  const made = {}
  // 巢穴旁沒有柵欄，柵欄那一類用全圖的
  const fence = sites(map, make, 3).filter(([name]) => name === '柵欄').map((g) => [...g, map])
  for (const [name, list, L = lair] of [...sites(lair, make, 3).filter(([name]) => name !== '柵欄'), ...fence]) {
    let n = 0
    made[name] = 0
    for (const o of list) {
      const S = n < 3 && scene(build(make, L, { town: false }), o, 'marsh', 1, n + 1)
      // 牠在棧道上、人在棧道底下：隔著樓板，照規則不出招，不算
      if (!S || Math.abs(S.mobs[0][3] - L.floorAt(S.px, S.py)) > 0.8) continue
      // 人在圍欄另一側、要繞八公尺以上才碰得到的不算貼身（那是尋路，不是呆站）
      if (reachable(L, make, S, 'marsh', 8) === Infinity) continue
      n++
      made[name]++
      for (const hug of [false, true]) {
        const r = stand(L, make, S, { hug })
        runs++
        // 超過短歇、長歇上限的時間，必須真的花在繞路（有路線、身體在走），最多到十二秒半
        const bad = faults(r, { detour: true })
        assert.equal(bad.length, 0, `${name} (${o.x.toFixed(1)}, ${o.y.toFixed(1)}) ${hug ? '黏在正面' : '站著'}：${bad.join('；')}`)
      }
    }
  }
  for (const [name, k] of Object.entries(made)) assert.ok(k > 0, name + ' 一場都沒擺出來')
  assert.ok(runs >= 14, `只跑了 ${runs} 場`)
})
test('灰狼貼著樹不繞圈：玩家站著，五秒半內一定再起手（原本最長 18.5 秒）', () => {
  for (const name of ['杉樹', '風歪枯樹']) {
    const [k, x, y] = pins.find((p) => p[3] === name), o = objects(map, 1).filter((K) => K.kind.startsWith(k)).flatMap((K) => K.list).find((o) => Math.hypot(o.x - x, o.y - y) < 0.3)
    for (const id of [1, 2, 3]) { const s = scene(build(make, map, { town: false }), o, 'wolf', 1, id); if (!s) continue; s.path = [[s.px, s.py, 5, 99]]; const r = idle('wolf', s, 20); assert.ok(r.gap < 5.5, `${name} ${id} 隔了 ${r.gap.toFixed(1)} 秒`); assert.ok(r.spin < 12, `單格轉 ${r.spin.toFixed(1)} 度`) }
  }
})
test('解卡時照轉身速度轉過去，不一格跳 22.5 度；剛生出來的照舊直接擺好', () => {
  const W = build(make, map, { town: false }), [, x, y] = pins.find((p) => p[3] === '大岩石')
  let tried = 0
  for (let a = 0; a < 6.28; a += 0.2) for (let r = 1.5; r < 6; r += 0.3) {
    const X = x + r * Math.sin(a), Y = y + r * Math.cos(a), m = W.spawn('marsh', X, Y, a); W.MOBS.length = 0
    const h = m.head; W.mobUnstick(m)
    if (m.X !== X || m.unH === undefined) continue
    tried++; assert.equal(m.head, h)
  }
  assert.ok(tried > 0)
})
test('野鹿後蹬：只在踢得到的角度起腳', () => {
  const src = readFileSync(here('../../combat/combat.js'), 'utf8'), lim = src.match(/d<2\.9&&Math\.abs\(ang\(face-m\.head\)\)>Math\.PI-([\d.]+)/), arc = src.match(/deer_kick:\{[^}]*arc:([\d.]+)/)
  assert.ok(+lim[1] <= +arc[1] + 0.12, `起腳容許 ${lim[1]}，判定只有 ${arc[1]}＋0.12`)
})
