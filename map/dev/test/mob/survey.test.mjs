// 12-23 製作人：「地圖物件不能穿模，也不能讓怪物的動作判定、執行程式卡住」。
// 真地圖上每一類實體物件各一處，六種野獸單隻與三隻狼貼著它追打一回，正式的尋路與戰鬥程式逐格跑，不開瀏覽器。
// 全圖普查：node navsim/survey.mjs 地圖.json.gz（用 navsim/dump.js 從網頁倒出）；整理：node navsim/tally.mjs 結果.json --list
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadMap, compile, build } from './navsim/world.mjs'
import { survey, objects, scene } from './navsim/survey.mjs'
import { play } from './navsim/run.mjs'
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
