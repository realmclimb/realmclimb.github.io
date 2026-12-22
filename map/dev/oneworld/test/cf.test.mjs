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

test('Cloudflare 接線：25 人填滿三個門口、互相看得到；世界重啟後自動回來；來源不對擋下', async () => {
  const { env, made, store } = cloud(GateDO, WorldDO, { GATES: '4', GATE_CONNS: '10' })
  const req = o => new Request('https://x.test/world', { headers: { Upgrade: 'websocket', Origin: o } })
  assert.equal((await worker.fetch(req('https://evil.test'), env)).status, 403); assert.equal((await worker.fetch(new Request('https://x.test/other', {}), env)).status, 404)
  class WS { constructor() { this.readyState = 0; worker.fetch(req('https://a.test'), env).then(r => { if (r.status !== 101) { this.readyState = 3; return this.onclose?.({ code: 1006 }) } const s = (this.s = r.webSocket); s.onmessage = e => this.readyState === 1 && this.onmessage?.(e); s.onclose = e => { this.readyState = 3; this.onclose?.(e) }; this.readyState = 1; this.onopen?.() }) } send(d) { this.s.send(d) } close(c) { this.s?.close(c) } }
  const P = []; for (let i = 0; i < 25; i++) { const room = createRoom({ peerId: 'p' + String(i).padStart(2, '0'), getUid: async () => 'u' + i, transport: async e => worldTransport({ ...e, url: 'x', WebSocket: WS, groupOf, getToken: null }) }); room.presence({ g: 'm1', n: '人' + i, s: [565 + i, 255, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000], b72: [1, 1, 0, 0] }); P.push(room) }
  const wait = ms => new Promise(r => setTimeout(r, ms)), all = () => P.every(r => r.peers().filter(p => !p.sameTab && p.presence.s && p.presence.n).length === 24)
  for (let i = 0; i < 80 && !all(); i++) await wait(100)
  assert.ok(all()); assert.deepEqual(['Ggate-0', 'Ggate-1', 'Ggate-2'].map(k => made[k].gate.conns.size), [10, 10, 5]); assert.equal(made['Ggate-3'], undefined, '人少時不開多餘的門口')
  /* 世界物件重啟：野獸狀態從物件自己的資料庫讀回來 */
  const o0 = made.Wworld.world.own[0]; const r0 = [o0.rows.size]; o0.rows.set(0, [0, 6, 385, 215, 0, 41, 1, 0, '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, [['p01', 50]], [0], [0, 0, 0]]); o0.ats.set(0, Date.now()); { const w = made.Wworld.world, m = w.fight.mobs.get(0), d = w.fight.mobs.get(1); Object.assign(m, { gen: 6, hp: 41 }); w.fight.touch(m); Object.assign(d, { gen: 5, hp: 0, dead: true, at: Date.now(), led: new Map([['u2|', 90]]) }); w.fight.touch(d); w.claims.add('u99|c', w.sid(d), 1, 5, 1, 90, Date.now()); w.dirty = 2 } const born = made.Wworld.world.born; await wait(400); assert.ok(store.Wworld.get('world') && store.Wworld.get('mob:0'), '有寫進資料庫 ' + r0)
  const old = made.Wworld; delete made.Wworld; for (const k of ['Ggate-0', 'Ggate-1', 'Ggate-2']) made[k].link.close(1011)
  await wait(300); assert.ok(P.every(r => !r.connected())); for (let i = 0; i < 100 && !(P.every(r => r.connected()) && all()); i++) await wait(100)
  assert.ok(all()); assert.notEqual(made.Wworld, old); assert.equal(made.Wworld.world.online, 25); assert.equal(made.Wworld.world.own[0].rows.get(0)[5], 41); assert.deepEqual(made.Wworld.world.receipt(1), { sid: born + '.1.5', gen: 5, book: [['u2|', 90]] }); assert.equal(made.Wworld.world.claims.list('u99|c').length, 1); for (const r of P) r.destroy()
  await wait(200); process.nextTick(() => setTimeout(() => process.exit(0), 50))
})
