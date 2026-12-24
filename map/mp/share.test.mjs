// 12-17 C3-B：同隊隊友擊倒、自己沒出傷但在 40 m 內只分經驗（credit 回傳 2）；自己有出傷照舊（1）；不同隊或太遠不給（0）
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMobSync, SHARE_R } from './mobsync.mjs'

function setup({ party = null, px = 0, py = 0, sp = 'wolf', hooks = {} } = {}) {
  globalThis.window = { RC_PARTY: { state: () => party } }
  const wolf = { sp, X: 0, Y: 0, head: 0, cb: { max: 100, hp: 100, st: 'roam', moves: {}, mcd: {} } }
  const world = { MOBS: [wolf], P: { X: px, Y: py }, CB: {}, ...hooks }
  const room = { peerId: 'me', connected: () => true, peers: () => [], presence(p) { this.mv = p.mv } }
  const sync = createMobSync(room, world)
  sync.tick(1)
  return { wolf, sync, world, room }
}

test('自己有出傷：經驗與掉落（1），只結算一次', () => {
  const { wolf } = setup()
  wolf.net.mine = 30
  wolf.net.book.set('me', 30)
  assert.equal(wolf.net.credit(), 1)
  assert.equal(wolf.net.credit(), 0)
})

test('同隊隊友出傷、自己在範圍內沒出傷：只分經驗（2）', () => {
  const party = { id: 'p1', members: [{ peer: 'me' }, { peer: 'mate' }] }
  const { wolf } = setup({ party, px: SHARE_R - 1 })
  wolf.net.book.set('mate', 100)
  assert.equal(wolf.net.credit(), 2)
  assert.equal(wolf.net.credit(), 0)
})

test('太遠、不同隊、沒組隊：都不給', () => {
  const party = { id: 'p1', members: [{ peer: 'me' }, { peer: 'mate' }] }
  let r = setup({ party, px: SHARE_R + 1 })
  r.wolf.net.book.set('mate', 100)
  assert.equal(r.wolf.net.credit(), 0)
  r = setup({ party })
  r.wolf.net.book.set('stranger', 100)
  assert.equal(r.wolf.net.credit(), 0)
  r = setup({ party: null })
  r.wolf.net.book.set('mate', 100)
  assert.equal(r.wolf.net.credit(), 0)
})

test('死亡當下剛好 40 m 可領，超過後走近或事後入隊不能補領，重生後重新判定', () => {
  const party = { id: 'p1', members: [{ peer: 'me' }, { peer: 'mate' }] }
  const { wolf, world } = setup({ party, px: SHARE_R + .01 })
  const n = wolf.net
  n.book.set('mate', 100)
  assert.equal(n.credit(), 0)
  world.P.X = SHARE_R
  assert.equal(n.credit(), 0)
  n.respawn()
  n.book.set('mate', 100)
  assert.equal(n.credit(), 2)
  n.respawn()
  party.id = ''
  n.book.set('mate', 100)
  assert.equal(n.credit(), 0)
  party.id = 'p1'
  assert.equal(n.credit(), 0)
})

for (const sp of ['wolf', 'deer']) test(sp + ' 跟隨端首次入房不補領屍體，下一代按死亡位置領一次，重播快照不重複領', () => {
  const party = { id: 'p1', members: [{ peer: 'me' }, { peer: 'mate' }] }
  const awards = []
  const { wolf, sync, room } = setup({ party, sp, hooks: {
    hideTel() {}, freePack() {}, mobAnim() {},
    mobDie(m) { awards.push(m.net.credit()) },
    reward() { awards.push(1) }, share() { awards.push(2) },
  } })
  const presence = { g: 'm1', mv: room.mv, b72: [1, 1], s: [0, 0] }
  room.peers = () => [{ peer: 'mate', presence }]
  function frame(gen, dead) {
    // 屍體滑到 42 m，死亡格仍是 40 m。
    const row = Array(26).fill(0)
    Object.assign(row, { 0: wolf.net.id, 1: gen, 2: 42, 5: dead ? 0 : 100, 6: dead ? 6 : 0,
      8: '', 19: SHARE_R, 24: dead ? [['mate', 100]] : [], 25: [] })
    presence.w72 = [row]
    sync.tick(1)
  }
  frame(1, true)
  frame(1, true)
  frame(2, false)
  frame(2, true)
  frame(2, true)
  assert.deepEqual(awards, [0, 2])
})

test('野鹿同樣以 40 m 分經驗，只有本人出傷給掉落', () => {
  const party = { id: 'p1', members: [{ peer: 'me' }, { peer: 'mate' }] }
  for (const [distance, hit, credit] of [[40, false, 2], [40.01, false, 0], [40, true, 1]]) {
    const { world, sync } = setup({ party, px: distance })
    const deer = { sp: 'deer', X: 0, Y: 0, head: 0, cb: { max: 80, hp: 80, st: 'roam', moves: {}, mcd: {}, timid: true } }
    world.MOBS.push(deer)
    sync.tick(1)
    deer.net.book.set('mate', 80)
    if (hit) {
      deer.net.mine = 10
      deer.net.book.set('me', 10)
    }
    assert.equal(deer.net.credit(), credit)
    assert.equal(deer.net.credit(), 0)
  }
})

test('狼群嚎叫：主控把旗標塞進仇恨欄，跟隨端從頭演一次，重複快照不重播；舊版只讀低位照樣有仇恨', (t) => {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const a = setup({ hooks: { hideTel() {}, freePack() {}, mobAnim() {} } })
  const sent = []
  a.room.presence = (p) => p.w72?.length && sent.push(p.w72)
  a.room.peers = () => [{ peer: 'zz', presence: { g: 'm1', mv: a.room.mv, b72: [1, 1], s: [0, 0] } }]
  Object.assign(a.wolf.cb, { st: 'chase', t: 0, agg: true, show: 'howl', showT: 0.1 })
  a.wolf.net.focus = null
  for (let i = 0; i < 8; i++) {
    now += 1000
    a.sync.tick(0.2)
  }
  const { wolf, sync, room } = setup({ hooks: { hideTel() {}, freePack() {}, mobAnim() {} } })
  const presence = { g: 'm1', mv: room.mv, b72: [1, 1], s: [0, 0] }
  room.peers = () => [{ peer: 'mate', presence }]
  function frame(bits) {
    const row = Array(26).fill(0)
    Object.assign(row, { 0: wolf.net.id, 1: 1, 5: 100, 6: 1, 8: '', 18: bits, 24: [], 25: [] })
    presence.w72 = [row]
    sync.tick(1)
  }
  frame(1)
  assert.equal(wolf.cb.show, undefined)
  frame(1 | 8)
  assert.deepEqual([wolf.cb.agg, wolf.cb.show, wolf.cb.showT], [true, 'howl', 0])
  // 本機演完，主控還在送同一個旗標
  wolf.cb.show = null
  frame(1 | 8)
  assert.equal(wolf.cb.show, null)
  frame(1)
  frame(16)
  assert.deepEqual([wolf.cb.agg, wolf.cb.show], [false, 'low'])
  assert.ok(sent.length, '主控沒有送出姿勢列')
  assert.equal(sent.at(-1)[0][18], 9)
})

test('狼群嚎叫演到一半被主控打斷：跟隨端當下就停、不再響嚎叫，下一次還能重新演', () => {
  for (const [bit, name] of [[8, 'howl'], [16, 'low']]) {
    const { wolf, sync, room } = setup({ hooks: { hideTel() {}, freePack() {}, mobAnim() {} } })
    const presence = { g: 'm1', mv: room.mv, b72: [1, 1], s: [0, 0] }
    room.peers = () => [{ peer: 'mate', presence }]
    const frame = (bits) => {
      const row = Array(26).fill(0)
      Object.assign(row, { 0: wolf.net.id, 1: 1, 5: 100, 6: 1, 8: '', 18: bits, 24: [], 25: [] })
      presence.w72 = [row]
      sync.tick(1)
    }
    frame(1 | bit)
    assert.equal(wolf.cb.show, name)
    assert.equal(wolf.cb.showHp, 100)
    // 嚎叫聲在 0.3 秒才響；0.1 秒時主控被打斷，旗標消失
    wolf.cb.showT = 0.1
    frame(1)
    assert.equal(wolf.cb.show, null, name + ' 被打斷後還在演')
    frame(1)
    assert.equal(wolf.cb.show, null)
    frame(1 | bit)
    assert.deepEqual([wolf.cb.show, wolf.cb.showT], [name, 0])
  }
})

test('追擊超過距離正跑回家：旗標跟著快照走，跟隨端一致；在城門口低吼只響一次；換主控時旗標還在', () => {
  const cries = []
  const { wolf, sync, world, room } = setup({ hooks: { cry: (m) => cries.push(m), freePack() {}, adopt() {}, hideTel() {}, mobAnim() {}, locoAnim() {} } })
  Object.assign(wolf.cb, { st: 'roam', agg: false, returning: true, leash: true, gated: true, warnT: 1.2 })
  const sent = []
  room.presence = (p) => { if (p.w72) sent.push(structuredClone(p.w72)) }
  const pack = () => { room.peers = () => [{ peer: 'zz', presence: { g: 'm1', mv: world.statsV2 ? 9 : room.mv ?? 7, b72: [sent.length + 1, 0, 0, 0], s: [0, 0] } }]; sync.tick(1); return sent.at(-1)[0] }
  const warn = pack()
  assert.equal(warn[18], 96 + 128 * 12)
  wolf.cb.warnT = 0
  const run = pack()
  assert.equal(run[18], 96)
  wolf.cb.leash = false
  const home = pack()
  assert.equal(home[21], -.5)
  wolf.cb.returning = false
  const idle = pack()
  assert.equal(idle[18], 0)

  const f = setup({ hooks: { cry: (m) => cries.push(m), freePack() {}, adopt() {}, hideTel() {}, mobAnim() {}, locoAnim() {} } })
  let beat = 0
  const feed = (row) => {
    beat++
    f.room.peers = () => [{ peer: 'aa', presence: { g: 'm1', mv: f.room.mv, b72: [beat, 1, 0, 0], s: [0, 0], w72: [row.slice()], mobFrame: beat } }]
    f.sync.tick(1)
  }
  feed(warn); feed(warn)
  assert.deepEqual([f.wolf.cb.leash, f.wolf.cb.gated, f.wolf.cb.warnT, cries.length], [true, true, 1.2, 1])
  feed(run)
  assert.deepEqual([f.wolf.cb.leash, f.wolf.cb.gated, f.wolf.cb.warnT, cries.length], [true, true, 0, 1])
  feed(home)
  assert.deepEqual([f.wolf.cb.leash, f.wolf.cb.returning], [false, true])
  feed(idle)
  assert.deepEqual([f.wolf.cb.leash, f.wolf.cb.returning], [false, false])
})
