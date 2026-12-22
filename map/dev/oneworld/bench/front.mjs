/* 前端收 500 人的處理量（真的 transport-world.js＋room.js，不含畫面）：每拍處理器毫秒。註解只用區塊註解。 */
import { cluster } from '../platform/node_server.mjs'
import { CLIPS, packUp } from '../core/proto.mjs'
import { walker } from './walk.mjs'
import { worldTransport } from '../client/js/sb/transport-world.js'
import { createRoom } from '../client/map/mp/room.js'
let vt = Date.now(); Date.now = () => vt /* 時間由量測推進，每拍剛好 100 毫秒，否則會被當成收不動而暫停 */
const N = +process.argv[2] || 500, C = cluster({ gate: { auth: 'off' }, world: { maxPlayers: 600 } }), g = C.gates[0], clip = new Map(CLIPS.map((c, i) => [c, i])), box = []
let sock, calls = 0
class WS { constructor() { sock = this; this.readyState = 0; this.c = g.open({ send: d => box.push(d), close() {} }); setTimeout(() => { this.readyState = 1; this.onopen() }) } send(d) { g.message(this.c, d) } close() {} }
const room = createRoom({ peerId: 'me', getUid: async () => 'me', transport: async e => worldTransport({ ...e, url: 'x', WebSocket: WS, getToken: null }) }); room.onPeers(l => { calls++; for (const p of l) p.presence.s })
room.presence({ g: 'm1', n: '我', s: [565, 255, 0, 0, 'Idle', 0, 1, 0, 0, 1000], b72: [1, 1, 0, 0] })
const P = []; for (let i = 1; i < N; i++) { const c = g.open({ send() {}, close() {} }); g.message(c, JSON.stringify({ t: 'hello', v: 2, peer: 'p' + i, uid: 'u' + i, d: { g: 'm1', n: 'n' + i, k: 'QUJD'.repeat(110) } })); P.push([c, walker(i, true, true)]) }
const wait = ms => new Promise(r => setTimeout(r, ms)), cost = [], feed = () => { for (const d of box.splice(0)) sock.onmessage({ data: typeof d === 'string' ? d : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) }) }
for (let i = 0; i < 200 && !room.connected(); i++) { await wait(10); vt += 100; C.step(); if (sock) feed() }
for (let k = 0; k < 400; k++) { for (const [c, w] of P) { w.step(0.1); const s = w.s(); g.message(c, packUp(g.n & 65535, 2, s, clip.get(s[4]))) } vt += 100; if (k % 20 === 0) sock.send(Uint8Array.of(1, g.n & 255, (g.n >> 8) & 255)); C.step(); await wait(1); const a = process.cpuUsage(); feed(); await null; await null; const b = process.cpuUsage(a); if (k > 100) cost.push((b.user + b.system) / 1000) }
cost.sort((a, b) => a - b); console.log(N, '人：看得到', room.peers().filter(p => p.presence.s).length - 1, '每拍', cost[150].toFixed(2), 'ms，p99', cost[295].toFixed(2), 'ms；每秒佔', (cost.reduce((a, b) => a + b) / cost.length * 10).toFixed(1), 'ms'); console.log('暫停次數', g.stats.paused); process.exit()
