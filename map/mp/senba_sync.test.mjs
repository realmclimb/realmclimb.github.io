// 雙客戶端交換完整的 presence 副本。實際跑紙鶴、主控選舉、死亡／擊殺掛鉤與背包入帳。
// 畫面、儲存及網路用記憶體替身，兩邊刻意用同一施放號，以驗證不會合併不同玩家。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as V from '../dev/game/stats_v2.mjs'
import { createInventory } from '../dev/game/inventory.mjs'
import { rollKill, grant } from '../dev/game/loot.mjs'
import { createMobSync } from './mobsync.mjs'

const js = readFileSync(new URL('../dev/combat/combat.js', import.meta.url), 'utf8')
const block = (a, b) => js.slice(js.indexOf(a), js.indexOf(b, js.indexOf(a)))
const hooks = [
  block('const DEMO_EXP_K=', '\n'),
  block('function growCalc(', 'function growFx('),
  block('function growExp(', '\n'),
  block('function v2Orbs(', '// ---- 〈千羽迴信〉'),
  block('function growKill(', '\n//'),
  block('function mobDie(', '\n'),
  block('// ---- 〈千羽迴信〉', '// 給任務系統、介面用'),
  'v2Setup(); ({mobDie, reward:growKill, senbaHit:v2SenbaFx, senbaBurst:v2SenbaBurst, sw:SW})',
].join('\n')
const nop = () => {}
function pair(t, specs, versions = [true, true]) {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  globalThis.window = {}
  const clients = []
  function client(id, statsV2) {
    const MOBS = specs.map(([hp, X = 1, sp = 'boar']) => ({
      sp,
      X,
      Y: 0,
      head: 0,
      cb: { lv: 3, hp, max: hp, st: 'roam', death: ['a', 'b'], moves: {}, mcd: {}, vx: 0, vy: 0 },
    }))
    const P = { X: 0, Y: 0 },
      CB = { shake: 0 },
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
      window: win,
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
      THREE: { Vector3: class {} },
      burst: nop,
      lockOk: () => true,
      dmgNum: (_, d) => log.push(+d),
      ringFx: nop,
      gridH: nop,
      E: nop,
      v2Poise: nop,
      v2Push: nop, // 0.17：爆裂中心的僵直走第一幕規範 G／IU 的 v2Push（stagger.test.mjs 另測），這裡只驗生命入帳
    }
    const game = runInNewContext(hooks, ctx)
    const p = { id, MOBS, log, rewards, inv, GROW, online: true, presence: { g: 'm1', s: [0, 0] } }
    const room = {
      peerId: id,
      connected: () => p.online,
      onConnection: (cb) => {
        p.link = (on) => {
          p.online = on
          cb(on)
        }
      },
      peers: () => clients.filter((o) => o !== p && o.online).map((o) => ({ peer: o.id, presence: structuredClone(o.presence) })),
      presence: (patch) => Object.assign(p.presence, structuredClone(patch)),
    }
    const world = { ...game, MOBS, CB, P, statsV2, freePack: nop, adopt: nop, hideTel: nop, mobAnim: nop }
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
    p.sync = win.__mobSync = createMobSync(room, world)
    p.shoot = (i, m = MOBS[0], d = 10, seq = 1) => p.sync.crane(seq, { i, m, gen: m.net?.gen }, d)
    p.run = (s, dt) => V.senbaStep(s, dt, game.sw)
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
  return { a, b, tick, hp: () => clients.map((p) => p.MOBS.map((m) => m.cb.hp)) }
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
    assert.deepEqual(caster.log, [29, 29, 29, 29, 80, 80])
    for (const p of [a, b]) {
      assert.equal(p.MOBS[0].net.book.get(side), 196)
      assert.equal(p.MOBS[1].net.book.get(side), 80)
      earned(p, p === caster ? 2 : 0)
    }
    assert.equal(caster.MOBS[0].net.mine, 196)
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
      assert.equal(p.presence.mv, p.sync.crane ? 8 : 7) // 0.17：岩羊 v7，新數值再 +1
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
    assert.equal(b.MOBS[1].cb.hp, privateFirst ? 104 : 220)
    assert.equal(a.MOBS[0].cb.hp, privateFirst ? 220 : 104)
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
