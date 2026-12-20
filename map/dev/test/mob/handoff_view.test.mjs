// 直接跑遊戲中的跟隨端分支。位置、碰撞和命中仍由 seen 控制，測試只切換交接情境。
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const body = src.slice(src.indexOf('function cbMob('), src.indexOf('function mobHits('))
const cbMob = Function(
  'window',
  'P',
  'mobFlash',
  'separateLocalHero',
  'const skillFX=null;' + body + '\nreturn cbMob',
)(
  {},
  { X: 0, Y: 0 },
  () => {},
  (m) => m.sep++,
)
function wolf() {
  return {
    X: 1,
    Y: 1,
    cb: { mcd: {}, immune: 0 },
    g: { visible: true },
    views: 0,
    sep: 0,
    net: {
      gen: 1,
      follow: true,
      seen: false,
      view(m) {
        m.views++
      },
    },
  }
}
function frame(m, visible = true) {
  m.g.visible = visible
  assert.equal(cbMob(m, 0.05), true)
  return m.g.visible
}

test('同代交接保留外觀，不使用舊快照命中或推擠玩家', () => {
  const m = wolf()
  assert.equal(frame(m), false)
  m.net.seen = true
  assert.equal(frame(m), true)
  m.net.seen = false
  assert.equal(frame(m), true)
  assert.equal(frame(m), true)
  assert.equal(m.net.seen, false)
  assert.deepEqual([m.views, m.sep], [1, 1])
  m.net.seen = true
  assert.equal(frame(m), true)
  assert.deepEqual([m.views, m.sep], [2, 2])
})

test('初次進房、換代或距離剔除不顯示舊模型', () => {
  const m = wolf()
  assert.equal(frame(m), false)
  m.net.seen = true
  frame(m)
  m.net.seen = false
  assert.equal(frame(m, false), false)
  m.net.gen++
  assert.equal(frame(m), false)
})

test('原主控交棒後保留同代外觀，單人首次加入不沿用本機位置', () => {
  for (const solo of [false, true]) {
    const m = wolf()
    m.cb.st = 'dead'
    m.cb.t = 0
    m.net.follow = false
    m.net.solo = () => solo
    m.net.target = () => null
    assert.equal(frame(m), true)
    m.net.follow = true
    assert.equal(frame(m), !solo)
    assert.deepEqual([m.views, m.sep], [0, 0])
  }
})

// 正常場第 114 號在交棒當幀已從 wind 跨入 strike，接手者傳回同一招的 wind。
// 近景動畫用 la 的物件身分決定要不要回到 off，這裡讓真正的遠端轉場函式重播該順序。
import { createMobView } from '../../../mp/mobview.mjs'
const animSrc = src.slice(src.indexOf('function mobAnim('), src.indexOf('function hideTel('))
const mobAnim = Function(animSrc + '\nreturn mobAnim')()
const fx = createMobView({ mobAnim, hideTel() {}, freePack() {}, P: { X: 0, Y: 0 }, sfx() {} })
for (const state of ['strike', 'recover']) {
  test('同一個啃咬從 ' + state + ' 收到前搖時不中斷，換招或重生照常播放', () => {
    const m = wolf()
    m.net.follow = false
    m.net.attack = 1
    m.acts = {}
    m.cb = { st: 'wind', mv: 'wolf_snap', moves: { wolf_snap: { clip: 'wolf_snap', off: 0.1 } }, hp: 274, max: 332 }
    mobAnim(m, 'wolf_snap', 0.1, true, 1, 0.1)
    const original = m.la
    m.net.follow = true
    m.cb.st = state
    fx.transition(m, 'wind', state)
    assert.equal(m.la, original)
    m.net.attack++
    fx.transition(m, 'wind', state)
    assert.notEqual(m.la, original)
    const second = m.la
    m.net.gen++
    fx.transition(m, 'wind', state)
    assert.notEqual(m.la, second)
  })
}
