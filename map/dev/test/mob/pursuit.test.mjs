// 12-22 製作人：「怪物有時會卡頓、像夜鉤猞追擊會被地圖上物件模型卡到、轉向攻擊玩家角色時卡卡的」。
// 真地圖裁下來的十二個場地（石頭、柵欄、攤位、牆角、橋頭、斜坡、樹、灌木），正式的尋路與戰鬥程式逐格跑，不開瀏覽器。
// 地圖資料：navsim/dump.js 倒出、crop.mjs 裁切；場地：navsim/scenes.json。地圖大改後重倒即可。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadMap, compile, build } from './navsim/world.mjs'
import { play, sum } from './navsim/run.mjs'
import { run } from './navsim/course.mjs'

const here = (f) => new URL(f, import.meta.url)
const map = loadMap(here('navsim/sites.json.gz')), scenes = JSON.parse(readFileSync(here('navsim/scenes.json')))
const make = compile(readFileSync(here('../../../index.html'), 'utf8'))
const rows = scenes.map((s) => play(map, make, s, { steps: 600 }))

test('追擊不被石頭、柵欄、攤位、牆角卡住（修前同一批場地共卡 65 秒）', () => {
  const t = sum(rows)
  assert.ok(t.stall < 6, '共卡住 ' + t.stall.toFixed(1) + ' 秒')
  for (const r of rows) assert.ok(r.stall < 2.5, `${r.tag} ${r.sp} 卡住 ${r.stall.toFixed(1)} 秒`)
})
test('轉身有加減速：角速度突跳與一格反轉都很少（修前 1202 次、136 次）', () => {
  const t = sum(rows)
  assert.ok(t.spin < 160, '突跳 ' + t.spin)
  assert.ok(t.flip < 5, '一格反轉 ' + t.flip)
})
test('出招沒有變少，起手時大致面向玩家', () => {
  const t = sum(rows)
  assert.ok(t.wind > 60, '出招 ' + t.wind)
  assert.ok(t.err < 0.12, '起手平均偏 ' + (t.err * 57.3).toFixed(1) + ' 度')
})
test('起手後的追蹤轉速不超過原本：前七成每秒 5 弧度、之後 0.6，撲擊 7', () => {
  for (const sp of ['wolf', 'boar', 'lynx', 'ibex']) {
    const W = build(make, map), m = W.spawn(sp, 300, 262, 0), dt = 1 / 60
    m.cb.cd = 0
    let seen = 0
    for (let i = 0; i < 1500; i++) {
      const a = i * 0.03
      W.P.X = 300 + 3.5 * Math.sin(a); W.P.Y = 262 + 3.5 * Math.cos(a); W.P.y = W.gridH(W.P.X, W.P.Y)
      const h = m.head, was = m.cb.st, t = m.cb.t
      W.step(dt)
      if (was !== 'wind' || m.cb.st !== 'wind') continue
      seen++
      const M = m.cb.moves[m.cb.mv], w = Math.abs(Math.atan2(Math.sin(m.head - h), Math.cos(m.head - h))) / dt
      const cap = M.shape === 'leap' ? 7 : M.track === 0 || M.behind ? 0 : (t + dt) / m.cb.wind < 0.7 ? 5 : 0.6
      assert.ok(w <= cap + 0.01, `${sp} ${m.cb.mv} 起手第 ${t.toFixed(2)} 秒轉 ${w.toFixed(2)}`)
    }
    assert.ok(seen > 60, sp + ' 沒有起手')
  }
})

// 12-23 固定路線（course.mjs）：玩家繞樹、繞房子、過橋、走棧道、突然折返。地圖資料另外裁一份
const lines = loadMap(here('navsim/courses.json.gz'))
test('過橋、走棧道：六種野獸單隻與三隻狼都跟得過去，不停在橋頭、不從板邊掉進河裡（修前追到橋頭就停）', () => {
  for (const [sp, n] of [['wolf', 1], ['boar', 1], ['ibex', 1], ['lynx', 1], ['marsh', 1], ['wolf', 3]]) {
    const r = run(lines, make, '過橋', sp, n, { trace: true }), W = build(make, lines)
    assert.ok(r.rows.some((q) => q.x > 462), `${sp}×${n} 沒有過橋`)
    // 河中央（橋下）不能有野獸
    for (const q of r.rows) if (q.x > 446 && q.x < 458) assert.ok(W.walkTop(q.x, q.y, 99) - W.gridH(q.x, q.y) > 0.3 || W.waterAt(q.x, q.y) - W.gridH(q.x, q.y) < 0.5, `${sp} 掉進河裡 ${q.x.toFixed(1)},${q.y.toFixed(1)}`)
    assert.ok(r.stall < 3, `${sp}×${n} 過橋卡住 ${r.stall.toFixed(1)} 秒`)
    if (sp !== 'marsh' && n === 1) { const b = run(lines, make, '棧道', sp, n); assert.ok(b.stall < 2, `${sp} 棧道卡住 ${b.stall.toFixed(1)} 秒`) }
  }
})
test('繞樹、繞房子、突然折返：不卡、不急停、不左右抖，轉身有起有收', () => {
  const l = []
  for (const name of ['繞樹', '繞房子', '折返']) for (const [sp, n] of [['wolf', 1], ['boar', 1], ['deer', 1], ['ibex', 1], ['lynx', 1], ['marsh', 1], ['wolf', 3]]) l.push(run(lines, make, name, sp, n))
  for (const r of l) assert.ok(r.stall < 2.5 && r.turn < 12.1, `${r.tag} ${r.sp}×${r.n} 卡 ${r.stall.toFixed(1)} 秒、單格轉 ${r.turn.toFixed(1)} 度`)
  const t = sum(l)
  assert.ok(t.stall < 9 && t.halt < 25 && t.jitter < 110 && t.spin < 170 && t.flip < 8, JSON.stringify(t))
})
test('多人：突然看到橋中央的野獸要站在橋面，平地與岸邊照舊；遠端玩家沒有高度也追得過橋', () => {
  const W = build(make, lines), m = W.spawn('wolf', 452, 250, 0)
  m.y = W.gridH(452, 250)
  W.mobLand(m)
  assert.ok(Math.abs(m.y - W.walkTop(452, 250, 99)) < 0.01 && m.y > W.gridH(452, 250) + 2)
  Object.assign(m, { X: 276, Y: 249 })
  W.mobLand(m)
  assert.ok(m.y - W.gridH(276, 249) < 0.3)
  // 目標改成遠端玩家：只有座標
  const B = build(make, lines), a = B.spawn('wolf', 430, 253.6, 1.7), A = { X: 440, Y: 252, remote: true, mode: true }
  a.y = B.walkTop(a.X, a.Y, 99); a.hx = 452; a.hy = 250
  a.net = { target: () => A, attack: 0, solo: () => false }; Object.assign(B.P, { X: 452, Y: 270 })
  for (let i = 0; i < 900 && a.X < 462; i++) { A.X = Math.min(475, A.X + 5 / 60); A.Y = 252 - (A.X - 440) * 0.148; a.net.focus = A; B.step(1 / 60) }
  assert.ok(a.X >= 462, '停在 ' + a.X.toFixed(1))
})
