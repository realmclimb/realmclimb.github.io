/* 第二輪惡意客戶端（12-23）：加速、瞬移、冒用編號、換角色洗冷卻、灌訊息、放大流量、塞爆記憶體、亂碼。
   每一項都先在 45146374 上確認會失敗，再修。全部用正式規則（strict）。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { kit } from './kit.mjs'
import { groupOf } from '../client/map/mp/mob_groups.mjs'
import { CLIPS } from '../core/proto.mjs'
import { serve } from '../platform/node_server.mjs'
const HP = 310, G = groupOf(100), mob = (k, id = 100) => k.W.fight.mobs.get(id)
const go = async (k, B, ms, each) => { for (let i = 0; i < ms / 100; i++) { each?.(i); for (const b of B) b.beat(); await k.run(100) } }
const seen = (w, k, id) => w.see.get(k.W.byPeer.get(id).slot)
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647

/* ---------- 加速 ---------- */
for (const v of [22, 40, 90]) test('加速：每秒跑 ' + v + ' 公尺，不理會通知的人，別人看到他也不會超過正常最快速度', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 500, 500, { look: true }), e = k.bot('evil', 420, 500, { obey: false }); await go(k, [w, e], 2000)
  let path = 0, last = seen(w, k, 'evil'), R = 80, a = Math.PI; await go(k, [w, e], 20000, () => { const n = seen(w, k, 'evil'); path += Math.hypot(n.x - last.x, n.y - last.y); last = n; a += v / R / 10; e.x = 500 + Math.cos(a) * R; e.y = 500 + Math.sin(a) * R })
  assert.ok(path < 17.5 * 20 + 45, '二十秒內別人看到他走了 ' + Math.round(path) + ' 公尺'); assert.ok(e.fixes.length > 3, '有通知他回去 ' + e.fixes.length)
})
test('加速：照通知回去的前端會被拉回，隔空也打不到原本追不上的怪', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 500, 262, { look: true }), e = k.bot('evil', 700, 262); await go(k, [w, e], 2000); const x0 = e.x; await go(k, [w, e], 8000, () => { e.x -= 5 })
  assert.ok(x0 - k.W.byPeer.get('evil').x <= 17.5 * 8 + 45, '世界承認他走了 ' + (x0 - k.W.byPeer.get('evil').x)); assert.ok(e.fixes.length >= 1); assert.ok(Math.abs(e.x - k.W.byPeer.get('evil').x) < 60)
})
test('正常玩家怎麼跑都不會被拉：全點敏捷衝刺、突進、影步，封包忽早忽晚、每隔一陣子卡住兩秒，跑四分鐘', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 600, 500, { look: true }), P = [1, 2, 3, 4].map(i => k.bot('run' + i, 200 + i * 60, 500)); await go(k, [w, ...P], 1500)
  const S = P.map((b, i) => ({ b, R: rng(77 + i * 991), f: i, stall: 0, dash: 0, blink: 0, cd: 0, cb: 2 }))
  await go(k, [w], 240000, () => { for (const s of S) {
    const { b, R } = s; if (R() < 0.02) s.f += (R() - 0.5) * 3; if (b.x < 150 || b.x > 1050 || b.y < 150 || b.y > 950) s.f = Math.atan2(600 - b.x, 550 - b.y)
    let d = 1.242; s.cd -= 0.1; s.cb -= 0.1; if (s.cd <= 0) { s.cd = 3.6; s.dash = 0.34 } if (s.dash > 0) { d = 2.65; s.dash -= 0.1 } if (s.cb <= 0) { s.cb = 5.8; d = 14.7 }
    b.x += Math.sin(s.f) * d; b.y += Math.cos(s.f) * d; s.stall -= 0.1; if (s.stall < -12 - R() * 10) s.stall = 0.3 + R() * 1.9; if (s.stall <= 0 && R() > 0.12) b.beat() } })
  for (const s of S) assert.deepEqual(s.b.fixes, [], s.b.id); for (const s of S) s.b.beat(); await k.run(300); for (const s of S) assert.ok(Math.hypot(k.W.byPeer.get(s.b.id).x - s.b.x, k.W.byPeer.get(s.b.id).y - s.b.y) < 0.1)
})

/* ---------- 瞬移 ---------- */
test('瞬移：跑步途中跳到 200 公尺外的狼旁邊，別人看到的還在原地，出手作廢，並且被請回去', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 520, 262, { look: true }), e = k.bot('evil', 500, 262, { obey: false }); await go(k, [w, e], 2000, () => { e.x += 0.7 }); const x = e.x
  await go(k, [w, e], 4000, i => { e.x = 301 + i % 3; e.y = 262; if (i % 5 === 0) e.blow(100, 1, 12) }); assert.ok(Math.abs(seen(w, k, 'evil').x - x) < 2, '別人看到他在 ' + seen(w, k, 'evil').x); assert.equal(mob(k).hp, HP); assert.ok(e.fixes.length >= 1); assert.ok(Math.abs(e.fixes[0][0] - x) < 2)
})
test('瞬移：站住唸完卷軸才跳、任務傳送都收；一直跳的人很快就沒有額度', async t => {
  const k = kit(t, { strict: true }), e = k.bot('tp', 700, 700, { obey: false }); await go(k, [e, k.bot('w', 600, 600)], 1500); let ok = 0
  for (let i = 0; i < 20; i++) { e.x = k.W.byPeer.get('tp').x > 500 ? 300 : 700; await go(k, [e], 300); if (Math.abs(k.W.byPeer.get('tp').x - e.x) < 1) ok++; else e.x = k.W.byPeer.get('tp').x; await go(k, [e], 1300) } assert.ok(ok >= 4 && ok <= 7, '三十二秒內收了 ' + ok + ' 次')
  await go(k, [e], 60000); e.x = 900; await go(k, [e], 300); assert.equal(Math.round(k.W.byPeer.get('tp').x), 900, '過一分鐘又可以用')
})
test('瞬移：倒下三秒多回西門外一定收，不扣額度；剛進遊戲時讀回上次位置也收', async t => {
  const k = kit(t, { strict: true }), e = k.bot('a', 300, 262); await go(k, [e, k.bot('w', 600, 600)], 1500); for (let i = 0; i < 12; i++) { e.x = 470; e.y = 243; await go(k, [e], 300); assert.equal(Math.round(k.W.byPeer.get('a').x), 470, '第 ' + i + ' 次重生'); await go(k, [e], 17000, () => { e.x = Math.max(300, e.x - 1) }); await go(k, [e], 3700) } assert.deepEqual(e.fixes, [])
  const n = k.bot('b', 470, 243); await go(k, [n], 900); n.x = 880; n.y = 900; await go(k, [n], 300); assert.equal(Math.round(k.W.byPeer.get('b').x), 880); assert.deepEqual(n.fixes, [])
})
test('瞬移：上一段位置晚到、緊接著傳送成功（網路卡住一秒多），不會白白用掉卷軸', async t => {
  const k = kit(t, { strict: true }), e = k.bot('a', 700, 262); await go(k, [e, k.bot('w', 600, 600)], 1500); await go(k, [e], 1000, () => { e.x -= 1 }); await k.run(1300); e.beat(); await k.run(200); e.x = 300; await go(k, [e], 1500); assert.equal(Math.round(k.W.byPeer.get('a').x), 300); assert.deepEqual(e.fixes, [])
})

/* ---------- 冒用、洗冷卻 ---------- */
test('冒用編號：別人離線後拿他的分頁編號來登入，進不來；本人回來照常，世界重啟後也一樣', async t => {
  const k = kit(t, { strict: true }), v = k.bot('victim', 565, 255, { uid: 'V' }), w = k.bot('w', 560, 255); await go(k, [v, w], 1000); v.ws.cut(); await go(k, [w], 7000)
  const e = k.bot('victim', 565, 255, { uid: 'EVIL' }); await go(k, [w, e], 1000); assert.equal(e.closed, 4005); assert.ok(!k.W.byPeer.get('victim')); const back = k.bot('victim', 565, 255, { uid: 'V' }); await go(k, [w, back], 1000); assert.ok(back.on)
  back.ws.cut(); await go(k, [w], 500); k.restart(); await k.run(300); const e2 = k.bot('victim', 565, 255, { uid: 'EVIL' }); await k.run(500); assert.equal(e2.closed, 4005, '世界重啟後搶先登入'); const b2 = k.bot('victim', 565, 255, { uid: 'V' }); await k.run(500); assert.ok(b2.on)
})
test('冒用編號：訊息裡塞別人的編號、分頁編號，一律只算在自己身上', async t => {
  const k = kit(t, { strict: true }), v = k.bot('v', 301, 262), e = k.bot('evil', 302, 262), w = k.bot('w', 303, 262, { look: true }); await go(k, [v, e, w], 1500); const slot = k.W.byPeer.get('v').slot
  e.ws.send(JSON.stringify({ t: 'p', slot, peer: 'v', uid: 'u-v', p: 'v', from: 'v', d: { n: '假冒', slot, peer: 'v', uid: 'u-v', d72: [[100, 1, 0, 0, [[12, 12, 1, 0, 0, 0, 0, 0, 1, 0, 'a0', 1]]]] } })); e.ws.send(JSON.stringify({ t: 'got', slot, l: ['x.100.1'] })); await go(k, [v, e, w], 600)
  assert.equal(k.W.byPeer.get('v').meta.n, 'v'); assert.equal(k.W.byPeer.get('evil').meta.n, '假冒'); assert.deepEqual([...mob(k).led.keys()], ['u-evil|'])
})
test('冒用隊伍：自稱在別人隊上，隊長名單沒有他，分不到經驗', async t => {
  const k = kit(t, { strict: true }), L = k.bot('lead', 301, 262, { flags: 2 }), m = k.bot('mate', 303, 262), e = k.bot('evil', 304, 262), P = [L, m, e]; await go(k, P, 4500)
  L.raw({ pty: { id: 'P1', ld: 'lead', m: ['lead', 'mate'] } }); m.raw({ pty: { id: 'P1', ld: 'lead', m: [] } }); e.raw({ pty: { id: 'P1', ld: 'lead', m: ['lead', 'mate', 'evil'] } }); await go(k, P, 500)
  for (let i = 0; i < 40 && !mob(k).dead; i++) { L.blow(100, 1, 30, 'a' + (i % 2)); await go(k, P, 500) } await go(k, P, 6000); assert.deepEqual([L.pays.length, m.pays.length, e.pays.length], [1, 1, 0]); assert.deepEqual([L.pays[0][3], m.pays[0][3]], [1, 2])
})
test('洗冷卻：同一個帳號每次連線都報不同的角色編號，出手節奏與技能冷卻不會歸零', async t => {
  const k = kit(t, { strict: true, world: { fight: { hp: { wolf: 1e6 } } } }), w = k.bot('w', 303, 262); await go(k, [w], 1500)
  for (let r = 0; r < 12; r++) { const c = k.bot('r' + r, 301, 262, { uid: 'U', cid: 'c' + r }); await go(k, [w, c], 300); for (let i = 0; i < 6; i++) c.blow(100, 1, 20, 'a' + (i % 2)); c.blow(100, 1, 40, 'judge'); c.blow(100, 1, 40, 'cleave'); await go(k, [w, c], 200); c.ws.close(1000); await go(k, [w], 100) }
  const hit = 1e6 - mob(k).hp; assert.ok(hit <= 20 * 30 + 40 * 5, '七秒內換十二個角色只能打 ' + hit)
})
test('重送結算：同一張領過再回報、回報別人的、亂編的，都不會多領或弄丟別人的', async t => {
  const k = kit(t, { strict: true }), a = k.bot('a', 301, 262, { flags: 2, deaf: true }), b = k.bot('b', 302, 262, { deaf: true }), e = k.bot('evil', 303, 262), P = [a, b, e]; await go(k, P, 4500); b.blow(100, 1, 10); for (let i = 0; i < 40 && !mob(k).dead; i++) { a.blow(100, 1, 30, 'a' + (i % 2)); await go(k, P, 500) }
  await go(k, P, 300); const sid = a.pays[0][0]; for (let i = 0; i < 5; i++) e.ws.send(JSON.stringify({ t: 'got', l: [sid, sid + '1', '', 'zz.100.1', 5, null] })); await go(k, P, 6000); assert.equal(k.W.claims.list('u-a|').length, 1, '別人不能替他領掉'); assert.equal(k.W.claims.list('u-b|').length, 1); assert.deepEqual(e.pays, [])
  for (let i = 0; i < 3; i++) a.ws.send(JSON.stringify({ t: 'got', l: [sid] })); await go(k, P, 11000); assert.equal(k.W.claims.list('u-a|').length, 0); const n = a.pays.length; await go(k, P, 11000); assert.equal(a.pays.length, n, '領過不再送'); assert.equal(k.W.claims.list('u-b|').length, 1)
})

/* ---------- 灌訊息、放大流量 ---------- */
test('不是灌訊息：線路停三秒半再一起到，一則都不丟、不警告；真的丟了，前端過兩秒重送完整狀態', async t => {
  const k = kit(t, { strict: true }), a = k.player('a', 565, 255), b = k.player('b', 566, 255); await k.run(1500); const g = k.C.gates[0], q = [], real = a.ws.send.bind(a.ws); a.ws.send = d => q.push(d)
  for (let i = 0; i < 35; i++) { a.at(565 + i * 0.5, 255); a.room.presence({ lv: 5 + i, say: { n: i + 1, t: '第' + i, q: [] } }); await k.run(100) } assert.ok(q.length > 60, '堆了 ' + q.length); a.ws.send = real; for (const d of q) real(d); await k.run(1500); assert.equal(g.stats.rate, 0); assert.equal(b.of('a').lv, 39); assert.equal(b.of('a').s[0], 582)
  for (let i = 0; i < 400; i++) real('{"t":"p","d":{}}'); a.room.presence({ n: '新名字' }); await k.run(1000); assert.ok(g.stats.rate > 0); assert.equal(b.of('a').n, 'a', '這一則被丟了'); await k.run(4000); assert.equal(b.of('a').n, '新名字')
})
test('灌訊息：心跳文字也算則數；一秒灌一千則立刻斷線，不必等五秒', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 560, 255), e = k.bot('evil', 565, 255), e2 = k.bot('evil2', 565, 255); await go(k, [w, e, e2], 1000)
  for (let i = 0; i < 400; i++) e.ws.send('ping'); await k.run(100); assert.ok(e.pongs > 0 && e.pongs <= 185, '回了 ' + e.pongs); for (let i = 0; i < 1000; i++) e2.ws.send('{"t":"p","d":{}}'); await k.run(100); assert.equal(e2.closed, 4004); assert.ok(w.on)
})
test('灌訊息：每則塞到上限的大訊息，幾秒內斷線，收下處理的有上限', async t => {
  const k = kit(t, { strict: true }), e = k.bot('evil', 565, 255), big = JSON.stringify({ t: 'p', d: { zz: 'x'.repeat(32000) } }); await go(k, [e, k.bot('w', 560, 255)], 1000); const g = k.C.gates[0], b0 = g.stats.rxB
  for (let i = 0; i < 80 && !e.closed; i++) { for (let j = 0; j < 4; j++) e.ws.send(big); await k.run(100) } assert.equal(e.closed, 4004); assert.ok(g.stats.rxB - b0 < 1.1e7, '收了 ' + (g.stats.rxB - b0))
})
test('放大流量：一直換外觀，旁人每十秒最多收到幾次，最後一次一定收到；附魔開關不受影響', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 560, 255, { look: true }), e = k.bot('evil', 565, 255), z = k.bot('z', 566, 255), P = [w, e, z]; await go(k, P, 2000); w.ups = []
  await go(k, P, 20000, i => { if (i % 2 === 0) e.raw({ k: Buffer.from('look' + i + 'x'.repeat(300)).toString('base64') }); if (i % 10 === 0) z.raw({ enchant: i % 20 ? 'fire' : 'ice' }) }); const n = w.ups.filter(u => u[1].k).length; assert.ok(n <= 9, '二十秒收到 ' + n + ' 次換外觀'); assert.ok(w.ups.filter(u => u[1].enchant).length >= 19)
  const last = Buffer.from('final').toString('base64'); e.raw({ k: last }); await go(k, P, 12000); assert.equal(w.ups.filter(u => u[1].k).at(-1)[1].k, last)
})
test('放大流量：一直要求完整名單，不會每秒重送一次；真的漏了還是會補到', async t => {
  const k = kit(t, { strict: true }), P = []; for (let i = 0; i < 60; i++) P.push(k.bot('p' + i, 565 + i % 8, 255, { d: { k: Buffer.from('x'.repeat(330)).toString('base64') } })); const e = k.bot('evil', 565, 255); P.push(e); await go(k, P, 4000); const b0 = e.rxB; await go(k, P, 5000); const calm = e.rxB - b0, b1 = e.rxB
  await go(k, P, 30000, i => { if (i % 5 === 0) e.ws.send('{"t":"sync"}') }); const flood = (e.rxB - b1) / 6 - calm; assert.ok(flood < 60 * 700, '每五秒多送 ' + Math.round(flood)); const ins = e.rxB; await go(k, P, 15000); e.ws.send('{"t":"sync"}'); await go(k, P, 1500); assert.ok(e.rxB - ins > 60 * 400, '有補')
})
test('重連洗版：同一個帳號不停斷線重連，旁人收到的進出通知有上限；沒改的外觀不重播', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 560, 255, { look: true }); await go(k, [w], 1000); w.ups = []; w.ins = 0; let last
  for (let i = 0; i < 60; i++) { last = k.bot('evil', 565, 255, { uid: 'E', d: { k: 'QUJD'.repeat(80) } }); await go(k, [w, last], 200) } assert.ok(w.ups.length <= 2, '外觀重播 ' + w.ups.length)
  await go(k, [w], 8000); w.ins = 0; let shut = 0; for (let i = 0; i < 60; i++) { last = k.bot('e' + i, 565, 255, { uid: 'E2' }); await go(k, [w, last], 200); if (last.closed === 4003) shut++; else last.ws.close(1000); await go(k, [w], 100) } assert.ok(w.ins <= 13, '十八秒內進場 ' + w.ins + ' 次'); assert.ok(shut > 45, '擋下 ' + shut)
})
test('動作片段表：玩家不能登記新名字，表塞不滿；遊戲用到的片段都在表上', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 560, 255); await go(k, [w], 500); for (let r = 0; r < 30; r++) { const c = k.bot('r' + r, 565, 255, { uid: 'E' + r }); await k.run(150); for (let i = 0; i < 9; i++) c.ws.send(JSON.stringify({ t: 'clip', n: 'Z' + r + '_' + i })); await k.run(150); assert.ok(c.on); c.ws.close(1000) } await go(k, [w], 300); assert.ok(w.on)
  const dir = process.env.REPO + '/map/c/', names = new Set(readdirSync(dir).filter(f => /^hero(_.*)?\.json$/.test(f)).flatMap(f => Object.keys(JSON.parse(readFileSync(dir + f, 'utf8'))))); const miss = [...names].filter(n => !CLIPS.includes(n)); assert.ok(names.size > 40); assert.deepEqual(miss, [], '這些片段沒有登記，別人會看到待機動作')
})

/* ---------- 塞爆記憶體 ---------- */
test('不收資料卻謊報收到第幾拍：猜不到號碼，停送並斷線；正常玩家照常', async t => {
  const k = kit(t, { strict: true }), w = k.bot('w', 560, 255, { look: true }), P = [w]; for (let i = 0; i < 20; i++) P.push(k.bot('p' + i, 565 + i % 5, 255)); const e = k.bot('evil', 565, 255); await go(k, [...P, e], 2000)
  const g = k.C.gates[0]; let n = g.n, sent = 0; const real = e.ws.srv.send; e.ws.srv.send = d => { sent += d.length } /* 資料卡在路上，他沒收到 */; await go(k, P, 15000, i => { e.tick = (n + i) & 65535; e.beat() }); assert.ok(e.closed === 4004 || sent < 60000, '十五秒內送了 ' + sent); void real; assert.ok(P.every(p => p.on && !p.closed)); assert.equal(g.stats.lies > 0 && P.every(p => !p.errs.length), true)
})
test('送不出去堆在記憶體的人：停送，一直堆著就斷線', async t => {
  const k = kit(t, { strict: true }), P = []; for (let i = 0; i < 10; i++) P.push(k.bot('p' + i, 565 + i % 5, 255)); const e = k.bot('evil', 565, 255); await go(k, [...P, e], 2000); e.ws.srv.bufferedAmount = 3e6; let sent = 0; const s = e.ws.srv.send; e.ws.srv.send = d => { sent += d.length; s(d) }; await go(k, [...P, e], 3000); assert.ok(sent < 2000, '還在送 ' + sent); await go(k, [...P, e], 70000); assert.ok(e.closed, '一分鐘後斷線'); assert.ok(P.every(p => !p.closed))
})

/* ---------- 亂碼 ---------- */
test('亂碼三萬則：世界不丟例外，別人的位置、血量、名單都正常', { timeout: 120000 }, async t => {
  const k = kit(t, { strict: true, gate: { rate: 1e9, maxBps: 1e12 } }), a = k.bot('a', 301, 262, { flags: 2 }), w = k.bot('w', 303, 262, { look: true }), E = [0, 1, 2].map(i => k.bot('z' + i, 304, 262, { obey: false })); await go(k, [a, w, ...E], 4500); const R = rng(20261223), pick = l => l[Math.floor(R() * l.length)]
  const junk = d => { const r = R(); if (d > 3 || r < 0.35) return pick([0, -1, 1, 1e9, -1e9, 2 ** 53, 0.5, null, true, '', 'a', 'x'.repeat(50), '__proto__', 'constructor', 100, 101, 200, 'a0', 'judge', NaN]); if (r < 0.7) return Array.from({ length: Math.floor(R() * 14) }, () => junk(d + 1)); const o = {}; for (let i = 0; i < R() * 5; i++) o[pick(['id', 'ld', 'm', 'to', 'n', 't', 'q', '__proto__', 'x', 'length', '100', 'toString'])] = junk(d + 1); return o }
  const keys = ['d72', 'dBlade72', 'sc72', 'w72', 'say', 'e72', 'crit72', 'blade72', 'pty', 'pinv', 'pans', 'g', 'n', 'k', 'style', 'tt', 'ci', 'cosmetics', 'cloak', 'lv', 'enchant', 'mv', 's', 'b72', '__proto__']
  const near = [() => ({ d72: [[pick([100, 101, 500, -1]), pick([1, 2, '1']), junk(3), junk(3), [Array.from({ length: 12 }, () => junk(3)), [12, 12, 1, 0, 0, 0, 0, 0, 1, 0, 'a0', junk(3)]]]] }), () => ({ sc72: [junk(3), [[junk(3), 100, 1, junk(3)], [0, -1, 1, junk(3), junk(3)]]] }), () => ({ w72: [[pick([G, 0, 13, 14, -1]), pick([1, 2, 3, -1]), [Array.from({ length: 27 }, () => junk(3))]]] }), () => ({ pty: { id: 'P', ld: pick(['a', 'zz', '']), m: Array.from({ length: 3 }, () => pick(['a', 'z0', 'zz'])) } }), () => ({ say: { n: Math.floor(R() * 1e6), t: junk(2), q: junk(2) } })]
  for (let i = 0; i < 1000; i++) { for (const e of E) for (let j = 0; j < 10; j++) { const r = R(), g = k.C.gates[0]; if (r < 0.45) { const d = {}; for (let n = 0; n < 1 + R() * 4; n++) d[pick(keys)] = junk(0); e.ws.send(JSON.stringify({ t: 'p', d })) } else if (r < 0.75) e.ws.send(JSON.stringify({ t: 'p', d: pick(near)() })); else if (r < 0.85) e.ws.send(JSON.stringify({ t: pick(['got', 'clip', 'hello', 'sync', 'p', 5, null]), l: junk(1), n: junk(2), d: junk(1), v: 2, peer: junk(3) })); else if (r < 0.97) e.ws.send(Uint8Array.from({ length: pick([0, 1, 3, 16, 17, 18, 40]) }, (_, n) => (n ? Math.floor(R() * 256) : pick([1, 1, 1, 2, 9])))); else e.ws.send(pick(['', '{', 'null', '[]', '"x"', '{"t":"p"}', '\u0000'])); void g } if (i % 2 === 0) { a.beat(); w.beat() } await k.run(i % 10 ? 10 : 100) }
  await go(k, [a, w], 2000); assert.ok(a.on && w.on && !a.closed && !w.closed); assert.ok(Math.abs(seen(w, k, 'a').x - 301) < 0.1); for (const m of k.W.fight.mobs.values()) assert.ok(Number.isFinite(m.hp) && m.hp >= 0 && m.hp <= m.max && Number.isFinite(m.x) && Number.isFinite(m.y), JSON.stringify([m.id, m.hp, m.x])); for (const e of k.W.ents.values()) assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y)); a.blow(100, mob(k).gen, 12); await go(k, [a, w], 300); assert.ok(a.acks.length, '世界還在正常處理'); JSON.parse(JSON.stringify(k.W.save(k.clock(), true)))
})
test('一般主機：一條連線的訊息處理丟例外，只斷那一條；來源位址沒有代理時也有條數上限；通訊協定層的心跳灌不進來', { skip: !existsSync('/home/claude/lab/node_modules/ws') }, async () => {
  const { WebSocketServer, WebSocket } = createRequire('/home/claude/lab/node_modules/ws/')('ws'), S = await serve({ WebSocketServer, gate: { auth: 'off', maxPerIp: 6 } }), wait = ms => new Promise(r => setTimeout(r, ms)), open = id => { const w = new WebSocket('ws://127.0.0.1:' + S.port); w.code = 0; w.on('error', () => {}); w.on('close', c => { w.code = c }); w.on('open', () => w.send(JSON.stringify({ t: 'hello', v: 2, peer: id, uid: 'u' + id, d: { g: 'm1', n: id } }))); w.on('message', d => { if (d.includes('"welcome"')) w.ok = true }); w.back = 0; w.on('pong', () => { w.back++ }); return w }
  try {
    const A = open('a'), B = open('b'); await wait(500); assert.ok(A.ok && B.ok); const g = S.gates[0], real = g.patch.bind(g); g.patch = (c, ...x) => { if (c.peer === 'b') throw Error('測試'); return real(c, ...x) }; B.send('{"t":"p","d":{"n":"x"}}'); await wait(300); assert.ok(B.code >= 1011, '出錯的那條 ' + B.code); assert.equal(A.code, 0)
    const L = Array.from({ length: 9 }, (_, i) => open('m' + i)); await wait(500); assert.equal(L.filter(w => w.ok).length, 5, '同一個位址最多六條'); for (const w of L) w.terminate(); await wait(200); const F = open('f'); await wait(400); for (let i = 0; i < 300; i++) F.ping(); await wait(400); assert.ok(F.back > 0 && F.back < 200, '回了 ' + F.back); assert.ok(A.readyState === 1)
    const W = S.world, up = W.up.bind(W); let boom = 1; W.up = (...x) => { if (boom-- > 0) throw Error('測試二'); return up(...x) }; A.send('{"t":"p","d":{"lv":9}}'); await wait(500); assert.equal(boom, 0); assert.equal(A.readyState, 1); A.send('{"t":"p","d":{"n":"活著"}}'); await wait(500); assert.equal(W.byPeer.get('a').meta.n, '活著', '一拍出錯，下一拍照常')
  } finally { S.close() }
})
