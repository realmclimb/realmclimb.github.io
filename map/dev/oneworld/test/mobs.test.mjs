/* 每群一位主控：真的 mobsync.mjs 接真的伺服器核心。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { fighter as make, play, show, wipe } from './fighter.mjs'
import { GROUPS, groupOf } from '../client/map/mp/mob_groups.mjs'
import { buildGroups, pickOwner } from '../core/mobs.mjs'

/* 三群：灰狼（300,262 出生，編號 100 起）、野豬（385,215，編號 0 起）、野鹿（480,420，150 起） */
const at = [['wolf', 300, 262], ['wolf', 302, 264], ['boar', 385, 215], ['deer', 480, 420]], W = groupOf(100), B = groupOf(0), D = groupOf(150)
const fighter = (k, id, x, y) => make(k, id, x, y, { mobs: at }), kitw = t => (wipe(), kit(t))
test('三群野獸同時由三位最近的玩家各自主持，全員看法一致', async t => {
  const k = kitw(t), a = fighter(k, 'a', 295, 262), b = fighter(k, 'b', 390, 215), c = fighter(k, 'c', 480, 415); await play(k, [a, b, c], 6000)
  for (const p of [a, b, c]) assert.deepEqual([p.host(0), p.host(2), p.host(3)], ['a', 'b', 'c'], p.id)
  assert.deepEqual(a.mobs.map(m => m.net.follow), [false, false, true, true]); assert.deepEqual(c.mobs.map(m => m.net.follow), [true, true, true, false])
  a.mobs[0].X = 310; await play(k, [a, b, c], 600); assert.equal(b.mobs[0].net.goalX, 310, '別人看到主控算的位置')
  /* 自己主持別群的人打這一群：只能由這群的主控入帳一次，自己不可先扣 */
  b.go(330, 262); await play(k, [a, b, c], 300); let low = 999; b.strike(0, 60); for (let i = 0; i < 12; i++) { await play(k, [a, b, c], 100); low = Math.min(low, b.mobs[0].cb.hp, a.mobs[0].cb.hp) }
  assert.equal(low, 272); assert.deepEqual([...k.W.fight.mobs.get(100).led], [['u-b|', 60]]); assert.equal(b.host(2), 'b', '走開 60 公尺仍主持原本那群')
})

test('跟隨者出傷進主控的帳、血量回傳，擊倒每位出傷者各得一次獎勵', async t => {
  const k = kitw(t), a = fighter(k, 'a', 295, 262), b = fighter(k, 'b', 330, 262), c = fighter(k, 'c', 340, 262), all = [a, b, c]; await play(k, all, 5000)
  b.strike(0, 100); await play(k, all, 500); assert.equal(a.mobs[0].cb.hp, 232); assert.equal(c.mobs[0].cb.hp, 232); assert.equal(b.mobs[0].cb.hp, 232); assert.deepEqual(b.nums, [100], '跟隨者的跳字等世界確認，只跳一次')
  a.strike(0, 150); b.strike(0, 82); await play(k, all, 1500); for (const p of all) assert.equal(p.mobs[0].cb.st, 'dead', p.id)
  assert.deepEqual([a.awards, b.awards, c.awards], [[100], [100], []])
})

test('主控斷線：伺服器把最後快照交給接手者，血量不回跳、帳本不重算、獎勵不重複', async t => {
  const k = kitw(t), a = fighter(k, 'a', 295, 262), b = fighter(k, 'b', 330, 262), c = fighter(k, 'c', 345, 262); await play(k, [a, b, c], 5000)
  b.strike(0, 100); a.strike(0, 50); await play(k, [a, b, c], 500); assert.equal(c.mobs[0].cb.hp, 182)
  k.net.down = true; const hp = []; a.ws.cut()
  for (let i = 0; i < 20; i++) { await play(k, [b, c], 100); hp.push(b.mobs[0].cb.hp, c.mobs[0].cb.hp) }
  assert.equal(b.host(0), 'b'); assert.equal(c.host(0), 'b'); assert.ok(hp.every(h => h === 182), String(hp)); assert.deepEqual(new Map(k.W.fight.mobs.get(100).led), new Map([['u-b|', 100], ['u-a|', 50]]))
  c.strike(0, 182); await play(k, [b, c], 800); assert.equal(b.mobs[0].cb.st, 'dead'); assert.deepEqual([b.awards, c.awards], [[100], [100]])
  /* 原主控回來：看到屍體，自己出過傷，只補一次獎勵，也不會搶回主控 */
  k.net.down = false; await play(k, [a, b, c], 9000); assert.equal(a.mobs[0].cb.st, 'dead'); assert.deepEqual(a.awards, [100]); assert.equal(a.host(0), 'b')
})

test('走遠、背景分頁都會交出主控；舊主控遲到的快照伺服器不收', async t => {
  const k = kitw(t), a = fighter(k, 'a', 295, 262), b = fighter(k, 'b', 330, 262), all = [a, b]; await play(k, all, 5000); assert.equal(b.host(0), 'a')
  const epoch = k.W.own[W].epoch; b.strike(0, 30); await play(k, all, 500)
  a.room.presence({ b72: null, w72: null }); await play(k, [b], 800); assert.equal(b.host(0), 'b', '背景分頁'); assert.equal(b.mobs[0].cb.hp, 302)
  const evil = structuredClone([...k.W.own[W].rows.values()][0]); evil[5] = 332
  k.C.gates[0].message(a.ws.c, JSON.stringify({ t: 'p', d: { w72: [[W, epoch, [evil]]] } }), k.clock()); await play(k, [b], 500); assert.equal(k.W.own[W].rows.get(100)[5], 302)
  await play(k, all, 4000); assert.equal(a.mobs[0].cb.hp, 302); assert.equal(a.host(0), 'b')
  b.go(800, 800); await play(k, all, 3000); assert.equal(a.host(0), 'a', '走遠就交給還在附近的人'); assert.equal(a.mobs[0].cb.hp, 302)
})

test('沒人在附近的群停住不算；再有人靠近時沿用上次血量，屍體補上經過時間好讓牠重生', async t => {
  const k = kitw(t), a = fighter(k, 'a', 295, 262), b = fighter(k, 'b', 330, 262), all = [a, b]; await play(k, all, 5000)
  a.strike(0, 40); a.strike(1, 332); await play(k, all, 500); a.go(900, 900); b.go(900, 905); await play(k, all, 5000); assert.equal(a.host(0), '')
  await play(k, all, 20000); b.go(310, 262); await play(k, all, 3000); assert.equal(b.host(0), 'b'); assert.equal(b.mobs[0].cb.hp, 292); assert.equal(b.mobs[1].cb.st, 'dead'); assert.ok(b.mobs[1].cb.t > 18, '屍體時間 ' + b.mobs[1].cb.t)
})

test('主控指派規則：近的優先、不穩的往後排、要近 40 公尺以上並維持三秒才換手', () => {
  const g = { x: 0, y: 0, r: 10 }, E = (slot, x, o = {}) => ({ slot, x, y: 0, at: 1000, born: -9000, ready: true, away: false, lost: 0, gap: 100, ...o }), own = { ent: null, want: null, since: 0 }
  const a = E(1, 50), b = E(2, 5), slow = E(3, 1, { gap: 1500 })
  assert.equal(pickOwner(g, own, [a, slow], 1000), a, '近但網路不穩的人不優先'); own.ent = a
  assert.equal(pickOwner(g, own, [a, b], 1000), a); a.at = b.at = 3900; assert.equal(pickOwner(g, own, [a, b], 3900), a); a.at = b.at = 4100; assert.equal(pickOwner(g, own, [a, b], 4100), b)
  own.ent = a; own.want = null; b.x = 20; assert.equal(pickOwner(g, own, [a, b], 9999999) , null, '全部都沒有新上傳就沒人主持')
  for (const x of [E(4, 5, { away: true }), E(5, 5, { lost: 1 }), E(6, 500)]) assert.equal(pickOwner(g, { ent: null }, [x], 1000), null)
})
