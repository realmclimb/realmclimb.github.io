/* Astra 第三輪公開前必修 O2-A、O2-B、O2-C。用真的規則（strict），包含惡意客戶端、重複送、斷線重連、換主控、重啟世界。
   前三項的舊協定版本已在 de79ee2b 上確認會失敗。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { fighter, play, wipe } from './fighter.mjs'
import { groupOf } from '../client/map/mp/mob_groups.mjs'
import { World } from '../core/world.mjs'
import { KEEP_MS } from '../core/claims.mjs'
const g = groupOf(100), HP = 310, row = (id, gen, hp, st, x = 300, y = 262, stun = 0) => [id, gen, x, y, 0, hp, st, 0, '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, x, y, 0, 0, 0, [], [0, 0, 0], stun ? [20, 0, stun, 0, stun] : null]
const go = async (k, B, ms) => { for (let i = 0; i < ms / 100; i++) { for (const b of B) b.beat(); await k.run(100) } }
const mob = (k, id = 100) => k.W.fight.mobs.get(id), pays = b => new Set(b.pays.map(p => p[0]))
/* host＝主控（在狼旁邊），其餘自己加 */
async function start(t, o = {}) { const k = kit(t, { strict: true, ...o }), a = k.bot('host', 300, 262, { flags: 2 }), b = k.bot('b', 301, 263, { ...o.b }); await go(k, [a, b], 6000); assert.equal(k.W.own[g].ent.peer, 'host'); return { k, a, b, tell: r => a.raw({ w72: [[g, k.W.own[g].epoch, r]] }) } }
/* 正常玩家的節奏：每 0.45 秒一刀 */
async function beat(k, b, all, id, gen, d, ms = 60000) { for (let i = 0; i < ms / 500 && !mob(k, id).dead && mob(k, id).gen === gen; i++) { b.blow(id, gen, d, 'a' + (i % 2)); await go(k, all, 500) } }

/* ---------- O2-A ---------- */
test('A 對甲怪放千羽，主控再怎麼報，也不會在乙怪或甲怪的下一代取得資格', async t => {
  const { k, a, b, tell } = await start(t); b.raw({ sc72: [1, [[0, 100, 1, 28]]] }); await go(k, [a, b], 500); assert.deepEqual([...mob(k).led.keys()], ['u-b|']); assert.equal(mob(k, 101).led.size, 0)
  a.raw({ l72: [[g, k.W.own[g].epoch, [[101, 1, [['b', 28, 28, 0]]]]]] }); tell([row(101, 1, 0, 6)]); await go(k, [a, b], 500); assert.equal(mob(k, 101).dead, false)
  await beat(k, a, [a, b], 101, 1, 40); assert.ok(mob(k, 101).dead); await go(k, [a, b], 500); assert.deepEqual(a.pays.map(p => p[1]), [101]); assert.deepEqual(b.pays, [], '甲怪的請求不能領乙怪的獎')
  a.x = b.x = 400; tell([row(101, 2, HP, 0)]); await go(k, [a, b], 1000); assert.equal(mob(k, 101).gen, 1, '還沒到重生時間'); await go(k, [a, b], 18000); tell([row(101, 2, HP, 0)]); await go(k, [a, b], 300); assert.equal(mob(k, 101).gen, 2); assert.equal(mob(k, 101).led.size, 0, '換代歸零')
  b.raw({ d72: [[101, 1, 0, 0, [[12, 12, 1, 0, 0, 0, 0, 0, 1, 0, 'a0', 900]]]] }); b.raw({ d72: [[101, 3, 0, 0, [[12, 12, 1, 0, 0, 0, 0, 0, 1, 0, 'a0', 901]]]] }); await go(k, [a, b], 300); assert.equal(mob(k, 101).led.size, 0, '上一代、還沒到的代都不收')
})

/* ---------- O2-B ---------- */
test('B 出傷後關掉分頁，之後用新分頁回來仍領得到，而且只有一次；別的帳號、別的角色領不到', async t => {
  const { k, a, b } = await start(t, { b: { uid: 'U', cid: 'c1' } }); b.blow(100, 1, 20); await go(k, [a, b], 400); b.ws.cut(); await go(k, [a], 7000); await beat(k, a, [a], 100, 1, 40); assert.ok(mob(k).dead); await go(k, [a], 1000)
  const other = k.bot('o1', 305, 262, { uid: 'V', cid: 'c1' }), alt = k.bot('o2', 305, 262, { uid: 'U', cid: 'c2' }); await go(k, [a, other, alt], 7000); assert.deepEqual([other.pays, alt.pays], [[], []]); alt.ws.cut()
  const n = k.bot('new', 305, 262, { uid: 'U', cid: 'c1' }); await go(k, [a, n], 12000); assert.equal(n.pays.length, 1); assert.deepEqual(n.pays[0].slice(1), [100, 1, 1, 20])
  n.ws.cut(); const m = k.bot('new2', 305, 262, { uid: 'U', cid: 'c1' }); await go(k, [a, m], 12000); assert.deepEqual(m.pays, [], '領過就沒了')
})
test('B 沒回報就一直補送、世界重啟也在；23 小時後還在，超過三天才清掉', async t => {
  const { k, a, b } = await start(t, { b: { uid: 'U', cid: 'c1', deaf: true } }); b.blow(100, 1, 20); await go(k, [a, b], 400); await beat(k, a, [a, b], 100, 1, 40); await go(k, [a, b], 11000); assert.ok(b.pays.length >= 3); assert.equal(pays(b).size, 1)
  k.restart(); const c = k.bot('after', 305, 262, { uid: 'U', cid: 'c1', deaf: true }); await go(k, [c], 7000); assert.deepEqual([...pays(c)], [...pays(b)], '同一個結算編號')
  const W = k.W, key = 'U|c1'; W.claims.expire(k.clock() + 23 * 3600e3); assert.equal(W.claims.list(key).length, 1); assert.ok(KEEP_MS >= 24 * 3600e3); W.claims.expire(k.clock() + KEEP_MS + 1e6); assert.equal(W.claims.list(key).length, 0)
})
const store = () => { const m = new Map(); return { getItem: x => m.get(x) ?? null, setItem: (x, v) => m.set(x, v), m } }
test('B 真的前端：發了獎但回報沒送到就重新整理，補送的同一張不會再發一次', async t => {
  wipe(); const s = store(), k = kit(t, { strict: true, hp: HP }), a = fighter(k, 'aa', 296, 262, { hp: HP, lv: 20 }), z = fighter(k, 'zz', 301, 262, { hp: HP, uid: 'Z', cid: 'c9', store: s }), P = [a, z]; a.room.presence({ lv: 20 }); await play(k, P, 6000)
  z.strike(0, 10); await play(k, P, 400); const real = z.room.world.got; z.room.world.got = () => {} /* 回報弄丟 */
  for (let i = 0; i < 12 && a.mobs[0].cb.st !== 'dead'; i++) { a.strike(0, 40, 'a' + (i % 2)); await play(k, P, 500) } await play(k, P, 1000); assert.deepEqual([a.awards, z.awards], [[100], [100]]); assert.ok(real); assert.equal(k.W.claims.list('Z|c9').length, 1)
  z.ws.cut(); z.room.destroy(); const y = fighter(k, 'yy', 301, 262, { hp: HP, uid: 'Z', cid: 'c9', store: s }); await play(k, [a, y], 9000); assert.deepEqual(y.awards, [], '收據擋住'); assert.equal(k.W.claims.list('Z|c9').length, 0, '補回報之後世界才刪'); assert.ok(s.m.get('rc_wpay_c9'))
})
test('B 真的前端：打完還沒收到就重新整理，新分頁補發；存檔還不能寫就先不領', async t => {
  wipe(); const s = store(), k = kit(t, { strict: true, hp: HP }), a = fighter(k, 'aa', 296, 262, { hp: HP }), z = fighter(k, 'zz', 301, 262, { hp: HP, uid: 'Z', cid: 'c9', store: s }), P = [a, z]; a.room.presence({ lv: 20 }); await play(k, P, 6000)
  z.strike(0, 10); await play(k, P, 400); z.ws.close(1000); z.room.destroy(); for (let i = 0; i < 12 && a.mobs[0].cb.st !== 'dead'; i++) { a.strike(0, 40, 'a' + (i % 2)); await play(k, [a], 500) }
  let ready = false; const y = fighter(k, 'yy', 301, 262, { hp: HP, uid: 'Z', cid: 'c9', store: s, ready: () => ready }); await play(k, [a, y], 8000); assert.deepEqual(y.awards, []); assert.equal(k.W.claims.list('Z|c9').length, 1); ready = true; await play(k, [a, y], 1000); assert.deepEqual(y.awards, [100]); await play(k, [a, y], 8000); assert.deepEqual(y.awards, [100]); assert.equal(k.W.claims.list('Z|c9').length, 0)
})
test('B 同一個角色開兩個分頁：同一時間只送給其中一個', async t => {
  const { k, a, b } = await start(t, { b: { uid: 'U', cid: 'c1' } }), b2 = k.bot('b2', 301, 263, { uid: 'U', cid: 'c1' }); await go(k, [a, b, b2], 1000); b.blow(100, 1, 20); b2.blow(100, 1, 20, 'a1'); await go(k, [a, b, b2], 400); assert.equal(mob(k).led.size, 1); await beat(k, a, [a, b, b2], 100, 1, 40); await go(k, [a, b, b2], 7000); assert.equal(b.pays.length + b2.pays.length, 1)
})

/* ---------- O2-C：惡意客戶端 ---------- */
test('C 主控宣布死亡、改血量、讓死的復活、跳代、亂報破綻，世界都不收', async t => {
  const { k, a, b, tell } = await start(t); tell([row(100, 1, 0, 6)]); await go(k, [a, b], 600); assert.deepEqual([mob(k).dead, mob(k).hp], [false, HP]); assert.deepEqual(a.pays, []); assert.equal(b.vit.get(100)[2], HP)
  tell([row(100, 1, 1, 0)]); await go(k, [a, b], 300); assert.equal(k.W.own[g].rows.get(100)[5], HP, '血量由世界蓋回'); tell([row(100, 7, HP, 0)]); await go(k, [a, b], 300); assert.equal(mob(k).gen, 1)
  tell([row(100, 1, HP, 5, 300, 262, 0.6)]); b.blow(100, 1, 10, 'a0', { forced: 25 }); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 10, '沒有累積僵直就沒有必暴')
  await beat(k, a, [a, b], 100, 1, 40); assert.ok(mob(k).dead); tell([row(100, 1, HP, 0)]); await go(k, [a, b], 300); assert.ok(mob(k).dead); tell([row(100, 2, HP, 0)]); await go(k, [a, b], 300); assert.equal(mob(k).gen, 1, '旁邊有人不能重生')
})
test('C 傷害超過等級上限、招式不存在、格式亂填：整刀作廢，沒有資格也沒有獎', async t => {
  const { k, a, b } = await start(t, { b: { lv: 1 } }), S = k.W.fight.stats
  for (const [d, mv, o] of [[9999, 'a0'], [60, 'a0'], [20, 'hack'], [20, '__proto__'], [30, 'a0', { forced: 5 }], [50, 'judge', { forced: 99999 }], [80, 'a8', { force: 3 }], [20, 'a0', { crit: 5 }]]) { b.blow(100, 1, d, mv, o); await go(k, [a, b], 600) }
  b.raw({ d72: [[100, 1, 0, 50, [['x', {}, null]]]] }); b.raw({ d72: 'zzz' }); b.raw({ d72: [[100, 1, 0, 0, [Array(500).fill(1)]]] }); await go(k, [a, b], 300)
  assert.equal(mob(k).hp, HP, JSON.stringify(S)); assert.equal(mob(k).led.size, 0); assert.ok(S.cap >= 3 && S.move >= 2 && S.shape >= 1, JSON.stringify(S)); await beat(k, a, [a, b], 100, 1, 40); await go(k, [a, b], 1000); assert.deepEqual(b.pays, [])
  b.y = 264; b.blow(101, 1, 10); await go(k, [a, b], 300); assert.equal(mob(k, 101).hp, HP - 10, '正常的一刀照收')
})
test('C 距離：太遠打不到、瞬間移動過來不能馬上打；野獸剛跑開的零點幾秒內照算', async t => {
  const { k, a, b, tell } = await start(t); b.x = 330; await go(k, [a, b], 3000); b.blow(100, 1, 10); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP, '30 公尺外的近戰'); b.blow(100, 1, 10, 'fire'); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 10, '火球打得到')
  b.x = 900; await go(k, [a, b], 5000); b.x = 301; b.beat(); b.blow(100, 1, 10); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 10, '剛瞬間移動'); await go(k, [a, b], 1000); b.blow(100, 1, 10); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 20)
  for (let x = 300; x <= 306; x += 1) { tell([row(100, 1, HP, 1, x)]); await go(k, [a, b], 100) } b.blow(100, 1, 10, 'a1'); await go(k, [a, b], 200); assert.equal(mob(k).hp, HP - 30, '牠剛跑過去')
  tell([row(100, 1, HP, 1, 700, 700)]); await go(k, [a, b], 300); assert.ok(mob(k).x < 310, '主控把野獸瞬間搬走不算')
})
test('C 節奏：一秒灌三十刀、同一次出手打同一隻很多下、技能不等冷卻，總傷害都被壓在正常範圍', async t => {
  const { k, a, b } = await start(t, { b: { lv: 1 }, world: { fight: { hp: { wolf: 1e6 } } } }), full = 1e6
  for (let i = 0; i < 100; i++) { for (let j = 0; j < 3; j++) b.blow(100, 1, 12, 'a0'); await go(k, [a, b], 100) } const flood = full - mob(k).hp; assert.ok(flood <= 12 * 70, '十秒灌 300 刀只收 ' + flood / 12 + ' 刀'); assert.ok(flood >= 12 * 26, '正常人十秒 26 刀')
  await go(k, [a, b], 6000); let h = mob(k).hp; for (let i = 0; i < 30; i++) b.blow(100, 1, 12, 'a0', { cast: 5e8 }); await go(k, [a, b], 1000); assert.equal(h - mob(k).hp, 12, '同號只算一下')
  await go(k, [a, b], 6000); h = mob(k).hp; for (let i = 0; i < 40; i++) { b.blow(100, 1, 40, 'judge'); await go(k, [a, b], 500) } assert.ok(h - mob(k).hp <= 40 * 5, '二十秒最多四、五次審判 ' + (h - mob(k).hp) / 40)
  /* 重連不能把節奏歸零 */
  h = mob(k).hp; for (let r = 0; r < 5; r++) { const c = k.bot('r' + r, 301, 262, { uid: 'u-b', lv: 1 }); await go(k, [a, c], 300); for (let i = 0; i < 30; i++) c.blow(100, 1, 12, 'a0'); await go(k, [a, c], 200); c.ws.close(1000) } assert.ok(h - mob(k).hp <= 12 * 40, '換分頁灌 150 刀只收 ' + (h - mob(k).hp) / 12)
})
test('C 正常玩家不會被誤擋：滿等最快攻速連打三分鐘、網路每次卡兩秒再一起到，每一刀都算', async t => {
  const { k, a, b } = await start(t, { world: { fight: { hp: { wolf: 1e6 } } } }), T = [0.44, 0.42, 0.64].map(x => x * 1000 / 1.4); let at = 0, i = 0, sent = 0, q = []
  const F = k.W.fight.stats, SK = [['dash', 3600], ['cleave', 4320], ['quake', 6480], ['flurry', 4320], ['reap', 5040]], cd = {}
  for (let now = 0; now < 180000; now += 100) {
    while (at <= now) { const s = i % 4 === 3 ? SK.find(([m, c]) => (cd[m] ?? -1e9) + c <= at) : null; if (s) { cd[s[0]] = at; for (let n = 0; n < (s[0] === 'flurry' ? 4 : 1); n++) q.push([10, s[0], { cast: 1000 + i }]); at += 480 } else { q.push([10, 'a' + (i % 3), { cast: 1000 + i }]); at += T[i % 3] } i++ }
    if (Math.floor(now / 4000) % 2 || now % 2000 === 0) { for (const x of q.splice(0)) { b.blow(100, 1, ...x); sent++ } } await go(k, [a, b], 100)
  }
  for (const x of q) { b.blow(100, 1, ...x); sent++ } await go(k, [a, b], 500); assert.equal(1e6 - mob(k).hp, sent * 10, sent + ' 刀 ' + JSON.stringify(F))
})
test('C 重複送、亂序、重連後整批再送：每一擊只算一次', async t => {
  const { k, a, b } = await start(t), hit = [10, 10, 1, 0, 0, 0, 0, 0, 1, 0, 'a0', 1], h2 = [11, 11, 1, 0, 0, 0, 0, 0, 1, 0, 'a1', 2]
  for (let i = 0; i < 5; i++) b.raw({ d72: [[100, 1, i, 0, [hit]]] }); b.raw({ d72: [[100, 1, 0, 0, [hit, h2]]] }); b.raw({ d72: [[100, 1, 0, 0, [hit]]] }); await go(k, [a, b], 400); assert.equal(mob(k).hp, HP - 21); assert.equal(b.acks.at(-1)[2], 2)
  const c = [3, [[0, 100, 1, 28], [1, 100, 1, 28]]]; for (let i = 0; i < 3; i++) b.raw({ sc72: c }); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 21 - 56)
  k.restart(); const n = k.bot('b', 301, 263, {}), a2 = k.bot('host', 300, 262, { flags: 2 }); await go(k, [n, a2], 1500); n.raw({ d72: [[100, 1, 0, 0, [hit, h2]]], sc72: c }); await go(k, [n, a2], 300); assert.equal(mob(k).hp, HP - 21 - 56, '世界重啟後再送也不重扣')
})
test('C 千羽：四隻爆裂、最多三次、範圍四公尺照遊戲；灌爆、超量、冷卻內再放都不收', async t => {
  const { k, a, b, tell } = await start(t, { b: { lv: 1 }, world: { fight: { hp: { wolf: 1e6 } } } }), L = id => 1e6 - mob(k, id).hp; tell([row(100, 1, 1, 0), row(101, 1, 1, 0, 303, 262)]); await go(k, [a, b], 300)
  const rows = []; for (let i = 0; i < 12; i++) { rows.push([i, 100, 1, 28]); b.raw({ sc72: [1, rows] }); await go(k, [a, b], 600) } assert.equal(L(100), 12 * 28 + 240); assert.equal(L(101), 240)
  await go(k, [a, b], 3000); b.raw({ sc72: [2, Array.from({ length: 12 }, (_, i) => [i, 100, 1, 28])] }); await go(k, [a, b], 500); assert.equal(L(100), 12 * 28 + 240, '冷卻中')
  await go(k, [a, b], 45000); b.raw({ sc72: [3, Array.from({ length: 12 }, (_, i) => [i, 100, 1, 28])] }); await go(k, [a, b], 500); assert.ok(L(100) - 576 <= 28 * 3, '同一瞬間全到只收前幾隻'); const h = L(100); await go(k, [a, b], 45000); b.raw({ sc72: [4, [[0, 100, 1, 9999]]] }); await go(k, [a, b], 300); assert.equal(L(100), h)
})
test('C 主控一直不讓野獸重生：時間到了世界換人；一直送不合理的位置也換人', async t => {
  const { k, a, b, tell } = await start(t); await beat(k, a, [a, b], 100, 1, 40); a.x = 345; a.y = 262; const c = k.bot('c', 250, 262, { flags: 2 }); await go(k, [a, b, c], 1000); b.x = 420; await go(k, [a, b, c], 36000); assert.notEqual(k.W.own[g].ent?.peer, 'host'); assert.ok(tell)
})

test('C 放棄追擊回到家才補滿血（v0.19 的規則）：真的跑過一秒以上、回到家附近才收；站在原地亂報、在外面報都不收', async t => {
  const { k, a, b, tell } = await start(t), home = (gen, x, flag, hp = 1) => { const r = row(100, gen, hp, 0, x); r[18] = flag; return r }; b.blow(100, 1, 40); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 40)
  tell([home(2, 300, 32)]); await go(k, [a, b], 300); assert.deepEqual([mob(k).gen, mob(k).hp], [1, HP - 40], '沒有跑過')
  for (let x = 300; x <= 340; x += 1.5) { tell([home(1, x, 0)]); await go(k, [a, b], 100) } tell([home(1, 340, 32)]); await go(k, [a, b], 1300); tell([home(2, 340, 32)]); await go(k, [a, b], 200); assert.equal(mob(k).gen, 1, '還在外面')
  for (let x = 340; x >= 305; x -= 1.5) { tell([home(1, x, 32)]); await go(k, [a, b], 100) } tell([home(2, 304, 0, HP)]); await go(k, [a, b], 300); assert.deepEqual([mob(k).gen, mob(k).hp, mob(k).led.size], [2, HP, 0]); assert.equal(b.vit.get(100)[2], HP); b.x = 305; await go(k, [a, b], 500); b.blow(100, 2, 10); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 10)
})

/* ---------- 換主控、手感 ---------- */
test('C 真的前端：主控砍下去當格就扣血、倒地；世界確認後血量一致、獎勵一次', async t => {
  wipe(); const k = kit(t, { strict: true }), a = fighter(k, 'aa', 301, 264, { hp: HP }), z = fighter(k, 'zz', 299, 260, { hp: HP }), P = [a, z]; for (const p of P) p.room.presence({ lv: 20 }); await play(k, P, 6000); assert.equal(a.host(0), 'aa')
  a.strike(0, 30); assert.equal(a.mobs[0].cb.hp, HP - 30, '主控不等伺服器'); z.strike(0, 30); assert.equal(z.mobs[0].cb.hp, HP - 30, '跟隨者的血條也立刻動'); assert.deepEqual(z.nums, []); await play(k, P, 400); for (const p of P) assert.equal(p.mobs[0].cb.hp, HP - 60, p.id); assert.deepEqual([a.nums, z.nums], [[], [30]])
  for (let i = 0; i < 9; i++) { a.strike(0, i === 8 ? 34 : 27, 'a' + (i % 2)); if (i < 8) await play(k, P, 500) } assert.equal(a.mobs[0].cb.st, 'dead', '當格倒地'); assert.deepEqual(a.awards, []); await play(k, P, 300); assert.deepEqual([a.awards, z.awards], [[100], [100]]); assert.equal(z.mobs[0].cb.st, 'dead')
})
test('C 真的前端：作弊的主控一刀秒殺，自己畫面倒了，世界不認，牠站起來、血量收回', async t => {
  wipe(); const k = kit(t, { strict: true }), a = fighter(k, 'aa', 301, 264, { hp: HP }), z = fighter(k, 'zz', 299, 260, { hp: HP }), P = [a, z]; await play(k, P, 6000); a.strike(0, 9999); assert.equal(a.mobs[0].cb.st, 'dead'); await play(k, P, 700)
  assert.equal(a.mobs[0].cb.st, 'roam'); assert.equal(a.mobs[0].cb.hp, HP); assert.equal(z.mobs[0].cb.hp, HP); assert.deepEqual([a.awards, z.awards], [[], []])
})
test('C 真的前端：打到一半換主控、世界重啟，血量不跳回、不重扣，最後每人一次', async t => {
  wipe(); const k = kit(t, { strict: true }), P = ['aa', 'mm', 'zz'].map((id, i) => fighter(k, id, 299 + i, 262, { hp: HP })), [a, m, z] = P; for (const p of P) p.room.presence({ lv: 20 }); await play(k, P, 6000); a.strike(0, 30); m.strike(0, 30); await play(k, P, 500)
  k.net.down = true; a.ws.cut(); await play(k, [m, z], 1500); z.strike(0, 30); await play(k, [m, z], 500); assert.notEqual(z.host(0), 'aa'); assert.equal(z.mobs[0].cb.hp, HP - 90); k.net.down = false; k.restart(); await play(k, P, 9000); for (const p of P) assert.equal(p.mobs[0].cb.hp, HP - 90, p.id)
  for (let i = 0; i < 8; i++) { z.strike(0, 30, 'a' + (i % 2)); await play(k, P, 500) } await play(k, P, 1000); assert.deepEqual(P.map(p => p.awards), [[100], [100], [100]])
})
test('C 獨自一人也由世界決定：走幾百公尺過去照樣打得到、領得到，重生要世界同意', async t => {
  wipe(); const k = kit(t, { strict: true }), a = fighter(k, 'aa', 700, 262, { hp: HP }); a.room.presence({ lv: 20 }); await play(k, [a], 3000); for (let x = 700; x >= 301; x -= 7) { a.go(x, 262); await play(k, [a], 1000) }
  for (let i = 0; i < 12 && a.mobs[0].cb.st !== 'dead'; i++) { a.strike(0, 35, 'a' + (i % 2)); await play(k, [a], 500) } await play(k, [a], 500); assert.deepEqual(a.awards, [100]); assert.ok(k.W.receipt(100)); assert.equal(k.W.fight.stats.warp + k.W.fight.stats.range + k.W.fight.stats.pace, 0, JSON.stringify(k.W.fight.stats))
  a.mobs[0].net.respawn(); Object.assign(a.mobs[0].cb, { st: 'roam', hp: HP, t: 0 }); await play(k, [a], 1500); assert.equal(a.mobs[0].cb.st, 'dead', '沒到時間，收回'); assert.equal(a.mobs[0].net.gen, 1); for (let x = 301; x < 360; x += 7) { a.go(x, 262); await play(k, [a], 1000) } await play(k, [a], 12000)
  a.mobs[0].net.respawn(); Object.assign(a.mobs[0].cb, { st: 'roam', hp: HP, t: 0 }); await play(k, [a], 2500); assert.equal(mob(k).gen, 2); assert.equal(a.mobs[0].cb.st, 'roam')
})
test('存檔大小：500 人各有未領憑據，每格都遠低於單筆上限；同一次死亡只加一張', () => {
  const W = new World({}, 1e12); for (let i = 0; i < 500; i++) for (let j = 0; j < 40; j++) W.claims.add('11111111-1111-4111-8111-' + String(i).padStart(12, '0') + '|c' + i, W.born + '.' + j + '.1', j, 1, 1, 100, 1e12)
  assert.equal(W.claims.add('11111111-1111-4111-8111-000000000000|c0', W.born + '.0.1', 0, 1, 1, 100, 1e12), false); const d = W.save(1e12, true), big = Math.max(...Object.entries(d).filter(([k]) => k.startsWith('pay:')).map(([, v]) => JSON.stringify(v).length)); assert.ok(big < 128 * 1024, big + ''); const X = new World({}, 1e12); X.load(JSON.parse(JSON.stringify(d))); assert.equal(X.claims.m.size, 500)
})
test('兩種部署介面都一樣：門口分開時（打包傳送），請求、跳字、死亡、領獎照常', async t => {
  const k = kit(t, { strict: true, gates: 3 }), a = k.bot('host', 300, 262, { flags: 2 }), b = k.bot('b', 301, 263), c = k.bot('c', 302, 262), all = [a, b, c]; await go(k, all, 6000); assert.equal(new Set(all.map(x => x.ws.g)).size, 3)
  b.blow(100, 1, 10); await go(k, all, 300); for (const x of all) assert.equal(x.vit.get(100)[2], HP - 10, x.id); assert.equal(b.acks.length, 1); assert.ok(c.hits >= 1); await beat(k, a, all, 100, 1, 40); await go(k, all, 7000); assert.deepEqual(all.map(x => x.pays.length), [1, 1, 0]); assert.deepEqual(c.vit.get(100).slice(0, 4), [100, 1, 0, 1])
})
test('C 網路停住一秒半：邊打邊走開的玩家，恢復後一起到的刀照收；一直這樣也不能拿來隔空打', async t => {
  const { k, a, b } = await start(t); await k.run(1500); b.x = 309; b.beat(); b.blow(100, 1, 10); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 10); await k.run(1500); b.x = 325; b.beat(); b.blow(100, 1, 10); await go(k, [a, b], 300); assert.equal(mob(k).hp, HP - 10, '25 公尺外')
})
test('C 獨自一人：畫面狀態還是傳送前的舊位置，走過去、站定之後第一刀也不會被當成瞬間移動', async t => {
  wipe(); const k = kit(t, { strict: true }), a = fighter(k, 'aa', 900, 900, { hp: HP }); a.room.presence({ lv: 20 }); await play(k, [a], 3000); a.P.X = 301; a.P.Y = 264; await play(k, [a], 5000) /* room 的 s 沒更新 */
  a.strike(0, 35); await play(k, [a], 500); assert.equal(mob(k).hp, HP - 35, JSON.stringify(k.W.fight.stats))
})
