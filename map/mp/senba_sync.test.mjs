// 雙客戶端交換完整的 presence 副本。實際跑紙鶴、主控選舉、死亡／擊殺掛鉤與背包入帳。
// 畫面、儲存及網路用記憶體替身，兩邊刻意用同一施放號，以驗證不會合併不同玩家。
import test from 'node:test'
import { execFileSync, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as V from '../dev/game/stats_v2.mjs'
import { createInventory } from '../dev/game/inventory.mjs'
import { rollKill, grant } from '../dev/game/loot.mjs'
import { directRow } from './stagger_sync.mjs'
import { createMobSync } from './mobsync.mjs'

const js = readFileSync(new URL('../dev/combat/combat.js', import.meta.url), 'utf8')
const block = (a, b) => js.slice(js.indexOf(a), js.indexOf(b, js.indexOf(a)))
const hooks = [
  block('const DEMO_EXP_K=', '\n'),
  block('function growCalc(', 'function growFx('),
  block('function growExp(', '\n'),
  block('const v2Def=', '// ---- 僵直條畫面'),
  block('const LEASH=', '// ---------- 小工具'),
  block('function hitMob(', 'function impact('),
  block('function skillHit(', '// 技能列（畫面下方）'),
  block('function mobStagger(', '\n'),
  block('function cbMob(', 'function mobHits('),
  block('function cbMobBody(', '// 12-14 Codex #4'),
  block('function v2Orbs(', '// ---- 〈千羽迴信〉'),
  block('function growKill(', '\n//'),
  block('function mobDie(', '\n'),
  block('// ---- 〈千羽迴信〉', '// 給任務系統、介面用'),
  block('const ENCH=', 'const enchEl='),
  block('function enchVisual(', '\n'),
  block('{const base=hitMob;', '{const base=skillHit;'),
  'v2Setup(); CRANE={launch(){}}; ({run(s,dt){SEN=s;return SV2.senbaStep(s,dt,SW)},EN, hitMob, skillHit, cbMobBody, stagger:mobStagger, mobDie, shield:(m,x,y)=>townShield(m,false,x,y), inTown:(x,y)=>townGap(x,y)<0, reward:growKill, senbaHit:v2SenbaFx, senbaBurst:v2SenbaBurst, sw:SW})',
].join('\n')
const nop = () => {}
function pair(t, specs, versions = [true, true], receiver = createMobSync, sender = createMobSync) {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  globalThis.window = {}
  const clients = []
  function client(id, statsV2) {
    const MOBS = specs.map(([hp, X = 1, sp = 'boar']) => ({
      sp,
      X,
      Y: 0, g:{position:{x:X,y:0,z:0}},
      head: 0,
      cb: { lv: 3, hp, max: hp, st: 'roam', death: ['a', 'b'], moves: {}, mcd: {}, capW: 0, immune: 0, vx: 0, vy: 0 },
    }))
    const P = { X: 0, Y: 0 },
      CB = { shake: 0, stats: { hits: 0 }, mode: true },
      win = {}
    const inv = createInventory({ store: null })
    const rewards = { exp: [], kills: 0, rolls: 0, loot: 0 }
    const GROW = { lv: 3, core: V, kc: {}, st: V.baseStats(), exp: 0, pts: 20, orb: 0, orbR: 0 }
    win.dispatchEvent = (e) => {
      assert.equal(e.type, 'rc:kill')
      rewards.kills++
      const { sp, lv, elite } = e.detail
      const { gold, items } = rollKill(sp, lv, elite, 1, () => 0)
      grant(inv, gold, items)
      rewards.loot++
    }
    const log = []
    const ctx = {
      __cast20:globalThis.__cast20,
      Math: Object.assign(Object.create(Math), { random: () => .99 }),
      AI: { big: .25 }, GEAR: { crit: 0, heavy: 1, dmg: 1 }, FEEL: {}, wearBonus: {},
      impact: nop, flash: nop, skillFX: null, gait3: () => false, shy: () => false, mobFlash: nop, hopCheck: nop, noteWhiff: nop, outOfBush: nop, goodMove: (m, k) => k, bodyFix: nop, CAPS: {},
      window: win,
      performance,
      CustomEvent,
      P,
      CB,
      GROW,
      SV2: {
        ...V,
        rollOrbs(elite, luck) {
          rewards.rolls++
          return V.rollOrbs(elite, luck, () => 0)
        },
      },
      GMON: { boar: ['boar', 0], lynx: ['tiger', 1] },
      growFx: (r) => rewards.exp.push(r.add),
      growSave: () => true,
      growStats: () => GROW.st, // 0.17：天賦球掉落用有效幸運（含外觀）
      growHud: nop,
      toast: nop,
      SK: {},
      SK_FX: {},
      SKW_TABS: [],
      cbEnemies: () => MOBS.filter((m) => m.cb.st !== 'dead'),
      bodyR: () => 0,
      D: { v2: V.derive(V.baseStats(), 3).v2 },
      growLvDeal: () => 1,
      mobVoice: nop,
      lastFoe: () => false,
      hideTel: nop,
      freePack: nop,
      mobAnim: nop,
      rca: nop,
      sfx: nop,
      hitPoint: () => ({
        clone() {
          return this
        },
        add: nop,
      }),
      MOBS, scene: {}, hero: {position:{}}, THREE: { Vector3: class {} },
      burst: nop,
      lockOk: () => true,
      dmgNum: (_, d) => log.push(+d),
      ringFx: nop,
      // 同步測試用無障礙平地，推力衰減走 cbMobBody。
      mobSweep(m,x,y){
        const d=Math.hypot(x-m.X,y-m.Y)
        m.X=x;m.Y=y
        return d
      },
      gridH: nop,
      E: nop,
    }
    const game = runInNewContext(hooks, ctx)
    const p = { id, MOBS, log, P, CB, win, game, rewards, inv, GROW, online: true, presence: { g: 'm1', s: [0, 0] } }
    const room = {
      peerId: id,
      connected: () => p.online,
      onConnection: (cb) => {
        p.link = (on) => {
          p.online = on
          cb(on)
        }
      },
      onPeers(cb){p.deliver=()=>cb(room.peers())},
      peers: () => clients.filter((o) => o !== p && o.online).map((o) => ({ peer: o.id, presence: structuredClone(o.presence) })),
      presence: (patch) => Object.assign(p.presence, structuredClone(patch)),
    }
    p.build = (points, total = points) => {
      GROW.st = { ...V.baseStats(), str: 5 + points, end: 5 + total - points }
      ctx.D = V.derive(GROW.st, 3)
    }
    p.build(0)
    p.fire = () => {
      game.EN.on = 'fire'
      p.light()
    }
    p.skill = (kind = 'quake') => game.skillHit(MOBS[0], 10, { kind, strong: 1 })
    p.light = (code = 0) => game.hitMob(MOBS[0], { code, A: {}, k: 1, dmg: 10 }, 1, 0)
    const world = { ...game, MOBS, CB, P, statsV2, hitPoint: ctx.hitPoint, burst: nop, dmgNum: ctx.dmgNum,
      strikeNumber: (m, d) => log.push(d), freePack: nop, adopt: nop, hideTel: nop, mobAnim: nop }
    window.document = {
      hidden: false,
      addEventListener(event, cb) {
        if (event === 'visibilitychange')
          p.hide = (hidden) => {
            this.hidden = hidden
            cb()
          }
      },
    }
    p.sync = win.__mobSync = (id === 'b' ? receiver : sender)(room, world)
    p.shoot = (i, m = MOBS[0], d = 10, seq = 1) => p.sync.crane(seq, { i, m, gen: m.net?.gen }, d)
    p.run = game.run
    clients.push(p)
    return p
  }
  function tick(n = 1) {
    for (let i = 0; i < n; i++) {
      now += 110
      for (const p of clients) if (p.online) p.sync.tick(0.11)
    }
  }
  const a = client('a', versions[0]),
    b = client('b', versions[1])
  tick(35)
  return { a, b, tick, client, hp: () => clients.map((p) => p.MOBS.map((m) => m.cb.hp)) }
}

function earned(p, count) {
  const loot = rollKill('boar', 3, false, 1, () => 0)
  assert.equal(p.inv.P.gold, loot.gold * count)
  for (const [key, n] of loot.items) assert.equal(p.inv.count(key), n * count)
  assert.equal(p.GROW.kc.boar || 0, count)
  assert.equal(
    p.GROW.exp,
    p.rewards.exp.reduce((sum, x) => sum + x, 0),
  )
  assert.equal(p.GROW.orb, count)
  assert.equal(p.GROW.orbR, 0) // 0.17 稀有天賦球關閉
  assert.deepEqual(p.rewards, {
    exp: Array.from({ length: count }, (_, i) => Math.round(V.killExp(V.monStats('boar', 3, false).exp, 3, 3, i, false) * 1.25)),
    kills: count,
    rolls: count,
    loot: count,
  })
}

for (const side of ['a', 'b'])
  test(side + ' 只用千羽：逐擊、中心及側邊爆裂各入帳，重送不重領', (t) => {
    const arena = pair(t, [[192], [80, 5], [192, 5.01]])
    const { a, b, tick, hp } = arena,
      caster = arena[side]
    assert.equal(a.sync.host, 'a')
    assert.equal(b.sync.host, 'a')
    const s = V.senbaStart()
    for (let i = 0; i < 28; i++) {
      caster.run(s, 0.1)
      tick()
    }
    tick(10)
    assert.deepEqual(hp(), [
      [0, 0, 192],
      [0, 0, 192],
    ])
    assert.deepEqual(caster.log, [30, 30, 30, 30, 80, 80])
    for (const p of [a, b]) {
      assert.equal(p.MOBS[0].net.book.get(side), 200)
      assert.equal(p.MOBS[1].net.book.get(side), 80)
      earned(p, p === caster ? 2 : 0)
    }
    assert.equal(caster.MOBS[0].net.mine, 200)
    assert.deepEqual(caster.presence.d72, [])
  })

test('兩人同號同放各自第四次才爆，主控用本機 4 m 邊界決定名單，跟隨端不重掃', (t) => {
  const { a, b, tick, hp } = pair(t, [[240], [160, 5], [160, 5.01]])
  for (let i = 0; i < 3; i++) {
    a.shoot(i)
    b.shoot(i)
    tick(2)
  }
  assert.deepEqual(hp(), [
    [180, 160, 160],
    [180, 160, 160],
  ])
  b.MOBS[1].X = 6
  b.MOBS[2].X = 4
  b.shoot(3)
  tick()
  a.shoot(3)
  tick(8)
  assert.deepEqual(hp(), [
    [0, 0, 160],
    [0, 0, 160],
  ])
  for (const p of [a, b]) {
    earned(p, 2)
    assert.equal(p.MOBS[0].net.mine, 120)
    assert.equal(p.MOBS[1].net.mine, 80)
    assert.deepEqual(p.log, [10, 10, 10, 10, 80, 80])
  }
})

test('三擊交棒，第四擊爆裂後重連、原封包重送與反向交棒不重扣，普通傷害可繼續入帳', (t) => {
  const { a, b, tick, hp } = pair(t, [[150], [80, 4]])
  for (let i = 0; i < 3; i++) b.shoot(i)
  tick(3)
  const old = structuredClone(b.presence.sc72)
  a.link(false)
  b.shoot(3)
  tick(3)
  assert.equal(b.sync.host, 'b')
  assert.deepEqual(hp()[1], [30, 0])
  a.link(true)
  tick(34)
  assert.equal(a.sync.host, 'b')
  assert.deepEqual(hp(), [
    [30, 0],
    [30, 0],
  ])
  b.link(false)
  tick(2)
  assert.equal(a.sync.host, 'a')
  b.link(true)
  tick(3)
  b.presence.sc72 = old
  tick(10)
  assert.deepEqual(hp(), [
    [30, 0],
    [30, 0],
  ])
  b.MOBS[0].net.hit(30, 1, 0, 0, 0, 0, false)
  a.MOBS[0].X = 200 // 略過純視覺的遠端普攻特效
  tick(5)
  assert.deepEqual(hp(), [
    [0, 0],
    [0, 0],
  ])
  earned(a, 0)
  earned(b, 2)
  assert.equal(a.MOBS[0].net.book.get('b'), 150)
  assert.deepEqual(b.presence.d72, [[0, 1, 30]])
})

test('短斷期間跟隨端尚未送出的第 4 隻，重連後只爆裂一次', (t) => {
  const { a, b, tick, hp } = pair(t, [[120], [80, 4]])
  for (let i = 0; i < 3; i++) b.shoot(i)
  tick(3)
  b.link(false)
  b.shoot(3)
  tick(5)
  b.link(true)
  tick(20)
  assert.equal(b.sync.host, 'a')
  assert.deepEqual(hp(), [
    [0, 0],
    [0, 0],
  ])
  earned(a, 0)
  earned(b, 2)
})

test('換代清掉命中計數，舊封包與飛行中換代的紙鶴都不能命中新生野獸', (t) => {
  const { a, b, tick, hp } = pair(t, [[200]])
  for (let i = 0; i < 3; i++) b.shoot(i)
  tick(3)
  b.shoot(3)
  const s = V.senbaStart()
  b.run(s, 0.61)
  const m = a.MOBS[0]
  m.net.respawn()
  m.cb.hp = 200
  tick(4)
  b.run(s, 0.31)
  assert.deepEqual(hp(), [[200], [200]])
  b.shoot(4)
  tick(4)
  assert.deepEqual(hp(), [[190], [190]])
  assert.deepEqual(b.log, [10, 10, 10, 10])
})

for (const versions of [
  [true, false],
  [false, true],
])
  test('舊、新分頁雙向隔離 ' + versions, (t) => {
    const { a, b, tick, hp } = pair(t, [[192]], versions)
    for (const p of [a, b]) {
      assert.equal(p.sync.host, p.id)
      assert.equal(p.presence.mv, p.sync.crane ? 15 : 13) // 水豚同步版，含逐擊的協定另加 2
      p.MOBS[0].cb.hp -= 11
      p.MOBS[0].net.hit(11, 1, 0, 0, 0, 0, true)
      p.sync.crane && p.shoot(0)
    }
    tick(8)
    assert.deepEqual(hp(), versions[0] ? [[171], [181]] : [[181], [171]])
    for (const p of [a, b]) {
      assert.equal(p.MOBS[0].net.book.size, 1)
      assert.equal(p.MOBS[0].net.follow, false)
      assert.deepEqual(p.presence.w72, [])
    }
  })

test('多目標分開累積，第三爆上限、封包重送、新施放清零', (t) => {
  const { a, b, tick, hp } = pair(t, [[900], [900, 8]])
  for (let i = 0; i < 12; i++) b.shoot(i, b.MOBS[i < 8 ? i % 2 : 0])
  tick(5)
  assert.deepEqual(hp(), [
    [660, 780],
    [660, 780],
  ])
  assert.equal(b.log.filter((x) => x === 80).length, 3)
  const first = b.presence.sc72
  b.shoot(0, b.MOBS[0], 10, 2)
  tick(3)
  b.presence.sc72 = first
  tick(3)
  assert.deepEqual(hp(), [
    [650, 780],
    [650, 780],
  ])
  assert.equal(a.MOBS[0].net.book.get('b'), 250)
})

for (const privateFirst of [true, false])
  test('私有夜鉤猞與共享野豬互相波及，不扣旁觀者私有生命 ' + privateFirst, (t) => {
    const { a, b, tick } = pair(t, [
      [300, privateFirst ? 3 : 1],
      [300, privateFirst ? 1 : 3, 'lynx'],
    ])
    const s = V.senbaStart()
    for (let i = 0; i < 28; i++) {
      b.run(s, 0.1)
      tick()
    }
    tick(4)
    assert.equal(a.MOBS[1].cb.hp, 300)
    assert.equal(b.MOBS[1].cb.hp, privateFirst ? 100 : 220)
    assert.equal(a.MOBS[0].cb.hp, privateFirst ? 220 : 100)
    assert.equal(b.MOBS[0].cb.hp, a.MOBS[0].cb.hp)
  })

test('雙端實際房間序列化：丟掉首次要求，後續累計補齊，重送完整快照只領一次', async (t) => {
  const { createRoom } = await import('./room.js')
  let now = 10000,
    dropped = false,
    replayed = false
  const timers = new Map(),
    bus = {},
    clients = []
  t.mock.method(performance, 'now', () => now)
  globalThis.window = {}
  for (const id of ['a', 'b']) {
    const dest = id === 'a' ? 'b' : 'a'
    const room = createRoom({
      peerId: id,
      getUid: async () => id,
      now: () => now,
      random: () => 0,
      setTimeout(fn, ms) {
        const key = Symbol()
        timers.set(key, { fn, at: now + ms })
        return key
      },
      clearTimeout: (key) => timers.delete(key),
      transport: async () => ({
        name: 'ws',
        graceMs: 0,
        start(h) {
          bus[id] = h
        },
        destroy() {},
        bye() {},
        send(type, payload) {
          if (id === 'b' && payload.d?.sc72 && !dropped) {
            dropped = true
            return true
          }
          const copy = JSON.stringify(payload)
          bus[dest].message(type, JSON.parse(copy))
          if (payload.d?.w72?.[0]?.[5] === 0) {
            replayed = true
            bus[dest].message(type, JSON.parse(copy))
          }
          return true
        },
      }),
    })
    t.after(() => room.destroy())
    const m = { sp: 'boar', X: 1, Y: 0, head: 0, cb: { hp: 120, max: 120, st: 'roam', moves: {}, mcd: {} } }
    let rewards = 0
    const sync = createMobSync(room, {
      MOBS: [m],
      CB: {},
      P: { X: 0, Y: 0 },
      statsV2: true,
      freePack: nop,
      hideTel: nop,
      adopt: nop,
      mobAnim: nop,
      mobDie(v) {
        v.cb.st = 'dead'
        if (v.net.credit() === 1) rewards++
      },
      reward() {
        rewards++
      },
    })
    clients.push({ room, sync, m, earned: () => rewards })
    room.presence({ g: 'm1', s: [0, 0] })
  }
  await new Promise((resolve) => setImmediate(resolve))
  for (const h of Object.values(bus)) {
    h.status(true)
    h.members(['a', 'b'].map((peer) => ({ peer, uid: peer })))
  }
  const [a, b] = clients
  function advance(ms) {
    for (let i = 0; i < ms; i += 10) {
      now += 10
      for (const p of clients) p.sync.tick(0.01)
      for (const [key, job] of [...timers]) if (job.at <= now && timers.delete(key)) job.fn()
    }
  }
  advance(4500)
  assert.equal(b.sync.host, 'a')
  for (let i = 0; i < 4; i++) {
    b.sync.crane(1, { i, m: b.m, gen: 1 }, 10)
    advance(600)
  }
  advance(4000)
  assert.ok(dropped && replayed)
  assert.deepEqual(
    clients.map((p) => [p.m.cb.hp, p.m.net.book.get('b'), p.earned()]),
    [
      [0, 120, 0],
      [0, 120, 1],
    ],
  )
})

test('主控最後一擊還沒等到網路更新就切到背景，接手者先結算再把擊殺資格交還施放者', (t) => {
  const { a, b, tick, hp } = pair(t, [[120], [80, 4]])
  for (let i = 0; i < 3; i++) a.shoot(i)
  tick(3)
  a.shoot(3)
  a.hide(true)
  tick(5)
  assert.equal(b.sync.host, 'b')
  assert.deepEqual(hp()[1], [0, 0])
  a.hide(false)
  tick(5)
  assert.deepEqual(hp(), [
    [0, 0],
    [0, 0],
  ])
  earned(a, 2)
  earned(b, 0)
})

const close = (v, expected) => assert.ok(Math.abs(v - expected) < 1e-9, v + ' ≠ ' + expected)
test('v9 同步普攻及技能按出手者實投入帳，失包重送，破條後下一刀才必暴', (t) => {
  const { a, b, tick, hp } = pair(t, [[192]])
  a.build(10)
  b.build(20)
  a.skill()
  b.skill()
  close(a.MOBS[0].cb.pz.v, 3.876)
  assert.equal(b.MOBS[0].cb.pz, null)
  tick()
  const first = structuredClone(b.presence.d72)
  b.presence.d72 = []
  tick(3)
  for (const p of [a, b]) close(p.MOBS[0].cb.pz.v, 3.876 + 6.02)
  b.presence.d72 = first
  tick()
  // 第一刀 13，第二刀 19，兩刀在同一封包，出手者尚未收到破條快照。
  b.light()
  b.light()
  tick(4)
  assert.deepEqual(hp(), [[140], [140]])
  for (const p of [a, b]) {
    const { net, cb } = p.MOBS[0]
    assert.equal(net.book.get('b'), 42)
    close(cb.pz.stun, .35 + (9.896 + 1.505 - 10) / 10)
    close(cb.stagD, cb.pz.stun)
    assert.equal(cb.pz.v, 10)
    assert.deepEqual(p.log.slice(-2), [13, 19])
  }
  assert.equal(b.MOBS[0].net.outgoing, null)
})

test('v9 交棒承接破綻，舊主重連只讀當代，過期快照與舊命中不得跨代', (t) => {
  const { a, b, tick, hp } = pair(t, [[192]])
  a.build(20)
  a.skill()
  a.skill()
  tick(3)
  const old = structuredClone(a.presence)
  const m = b.MOBS[0]
  assert.ok(m.cb.pz.stun > 0)
  a.link(false)
  tick(2)
  assert.equal(b.sync.host, 'b')
  b.light()
  assert.equal(m.cb.hp, 157)
  b.game.cbMobBody(m, m.cb.pz.stun)
  assert.equal(m.cb.pz.half, 8)
  a.link(true)
  tick(5)
  assert.equal(a.sync.host, 'b')
  assert.equal(a.MOBS[0].cb.pz.stun, 0)
  a.light()
  tick(4)
  for (const p of [a, b]) close(p.MOBS[0].cb.pz.v, 1.505 / 2)
  assert.deepEqual(hp(), [[144], [144]])
  m.net.respawn()
  Object.assign(m.cb, { hp: 192, st: 'roam' })
  tick(3)
  a.presence.d72 = old.d72
  tick(2)
  for (const p of [a, b]) {
    assert.equal(p.MOBS[0].net.gen, 2)
    assert.equal(p.MOBS[0].cb.pz, null)
  }
  a.light()
  tick(4)
  assert.deepEqual(hp(), [[179], [179]])
})

test('v9 千羽中心按比例一次，波及只重置，恢復減半，交棒及重播均不追加', (t) => {
  const { a, b, tick } = pair(t, [[700], [700, 5], [700, 5.01]])
  for (const m of a.MOBS) m.cb.pz = { ...V.poiseNew(m.sp), idle: 2 }
  b.build(20)
  for (let i = 0; i < 4; i++) b.shoot(i)
  tick(4)
  for (const p of [a,b]) {
    assert.deepEqual(p.MOBS.map(m => m.cb.pz.v), [4, 0, 0])
    assert.deepEqual(p.MOBS.map(m => m.cb.pz.idle), [0, 0, 2])
  }
  a.MOBS[0].cb.pz.half = 2
  for (let i = 4; i < 8; i++) b.shoot(i)
  tick(4)
  const old = structuredClone(b.presence.sc72)
  a.link(false)
  tick(3)
  a.link(true)
  tick(4)
  b.presence.sc72 = old
  tick(3)
  for (const p of [a,b]) close(p.MOBS[0].cb.pz.v, 6)
  b.MOBS[0].cb.pz.half = 0
  for (let i = 8; i < 12; i++) b.shoot(i)
  tick(3)
  for (const p of [a,b]) close(p.MOBS[0].cb.pz.stun, .35)
})

test('v9 同步時用實際交戰者距離，單人開面板照常消耗破綻及恢復', (t) => {
  const { a, b, tick } = pair(t, [[192]])
  const m = a.MOBS[0], c = m.cb
  a.P.X = 11
  Object.assign(c, { st:'stag', agg:true, t:0, stagD:1, pz:{ ...V.poiseNew('boar'), v:8 } })
  a.game.cbMobBody(m, 1)
  assert.equal(m.net.focus.id, 'b')
  close(c.pz.v, 8)
  b.link(false)
  tick(2)
  a.skill()
  a.skill()
  a.skill()
  const saved = { ...c.pz }
  assert.ok(saved.stun > 0)
  c.stagD = 2 // 保持在硬直分支，獨立量破綻時鐘
  a.win.RC_MODAL = true
  a.game.cbMobBody(m, saved.stun/2)
  close(c.pz.stun, saved.stun/2)
  close(c.t, saved.stun/2)
  a.game.cbMobBody(m, saved.stun/2)
  a.game.cbMobBody(m, 1)
  close(c.pz.half, 7)
})

test('主控與跟隨端開面板仍可被鎖定，創角保護與死亡例外', (t) => {
  const { a, b, tick } = pair(t, [[192]])
  const m = a.MOBS[0]
  m.cb.agg = true
  a.P.X = 11
  globalThis.window.RC_MODAL = true
  tick(3)
  assert.equal(m.net.target(m)?.id, 'b')
  a.P.X = 1
  tick(3)
  assert.equal(m.net.target(m)?.id, 'a')
  globalThis.window.RC_SAFE = true
  tick(3)
  assert.equal(m.net.target(m), null)
  globalThis.window.RC_SAFE = false
  b.CB.dead = a.CB.dead = true
  tick(3)
  assert.equal(m.net.target(m), null)
})

test('v9 跟隨端未確認即斷線，再補刀、重連、重送、擊殺只結算一次', (t) => {
  const { a, b, tick, hp } = pair(t, [[36]])
  b.build(20)
  b.light()
  b.link(false)
  b.light()
  b.link(true)
  tick(6)
  assert.deepEqual(hp(), [[10], [10]])
  for (const p of [a,b]) close(p.MOBS[0].cb.pz.v, 3.01)
  b.light()
  tick()
  const packet = structuredClone(b.presence.d72)
  tick(5)
  b.presence.d72 = packet
  tick(6)
  assert.deepEqual(hp(), [[0], [0]])
  for (const p of [a,b]) {
    assert.equal(p.MOBS[0].cb.pz, null)
    earned(p, p === b ? 1 : 0)
  }
})

test('v9 同代舊快照不得覆蓋已到期破綻，30 Hz 一秒當格解除', (t) => {
  const { a, b, tick } = pair(t, [[192]])
  const m = a.MOBS[0], c = m.cb
  Object.assign(c, { agg:true, st:'stag', t:0, stagD:1, pz:{ ...V.poiseNew('boar'), v:10, D:1, stun:1 } })
  tick()
  const stale = structuredClone(a.presence)
  for (let i = 0; i < 30; i++) a.game.cbMobBody(m, 1/30)
  assert.equal(c.st, 'chase')
  tick()
  Object.assign(a.presence, stale)
  b.sync.tick(.11)
  assert.equal(b.MOBS[0].cb.pz.stun, 0)
  assert.equal(b.MOBS[0].cb.pz.half, 8)
})

test('v9 跟隨端已預播 90 ms 才接手，動作與必暴仍在同一格結束', (t) => {
  const { a,b,tick } = pair(t, [[192]])
  a.build(20)
  a.skill()
  a.skill()
  tick(3)
  const m=b.MOBS[0], c=m.cb
  m.g = { visible: false }
  m.net.view(m,.09)
  a.link(false)
  tick(2)
  close(c.stagD-c.t,c.pz.stun)
  b.game.cbMobBody(m,c.pz.stun-.01)
  assert.equal(c.st,'stag')
  b.game.cbMobBody(m,.01)
  assert.equal(c.st,'chase')
  assert.equal(c.pz.stun,0)
})

test('新版逐擊結算保留跟隨端附魔，主控和旁觀者各播一次，重送不重扣', t => {
  const actor = { enchantEl: 'fire' }, shots = []
  globalThis.RCMP = { remotes: new Map([['b', actor]]) }
  globalThis.__mpHost = { hitEnchantFX: (r, m, p, heavy) => shots.push([r === actor, m.net.follow, heavy]) }
  t.after(() => { delete globalThis.RCMP; delete globalThis.__mpHost })
  const { a, b, tick, hp, client } = pair(t, [[500]])
  client('c', true)
  tick(35)
  assert.equal(a.sync.host, 'a')
  const strike = blade => b.MOBS[0].net.hit(10, 1, 0, 0, 1, 0, false, blade, 1, 0, 0, 15)
  strike(1)
  tick(6)
  assert.deepEqual(hp(), [[490], [490], [490]])
  assert.deepEqual(shots, [[true, false, false], [true, true, false]])
  actor.enchantEl = 'ice'
  strike(2)
  strike(0)
  strike(4)
  tick(8)
  assert.deepEqual(hp(), [[460], [460], [460]])
  assert.deepEqual(shots.slice(2), [[true, false, true], [true, true, true]])
})

test('舊主控收到十欄逐擊，交棒到新版仍能帶回刀擊種類', t => {
  const { b } = pair(t, [[500]])
  const n = b.MOBS[0].net
  n.hit(10, 1, 0, 0, 1, 0, false, 3, 1, 0, 0, 15)
  const old = directRow(n, 'b', 0)[4][0]
  const blades = {}
  const next = directRow(n, 'b', 0, blades)[4][0]
  assert.equal(old.length, 10)
  assert.deepEqual(next, old)
  assert.deepEqual(blades[n.id], [n.gen, 0, 3])
})

// 直接載入審查時的舊版選主與逐擊接收器。淺層檢出缺少舊提交時仍跑十欄封包斷言。
async function oldV9(t) {
  const revision = 'f30742dce89c29c03ac810d051a4a7c9d3a94ad5'
  const opts = { cwd: new URL('.', import.meta.url), encoding: 'utf8' }
  if (['mobsync.mjs','stagger_sync.mjs'].some(name =>
    spawnSync('git', ['--no-lazy-fetch', 'cat-file', '-e', revision + ':map/mp/' + name], opts).status !== 0)) {
    t.diagnostic('缺少 f30742dc，改用新版接收器核對舊版十欄格式')
    return createMobSync
  }
  t.diagnostic('接手者載入 f30742dc 的 mobsync 與 stagger_sync')
  const source = name => execFileSync('git', ['show', revision + ':map/mp/' + name], opts)
  const url = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
  const old = url(source('stagger_sync.mjs').replace('../dev/game/stagger.mjs', new URL('../dev/game/stagger.mjs', import.meta.url).href))
  const code = source('mobsync.mjs').replace('./stagger_sync.mjs', old)
    .replaceAll(/from '(\.\/[^']+)'/g, (_, path) => "from '" + new URL(path, import.meta.url).href + "'")
  return (await import(url(code))).createMobSync
}

function fireHandoff(t, receiver = createMobSync) {
  const { a, b, client, tick, hp } = pair(t, [[500]], [true, true], receiver, receiver)
  const c = client('c', true)
  tick(35)
  assert.equal(a.sync.host, 'a')
  a.fire()
  assert.equal(a.MOBS[0].cb.hp, 488)
  a.hide(true)
  tick(6)
  assert.equal(b.sync.host, 'b')
  assert.equal(c.sync.host, 'b')
  assert.deepEqual(hp(), [[488], [488], [488]])
  return { a, b, c, tick, hp }
}

for (const legacy of [false, true]) test('同版火焰普攻後切背景，接手入帳且離線不重扣 ' + (legacy ? 'v9' : 'v15'), async t => {
  const sync = legacy ? await oldV9(t) : createMobSync
  const { a, tick, hp } = fireHandoff(t, sync)
  assert.equal(a.presence.mv, sync === createMobSync ? 15 : 9)
  assert.equal(a.presence.d72[0][4][0].length, 10)
  a.online = false
  tick(10)
  assert.deepEqual(hp(), [[488], [488], [488]])
})

test('火焰普攻後切背景，v9 不能接手 v15，也不收現版傷害', async t => {
  const legacy = await oldV9(t)
  if (legacy === createMobSync) return t.skip('缺舊版接收器')
  const { a, b, client, tick, hp } = pair(t, [[500]], [true, true], legacy)
  const c = client('c', true)
  tick(35)
  assert.equal(b.presence.mv, 9)
  assert.equal(c.sync.host, 'a')
  a.fire()
  a.hide(true)
  tick(6)
  assert.equal(b.sync.host, 'b')
  assert.equal(c.sync.host, 'c')
  assert.deepEqual(hp(), [[488], [500], [488]])
  a.online = false
  tick(10)
  assert.deepEqual(hp(), [[488], [500], [488]])
})

test('原主控火焰普攻後立即切背景，新主控與旁觀者各播一次，回前景不重播', t => {
  const actor = { enchantEl: 'fire' }, shots = []
  globalThis.RCMP = { remotes: new Map([['a', actor]]) }
  globalThis.__mpHost = { hitEnchantFX: (r, m, p, heavy) => shots.push([r === actor, m.net.follow, heavy]) }
  t.after(() => { delete globalThis.RCMP; delete globalThis.__mpHost })
  const { a, tick, hp } = fireHandoff(t)
  const once = [[true, false, false], [true, true, false]]
  assert.deepEqual(shots, once)
  a.hide(false)
  tick(6)
  assert.deepEqual(hp(), [[488], [488], [488]])
  assert.deepEqual(shots, once)
})

// 12-22 第九串 M18-1：站在城牆內打城外的野獸不算；看出手的人在哪裡，城外的人照常打。主控在城內或城外都一樣
for (const inside of ['a', 'b'])
  test('城牆內出手無效、城外照常入帳，' + (inside === 'a' ? '主控' : '跟隨端') + '在城內', (t) => {
    const { a, b, tick } = pair(t, [[1000], [1000, 5]]), who = { a, b }, out = inside === 'a' ? 'b' : 'a'
    for (const p of [a, b]) {
      for (const [i, m] of p.MOBS.entries()) Object.assign(m, { X: 484 - i, Y: 245 }), m.net && Object.assign(m.net, { goalX: 484 - i, goalY: 245 })
      Object.assign(p.P, p.id === inside ? { X: 497, Y: 245 } : { X: 481, Y: 245 })
      p.presence.s = [p.P.X, p.P.Y]
    }
    tick(3)
    const hp = a.MOBS[0].cb.hp
    who[inside].light()
    who[inside].skill()
    who[inside].fire()
    for (let i = 0; i < 4; i++) who[inside].shoot(i)
    tick(6)
    assert.deepEqual([a.MOBS[0].cb.hp, b.MOBS[0].cb.hp, a.MOBS[1].cb.hp], [hp, hp, hp])
    assert.ok(!a.MOBS[0].cb.agg)
    assert.equal(a.MOBS[0].net.book.get(inside) || 0, 0)
    assert.equal(who[inside].MOBS[0].net.mine, 0)
    who[out].light()
    who[out].shoot(0)
    tick(6)
    assert.ok(a.MOBS[0].cb.hp < hp && a.MOBS[0].cb.hp === b.MOBS[0].cb.hp, '城外的人打不到')
    assert.equal(a.MOBS[0].net.book.get(inside) || 0, 0)
    // 走出城門就能打
    Object.assign(who[inside].P, { X: 487, Y: 247 })
    who[inside].presence.s = [487, 247]
    const mid = a.MOBS[0].cb.hp
    who[inside].light()
    tick(6)
    assert.ok(a.MOBS[0].cb.hp < mid)
  })

import { staffSlow } from '../dev/game/staff_slow.mjs'
test('法杖減速跟著主控已確認的逐擊序號，換手不續期，重生不帶回',t=>{
  globalThis.RC_SK020=true
  globalThis.__cast20={slow:staffSlow}
  t.after(()=>{delete globalThis.RC_SK020;delete globalThis.__cast20})
  const {a,b,tick,hp}=pair(t,[[500]])
  const strike=(id)=>b.MOBS[0].net.hit(10,1,0,0,1,0,false,0,1,0,0,15,id)
  const speed=p=>staffSlow.speed(p.MOBS[0])
  strike('iceSpear')
  assert.equal(speed(b),1)
  tick(4)
  assert.deepEqual([speed(a),speed(b)],[.7,.7])
  strike('frostBloom')
  tick(4)
  assert.deepEqual([speed(a),speed(b)],[.5,.5])
  assert.deepEqual(hp(),[[480],[480]])
  a.hide(true);tick(6)
  assert.equal(b.sync.host,'b')
  assert.equal(speed(b),.5)
  tick(22);assert.equal(speed(b),.5)
  tick(8);assert.equal(speed(b),1)
  strike('iceSpear')
  assert.equal(speed(b),.7)
  b.MOBS[0].net.respawn()
  assert.equal(speed(b),1)
})

test('法杖重複、交疊、菁英、首領和移動距離，時間不減速',t=>{
  let now=0
  t.mock.method(performance,'now',()=>now)
  const setup=(elite=false)=>({X:0,Y:0,cb:{st:'chase',elite,cd:10}})
  globalThis.__cast20={slow:staffSlow}
  t.after(()=>{delete globalThis.__cast20})
  const step=Function('cbMob','mobFree','bodyFix',block('function cbMobBody(', '// 12-14 Codex #4')+';return cbMobBody')(
    (m,dt)=>{const c=m.cb;c.slowX=m.X;c.slowY=m.Y;m.X+=dt*4;c.cd-=dt;return true},()=>true,nop)
  const a=setup(),b=setup(true)
  for(const m of [a,b]){
    staffSlow.hit(m,'iceSpear','a',1)
    step(m,.25)
    assert.equal(m.X,.7);assert.equal(m.cb.cd,9.75)
  }
  now=1000
  staffSlow.hit(a,'iceSpear','a',1)
  staffSlow.hit(b,'frostBloom','b',1)
  now=1600
  assert.equal(staffSlow.speed(b),.5)
  assert.equal(staffSlow.speed(a),.7)
  now=3000
  assert.equal(staffSlow.speed(a),1)
  assert.equal(staffSlow.speed(b),.5)
  now=3700
  assert.equal(staffSlow.speed(b),1)
})

test('兩級首領與普通怪的冰槍及霜華。固定步進也只縮短移動，刷新、轉交、到期',t=>{
  let now=0
  t.mock.method(performance,'now',()=>now)
  globalThis.__cast20={slow:staffSlow}
  t.after(()=>{delete globalThis.__cast20})
  const step=Function('cbMob','mobFree','bodyFix','mobVel','packTurn',block('function cbMobBody(', '// 12-14 Codex #4')+';return cbMobBody')(
    (m,dt)=>{const c=m.cb;c.slowX=m.X;c.slowY=m.Y;m.X+=dt*4;c.cd-=dt;return true},()=>true,nop,nop,-2)
  for(const [spec,ice,bloom] of [[{},3,4],[{sp:'lynx',boss:true},2,2.7],[{sp:'marsh',marsh:true,boss:true},2,2.7],[{boss:true},1,1.3]])
  for(const [id,dur,k] of [['iceSpear',ice,.7],['frostBloom',bloom,.5]]){
    const make=()=>({...spec,X:0,Y:0,net:{gen:5},cb:{st:'chase',cd:10,elite:!!spec.boss,boss:!!spec.boss}})
    const a=make(),b=make()
    now=0
    staffSlow.hit(a,id,'a',1)
    step(a,1/30)
    assert.ok(Math.abs(a.X-4*k/30)<1e-10)
    assert.ok(Math.abs(a.cb.cd-10+1/30)<1e-10)
    now=500
    staffSlow.hit(a,id,'a',1)
    assert.equal(staffSlow.pack(a)[2][0][2],+(dur-.5).toFixed(2))
    staffSlow.hit(a,id,'a',2)
    now=800
    staffSlow.adopt(b,staffSlow.pack(a))
    now=500+dur*1000-1
    for(const m of [a,b])assert.equal(staffSlow.speed(m),k)
    now++
    for(const m of [a,b])assert.equal(staffSlow.speed(m),1)
  }
})

test('冰槍經正式 skillHit 入帳，原主控立即離開仍帶減速，舊代重送無效',t=>{
  globalThis.RC_SK020=true
  globalThis.__cast20={slow:staffSlow}
  t.after(()=>{delete globalThis.RC_SK020;delete globalThis.__cast20})
  const {a,b,client,tick}=pair(t,[[500]])
  const c=client('c',true);tick(35)
  a.game.skillHit(a.MOBS[0],10,{kind:'missile',slow:{id:'iceSpear',cast:1}})
  assert.equal(staffSlow.speed(a.MOBS[0]),.7)
  a.hide(true);tick(5)
  assert.equal(b.sync.host,'b')
  for(const p of [b,c])assert.equal(staffSlow.speed(p.MOBS[0]),.7)
  const m=b.MOBS[0], row=staffSlow.pack(m)
  m.net.respawn();staffSlow.adopt(m,row)
  assert.equal(staffSlow.speed(m),1)
})

function enableStatus(t){
  globalThis.RC_SK020=true
  globalThis.__cast20={slow:staffSlow}
  t.after(()=>{delete globalThis.RC_SK020;delete globalThis.__cast20})
}
test('裂甲：兩端正式命中共用減防，後續物理段逐次重算，交接不重開五秒',t=>{
  enableStatus(t)
  const {a,b,tick}=pair(t,[[900]])
  for(const p of [a,b])p.MOBS[0].cb.armor=25
  const m=a.MOBS[0],other=b.MOBS[0]
  function hit(p,spell){
    const hp=m.cb.hp
    p.game.skillHit(p.MOBS[0],100,{kind:'blade',slow:spell&&{id:spell,cast:1}})
    tick(3)
    return hp-m.cb.hp
  }
  const before=hit(b)
  assert.equal(hit(b,'twSunder'),before)
  const after=hit(b)
  assert.ok(after>before)
  assert.equal(hit(a),after)
  assert.equal(hit(a,'twSunder'),after)
  assert.equal(staffSlow.armor(other.cb),12.5)
  const row=staffSlow.pack(m)
  assert.ok(row[3].length>=2)
  const left=staffSlow.left(other.cb)
  a.hide(true);tick(6)
  assert.equal(b.sync.host,'b')
  staffSlow.adopt(other,row)
  assert.ok(staffSlow.left(other.cb)<left-.6)
  tick(42)
  assert.equal(staffSlow.armor(other.cb),25)
  assert.equal(staffSlow.left(other.cb),0)
})
test('縛影箭：主控確認、傳遞、同代清除不復活，冰系舊格式可單獨讀',t=>{
  enableStatus(t)
  const {a,b,tick}=pair(t,[[1000]])
  const m=a.MOBS[0],q=b.MOBS[0]
  b.game.skillHit(q,10,{kind:'blade',slow:{id:'bowBind',cast:1}})
  assert.equal(staffSlow.speed(q),1)
  tick(3)
  for(const o of [m,q])assert.equal(staffSlow.speed(o),0)
  staffSlow.hit(m,'iceSpear','a',7)
  const row=staffSlow.pack(m),old=staffSlow.legacy(row)
  assert.deepEqual(old[2].map(r=>r[0]),['iceSpear'])
  const other={net:{gen:m.net.gen},cb:{}}
  staffSlow.adopt(other,old)
  assert.equal(staffSlow.speed(other),.7)
  staffSlow.adopt(q,row)
  const saved=q.cb.skillFx
  for(const bad of [[null],[[3,1,1]],[[{},2,2]]])staffSlow.adopt(q,[row[0],99,row[2],bad,row[4]])
  assert.equal(q.cb.skillFx,saved)
  staffSlow.clear(q.cb);staffSlow.adopt(q,row)
  staffSlow.hit(q,'iceSpear','a',7)
  assert.equal(staffSlow.speed(q),1)
  tick(20)
  assert.equal(staffSlow.speed(m),.7)
})
test('定身不鎖轉向、攻擊與冷卻，移動及攻擊位移都停，結束接續原減速',t=>{
  enableStatus(t)
  let now=0
  t.mock.method(performance,'now',()=>now)
  const step=Function('cbMob','mobFree',block('function mobPaceStep(', '// 12-14 Codex #4')+';return mobPaceStep')(
    m=>{m.cb.slowX=m.X;m.cb.slowY=m.Y;m.X+=1;m.Y-=2;m.head++;m.cb.cd--;if(m.cb.st==='strike')m.hits++;return true},()=>true)
  for(const [sp,boss,dur] of [['boar',false,2],['lynx',false,1],['marsh',true,1],['other',true,2]]){
    const m={sp,boss,X:0,Y:0,head:0,hits:0,cb:{cd:8}}
    now=0
    staffSlow.hit(m,'bowBind','a',1)
    staffSlow.hit(m,'frostBloom','b',1)
    for(const st of ['roam','chase','wind','strike']){
      m.cb.st=st;step(m,.1)
    }
    assert.deepEqual([m.X,m.Y,m.head,m.hits,m.cb.cd],[0,0,4,1,4])
    now=dur*1000-1
    staffSlow.hit(m,'bowBind','a',1)
    assert.equal(staffSlow.speed(m),0)
    now++
    assert.equal(staffSlow.speed(m),boss&&sp==='other'?1:.5)
  }
})

test('b03cff96 舊端能收混合快照，忽略破甲定身，照常顯示冰槍減速與血量',async t=>{
  enableStatus(t)
  const opts={cwd:new URL('.',import.meta.url),encoding:'utf8'}
  const src='b03cff96469527fc4008176682c56312ad55be99:map/'
  if(spawnSync('git',['--no-lazy-fetch','cat-file','-e',src+'mp/mobsync.mjs'],opts).status!==0)return t.skip('缺 b03cff96')
  const load=file=>execFileSync('git',['show',src+file],opts)
  const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
  const ice=url(load('dev/game/staff_slow.mjs').replace('./skill_rules.mjs',new URL('../dev/game/skill_rules.mjs',import.meta.url).href))
  const code=load('mp/mobsync.mjs').replaceAll(/from '(\.\/[^']+)'/g,(_,path)=>"from '"+new URL(path,import.meta.url).href+"'")
    .replace('globalThis.__cast20?.slow','staffSlow')
  const {createMobSync:old}=await import(url("import {staffSlow} from '"+ice+"'\n"+code))
  const {a,b,tick,hp}=pair(t,[[500]],[true,true],old)
  for(const id of ['twSunder','bowBind','iceSpear'])a.MOBS[0].net.hit(10,1,0,0,1,0,false,0,1,0,0,15,id)
  a.MOBS[0].cb.hp-=30
  tick(4)
  assert.deepEqual(hp(),[[470],[470]])
  assert.equal(staffSlow.speed(a.MOBS[0]),0)
  assert.equal(staffSlow.speed(b.MOBS[0]),.7)
  assert.equal(staffSlow.left(b.MOBS[0].cb),0)
})

test('隊友裂甲：兩端冰系與千羽單鶴均受益，固定爆裂不變，到期還原',t=>{
  enableStatus(t)
  const {a,b,tick}=pair(t,[[900]])
  for(const p of [a,b])p.MOBS[0].cb.armor=60
  const crane=()=>[a,b].map(p=>p.game.sw.damage(p.MOBS[0]))
  const ice=()=>{
    const hp=a.MOBS[0].cb.hp
    b.game.skillHit(b.MOBS[0],100,{kind:'missile'})
    tick(4)
    return hp-a.MOBS[0].cb.hp
  }
  const plain=crane(),base=ice()
  a.game.skillHit(a.MOBS[0],10,{kind:'cleave',slow:{id:'twSunder',cast:1}})
  tick(4)
  const after=crane()
  assert.ok(after[0]>plain[0]&&after[0]===after[1])
  assert.ok(ice()>base)
  assert.equal(V.burstDamage(),80)
  tick(46)
  assert.deepEqual(crane(),plain)
  assert.equal(ice(),base)
})

test('非主控推力只結算一次，落點同步，主控已定身時拒絕衝量',t=>{
  enableStatus(t)
  const {a,b,tick}=pair(t,[[900]])
  const m=a.MOBS[0],q=b.MOBS[0]
  const strike=()=>b.game.skillHit(q,10,{kind:'missile',strong:true,push:9})
  strike()
  tick(4)
  assert.equal(m.cb.vx,9)
  const start=m.X
  Object.assign(m.cb,{st:'stag',stagD:3,t:0})
  for(let i=0;i<60;i++)a.game.cbMobBody(m,1/60)
  assert.ok(Math.abs(m.X-start-1.195)<.001)
  tick(4)
  q.net.view(q,1)
  assert.ok(Math.abs(m.X-q.X)<.01)
  staffSlow.hit(m,'bowBind','a',123)
  strike()
  tick(4)
  assert.equal(m.cb.vx,0)
})
test('舊招與普攻的擊退優先順序不變',t=>{
  enableStatus(t)
  const {a}=pair(t,[[900]])
  const m=a.MOBS[0]
  a.game.hitMob(m,{code:0,A:{push:2},k:1,dmg:10},1,0)
  assert.equal(m.cb.vx,1.2)
  for(const [o,v] of [[{kick:true},5.5],[{up:true},3],[{push:.6},.6],[{},0]]){
    m.cb.vx=0
    a.game.skillHit(m,10,{kind:'blade',...o})
    assert.equal(m.cb.vx,v)
  }
})

test('084d6721 旁聽舊端略過音效欄位，照收命中，施放者不回音',async t=>{
  enableStatus(t)
  const {skillMix}=await import('../dev/game/skill_sound020.mjs')
  const log=[]
  globalThis.__cast20.mix=skillMix(k=>log.push(k))
  const src='084d6721:map/mp/mobsync.mjs'
  const opts={cwd:new URL('.',import.meta.url),encoding:'utf8'}
  if(spawnSync('git',['--no-lazy-fetch','cat-file','-e',src],opts).status!==0)return t.skip('缺 084d6721')
  const code=execFileSync('git',['show',src],opts)
    .replaceAll(/from '(\.\/[^']+)'/g,(_,path)=>"from '"+new URL(path,import.meta.url).href+"'")
  const {createMobSync:old}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
  const {a,b,tick,hp}=pair(t,[[500]],[true,true],old)
  const start=structuredClone(a.presence.e72)
  for(let n=0;n<20;n++){a.sync.sound(n+1,'bow/shot',.58,1);tick()}
  assert.equal(a.presence.sound20.length,16)
  assert.deepEqual(a.presence.e72,start)
  a.MOBS[0].net.hit(10,1,0,0,1,0,false,0,1,0,0,15)
  a.MOBS[0].cb.hp-=10
  tick(5)
  assert.deepEqual(hp(),[[490],[490]])
  assert.equal(b.presence.sound20,undefined)
  assert.deepEqual(log,[])
})

test('聲音獨立於畫面事件，單格只送一份，自己的快照不回放',async t=>{
  enableStatus(t)
  const {skillMix}=await import('../dev/game/skill_sound020.mjs')
  const heard=[]
  // pair 在同一個 JS 環境輪流推兩頁，只推進接收頁 a 的播放佇列。
  const mix=skillMix(k=>heard.push(k))
  globalThis.__cast20.mix={...mix,pump(players,...args){
    if(players[0]?.id==='a')mix.pump(players,...args)
  }}
  t.mock.method(Date,'now',()=>Math.round(performance.now()))
  const {a,b,tick}=pair(t,[[900]])
  b.sync.sound(1,'bow/shot',.58,1)
  b.sync.sound(1,'bow/shot',.58,1)
  assert.equal(b.presence.sound20.length,1)
  const read=t.mock.method(globalThis.__cast20.mix,'read')
  a.deliver()
  assert.equal(read.mock.callCount(),1,'不等下一輪野獸同步才讀')
  a.deliver()
  tick(4)
  assert.deepEqual(heard,['bow/shot'])
  b.sync.sound(2,'bow/shot',.58,1)
  tick()
  b.sync.sound(2,null)
  tick(4)
  assert.deepEqual(heard,['bow/shot'])
  b.presence.s=[81,0]
  a.presence.s=[81,0]
  tick()
  b.sync.sound(3,'bow/shot',.58,1)
  assert.equal(b.presence.sound20.at(-1)[1],2)
})
