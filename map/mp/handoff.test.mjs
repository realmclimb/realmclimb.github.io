// T198：選主只依遊戲心跳，不用等待真的三秒，也不依賴 WebSocket 排程。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMobSync } from './mobsync.mjs'

function setup(t) {
  const awards = [],
    callbacks = {}
  globalThis.window = {
    document: {
      hidden: false,
      addEventListener(k, fn) { callbacks[k] = fn },
    },
    setInterval(fn) {
      assert.equal(callbacks.pulse, undefined)
      callbacks.pulse = fn
      return 1
    },
    clearInterval() { delete callbacks.pulse },
    addEventListener(k, fn) {
      callbacks[k] = fn
    },
  }
  let now = 100,
    connected = true,
    onConnection
  t.mock.method(performance, 'now', () => now)
  const presence = {},
    peers = []
  const m = { sp: 'wolf', X: 0, Y: 0, head: 0, cb: { hp: 332, max: 332, st: 'roam', moves: {}, mcd: {} } }
  const room = {
    peerId: 'a',
    connected: () => connected,
    peers: () => peers,
    onConnection(cb) {
      onConnection = cb
    },
    presence(p) {
      Object.assign(presence, p)
    },
  }
  const sync = createMobSync(room, {
    MOBS: [m],
    CB: {},
    P: { X: 1, Y: 1 },
    freePack() {},
    adopt() {},
    reward(m) {
      awards.push([m.net.deathX, m.net.deathY])
    },
    mobDie() {},
    hideTel() {},
    mobAnim() {},
  })
  function tick(ms = 110, dt = 0.11) {
    now += ms
    sync.tick(dt)
  }
  tick()
  const peer = { peer: 'b', presence: { g: 'm1', mv: presence.mv, b72: [1, 1], s: [3, 4] } }
  peers.push(peer)
  tick(3100)
  assert.equal(sync.host, 'a')
  function link(value) {
    connected = value
    onConnection(value)
  }
  return { sync, presence, peer, m, peers, tick, link, awards, callbacks, advance: ms => { now += ms } }
}

test('斷線即撤下舊快照，兩個 tick 之間重連也不能重送舊主控資格', (t) => {
  const { sync, presence, m, link, tick } = setup(t)
  m.net.hit(92, 1, 0, 0, 0, 0, false)
  m.cb.hp -= 92
  tick()
  assert.equal(presence.w72[0][5], 240)
  link(false)
  assert.equal(presence.b72, null)
  assert.equal(presence.w72, null)
  assert.deepEqual(presence.d72, [[100, 1, 92]])
  link(true)
  tick()
  assert.equal(sync.host, 'b')
  assert.equal(presence.b72[1], 0)
})

test('原主控重入三秒後仍沿用新帳本；接手者離線或停止送心跳能再接手', (t) => {
  for (const leave of [false, true]) {
    const { sync, presence, peer, peers, link, m, tick } = setup(t)
    const row = presence.w72[0]
    row[5] = 151
    row[24] = [['b', 181]]
    link(false)
    tick()
    link(true)
    peer.presence.w72 = [row]
    tick()
    peer.presence.b72 = [2, 1]
    tick(3100)
    assert.equal(sync.host, 'b')
    assert.equal(m.cb.hp, 151)
    assert.equal(presence.b72[1], 0)
    if (leave) peers.length = 0
    tick(leave ? 110 : 3600)
    assert.equal(sync.host, 'a')
    assert.equal(presence.b72[1], 1)
    assert.equal(m.cb.hp, 151)
  }
})

test('斷線命中已入帳 58，接手者只看到 37 時不可回血，補齊後可繼續同步', (t) => {
  const { sync, presence, peer, link, m, tick } = setup(t)
  const row = presence.w72[0]
  link(false)
  m.net.hit(58, 1, 0, 0, 0, 0, false)
  m.cb.hp = 155
  row[5] = 160
  row[24] = [
    ['a', 37],
    ['b', 45],
    ['c', 45],
    ['d', 45],
  ]
  peer.presence.w72 = [row]
  link(true)
  tick()
  assert.equal(sync.host, 'b')
  assert.equal(m.cb.hp, 155)
  assert.equal(m.net.book.get('a'), 58)
  assert.deepEqual(presence.d72, [[100, 1, 58]])
  row[5] = 139
  row[24][0][1] = 58
  peer.presence.w72 = [row]
  tick()
  assert.equal(m.cb.hp, 139)
  assert.equal(m.net.book.get('c'), 45)
  row[1]++
  row[5] = 332
  row[24] = []
  peer.presence.w72 = [row]
  tick()
  assert.equal(m.cb.hp, 332)
  assert.equal(m.net.mine, 0)
})

test('斷線補刀之後的舊活體快照不能復活，重播死亡快照也不再給獎', (t) => {
  const { presence, peer, m, link, tick, awards } = setup(t)
  const row = presence.w72[0]
  link(false)
  m.net.hit(58, 1, 0, 0, 0, 0, false)
  m.cb.st = 'dead'
  m.cb.hp = 0
  assert.equal(m.net.credit(), 0)
  assert.deepEqual(awards, [])
  row[5] = 21
  row[24] = [
    ['a', 37],
    ['b', 274],
  ]
  peer.presence.w72 = [row]
  link(true)
  tick()
  assert.equal(m.cb.st, 'dead')
  assert.equal(m.cb.hp, 0)
  row[5] = 0
  row[6] = 6
  row[19] = 423.62
  row[20] = 240.41
  row[24][0][1] = 58
  for (let i = 0; i < 3; i++) {
    peer.presence.w72 = [row]
    tick()
    assert.equal(m.net.credit(), 0)
    assert.equal(m.cb.st, 'dead')
    assert.deepEqual(awards, [[423.62, 240.41]])
  }
})

test('WebSocket 離房後舊訊息不會重建角色，自己重連也不重播其他人的舊姿勢', async (t) => {
  const { createRoom } = await import('./room.js')
  let api,
    now = 10
  const room = createRoom({
    peerId: 'a',
    getUid: async () => 'a',
    now: () => now,
    transport: async () => ({
      name: 'ws',
      graceMs: 0,
      start(h) {
        api = h
      },
      send() {
        return true
      },
      destroy() {},
    }),
  })
  t.after(() => room.destroy())
  await new Promise((resolve) => setImmediate(resolve))
  const members = [{ peer: 'b', uid: 'b' }]
  const remote = () => room.peers().find((p) => p.peer === 'b')?.presence
  const prior = { p: 'b', s: 1, d: { g: 'm1', n: '旅人', s: [578, 349], b72: [1, 1], w72: [[112]] } }
  api.status(true)
  api.members(members)
  api.message('f', prior)
  assert.equal(remote().s[0], 578)
  now++
  api.members([])
  api.message('f', prior)
  assert.equal(remote(), undefined)
  api.members(members)
  api.message('f', prior)
  api.status(false)
  api.status(true)
  api.members(members)
  assert.equal(remote().n, '旅人')
  assert.equal(remote().s, null)
  assert.equal(remote().b72, null)
  assert.equal(remote().w72, null)
  api.message('p', { p: 'b', s: 2, d: { s: [581, 349] } })
  assert.equal(remote().s[0], 581)
})

for (const reason of ['長斷', '換代', '離頁'])
  test('多人短斷期間擊殺遇到' + reason + '，仍按原死亡點補領一次', (t) => {
    const { m, link, tick, awards, callbacks } = setup(t)
    link(false)
    m.net.hit(332, 1, 0, 0, 0, 0, false)
    m.cb.st = 'dead'
    m.cb.hp = 0
    m.X = 423.91
    m.Y = 240.57
    assert.equal(m.net.credit(), 0)
    m.X += 3
    tick(3000)
    assert.deepEqual(awards, [])
    if (reason === '長斷') tick(500)
    if (reason === '換代') m.net.respawn()
    if (reason === '離頁') callbacks.pagehide()
    assert.deepEqual(awards, [[423.91, 240.57]])
    callbacks.pagehide()
    tick(4000)
    assert.equal(awards.length, 1)
  })

test('只有自己在房內時斷線不延後獎勵', (t) => {
  const { m, link, tick, peers } = setup(t)
  peers.length = 0
  tick()
  link(false)
  m.net.hit(332, 1, 0, 0, 0, 0, false)
  assert.equal(m.net.credit(), 1)
})

test('低幀率按實際時間同步，兩幀之間只補心跳，停擺或斷線不再補送', t => {
  const { sync, tick, m, callbacks, presence, advance, link } = setup(t)
  m.X = 22
  tick(500, 0.05)
  assert.equal(presence.w72[0][2], 22)
  const last = presence.w72
  let seq = presence.b72[0]
  for (let i = 0; i < 3; i++) {
    advance(1000)
    callbacks.pulse()
    assert.equal(presence.b72[0], ++seq)
    assert.equal(presence.w72, last)
  }
  advance(1000)
  callbacks.pulse()
  assert.equal(presence.b72[0], seq)
  tick(300, 0.05)
  assert.equal(sync.host, 'a')
  const stale = callbacks.pulse
  link(false)
  stale()
  assert.equal(callbacks.pulse, undefined)
  assert.equal(presence.b72, null)
  link(true)
  tick()
  assert.equal(typeof callbacks.pulse, 'function')
})

test('背景立即讓出主控，恢復時沿用接手者的座標、血量和帳本，不反搶', t => {
  const { sync, peer, m, tick, callbacks, presence } = setup(t)
  const row = presence.w72[0]
  window.document.hidden = true
  callbacks.visibilitychange()
  tick(1000)
  callbacks.pulse()
  assert.equal(presence.b72, null)
  assert.equal(presence.w72, null)
  row[2] = 17
  row[5] = 151
  row[24] = [['b', 181]]
  peer.presence.w72 = [row]
  peer.presence.b72 = [2, 1]
  window.document.hidden = false
  callbacks.visibilitychange()
  assert.equal(sync.host, 'b')
  assert.equal(m.X, 17)
  assert.equal(m.cb.hp, 151)
  assert.equal(m.net.book.get('b'), 181)
  for (let i = 3; i < 12; i++) {
    peer.presence.b72 = [i, 1]
    tick(1000, 0.05)
    assert.equal(sync.host, 'b')
    assert.equal(presence.b72[1], 0)
  }
})

test('整個主執行緒凍結超過心跳期限，回來不覆寫新主控', t => {
  const { sync, tick, peer } = setup(t)
  peer.presence.b72 = [3, 1]
  tick(7100, 0.05)
  assert.equal(sync.host, 'b')
  tick(3600)
  assert.equal(sync.host, 'a')
})

// 相同四人、每筆延遲 20 ms。分開驗證畫面掉幀和連計時器都停擺的情況。
for (const scenario of ['正常', '繪製停頓', '整頁凍結']) {
  test('四人同房持續扣血與選主：' + scenario, t => {
    let now = 0, calls = 0
    const peers = [], timers = [], queue = []
    t.mock.method(performance, 'now', () => now)
    globalThis.window = { setInterval: fn => timers.push(fn) }
    for (const id of ['a', 'b', 'c', 'd']) {
      const m = { sp: 'wolf', X: 300, Y: 262, head: 0, cb: { hp: 332, max: 332, st: 'roam', moves: {}, mcd: {} } }
      const client = { peer: id, m, presence: { g: 'm1', s: [1, 1] }, changes: 0, previous: 'a' }
      const room = {
        peerId: id,
        connected: () => true,
        peers: () => peers.filter(other => other !== client),
        presence(patch) {
          calls++
          queue.push([client, structuredClone(patch)])
        },
      }
      client.sync = createMobSync(room, {
        MOBS: [m], P: { X: 1, Y: 1 }, CB: {}, freePack() {}, adopt() {}, hideTel() {}, mobAnim() {},
      })
      peers.push(client)
    }
    for (now = 0; now < 30000; now += 20) {
      for (const [p, patch] of queue) Object.assign(p.presence, patch)
      queue.length = 0
      for (const [i, p] of peers.entries()) {
        const { m, sync } = p
        const slow = i === 0 && now >= 6000 && now < 24000 && scenario !== '正常'
        const stall = slow && ((now >= 9000 && now < 13300) || (now >= 17500 && now < 21800))
        if (now > 0 && now % 500 === 0 && !(stall && scenario === '整頁凍結')) timers[i]()
        if (stall || (slow && now % 1000)) continue
        if (!m.net?.follow) m.X += slow ? 0.1 : 0.04
        const hp = m.cb.hp
        sync.tick(slow ? 0.05 : 0.02)
        if (m.net?.follow && m.net.seen) m.X = m.net.goalX
        if (i === 1 && now >= 5000 && now % 1000 === 0 && !m.net.hit(5, 1, 0, 0, 0, 0, false)) m.cb.hp -= 5
        assert.ok(m.cb.hp <= hp)
        if (now >= 5000 && p.previous !== sync.host) {
          p.previous = sync.host
          p.changes++
        }
      }
    }
    if (scenario === '正常') assert.equal(calls, 1200)
    for (const p of peers) {
      assert.equal(p.changes, scenario === '整頁凍結' ? 1 : 0)
      assert.equal(p.sync.host, scenario === '整頁凍結' ? 'b' : 'a')
      assert.equal(p.m.cb.hp, 207)
      assert.ok(Math.abs(p.m.X - peers[0].m.X) < 0.25)
    }
  })
}

test('命中到下一次同步之間切背景，撤回主控時帶上本世最後的傷害', t => {
  const { m, callbacks, presence } = setup(t)
  m.net.hit(89, 1, 0, 0, 0, 0, false)
  m.cb.hp -= 89
  assert.deepEqual(presence.d72, [])
  window.document.hidden = true
  callbacks.visibilitychange()
  assert.equal(presence.b72, null)
  assert.equal(presence.w72, null)
  assert.deepEqual(presence.d72, [[100, 1, 89]])
})

test('接手只補背景玩家未入帳的傷害，不列為目標，重送與換代不再扣血', t => {
  const { m, peer, tick, sync, presence } = setup(t)
  peer.presence.d72 = [[100, 1, 58]]
  tick()
  assert.equal(m.cb.hp, 274)
  Object.assign(peer.presence, { b72:null, w72:null, d72:[[100, 1, 89]] })
  tick()
  assert.equal(sync.host, 'a')
  assert.equal(m.cb.hp, 243)
  assert.equal(m.net.book.get('b'), 89)
  assert.equal(m.net.near(3, 4, 0.1), false)
  assert.deepEqual(presence.w72, [])
  tick()
  assert.equal(m.cb.hp, 243)
  m.net.respawn(2)
  m.cb.hp = 332
  tick()
  assert.equal(m.cb.hp, 332)
})

test('背景交棒仍排除同分頁、不同版本及非本遊戲的傷害', t => {
  const { m, peer, tick } = setup(t)
  Object.assign(peer.presence, { b72:null, w72:null, d72:[[100, 1, 89]] })
  peer.sameTab = true
  tick()
  peer.sameTab = false
  peer.presence.mv--
  tick()
  peer.presence.mv++
  peer.presence.g = 'other'
  tick()
  assert.equal(m.cb.hp, 332)
})

test('從未看過有效心跳的背景玩家不能把舊傷害帶到新房', t => {
  const { m, peer, tick } = setup(t)
  peer.peer = 'new'
  Object.assign(peer.presence, { b72:null, w72:null, d72:[[100, 1, 89]] })
  tick()
  assert.equal(m.cb.hp, 332)
})

test('僅命中一次就切到背景，回來收到隊友的死亡快照仍給一次獎勵', t => {
  const { m, peer, callbacks, presence, awards, tick } = setup(t)
  const row = presence.w72[0]
  m.net.hit(89, 1, 0, 0, 0, 0, false)
  m.cb.hp -= 89
  window.document.hidden = true
  callbacks.visibilitychange()
  tick(10000)
  row[5] = 0
  row[6] = 6
  row[19] = 420
  row[20] = 240
  row[24] = [['a', presence.d72[0][2]], ['b', 243]]
  peer.presence.w72 = [row]
  peer.presence.b72 = [2, 1]
  window.document.hidden = false
  callbacks.visibilitychange()
  peer.presence.w72 = [row]
  tick()
  assert.equal(m.cb.hp, 0)
  assert.deepEqual(awards, [[420, 240]])
})
