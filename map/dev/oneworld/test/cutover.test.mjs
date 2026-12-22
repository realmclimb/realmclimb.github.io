/* 維護切換：真的舊前端（room.js＋transport-ws.js＋mobsync.mjs）對「現行中繼＋patches/relay.index.js.diff」。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRoom } from '../old/map/mp/room.js'
import { wsTransport } from '../old/js/sb/transport-ws.js'
import { createMobSync } from '../old/map/mp/mobsync.mjs'

globalThis.window = { document: { hidden: false, addEventListener() {} }, setInterval: () => 1, clearInterval() {}, addEventListener() {} }
const src = new URL('../relay/src/index.js', import.meta.url), run = new URL('../relay/src/run.mjs', import.meta.url)
writeFileSync(run, readFileSync(src, 'utf8').replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}'))
globalThis.WebSocketRequestResponsePair = class {}
const { Room } = await import(run), wait = ms => new Promise(r => setTimeout(r, ms))
function relay(env) {
  const socks = new Set(), R = new Room({ setWebSocketAutoResponse() {}, getWebSockets: () => [...socks], storage: {} }, env), log = { conns: 0, codes: [] }
  class WS { constructor() { log.conns++; const me = this; this.readyState = 0; const w = (this.w = { get readyState() { return me.readyState }, send(d) { setTimeout(() => me.readyState === 1 && me.onmessage?.({ data: d }), 1) }, close(code, reason) { if (me.readyState > 1) return; me.readyState = 3; log.codes.push(code); socks.delete(w); R.webSocketClose(w, code); setTimeout(() => me.onclose?.({ code, reason }), 1) }, serializeAttachment(a) { this.a = structuredClone(a) }, deserializeAttachment() { return this.a } }); socks.add(w); R.setInfo(w, { hello: false, at: Date.now() }); setTimeout(() => { me.readyState = 1; me.onopen?.() }, 1) }
    send(d) { if (d !== 'ping') setTimeout(() => R.webSocketMessage(this.w, d), 1) } close(c) { this.w.close(c || 1000) } }
  return { WS, log }
}
function old(id, net) {
  const p = { toasts: [] }; p.room = createRoom({ peerId: id, getUid: async () => 'u' + id, transport: async e => wsTransport({ ...e, url: 'x', WebSocket: net.WS, getToken: async () => null }) })
  const m = { sp: 'wolf', X: 300, Y: 262, hx: 300, hy: 262, head: 0, cb: { hp: 332, max: 332, st: 'roam', t: 0, moves: {}, mcd: {} } }
  p.sync = createMobSync(p.room, { MOBS: [m], CB: {}, P: { X: 300, Y: 262 }, toast: t => p.toasts.push(t), freePack() {}, adopt() {}, reward() {}, stagger() {}, taunt() {}, hideTel() {}, mobAnim() {}, burst() {}, dmgNum() {}, hitPoint: () => ({ y: 0 }), mobDie() {} }); p.mob = m
  p.room.presence({ g: 'm1', n: id, s: [300, 262, 0, 0, 'Idle', 0, 1, 0, 0, 1000] }); return p
}
const play = async (ps, ms) => { for (let i = 0; i < ms / 50; i++) { for (const p of ps) p.sync.tick(0.05); await wait(50) } }

test('切換前（MOVED 沒開）：現行中繼行為不變，兩位舊玩家互相看得到、沒有提示', async () => {
  const n = relay({ MAX_PEERS: '24' }), a = old('a', n), b = old('b', n); await play([a, b], 1200)
  assert.deepEqual([a, b].map(p => p.room.peers().filter(q => !q.sameTab).length), [1, 1]); assert.deepEqual(a.toasts.concat(b.toasts), []); a.room.destroy?.(); b.room.destroy?.()
})
test('切換後：舊分頁互相看不到任何人、立刻跳「遊戲已更新」、野獸照常單機運作，30 秒才重試一次', async () => {
  const n = relay({ MAX_PEERS: '24', MOVED: '1' }), a = old('a', n), b = old('b', n); await play([a, b], 1500)
  assert.deepEqual([a.toasts, b.toasts], [['遊戲已更新，請重新整理'], ['遊戲已更新，請重新整理']])
  for (const p of [a, b]) assert.ok(!p.room.peers().some(q => !q.sameTab && Array.isArray(q.presence.s)), '舊世界沒有別的玩家')
  await play([a, b], 2500); assert.deepEqual(n.log.codes, [4003, 4003]); assert.equal(n.log.conns, 2); assert.equal(a.room.connected(), false); assert.equal(a.mob.net.follow, false, '野獸由自己算，不會卡住')
  a.room.destroy?.(); b.room.destroy?.(); setTimeout(() => process.exit(process.exitCode || 0), 100)
})
