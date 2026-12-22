/* 單一世界：真的 room.js＋transport-world.js 對真的伺服器核心。node --test test/ */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kit } from './kit.mjs'
import { World } from '../core/world.mjs'
import { Gate } from '../core/gate.mjs'
import { packUp, readEntry, packBeat, clipTable, r16, HEAD, POS, FULL } from '../core/proto.mjs'
import { buildGroups, HOMES } from '../core/mobs.mjs'

test('二進位格式：來回誤差在 2 公分、1 度內，每筆 11／17 位元組；前後端同一份協定', () => {
  const s = [565.37, 254.99, 12.34, -1.2, 'MH_A2', 0.37, 0, 1, 130, -480], b = packUp(7, 26, s, 37), o = {}
  assert.equal(b.length, 17); assert.equal(packBeat(3).length, 3)
  const e = new Uint8Array(17); e[0] = 1; e[2] = 1; e.set(b.subarray(4), 4); assert.equal(readEntry(e, 0, o), FULL); assert.equal(POS, 11)
  assert.ok(Math.abs(o.x - 565.37) < 0.011 && Math.abs(o.y - 254.99) < 0.011 && Math.abs(o.h - 12.34) < 0.011)
  assert.ok(Math.abs(Math.sin(o.f) - Math.sin(-1.2)) < 0.02); assert.deepEqual([o.clip, o.time, o.rate, o.once, o.rs, o.blade], [37, 0.37, 0, 1, 2, -480])
  for (const v of [NaN, Infinity, -Infinity, 1e9, undefined]) packUp(0, 0, [v, v, v, v, '', v, v, 0, 0, v], 0) /* 怪值不丟例外 */
  const f = p => readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.equal(f('../core/proto.mjs'), f('../client/js/sb/proto.mjs')); assert.equal(f('../core/mobs.mjs'), f('../client/map/mp/mobs.mjs'))
})

test('野獸分群：56 隻、編號不重複，出生點和正式地圖的 SPAWN 一致', () => {
  const g = buildGroups(), ids = g.flatMap(x => x.ids); assert.equal(ids.length, 56); assert.equal(new Set(ids).size, 56); assert.equal(g.length, 14)
  const html = readFileSync((process.env.REPO || new URL('../../../..', import.meta.url).pathname) + '/map/index.html', 'utf8'), src = html.slice(html.indexOf('const SPAWN=[') + 12), S = eval(src.slice(0, src.indexOf(']];') + 2)) /* 只讀這一行資料 */
  const want = S.filter(s => ['wolf', 'boar', 'deer', 'ibex'].includes(s[0])), next = { boar: 0, wolf: 100, deer: 150, ibex: 160 }
  assert.deepEqual(HOMES, want.map(s => { const at = s[5] ?? next[s[0]]; if (s[5] === undefined) next[s[0]] += s[3]; return [s[0], s[1], s[2], s[3], s[4], at] }))
})

test('進出範圍：150 公尺內出現、170 公尺外才消失，中間不反覆；進來就有名字外觀', async t => {
  const k = kit(t), a = k.player('a', 100, 300), b = k.player('b', 400, 300); await k.run(1500)
  assert.deepEqual(a.sees(), []); assert.equal(a.room.world.online, 2, '看不到也算在全服人數')
  b.at(255, 300); await k.run(1300); assert.deepEqual(a.sees(), [], '155 公尺：還沒進')
  b.at(245, 300); await k.run(1300); assert.deepEqual(a.sees(), ['b']); assert.equal(a.of('b').n, 'b'); assert.equal(a.of('b').k, 'bG9vaw=='); assert.equal(a.of('b').s[4], 'MH_RUN')
  let flips = 0, was = true; for (let i = 0; i < 12; i++) { b.at(i % 2 ? 262 : 252, 300); await k.run(500); const s = a.sees().length > 0; if (s !== was) flips++; was = s }
  assert.equal(flips, 0, '在邊界來回不閃爍')
  b.at(275, 300); await k.run(1300); assert.deepEqual(a.sees(), [])
})

test('跨格移動與傳送：沿路走 600 公尺，看得到的人永遠等於距離算出來的答案', async t => {
  const k = kit(t), w = k.player('w', 100, 300), st = []; for (let i = 0; i < 13; i++) st.push(k.player('s' + i, 100 + i * 60, 300 + (i % 3) * 40))
  await k.run(1500)
  for (let x = 100; x <= 700; x += 6) { w.at(x, 300); await k.run(800); const see = new Set(w.sees()); st.forEach((s, i) => { const d = Math.hypot(100 + i * 60 - x, (i % 3) * 40); if (d < 143) assert.ok(see.has(s.id), x + ' 應看到 ' + s.id); if (d > 177) assert.ok(!see.has(s.id), x + ' 不該看到 ' + s.id) }) }
  w.at(100, 300); await k.run(300); assert.ok(w.sees().includes('s0'), '傳送後 0.3 秒內就看得到')
})

test('500 人擠在同一點：每個人都看得到其他 499 人，名字齊全，近的每秒更新 9 次以上、最遠的至少約 1 次', async t => {
  const k = kit(t, { world: { maxPlayers: 500 } }), g = k.C.gates[0], P = [], out = {}
  /* 499 位用原始協定加入（真的 room.js 開 500 份太慢），1 位用真的前端 */
  const me = k.player('real', 565, 255); await k.run(200)
  for (let i = 0; i < 499; i++) { const c = g.open({ send() {}, close() {} }, k.clock()); g.message(c, JSON.stringify({ t: 'hello', v: 2, peer: 'p' + i, uid: 'u' + i, d: { g: 'm1', n: '人' + i, k: 'QUJD' } }), k.clock()); P.push(c) }
  await k.run(300)
  for (let r = 0; r < 80; r++) { P.forEach((c, i) => { const a = i * 2.4 + r * 0.02, d = Math.sqrt(i / 499) * 25; g.message(c, packUp(g.n & 65535, 2, [565 + Math.cos(a) * d, 255 + Math.sin(a) * d, 0, 0, 'MH_WALK', 0, 1, 0, 0, 1000], 25), k.clock()) }); await k.run(100) }
  assert.equal(me.sees().length, 499); assert.ok(me.room.peers().every(p => p.sameTab || /^人\d+$/.test(p.presence.n)))
  const cnt = new Map(), raw = me.ws.onmessage; me.ws.onmessage = ev => { if (typeof ev.data !== 'string') { const b = new Uint8Array(ev.data); let o = HEAD; for (let n = r16(b, 4); n--;) { o = readEntry(b, o, out); cnt.set(out.id, (cnt.get(out.id) || 0) + 1) } } raw(ev) }
  for (let r = 80; r < 180; r++) { P.forEach((c, i) => { const a = i * 2.4 + r * 0.02, d = Math.sqrt(i / 499) * 25; g.message(c, packUp(g.n & 65535, 2, [565 + Math.cos(a) * d, 255 + Math.sin(a) * d, 0, 0, 'MH_WALK', 0, 1, 0, 0, 1000], 25), k.clock()) }); await k.run(100) }
  const v = [...cnt.values()].map(x => x / 10).sort((a, b) => b - a); assert.equal(v.length, 499, '十秒內 499 人都有更新')
  assert.ok(v[30] >= 9, '近的 ' + v[30]); assert.ok(v[90] >= 3 && v[90] <= 4.5, '中間 ' + v[90]); assert.ok(v[498] >= 0.9, '最遠 ' + v[498])
})

test('名字外觀只在第一次看到與變更時送；站著不動不送位置', async t => {
  const k = kit(t), a = k.player('a'), b = k.player('b', 570, 255); await k.run(1500)
  const g = k.C.gates[0], e0 = g.stats.entries; await k.run(3000); assert.equal(g.stats.entries, e0)
  const txt = []; const raw = a.ws.onmessage; a.ws.onmessage = ev => { if (typeof ev.data === 'string') txt.push(ev.data); raw(ev) }
  b.room.presence({ n: '新名字', k: 'WFla' }); await k.run(600); assert.equal(a.of('b').n, '新名字'); assert.equal(a.of('b').k, 'WFla')
  b.at(572, 255); await k.run(600); assert.equal(txt.filter(x => x.includes('WFla')).length, 1)
})

test('斷線重連：五秒內回來別人看不到閃爍、自己補齊快照；超過五秒才離開；聊天歷史不重播', async t => {
  const k = kit(t), a = k.player('a'), b = k.player('b', 570, 255), c = k.player('c', 575, 255); await k.run(1500)
  let left = 0; b.room.onPeers(l => { if (!l.some(p => p.peer === 'a')) left++ })
  a.room.presence({ say: { n: 1, t: '嗨', q: [] } }); await k.run(300); assert.deepEqual(b.says, ['a：嗨'])
  a.ws.cut(); await k.run(300); assert.equal(a.room.connected(), false); c.at(590, 260); await k.run(1500)
  assert.equal(a.room.connected(), true); assert.equal(left, 0, '對方畫面沒有消失過'); assert.deepEqual(a.sees(), ['b', 'c']); assert.equal(a.of('c').s[0], 590)
  assert.deepEqual(b.says, ['a：嗨'], '舊話不重播')
  k.net.down = true; a.ws.cut(); await k.run(4000); assert.ok(b.sees().includes('a')); await k.run(2000); assert.ok(!b.sees().includes('a')); assert.ok(left > 0)
  assert.equal(a.room.world.state, 'offline'); assert.ok(a.room.world.info.at > 0, '畫面拿得到下次重試時間')
  k.net.down = false; await k.run(12000); assert.ok(b.sees().includes('a'))
})

test('聊天全服；隊伍、邀請、隊友位置不受距離限制，離隊後恢復看不到', async t => {
  const k = kit(t), a = k.player('a', 100, 100, { name: '甲' }), b = k.player('b', 900, 900, { name: '乙' }), c = k.player('c', 100, 900, { name: '丙' }); await k.run(1500)
  a.room.presence({ say: { n: 1, t: '有人嗎', q: [] } }); await k.run(300); assert.deepEqual([b.says, c.says], [['甲：有人嗎'], ['甲：有人嗎']]); assert.deepEqual(b.sees(), [])
  assert.equal([...a.room.world.roster.values()].find(r => r.n === '乙').peer, 'b', '名單可用名字找到遠處的人')
  a.room.presence({ pty: { id: 'P1', ld: 'a', m: ['a'] }, pinv: [{ to: 'b', id: 'P1', n: 1, t: 1 }] }); await k.run(400)
  assert.deepEqual(b.sees(), ['a']); assert.equal(b.of('a').pinv[0].to, 'b'); assert.deepEqual(c.sees(), [])
  b.room.presence({ pans: [{ to: 'a', id: 'P1', ok: 1, n: 1, t: 1 }], pty: { id: 'P1', ld: 'a', m: [] } }); a.room.presence({ pty: { id: 'P1', ld: 'a', m: ['a', 'b'] }, pinv: [] }); await k.run(400)
  assert.equal(a.of('b').pans[0].ok, 1); b.at(905, 905); await k.run(1200); assert.equal(a.of('b').s[0], 905, '隊友位置每秒更新')
  a.room.presence({ pty: { id: '', ld: '', m: [] } }); b.room.presence({ pty: { id: '', ld: '', m: [] }, pans: [] }); await k.run(1500); assert.deepEqual([a.sees(), b.sees()], [[], []])
})

test('同帳號最多兩條連線：第三條進來踢最舊的，被踢的不再重連；同分頁重連不算新連線', async t => {
  const k = kit(t), a = k.player('a1', 565, 255, { uid: 'U' }); await k.run(300); const b = k.player('a2', 565, 260, { uid: 'U' }); await k.run(300); const c = k.player('a3', 565, 265, { uid: 'U' }); await k.run(8000)
  assert.equal(a.room.world.state, 'too_many'); assert.equal(a.room.connected(), false); assert.ok(b.room.connected() && c.room.connected()); assert.equal(k.W.online, 2)
  const n = k.net.conns; await k.run(30000); assert.equal(k.net.conns, n)
  /* 冒用別人的分頁編號：不准搶，也不踢原本的人 */
  const x = k.player('a2', 0, 0, { uid: 'EVIL' }); await k.run(1000); assert.equal(x.room.world.state, 'auth'); assert.ok(b.room.connected())
})

test('滿載：排隊顯示順位，有人離開就自動進場，不用重試', async t => {
  const k = kit(t, { world: { maxPlayers: 2, maxWait: 1 } }), a = k.player('a'); k.player('b'); await k.run(500); const c = k.player('c'); await k.run(2500)
  assert.equal(c.room.connected(), false); assert.equal(c.room.world.state, 'wait'); assert.deepEqual(c.room.world.info, { pos: 1, max: 2 })
  const d = k.player('d'); await k.run(500); assert.equal(d.room.world.state, 'full'); d.room.destroy()
  const n = k.net.conns; a.room.destroy(); await k.run(500); assert.equal(c.room.connected(), true); assert.equal(k.net.conns, n)
})

test('身分驗證：沒有或錯的登入憑證進不來；玩家編號以憑證為準', async t => {
  const k = kit(t, { gate: { auth: 'required' }, verify: async x => { if (x !== 'good') throw Error('bad'); return { sub: 'S' } } })
  const a = k.player('a', 0, 0, { token: 'good', uid: 'FAKE' }), b = k.player('b', 0, 0, { token: 'nope' }), c = k.player('c'); await k.run(20000)
  assert.ok(a.room.connected()); assert.equal([...k.W.ents.values()][0].uid, 'S'); assert.equal(b.room.world.state, 'auth'); assert.equal(c.room.world.state, 'auth'); assert.equal(k.W.online, 1)
})

test('惡意訊息：太大、太快、亂碼、錯型別、冒名、假主控都擋下，不影響別人', async t => {
  const k = kit(t), a = k.player('a'), b = k.player('b', 570, 255); await k.run(1500); const g = k.C.gates[0]
  const evil = () => { const ws = { got: [], closed: 0, send(d) { this.got.push(d) }, close(c) { this.closed = c } }, c = g.open(ws, k.clock()); return { ws, c, say: d => g.message(c, typeof d === 'string' || d instanceof Uint8Array ? d : JSON.stringify(d), k.clock()) } }
  const join = async id => { const e = evil(); e.say({ t: 'hello', v: 2, peer: id, uid: 'u' + id, d: { g: 'm1', n: 'x'.repeat(99), k: '<script>', lv: '9', cosmetics: -1 } }); await k.run(200); return e }
  const e = await join('e1'); e.say(packUp(0, 2, [566, 255, 0, 0, '', 0, 1, 0, 0, 0], 0)); await k.run(1200)
  assert.equal(a.of('e1').n, undefined, '太長的名字、怪外觀不轉出'); assert.equal(a.of('e1').k, undefined)
  const other = k.W.byPeer.get('b')
  for (const d of ['{', 'null', '[]', '{"t":"p","d":5}', { t: 'p', d: { __proto__: null, constructor: 1, zzz: 'x', s: [1, 2] } }, { t: 'p', d: { d72: [[999, 1, 5]] } }, { t: 'p', d: { pty: { id: 'x', ld: 'b', m: Array(50).fill('b') } } }, { t: 'p', d: { w72: [[0, 0, [Array(27).fill(1)]]] } }, { t: 'p', d: { e72: [['x'], [1, 'k', { a: 1 }]] } }, new Uint8Array(0), new Uint8Array(500), Uint8Array.of(9, 9, 9)]) e.say(d)
  await k.run(500); assert.equal(other.meta.n, 'b'); assert.ok(a.room.connected() && b.room.connected()); assert.equal(a.of('e1').zzz, undefined); assert.equal(e.ws.closed, 0); assert.equal(k.W.own[0].rows.size, 0, '不是主控不能寫野獸')
  e.say('x'.repeat(40000)); assert.equal(e.ws.closed, 1009)
  const f = await join('e2'); for (let s = 0; s < 8 && !f.ws.closed; s++) { for (let i = 0; i < 60; i++) f.say(packBeat(0)); await k.run(1000) } assert.equal(f.ws.closed, 4004)
  const h = evil(); await k.run(6000); assert.equal(h.ws.closed, 4001, '五秒不報到就關'); const v = evil(); v.say({ t: 'hello', v: 1, peer: 'old', uid: 'o' }); await k.run(100); assert.equal(v.ws.closed, 4005, '舊版協定不會誤進新世界')
  /* 洗頻：聊天五句後變慢；外觀狂改會合併成最後一份 */
  const s = await join('e3'); s.say(packUp(0, 2, [566, 255, 0, 0, '', 0, 1, 0, 0, 0], 0)); await k.run(1200); const n0 = a.says.length; for (let i = 1; i <= 25; i++) s.say({ t: 'p', d: { say: { n: i, t: '洗' + i } } }); await k.run(200); assert.equal(a.says.length - n0, 5)
  await k.run(1000); let up = 0; const raw = a.ws.onmessage; a.ws.onmessage = ev => { if (typeof ev.data === 'string') up += ev.data.length; raw(ev) }
  for (let i = 0; i < 20; i++) s.say({ t: 'p', d: { k: 'QUJD'.repeat(1900) + String(i).padStart(4, '0') } }); await k.run(3000); assert.ok(up < 45000, '放大量有上限 ' + up); await k.run(4000); assert.ok(a.of('e3').k.endsWith('0019'), '最後一份有送到')
})

test('收不動的連線會暫停，恢復後補到最新，不會越積越多', async t => {
  const k = kit(t), a = k.player('a'), b = k.player('b', 570, 255); await k.run(1500); a.ws.choke = true; const g = k.C.gates[0], c = a.ws.c; let sent = 0; const raw = a.ws.srv.send.bind(a.ws.srv); a.ws.srv.send = d => { sent++; raw(d) }
  const beat = a.ws.send; a.ws.send = d => { if (typeof d === 'string') beat.call(a.ws, d) } /* 上行也卡住 */
  for (let i = 0; i < 150; i++) { b.at(570 + i * 0.3, 255); await k.run(100) }
  assert.ok(c.paused); assert.ok(sent < 100, '15 秒只送了 ' + sent); b.room.presence({ n: '改名' }); await k.run(500)
  a.ws.choke = false; a.ws.send = beat; await k.run(4000); assert.ok(!c.paused); assert.equal(a.of('b').n, '改名'); assert.ok(Math.abs(a.of('b').s[0] - (570 + 149 * 0.3)) < 0.03)
})

test('拆成 10 個門口：不同門口的人互相看得到、聊天通、門口整個掛掉後別人照常', async t => {
  const k = kit(t, { gates: 10 }), P = []; for (let i = 0; i < 20; i++) P.push(k.player('p' + String(i).padStart(2, '0'), 565 + i, 255)); await k.run(2500)
  for (const p of P) assert.equal(p.sees().length, 19)
  P[0].room.presence({ say: { n: 1, t: '哈囉', q: [] } }); P[3].at(600, 260); await k.run(1300); assert.ok(P.slice(1).every(p => p.says.length === 1 && p.of('p03')?.s?.[0] === 600 || p === P[3]))
  k.W.detach(P[5].ws.c && k.C.gates.indexOf(P[5].ws.g)); await k.run(6500); assert.ok(P[0].sees().length < 19 && P[0].sees().length >= 16)
})

test('單一物件的上行預算：人多時建議頻率自動下降；只剩一人時安靜', async t => {
  const k = kit(t, { world: { inBudget: 20 } }), a = k.player('a'); await k.run(1000); assert.equal(k.W.hz, 0); const rx = k.C.gates[0].stats.rx; for (let i = 0; i < 20; i++) { a.at(565 + i, 255); await k.run(100) } assert.equal(k.C.gates[0].stats.rx, rx, '一人在線不送')
  const P = [1, 2, 3].map(i => k.player('q' + i)); await k.run(1500); assert.equal(k.W.hz, 5); assert.equal(P[0].of('a').s[0], 584, '有人來了就補上目前位置')
})
