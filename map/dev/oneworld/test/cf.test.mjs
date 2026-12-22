/* Cloudflare 平台層接線：假的 WebSocketPair、物件存根、Response(101)。只驗接線與交接，不代表真的 Cloudflare 效能。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { openLink, packLink } from '../core/link.mjs'
import { worldTransport } from '../client/js/sb/transport-world.js'
import { createRoom } from '../client/map/mp/room.js'
import { groupOf } from '../client/map/mp/mob_groups.mjs'

class Sock { constructor() { this.readyState = 1; this.l = {}; this.peer = null } accept() {} addEventListener(k, f) { (this.l[k] ||= []).push(f) } emit(k, e) { this['on' + k]?.(e); for (const f of this.l[k] || []) f(e) }
  send(d) { if (this.readyState !== 1) throw Error('closed'); const x = typeof d === 'string' ? d : d.slice().buffer; setTimeout(() => this.peer.readyState === 1 && this.peer.emit('message', { data: x }), 1) }
  close(code = 1000, reason = '') { if (this.readyState > 1) return; this.readyState = 3; const p = this.peer; setTimeout(() => { if (p.readyState < 3) { p.readyState = 3; p.emit('close', { code, reason }) } this.emit('close', { code, reason }) }, 1) } }
globalThis.WebSocketPair = class { constructor() { const a = new Sock(), b = new Sock(); a.peer = b; b.peer = a; this[0] = a; this[1] = b } }
const RealResponse = globalThis.Response
globalThis.Response = class extends RealResponse { constructor(b, o = {}) { super(b, o.status === 101 ? { ...o, status: 200 } : o); if (o.status === 101) { Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = o.webSocket } } }
globalThis.Request = class { constructor(u, o) { if (u.url) return u; this.url = u; this.headers = new Headers(o?.headers) } }
const { default: worker, GateDO, WorldDO } = await import('../platform/cf_worker.mjs')

test('門口與世界之間的封包來回一致', () => { const b = Uint8Array.of(1, 2, 3), [i, x] = openLink(packLink([{ k: '中文' }], b)); assert.deepEqual(i, [{ k: '中文' }]); assert.deepEqual([...x], [1, 2, 3]); assert.deepEqual(openLink(packLink([], b))[0], []) })

test('Cloudflare 接線：25 人填滿三個門口、互相看得到；世界重啟後自動回來；來源不對擋下', async () => {
  const store = {}, disk = id => { const S = (store[id] ||= new Map()), box = { storage: { get: async k => structuredClone(S.get(k)), put: async (k, v) => { S.set(k, structuredClone(v)) } }, blockConcurrencyWhile: f => f() }; return box }
  const env = { ALLOWED_ORIGINS: 'https://a.test', GATES: '4', GATE_CONNS: '10', AUTH_MODE: 'off', MAX_PLAYERS: '500' }, made = {}
  const ns = (name, K) => ({ idFromName: n => name + n, get: id => ({ fetch: async (u, o) => (made[id] ||= new K({ id, ...disk(id) }, env)).fetch(typeof u === 'string' ? new Request(u, o) : u) }) })
  env.GATE = ns('G', GateDO); env.WORLD = ns('W', WorldDO)
  const req = o => new Request('https://x.test/world', { headers: { Upgrade: 'websocket', Origin: o } })
  assert.equal((await worker.fetch(req('https://evil.test'), env)).status, 403); assert.equal((await worker.fetch(new Request('https://x.test/other', {}), env)).status, 404)
  class WS { constructor() { this.readyState = 0; worker.fetch(req('https://a.test'), env).then(r => { if (r.status !== 101) { this.readyState = 3; return this.onclose?.({ code: 1006 }) } const s = (this.s = r.webSocket); s.onmessage = e => this.readyState === 1 && this.onmessage?.(e); s.onclose = e => { this.readyState = 3; this.onclose?.(e) }; this.readyState = 1; this.onopen?.() }) } send(d) { this.s.send(d) } close(c) { this.s?.close(c) } }
  const P = []; for (let i = 0; i < 25; i++) { const room = createRoom({ peerId: 'p' + String(i).padStart(2, '0'), getUid: async () => 'u' + i, transport: async e => worldTransport({ ...e, url: 'x', WebSocket: WS, groupOf, getToken: null }) }); room.presence({ g: 'm1', n: '人' + i, s: [565 + i, 255, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000], b72: [1, 1, 0, 0] }); P.push(room) }
  const wait = ms => new Promise(r => setTimeout(r, ms)), all = () => P.every(r => r.peers().filter(p => !p.sameTab && p.presence.s && p.presence.n).length === 24)
  for (let i = 0; i < 80 && !all(); i++) await wait(100)
  assert.ok(all()); assert.deepEqual(['Ggate-0', 'Ggate-1', 'Ggate-2'].map(k => made[k].gate.conns.size), [10, 10, 5]); assert.equal(made['Ggate-3'], undefined, '人少時不開多餘的門口')
  /* 世界物件重啟：野獸狀態從物件自己的資料庫讀回來 */
  const o0 = made.Wworld.world.own[0]; const r0 = [o0.rows.size]; o0.rows.set(0, [0, 6, 385, 215, 0, 41, 1, 0, '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, [['p01', 50]], [0], [0, 0, 0]]); o0.ats.set(0, Date.now()); o0.kills.set(0, { gen: 5, book: [['p02', 90]] }); made.Wworld.world.dirty = 2; await wait(400); assert.ok(store.Wworld.get('world'), '有寫進資料庫 ' + r0)
  const old = made.Wworld; delete made.Wworld; for (const k of ['Ggate-0', 'Ggate-1', 'Ggate-2']) made[k].link.close(1011)
  await wait(300); assert.ok(P.every(r => !r.connected())); for (let i = 0; i < 100 && !(P.every(r => r.connected()) && all()); i++) await wait(100)
  assert.ok(all()); assert.notEqual(made.Wworld, old); assert.equal(made.Wworld.world.online, 25); assert.equal(made.Wworld.world.own[0].rows.get(0)[5], 41); assert.deepEqual(made.Wworld.world.receipt(0), { gen: 5, book: [['p02', 90]] }); for (const r of P) r.destroy()
  await wait(200); process.nextTick(() => setTimeout(() => process.exit(0), 50))
})
