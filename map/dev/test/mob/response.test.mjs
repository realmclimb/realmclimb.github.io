import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
function section(a, b) {
  const start = src.indexOf(a),
    end = src.indexOf(b, start)
  assert.ok(start >= 0 && end > start)
  return src.slice(start, end)
}
test('剛收到仇恨時，目標離開、死亡或主控找不到目標都不能卡在遊走', () => {
  const world = { window: {}, P: { X: 0, Y: 0 }, CB: {}, mobFlash() {}, hopCheck() {}, CAPS: {}, mobCry() {}, mobVoice() {} }
  // 12-21：gait3／shy（野鹿、岩羊共用的判斷）定義在 cbMob 外面
  const step = runInNewContext(section('const gait3=', '\n') + section('const LEASH=', '// ---------- 小工具') + section('function cbMob(m,dt)', 'function mobHits(') + ';cbMob', world)
  for (const sp of ['wolf', 'boar', 'deer', 'lynx']) {
    for (const gap of [44.99, 45, 110]) {
      const m = {
        sp,
        X: gap,
        Y: 0,
        cb: {
          agg: true,
          st: 'roam',
          capW: 0,
          capT: 10,
          immune: 0,
          mcd: {},
          timid: sp === 'deer',
          startled: sp === 'deer',
        },
      }
      assert.equal(step(m, 1 / 30), gap < 45)
      assert.equal(m.cb.agg, gap < 45)
      assert.equal(m.cb.st, gap < 45 ? 'chase' : 'roam')
    }
  }
  const m = {
    X: 2,
    Y: 0,
    cb: { agg: true, st: 'roam', capW: 0, capT: 10, immune: 0, mcd: {}, hostile: true, aggro: 8 },
  }
  world.CB.dead = true
  assert.equal(step(m, 1 / 30), false)
  world.CB.dead = false
  m.net = { target: () => null }
  m.cb.agg = true
  assert.equal(step(m, 1 / 30), false)
  m.net.target = () => ({ X: 5, Y: 0, remote: true })
  assert.equal(step(m, 1 / 30), true)
})

test('進場前三秒的第一次警戒音不被當成重複播放', () => {
  let now = 0
  const events = []
  const cry = runInNewContext(section('const CRY_T=', 'function mobWind(') + ';mobCry', {
    P: { X: 0, Y: 0 },
    GMON: {},
    performance: { now: () => now },
    rca: (key) => events.push(key),
  })
  for (now of [0, 1, 2999, 3000]) cry({ X: 5, Y: 0, sp: 'wolf' })
  assert.deepEqual(events, ['growl/wolf', 'growl/wolf'])
})

test('窄縫不能轉身或後退時，沿唯一可走的正前方離開', () => {
  const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  const choose = runInNewContext(
    page.slice(page.indexOf('function roamTarget('), page.indexOf('function stepMobs(')) + ';roamTarget',
    {
      P: { X: 10, Y: 10 },
      waterAt: () => -1,
      mobSupport: () => 0,
      slopeAt: () => 0,
      mobFree: (x, y, m, h) => h === 0 && x === 0 && y >= 0,
    },
  )
  const m = { X: 0, Y: 0, r: 1, head: 0, turnBlocked: true, avoid: true }
  assert.equal(choose(m, true), true)
  assert.deepEqual([m.tx, m.ty, m.turnBlocked, m.avoid], [0, 3, false, false])
})

test('同一出生群只保留一個休息名額，異群、隱藏和遠端不佔用', () => {
  const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  const m = { sp: 'wolf', hx: 10, hy: 2, st: 'idle', t: 4.5 }
  const other = { ...m, restFor: 0.6, cb: { st: 'roam' } }
  const pause = runInNewContext(
    page.slice(page.indexOf('function roamPause('), page.indexOf('function restLook(')) + ';roamPause',
    { MOBS: [m, other] },
  )
  assert.equal(pause(m), 0)
  for (const change of [
    { sp: 'deer' },
    { hx: 20 },
    { hide: true },
    { net: { follow: true } },
    { cb: { st: 'chase' } },
    { st: 'walk' },
  ]) {
    const saved = { ...other }
    Object.assign(other, change)
    assert.ok(pause(m) + (Math.PI - 0.6) / 1.2 < 3)
    assert.equal(pause(m), 0.8)
    other.net = undefined
    other.hide = false
    Object.assign(other, saved)
  }
  assert.equal(pause(m), 0)
})

test('連續轉向共用停步時間，只有安全的出口才會提前結束等待', () => {
  const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  let front = false,
    back = false
  const exit = runInNewContext(
    page.slice(page.indexOf('function roamExit('), page.indexOf('function restLook(')) + ';roamExit',
    {
      roamClear: () => front,
      roamStep: () => back,
      fade() {},
    },
  )
  const m = { X: 0, Y: 0, st: 'idle', spec: { clips: ['idle', 'walk'] }, head: 0 }
  for (let j = 0; j < 100; j++) exit(m, true, 1 / 30)
  assert.equal(m.st, 'idle')
  front = true
  for (let j = 0; j < 8; j++) exit(m, true, 1 / 30)
  assert.deepEqual([m.st, m.tx, m.ty], ['walk', 0, 3])
  m.Y = 0.02
  exit(m, true, 1 / 30)
  assert.equal(m.stillT, 0)
  front = false
  back = true
  for (let j = 0; j < 78; j++) exit(m, true, 1 / 30)
  assert.equal(m.back, undefined)
  for (let j = 0; j < 10; j++) exit(m, true, 1 / 30)
  assert.equal(m.back, 0.5)
})
