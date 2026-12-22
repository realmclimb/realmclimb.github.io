/* Astra 第二輪退件（對 958896c2）O1～O4 的回歸測試，先在 958896c2 上確認會失敗。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { doc, fighter, play, show, wipe } from './fighter.mjs'
import { groupOf } from '../client/map/mp/mob_groups.mjs'
import { World } from '../core/world.mjs'
const W0 = groupOf(100), sorted = l => [...l].sort()

/* ---------- O1 主控死結 ---------- */
const agree = (k, ps) => { const o = k.W.own[W0].ent?.peer; assert.ok(o, '灰狼要有主控'); for (const p of ps) assert.equal(p.host(0), o, p.id + ' 的看法'); return o }
for (const n of [2, 5]) test('O1 ' + n + ' 人同時斷線七秒再恢復：灰狼重新有主控，血量照樣同步', async t => {
  wipe(); const k = kit(t), P = Array.from({ length: n }, (_, i) => fighter(k, 'p' + i, 295 + i * 8, 262)); await play(k, P, 6000); agree(k, P)
  P[1].strike(0, 40); await play(k, P, 500)
  k.net.down = true; for (const p of P) p.ws.cut(); await play(k, P, 7000); k.net.down = false; await play(k, P, 12000)
  const o = agree(k, P); P.find(p => p.id !== o).strike(0, 50); await play(k, P, 800); for (const p of P) assert.equal(p.mobs[0].cb.hp, 242, p.id)
})
test('O1 所有分頁一起切到背景再切回前景：灰狼重新有主控', async t => {
  wipe(); const k = kit(t), P = [0, 1, 2].map(i => fighter(k, 'p' + i, 295 + i * 8, 262)); await play(k, P, 6000); agree(k, P)
  show(false); await play(k, P, 7000); assert.equal(k.W.own[W0].ent, null, '背景分頁不能當主控'); show(true); await play(k, P, 5000)
  agree(k, P); P[0].strike(0, 32); await play(k, P, 800); for (const p of P) assert.equal(p.mobs[0].cb.hp, 300)
})
test('O1 世界重啟：所有人重連後有主控，血量接得上', async t => {
  wipe(); const k = kit(t), P = [0, 1, 2].map(i => fighter(k, 'p' + i, 295 + i * 8, 262)); await play(k, P, 6000); P[1].strike(0, 32); await play(k, P, 500)
  k.restart(); await play(k, P, 9000); agree(k, P); assert.equal(k.W.online, 3); P[2].strike(0, 50); await play(k, P, 800); for (const p of P) assert.equal(p.mobs[0].cb.hp, 250)
})
test('O1 還沒滿三秒、還沒收到完整快照之前不得回報就緒', async t => {
  wipe(); const k = kit(t), P = [0, 1].map(i => fighter(k, 'p' + i, 295 + i * 8, 262)); await play(k, P, 6000)
  k.net.down = true; for (const p of P) p.ws.cut(); await play(k, P, 7000); k.net.down = false
  let on = 0; for (let i = 0; i < 100; i++) { await play(k, P, 100); if (k.W.online === 2 && !on) on = k.clock(); if (k.W.own[W0].ent) break } assert.ok(on && k.clock() - on >= 2800, '連上後 ' + (k.clock() - on))
})

/* ---------- O2 傷害帳與領獎憑據 ---------- */
for (const n of [100, 101, 200, 500]) test('O2 ' + n + ' 人打死同一隻狼：每個人都剛好領一次，包括最後一位', { timeout: 120000 }, async t => {
  wipe(); const hp = n * 10, k = kit(t, { hp, world: { maxPlayers: 600 } }), a = fighter(k, 'aa', 296, 262, { hp }), P = [a, fighter(k, 'zz', 330, 262, { hp })]
  await play(k, P, 5000); assert.equal(k.W.own[W0].ent.peer, 'aa'); const B = []; for (let i = 0; i < n - 2; i++) B.push(k.bot('b' + String(i).padStart(3, '0'), 300 + (i % 20), 280 + (i / 20 | 0)))
  await play(k, P, 4000, B); assert.equal(k.W.online, n)
  for (let i = 0; i < B.length; i++) { B[i].hit(100, 1, 10); if (i % 100 === 99) await play(k, P, 100) } await play(k, P, 1500, B); assert.equal(a.mobs[0].cb.hp, 20, '所有人的傷害都進帳'); assert.equal(k.W.fight.mobs.get(100).led.size, n - 2)
  P[1].strike(0, 10); await play(k, P, 600, B); a.strike(0, 10); await play(k, P, 3000, B)
  assert.equal(k.W.receipt(100)?.book.length, n, '世界保存完整名單'); assert.deepEqual([a.awards, P[1].awards], [[100], [100]]); const miss = B.filter(b => b.pays.length !== 1); assert.equal(miss.length, 0, miss.length + ' 人沒領到或多領，例 ' + miss[0]?.id)
  assert.ok(B.every(b => b.pays[0][1] === 100 && b.pays[0][2] === 1 && b.pays[0][4] === 10)); await play(k, P, 7000, B); assert.ok(B.every(b => b.pays.length === 1), '確認過就不再重送')
})
test('O2 200 人打到一半主控斷線：名單在世界手上，不重扣血、不漏人', { timeout: 60000 }, async t => {
  wipe(); const n = 200, hp = 5000, k = kit(t, { hp }), a = fighter(k, 'aa', 296, 262, { hp }), z = fighter(k, 'zz', 330, 262, { hp }), P = [a, z]; await play(k, P, 5000)
  const B = []; for (let i = 0; i < n; i++) B.push(k.bot('b' + String(i).padStart(3, '0'), 300 + (i % 20), 280 + (i / 20 | 0))); await play(k, P, 3000, B); for (const b of B) b.hit(100, 1, 10); await play(k, P, 1500, B); assert.equal(z.mobs[0].cb.hp, 3000)
  a.ws.cut(); k.net.down = true; await play(k, [z], 2000, B); assert.equal(z.host(0), 'zz'); assert.equal(k.W.fight.mobs.get(100).led.size, n); assert.equal(z.mobs[0].cb.hp, 3000)
  for (const b of B) b.hit(100, 1, 15); await play(k, [z], 1500, B); assert.equal(z.mobs[0].cb.hp, 2000); z.strike(0, 2000); await play(k, [z], 3000, B)
  assert.deepEqual(z.awards, [100]); assert.ok(B.every(b => b.pays.length === 1 && b.pays[0][4] === 15)); assert.equal(k.W.receipt(100).book.length, n + 1)
})
test('O2 出傷後斷線：回來仍領得到，而且只有一次；世界重啟也不會弄丟憑據', async t => {
  wipe(); const k = kit(t), P = ['aa', 'mm', 'zz'].map((id, i) => fighter(k, id, 296 + i * 10, 262, { v2: true })), [a, m, z] = P; await play(k, P, 6000)
  m.strike(0, 30); z.strike(0, 30); await play(k, P, 600); k.net.down = true; m.ws.cut(); m.mobs[0].cb.st = 'roam'; await play(k, [a, z], 1000); a.strike(0, 272); await play(k, [a, z], 1500); assert.deepEqual([a.awards, z.awards, m.awards], [[100], [100], []])
  await play(k, [a, z], 8000); k.net.down = false; k.restart(); await play(k, P, 12000); assert.deepEqual(m.awards, [100]); assert.deepEqual([a.awards, z.awards], [[100], [100]])
})
test('O2 主控冒名：沒出過傷的人塞進帳本也領不到憑據；已死的一代補送也不會重發', async t => {
  wipe(); const k = kit(t), a = fighter(k, 'aa', 296, 262), z = fighter(k, 'zz', 330, 262), P = [a, z], b = k.bot('idle', 320, 262, { mv: 7 }); await play(k, P, 6000, [b])
  a.mobs[0].net.book.set('idle', 50); a.room.presence({ l72: [[W0, k.W.own[W0].epoch, [[100, 1, [['idle', 50, 0, 0]]]]]] }); z.strike(0, 100); await play(k, P, 600, [b]); a.strike(0, 232); await play(k, P, 3000, [b]); assert.deepEqual(b.pays, []); assert.deepEqual(z.awards, [100]); assert.deepEqual(sorted(k.W.receipt(100).book.map(x => x[0])), ['u-aa|', 'u-zz|'])
})
test('O2 高頻快照不帶傷害帳；確認只給出手的人，旁人只看得到跳字', async t => {
  wipe(); const k = kit(t), a = fighter(k, 'aa', 296, 262), z = fighter(k, 'zz', 330, 262), P = [a, z], b = k.bot('look', 320, 262, { mv: 7 }), c = k.bot('hits', 321, 262, { mv: 7 }); await play(k, P, 6000, [b, c]); c.hit(100, 1, 25); z.strike(0, 10); await play(k, P, 1000, [b, c])
  assert.equal(k.W.own[W0].rows.get(100)[5], 297); assert.deepEqual(k.W.own[W0].rows.get(100)[24], []); assert.deepEqual(b.acks, []); assert.ok(b.hits >= 2); assert.deepEqual(c.acks, [[100, 1, 1, 25, [[1, 25, 1, 0]]]])
})

/* ---------- O3 排隊 ---------- */
const mini = (o = {}) => { const W = new World({ graceMs: 0, slotRestMs: 0, ...o }, 0), sent = []; W.attach('g', it => sent.push(...it)); W.attach('h', it => sent.push(...it)); let now = 0; return { W, sent, hi: (cid, peer, uid, g = 'g') => W.up(g, [{ k: 'hello', cid, peer, uid, meta: {} }], new Uint8Array(0), now), bye: (cid, peer, g = 'g') => W.up(g, [{ k: 'bye', slot: W.byPeer.get(peer).slot, cid, clean: true }], new Uint8Array(0), now), un: (cid, g = 'g') => W.up(g, [{ k: 'unwait', cid }], new Uint8Array(0), now), go: (ms = 100) => { now += ms; W.tick(now) } } }
test('O3 排隊中重連：同一個 peer 只占一格，順位保留，遲到的舊連線離開不影響新的', () => {
  const o = mini({ maxPlayers: 1 }); o.hi(1, 'x', 'ux'); o.hi(2, 'a', 'ua'); o.hi(3, 'b', 'ub'); o.hi(4, 'a', 'ua', 'h'); o.go(); assert.deepEqual(o.W.wait.map(w => [w.h.peer, w.gate, w.cid]), [['a', 'h', 4], ['b', 'g', 3]])
  assert.ok(o.sent.some(i => i.k === 'kick' && i.cid === 2 && i.ws === 4002)); o.un(2); assert.equal(o.W.wait.length, 2); o.bye(1, 'x'); o.go(); assert.equal(o.W.byPeer.get('a').cid, 4); assert.equal(o.W.online, 1); o.hi(5, 'a', '別人'); assert.ok(o.sent.length); assert.equal(o.W.wait.length, 1)
})
test('O3 排隊不能繞過同帳號兩條上限；晉升時重新檢查', () => {
  const o = mini({ maxPlayers: 2 }); o.hi(1, 'x', 'ux'); o.hi(2, 'y', 'uy'); for (let i = 0; i < 4; i++) o.hi(10 + i, 's' + i, 'same'); assert.equal(o.W.wait.length, 2); assert.deepEqual(o.W.wait.map(w => w.h.peer), ['s2', 's3']); o.go()
  assert.equal(o.sent.filter(i => i.k === 'kick' && i.ws === 4006).length, 2); o.bye(1, 'x'); o.bye(2, 'y'); o.go(); assert.deepEqual(sorted([...o.W.ents.values()].map(e => e.peer)), ['s2', 's3'])
  /* 晉升當下 peer 已經在場上（例如換門口重連）：不得占第二格 */
  const q = mini({ maxPlayers: 2 }); q.hi(1, 'x', 'ux'); q.hi(2, 'y', 'uy'); q.hi(3, 'a', 'ua'); q.W.cfg.maxPlayers = 3; q.W.wait.push({ ...q.W.wait[0], cid: 9 }); q.W.cfg.maxPlayers = 4; q.go(); assert.equal([...q.W.ents.values()].filter(e => e.peer === 'a').length, 1)
})
test('O3 一條在場、兩條排隊的同帳號：總數仍不超過兩條', () => { const o = mini({ maxPlayers: 1 }); o.hi(1, 's0', 'same'); o.hi(2, 's1', 'same'); o.hi(3, 's2', 'same'); o.go(); const all = [...o.W.ents.values()].map(e => e.peer).concat(o.W.wait.map(w => w.h.peer)); assert.equal(all.length, 2); assert.deepEqual(sorted(all), ['s1', 's2']) })

/* ---------- 自查補的邊角 ---------- */
test('斷線期間自己打死狼又等到重生：連回來回到世界的進度，不會永遠對不上；之後打死同一代照樣領得到', async t => {
  wipe(); const k = kit(t), P = ['aa', 'zz'].map((id, i) => fighter(k, id, 296 + i * 10, 262, { v2: true })), [a, z] = P; await play(k, P, 6000); a.strike(0, 20); await play(k, P, 500)
  k.net.down = true; z.ws.cut(); await play(k, P, 500); z.strike(0, 400); await play(k, P, 3500); assert.deepEqual(z.awards, [100], '斷線超過三秒半，本機先發'); z.mobs[0].net.respawn(2); Object.assign(z.mobs[0].cb, { st: 'roam', hp: 332, t: 0 })
  await play(k, P, 6000); k.net.down = false; await play(k, P, 9000); assert.equal(z.mobs[0].net.gen, a.mobs[0].net.gen); assert.equal(z.mobs[0].cb.hp, a.mobs[0].cb.hp); assert.equal(z.mobs[0].cb.st, a.mobs[0].cb.st)
  if (a.mobs[0].cb.st !== 'dead') { a.strike(0, 400); await play(k, P, 800) } for (const p of P) p.go(420, 262); await play(k, P, 18000); a.mobs[0].net.respawn(2); Object.assign(a.mobs[0].cb, { st: 'roam', hp: 332, t: 0 }); await play(k, P, 500); assert.equal(z.mobs[0].net.gen, 2); z.strike(0, 332); await play(k, P, 1500); assert.deepEqual(z.awards, [100, 100], '世界的第二代是新的一次')
})
test('隊友打死、自己沒出傷：隊伍分享經驗照舊，由世界判定', async t => {
  wipe(); const k = kit(t), P = ['aa', 'mm', 'zz'].map((id, i) => fighter(k, id, 296 + i * 10, 262, { v2: true })), [a, m, z] = P, pty = { id: 'T1', ld: 'mm', m: ['mm', 'zz'] }; m.room.presence({ pty }); z.room.presence({ pty }); await play(k, P, 6000)
  m.strike(0, 100); await play(k, P, 600); a.strike(0, 232); await play(k, P, 1500);
  assert.deepEqual([a.awards, m.awards, z.awards, z.shares], [[100], [100], [], [100]])
})
