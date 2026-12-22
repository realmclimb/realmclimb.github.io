// 直接執行正式遊走、輪攻與配樂判定，測試不另寫一份近似公式。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { createMobSync } from '../../../mp/mobsync.mjs'

const combat = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const map = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
function part(a, b, src = combat) {
  const i = src.indexOf(a), j = src.indexOf(b, i)
  assert.ok(i >= 0 && j > i, a)
  return src.slice(i, j)
}

test('遊走沿途檢查水面、陡坡和薄牆，能走下坡與橋面', () => {
  let water = -10, bridge = false, wall = false
  const m = { X: 0, Y: 0, head: 0, r: 1 }
  const [step, clear] = runInNewContext(part('function roamClear(', 'function stepMobs(', map) +
    ';[roamStep,roamClear]', {
    P: { X: 10, Y: 10 }, gridH: x => x, slopeAt: x => Math.abs(x) < .2 ? .9 : .1,
    waterAt: () => water, mobSupport: x => bridge ? 2 : x, mobFree: (x, y) => !wall || y >= .1,
  })
  assert.equal(step(m, .05, 0, true), false)
  assert.equal(step(m, -.05, 0, true), true)
  m.X = -.25
  assert.equal(step(m, -.19, 0, true), false)
  water = 1
  assert.equal(step(m, -.3, 0, true), false)
  bridge = true
  assert.equal(step(m, -.3, 0, true), true)
  wall = true
  assert.equal(clear(m, 0), false)
  wall = false
  assert.equal(clear(m, 0), true)
})

function animal(waitT, x = 2) {
  return { X: x, Y: 0, head: -Math.PI / 2, g: { visible: true },
    cb: { st: 'chase', hp: 10, agg: true, waitT, cd: 0, moves: { bite: { min: 1, max: 3 } }, mcd: {} } }
}

test('輪攻只排能出招的本機追兵，差 1.5 秒才有優先權，受阻即放行，遠端獨立', t => {
  const a = animal(5), b = animal(3.5), c = animal(3.51)
  const other = animal(99, 2.9), follower = animal(99), cool = animal(99), wall = animal(99)
  globalThis.window = {}
  t.after(() => { delete globalThis.window })
  const room = { peerId: 'a', connected: () => true, peers: () => [], presence(p) { this.mv = p.mv } }
  const P = { X: 0, Y: 0 }
  other.sp = a.sp = 'wolf'
  const sync = createMobSync(room, { MOBS: [a, other], P, CB: { mode: true } })
  sync.tick(1)
  room.peers = () => [{ peer: 'b', presence: { g: 'm1', mv: room.mv, b72: [1, 0, 1, 0], s: [5, 0] } }]
  sync.tick(1)
  assert.ok(!a.net.target(a).remote)
  const remote = other.net.target(other)
  assert.ok(remote.remote)
  follower.net = { follow: true }
  cool.cb.mcd.bite = 2
  wall.wall = true
  // 12-21：shy／gait3（野鹿、受驚岩羊的共用判斷）定義在這兩段外面
  const api = runInNewContext(part('const gait3=', '\n') + part('let PACK=', 'function mobInit(') +
    part('const moveOptions=', 'function placeTel(') + part('function takePack(', 'function alertDeer(') +
    ';({pick:()=>{packPick();return PACK_NEXT},packReady,takePack,freePack})', {
    motion: null, // 此案例只驗證 anim=v1 的輪攻
    MOBS: [b, c, other, follower, cool, wall, animal(99, .2), animal(99, 3.1), a],
    P, ang: n => n, chaseClear: m => !m.wall, shortMove: () => null,
    AI: { packGap: .5 }, performance: { now: () => 100 }, Math: { abs: Math.abs,
      hypot: Math.hypot, atan2: Math.atan2, PI: Math.PI, random: () => assert.fail('預選不應抽招') },
  })
  assert.equal(api.pick(), a)
  assert.equal(a.cb.aimKey, undefined)
  assert.equal(api.packReady(b), false)
  assert.equal(api.packReady(c), true)
  assert.equal(api.packReady(other, remote), true)
  assert.equal(api.pick(), null)
  assert.equal(api.packReady(b), true)
  api.takePack(other, remote)
  assert.equal(api.packReady(a), true)
  assert.equal(api.packReady(other, remote), false)
  api.takePack(a)
  api.freePack(other)
  assert.equal(remote.next, 600)
  assert.equal(api.packReady(a), false)
  assert.equal(api.packReady(other, { remote: true }), true)
})

test('收劍時仍有追兵就續播，最後一隻倒下當格清計時，遠端目標與登場中的夜鉤猞不攔截', () => {
  const a = animal(0), b = animal(0), elite = animal(0, 40)
  elite.sp = 'lynx'
  elite.cb.introT = 1
  const CB = { fightT: 2.5, blade: { p: 0, dir: 0 } }
  const noop = () => {}
  const [die, calm, boss] = runInNewContext(part('const gait3=', '\n') + part('function fightNow()', 'let laiteIn=') +
    part('function lastFoe(', 'const FTONE=') + ';[mobDie,fightCalm,eliteFight]', {
    MOBS: [a, b, elite], P: { X: 0, Y: 0 }, CB, growKill: noop, mobVoice: noop, hideTel: noop,
    freePack: noop, mobAnim: noop, rca: () => true,
  })
  a.cb.death = b.cb.death = ['a', 'b']
  die(a)
  assert.equal(CB.fightT, 2.5)
  assert.equal(calm(), false)
  assert.equal(boss(), false)
  b.net = { focus: { remote: true } }
  assert.equal(calm(), true)
  delete b.net
  CB.blade.p = 1
  die(b)
  assert.equal(CB.fightT, 0)
  elite.cb.introT = 0
  assert.equal(boss(), true)
  elite.cb.returning = true
  assert.equal(boss(), false)
})

test('等待輪攻的繞行點在 30、60、144 Hz 都超過停步門檻，貼樹久候啟用尋路', () => {
  const c = { orbit: 4.6, waitT: 0, speed: 6.6 }
  const m = { X: 0, Y: c.orbit, v1: 0 }
  let next, route
  const step = runInNewContext('(dt,focus)=>{' + part('const R=c.orbit,', 'if(!(c.holdT>0))if(') + '}', {
    c, m, A: { X: 0, Y: 0 }, d: c.orbit, want: 2, chaseClear: () => true,
    mobMoveTo: (_, xdt, x, y) => { next = Math.hypot(x - m.X, y - m.Y) },
    navFollow: (_, x, y, dt, orbit) => { route = orbit }, navMove() {},
  })
  for (const hz of [30, 60, 144]) {
    next = 0
    step(1 / hz)
    assert.ok(next > .05)
  }
  c.waitT = 2
  step(1 / 60, { remote: true })
  assert.equal(route, undefined)
  step(1 / 60)
  assert.equal(route, true)
})
