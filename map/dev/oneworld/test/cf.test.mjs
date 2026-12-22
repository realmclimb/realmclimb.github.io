/* Cloudflare 平台層接線：假的 WebSocketPair、物件存根、Response(101)。只驗接線與交接，不代表真的 Cloudflare 效能。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { openLink, packLink } from '../core/link.mjs'
import { worldTransport } from '../client/js/sb/transport-world.js'
import { createRoom } from '../client/map/mp/room.js'
import { groupOf } from '../client/map/mp/mob_groups.mjs'

const { cloud } = await import('./cffake.mjs')
const { default: worker, GateDO, WorldDO } = await import('../platform/cf_worker.mjs')

test('門口與世界之間的封包來回一致', () => { const b = Uint8Array.of(1, 2, 3), [i, x] = openLink(packLink([{ k: '中文' }], b)); assert.deepEqual(i, [{ k: '中文' }]); assert.deepEqual([...x], [1, 2, 3]); assert.deepEqual(openLink(packLink([], b))[0], []) })

/* 用真的前端連進假的 Cloudflare */
const wait = ms => new Promise(r => setTimeout(r, ms)), req = o => new Request('https://x.test/world', { headers: { Upgrade: 'websocket', Origin: o } })
const sock = env => class { constructor() { this.readyState = 0; worker.fetch(req('https://a.test'), env).then(r => { if (r.status !== 101) { this.readyState = 3; return this.onclose?.({ code: 1006 }) } const s = (this.s = r.webSocket); s.onmessage = e => this.readyState === 1 && this.onmessage?.(e); s.onclose = e => { this.readyState = 3; this.onclose?.(e) }; this.readyState = 1; this.onopen?.() }) } send(d) { this.s.send(d) } close(c) { this.s?.close(c) } }
const people = (env, n, tag = 'p') => Array.from({ length: n }, (_, i) => { const room = createRoom({ peerId: tag + String(i).padStart(2, '0'), getUid: async () => 'u' + tag + i, transport: async e => worldTransport({ ...e, url: 'x', WebSocket: sock(env), groupOf, getToken: null }) }); room.presence({ g: 'm1', n: '人' + i, s: [565 + i, 255, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000], b72: [1, 1, 0, 0] }); return room })
const full = (P, n = P.length - 1) => P.every(r => r.peers().filter(p => !p.sameTab && p.presence.s && p.presence.n).length === n), until = async (f, ms) => { for (let i = 0; i < ms / 100 && !f(); i++) await wait(100); return f() }

test('合一（免費方案）：玩家直接連世界物件，不開門口；滿了排隊；重啟後血量、世界編號都在；改成分開只換設定', async () => {
  const { env, made, store } = cloud(GateDO, WorldDO, { GATES: '0', MAX_PLAYERS: '8' }), P = people(env, 8); assert.ok(await until(() => full(P), 6000)); assert.deepEqual(Object.keys(made), ['Wworld']); const W = made.Wworld.world, born = W.born
  const x = people(env, 1, 'x')[0]; assert.ok(await until(() => x.world?.state === 'wait', 4000)); assert.equal(x.world.info.pos, 1); P[7].destroy(); assert.ok(await until(() => x.connected(), 4000))
  const m = W.fight.mobs.get(100); m.hp = 200; W.fight.touch(m); W.dirty = 2; await wait(1500); assert.ok(store.Wworld.get('mob:100') && store.Wworld.get('ties'))
  const old = made.Wworld, socks = [...old.local.conns].map(c => c.ws); delete made.Wworld; for (const s of socks) s.close(1011); old.on = true; const Q = [...P.slice(0, 7), x]; assert.ok(await until(() => made.Wworld && made.Wworld !== old && full(Q), 8000)); assert.equal(made.Wworld.world.born, born); assert.equal(made.Wworld.world.fight.mobs.get(100).hp, 200)
  for (const r of Q) r.destroy(); await wait(300); env.GATES = '2'; const Z = people(env, 3, 'z'); assert.ok(await until(() => full(Z), 6000)); assert.ok(made['Ggate-0']); assert.equal(made.Wworld.world.fight.mobs.get(100).hp, 200, '同一份存檔'); for (const r of Z) r.destroy(); await wait(100)
})
test('免費額度：用得快就慢慢降頻，不會用完；隔天重算；物件重啟不重算', async () => {
  const { env } = cloud(GateDO, WorldDO, { GATES: '0', DAY_MESSAGES: '1900000' }), disk = new Map(), make = () => new WorldDO({ id: 'w', storage: { list: async () => new Map(disk), put: async o => { for (const k in o) disk.set(k, structuredClone(o[k])) } }, blockConcurrencyWhile: f => f() }, env)
  let w = make(), day = 20000 * 864e5; await wait(5); w.local = { stats: { rx: 0 }, conns: new Set([1]) }; const rate = []; let last = 0
  for (let s = 0; s < 86400; s += 10) { w.pace(day + s * 1000); const n = 24, hz = Math.max(0.5, Math.min(10, w.world.cfg.inBudget / n)); w.local.stats.rx += n * hz * 10; if (w.day.n < 2e6) last = s / 3600; if (s % 14400 === 0) rate.push(+hz.toFixed(1)); if (s === 43200) { await wait(1); const rx = w.local.stats.rx; w = make(); await wait(5); w.local = { stats: { rx }, conns: new Set([1]) }; w.rx = rx } }
  assert.ok(last > 19, '24 人整天不停地動，撐到第 ' + last.toFixed(1) + ' 小時'); console.log('24 人整天不停：撐 ' + last.toFixed(1) + ' 小時；每四小時的每秒次數 ' + rate.join('、')); assert.ok(rate[0] >= 2.7, rate.join()); assert.ok(rate.every((v, i) => !i || v <= rate[i - 1] + 0.01)); w.pace(day + 864e5 + 1000); assert.ok(w.day.n < 1000); assert.ok(w.world.cfg.inBudget > 60)
  const q = make(); await wait(5); q.local = { stats: { rx: 0 }, conns: new Set([1]) }; for (let s = 0; s < 14400; s += 10) { q.pace(day + 2 * 864e5 + s * 1000); q.local.stats.rx += 6 * Math.min(10, q.world.cfg.inBudget / 6) * 10 } assert.ok(q.world.cfg.inBudget / 6 > 6.5, '六個人一直動四小時，還有每秒 ' + (q.world.cfg.inBudget / 6).toFixed(1))
})

test('Cloudflare 接線：25 人填滿三個門口、互相看得到；世界重啟後自動回來；來源不對擋下', async () => {
  const { env, made, store } = cloud(GateDO, WorldDO, { GATES: '4', GATE_CONNS: '10' })
  assert.equal((await worker.fetch(req('https://evil.test'), env)).status, 403); assert.equal((await worker.fetch(new Request('https://x.test/other', {}), env)).status, 404)
  const P = people(env, 25), all = () => full(P)
  for (let i = 0; i < 80 && !all(); i++) await wait(100)
  assert.ok(all()); assert.deepEqual(['Ggate-0', 'Ggate-1', 'Ggate-2'].map(k => made[k].gate.conns.size), [10, 10, 5]); assert.equal(made['Ggate-3'], undefined, '人少時不開多餘的門口')
  /* 世界物件重啟：野獸狀態從物件自己的資料庫讀回來 */
  const o0 = made.Wworld.world.own[0]; const r0 = [o0.rows.size]; o0.rows.set(0, [0, 6, 385, 215, 0, 41, 1, 0, '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, [['p01', 50]], [0], [0, 0, 0]]); o0.ats.set(0, Date.now()); { const w = made.Wworld.world, m = w.fight.mobs.get(0), d = w.fight.mobs.get(1); Object.assign(m, { gen: 6, hp: 41 }); w.fight.touch(m); Object.assign(d, { gen: 5, hp: 0, dead: true, at: Date.now(), led: new Map([['u2|', 90]]) }); w.fight.touch(d); w.claims.add('u99|c', w.sid(d), 1, 5, 1, 90, Date.now()); w.dirty = 2 } const born = made.Wworld.world.born; await wait(400); assert.ok(store.Wworld.get('world') && store.Wworld.get('mob:0'), '有寫進資料庫 ' + r0)
  const old = made.Wworld; delete made.Wworld; for (const k of ['Ggate-0', 'Ggate-1', 'Ggate-2']) made[k].link.close(1011)
  await wait(300); assert.ok(P.every(r => !r.connected())); for (let i = 0; i < 100 && !(P.every(r => r.connected()) && all()); i++) await wait(100)
  assert.ok(all()); assert.notEqual(made.Wworld, old); assert.equal(made.Wworld.world.online, 25); assert.equal(made.Wworld.world.own[0].rows.get(0)[5], 41); assert.deepEqual(made.Wworld.world.receipt(1), { sid: born + '.1.5', gen: 5, book: [['u2|', 90]] }); assert.equal(made.Wworld.world.claims.list('u99|c').length, 1); for (const r of P) r.destroy()
  await wait(200); process.nextTick(() => setTimeout(() => process.exit(0), 50))
})
