// 12-22 製作人：「怪物有時會卡頓、像夜鉤猞追擊會被地圖上物件模型卡到、轉向攻擊玩家角色時卡卡的」。
// 真地圖裁下來的十二個場地（石頭、柵欄、攤位、牆角、橋頭、斜坡、樹、灌木），正式的尋路與戰鬥程式逐格跑，不開瀏覽器。
// 地圖資料：navsim/dump.js 倒出、crop.mjs 裁切；場地：navsim/scenes.json。地圖大改後重倒即可。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadMap, compile, build } from './navsim/world.mjs'
import { play, sum } from './navsim/run.mjs'

const here = (f) => new URL(f, import.meta.url)
const map = loadMap(here('navsim/sites.json.gz')), scenes = JSON.parse(readFileSync(here('navsim/scenes.json')))
const make = compile(readFileSync(here('../../../index.html'), 'utf8'))
const rows = scenes.map((s) => play(map, make, s, { steps: 600 }))

test('追擊不被石頭、柵欄、攤位、牆角卡住（修前同一批場地共卡 82 秒）', () => {
  const t = sum(rows)
  assert.ok(t.stall < 8, '共卡住 ' + t.stall.toFixed(1) + ' 秒')
  for (const r of rows) assert.ok(r.stall < 5, `${r.tag} ${r.sp} 卡住 ${r.stall.toFixed(1)} 秒`)
})
test('轉身有加減速：角速度突跳與一格反轉都很少（修前 1175 次、133 次）', () => {
  const t = sum(rows)
  assert.ok(t.spin < 300, '突跳 ' + t.spin)
  assert.ok(t.flip < 40, '一格反轉 ' + t.flip)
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
