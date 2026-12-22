/* Astra 第一輪退件的回歸測試。每一項都先在 b44d11b3 上確認會失敗。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { World } from '../core/world.mjs'
import { FULL, HEAD, packUp, r16, readEntry } from '../core/proto.mjs'
import { buildGroups, pickOwner } from '../core/mobs.mjs'

/* ---------- 1 同一點 500 人 ---------- */
test('500 人完全同座標：每人仍是近 40、中 100、遠 359，名額穩定，近的每秒 10 次', async t => {
  const k = kit(t, { world: { maxPlayers: 500 } }), g = k.C.gates[0], P = [], out = {}; let bytes = 0, count = null
  for (let i = 0; i < 500; i++) {
    const c = g.open({ send(d) { if (!count) return; bytes += d.length; if (i !== 77 || typeof d === 'string') return; let o = HEAD; for (let n = r16(d, 4); n--;) { o = readEntry(d, o, out); count.set(out.id, (count.get(out.id) || 0) + 1) } }, close() {} }, k.clock())
    g.message(c, JSON.stringify({ t: 'hello', v: 2, peer: 'p' + i, uid: 'u' + i, d: { g: 'm1', n: '人' + i } }), k.clock()); P.push(c)
  }
  const step = async n => { for (let r = 0; r < n; r++) { for (const c of P) g.message(c, packUp(g.n & 65535, 2, [565, 255, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000], 24), k.clock()); await k.run(100) } }
  await k.run(300); await step(50)
  for (const c of [P[0], P[77], P[499]]) assert.deepEqual([c.near.length, c.mid.length, c.far.length], [40, 100, 359])
  const before = P.map(c => new Set(c.near)); count = new Map(); await step(50)
  assert.ok(P.every((c, i) => c.near.length === 40 && c.near.every(s => before[i].has(s))), '站著不動時近級名單不換人')
  const v = [...count.values()].map(x => x / 5).sort((a, b) => b - a); assert.equal(v.length, 499)
  assert.ok(v[39] >= 9 && v[40] < 5 && v[139] >= 2.8 && v[498] >= 0.8, [v[39], v[40], v[139], v[498]].join())
  const pick = new Map(); for (const c of P) for (const s of c.near) pick.set(s, (pick.get(s) || 0) + 1); assert.ok(Math.max(...pick.values()) <= 80, '不是大家都只看同樣 40 個人')
  t.diagnostic('每人下行 ' + (bytes / 5 / 500 / 1024).toFixed(1) + ' KB/s')
})
test('邊界桶：45 公尺處擠 200 人，近級照樣補滿，不會整桶掉下去', async t => {
  const k = kit(t), g = k.C.gates[0], P = [], add = (i, x) => { const c = g.open({ send() {}, close() {} }, k.clock()); g.message(c, JSON.stringify({ t: 'hello', v: 2, peer: 'p' + i, uid: 'u' + i, d: { g: 'm1' } }), k.clock()); P.push([c, x]) }
  add(0, 500); for (let i = 1; i <= 10; i++) add(i, 505); for (let i = 11; i <= 210; i++) add(i, 545)
  await k.run(300); for (let r = 0; r < 25; r++) { for (const [c, x] of P) g.message(c, packUp(g.n & 65535, 2, [x, 255, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000], 24), k.clock()); await k.run(100) }
  const c = P[0][0]; assert.deepEqual([c.near.length, c.mid.length, c.far.length], [40, 100, 70]); for (let i = 1; i <= 10; i++) assert.ok(c.near.includes(P[i][0].slot), '最近的 10 人一定在近級')
})

/* ---------- 2 停頓後恢復 ---------- */
for (const [ms, name] of [[7000, '七秒（伺服器已停送）'], [2500, '兩秒半（還沒停送就恢復）']])
  test('兩個門口：A 的下行斷 ' + name + '，期間 B 走到看不見的地方，恢復後 A 不留幽靈', async t => {
    const k = kit(t, { gates: 2 }), a = k.player('a', 565, 255), b = k.player('b', 570, 255), c = k.player('c', 575, 255); await k.run(2000)
    assert.notEqual(a.ws.g, b.ws.g); assert.deepEqual(a.sees(), ['b', 'c'])
    a.ws.choke = true; await k.run(500); b.at(950, 950); c.at(580, 256); await k.run(ms - 500)
    a.ws.choke = false; await k.run(5000)
    assert.deepEqual(a.sees(), ['c'], '恢復後只剩還在範圍內的人'); assert.equal(a.of('c').s[0], 580); assert.equal(a.room.connected(), true)
    b.at(570, 255); await k.run(1500); assert.deepEqual(a.sees(), ['b', 'c'])
  })
test('主控的下行停住時，門口會通知世界換人，恢復後不會兩人都以為自己是主控', async t => {
  const k = kit(t, { gates: 2 }), g = buildGroups().find(g => g.ids.includes(100)), a = k.player('a', g.x, g.y), b = k.player('b', g.x + 30, g.y); await k.run(5000)
  assert.equal(k.W.own[g.gid].ent.peer, 'a'); a.ws.choke = true
  for (let i = 0; i < 80; i++) { a.at(g.x + i * 0.05, g.y); await k.run(100) }
  assert.equal(k.W.own[g.gid].ent.peer, 'b'); a.ws.choke = false; await k.run(4000)
  assert.equal(a.room.world.peerOf(g.gid), k.W.own[g.gid].ent.peer); assert.equal(b.room.world.peerOf(g.gid), k.W.own[g.gid].ent.peer)
})

/* ---------- 3 怪物主控 ---------- */
const row = (id, gen, hp, st, tm, book = []) => [id, gen, 300, 262, 0, hp, st, tm, '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, book, [0], [0, 0, 0]]
const G = buildGroups().find(g => g.ids.includes(100))
/* 只用世界端：兩位玩家，時間自己推 */
function world(old) {
  const W = new World({ slotRestMs: 0 }, 0), o = { W, sent: [], now: 0 }; if (old) W.load(old)
  W.attach('g', it => o.sent.push(...it))
  o.join = (cid, peer) => { W.up('g', [{ k: 'hello', cid, peer, uid: 'u' + peer, meta: {} }], new Uint8Array(0), o.now); return W.byPeer.get(peer) }
  o.pos = (e, flags = 2, x = G.x) => { const b = packUp(0, flags, [x, G.y, 0, 0, '', 0, 1, 0, 0, 0], 0), z = new Uint8Array(FULL); z[0] = e.slot & 255; z[1] = e.slot >> 8; z[2] = flags; z.set(b.subarray(4), 4); W.up('g', [], z, o.now) }
  o.go = (ms, es, flags) => { for (let i = 0; i < ms / 100; i++) { o.now += 100; for (const e of es) o.pos(e, flags); W.tick(o.now) } }
  o.rows = (e, r) => W.up('g', [{ k: 'mob', slot: e.slot, cid: e.cid, g: G.gid, e: W.own[G.gid].epoch, r }], new Uint8Array(0), o.now)
  /* 傷害帳：先讓每個人真的報過傷害，再由主控送增量 */
  o.led = (e, id, gen, l) => { for (const [p, n] of l) { const x = W.byPeer.get(p); if (x) W.up('g', [{ k: 'dmg', slot: x.slot, cid: x.cid, d: { d72: [[id, gen, n]] } }], new Uint8Array(0), o.now) } W.up('g', [{ k: 'led', slot: e.slot, cid: e.cid, g: G.gid, e: W.own[G.gid].epoch, l: [[id, gen, l.map(([p, n]) => [p, n, 0, 0])]] }], new Uint8Array(0), o.now) }
  return o
}
test('還沒就緒的人不得接任主控，寧可先沒人主持；就緒旗標造假也要在線滿三秒', () => {
  const E = (o = {}) => ({ slot: 1, x: 0, y: 0, at: 5000, born: 0, ready: true, away: false, lost: 0, gap: 100, ...o }), g = { x: 0, y: 0, r: 10 }
  assert.equal(pickOwner(g, { ent: null }, [E({ ready: false })], 5000), null); assert.equal(pickOwner(g, { ent: null }, [E({ born: 3000 })], 5000), null); assert.equal(pickOwner(g, { ent: null }, [E({ stall: true })], 5000), null); assert.ok(pickOwner(g, { ent: null }, [E()], 5000))
  const o = world(), a = o.join(1, 'a'), b = o.join(2, 'b'); o.go(2500, [a, b]); assert.equal(o.W.own[G.gid].ent, null); o.go(1200, [a, b]); assert.ok(o.W.own[G.gid].ent)
})
test('屍體計時照每隻自己的最後快照補：同群另一隻較晚更新，也不會少算（應為 9 秒）', () => {
  const o = world(), a = o.join(1, 'a'), b = o.join(2, 'b'); o.go(4000, [a, b]); const own = o.W.own[G.gid], first = own.ent, other = first === a ? b : a
  o.rows(first, [row(100, 3, 0, 6, 1.5, [['a', 332]])]); o.go(2000, [a, b]); o.rows(first, [row(101, 3, 200, 0, 0)])
  /* 主控斷線，七秒半後另一位回到附近接手 */
  const t0 = o.now; o.W.up('g', [{ k: 'bye', slot: first.slot, cid: first.cid, clean: true }], new Uint8Array(0), o.now); o.sent.length = 0
  o.now = t0 + 4000; o.go(500, [other]); o.join(9, 'z'); o.go(1500, [other]); const it = o.sent.filter(i => i.k === 'own' && i.g === G.gid && i.slot === other.slot).pop()
  assert.ok(it); const at = it.r.find(r => r[0] === 100); assert.ok(Math.abs(at[7] - 9) < 0.5, '屍體時間 ' + at[7]); assert.equal(it.r.find(r => r[0] === 101)[7], 0)
})
test('世界重啟：血量、重生代、獎勵收據、千羽收據都恢復；同一代死過就不能復活再領一次', () => {
  const o = world(), a = o.join(1, 'a'), b = o.join(2, 'b'); o.go(4000, [a, b]); const e = o.W.own[G.gid].ent, epoch = o.W.own[G.gid].epoch
  o.led(e, 100, 3, [['a', 200], ['b', 132]]); o.rows(e, [row(100, 3, 0, 6, 1, [2, 332]), row(101, 5, 77, 1, 0), ['senba', 'a', 7, 2, [[100, 3]], G.gid]])
  assert.ok(o.W.due(o.now), '死亡要立刻存'); const disk = JSON.parse(JSON.stringify(o.W.save(o.now, true))); assert.equal(o.W.due(o.now), false)
  const p = world(disk); p.now = o.now + 4000; p.W.now = p.now; const c = p.join(1, 'c'), d = p.join(2, 'd'); p.go(4000, [c, d]); const own = p.W.own[G.gid]
  assert.ok(own.ent && own.epoch > epoch, '任期一定比重啟前大'); assert.equal(own.rows.get(101)[5], 77); assert.equal(own.rows.get(101)[1], 5); assert.ok(own.rows.get(100)[7] > 7.5, '停機時間也算進屍體計時'); assert.equal(own.sen.get('a').r[2], 7)
  assert.deepEqual(p.W.receipt(100), { gen: 3, book: [['a', 200], ['b', 132]] })
  p.rows(own.ent, [row(100, 3, 332, 0, 0)]); assert.equal(own.rows.get(100)[6], 6, '同一代不能復活'); p.rows(own.ent, [row(101, 4, 332, 0, 0)]); assert.equal(own.rows.get(101)[1], 5, '重生代不倒退')
  p.led(own.ent, 100, 3, [['a', 50]]); p.rows(own.ent, [row(100, 3, 0, 6, 20, [1, 50])]); assert.deepEqual(p.W.receipt(100).book, [['a', 200], ['b', 132]], '收據只能增加，不能被改少')
  p.rows(own.ent, [row(100, 4, 332, 0, 0)]); assert.equal(own.rows.get(100)[1], 4, '下一代正常重生')
})
test('存檔節奏：只有血量變時最快兩秒一次，沒變就不寫；壞掉的存檔不影響開機', () => {
  const o = world(), a = o.join(1, 'a'), b = o.join(2, 'b'); o.go(4000, [a, b]); const e = o.W.own[G.gid].ent; o.W.save(o.now); let n = 0
  for (let i = 0; i < 100; i++) { o.go(100, [a, b]); o.rows(e, [row(101, 5, 300 - i, 1, 0)]); if (o.W.due(o.now)) { n++; o.W.save(o.now) } } assert.ok(n >= 4 && n <= 5, n + ' 次')
  o.go(3000, [a, b]); o.W.save(o.now); o.go(5000, [a, b]); assert.equal(o.W.due(o.now), false)
  for (const x of [null, 5, {}, { v: 9 }, { v: 1, g: 'x' }, { world: { v: 2, g: [[1, [[['bad'], 'x']], 5, null]] }, 'mob:100': { l: ['x', 3], k: 7 }, claims: [[1], 'x'] }]) assert.doesNotThrow(() => { const W = new World(); W.load(x); W.tick(1) })
})
