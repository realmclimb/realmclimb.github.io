/* 只量核心邏輯（不含網路卡與系統呼叫）：node bench/pure.mjs 人數 分布 門口數 秒。處理器時間用 process.cpuUsage，不受別的程序搶核心影響。註解只用區塊註解。 */
import { cluster } from '../platform/node_server.mjs'
import { CLIPS, packUp } from '../core/proto.mjs'
import { walker } from './walk.mjs'
const [N = 500, dist = 'plaza', gates = 0, sec = 20, always = 1] = process.argv.slice(2).map((v, i) => (i === 1 ? v : +v)), clip = new Map(CLIPS.map((c, i) => [c, i]))
let t = Date.now(); Date.now = () => t
const C = cluster({ gates, gate: { auth: 'off' }, world: { maxPlayers: 600 } }), P = []; let bytes = 0, sends = 0
for (let i = 0; i < N; i++) { const g = C.gates[i % C.gates.length], c = g.open({ send(d) { bytes += d.length; sends++ }, close() {} }, t); g.message(c, JSON.stringify({ t: 'hello', v: 2, peer: 'p' + i, uid: 'u' + i, d: { g: 'm1', n: '玩家' + i, k: 'QUJD'.repeat(110), lv: 5 } }), t); P.push({ g, c, w: walker(i, dist === 'plaza' || (dist === 'six' && i % 10 < 6), !!always) }) }
const one = [], cpuUp = [0]
function run(ticks, rec) { for (let k = 0; k < ticks; k++) { t += 100; const a = process.cpuUsage(); for (const p of P) { if (p.w.step(0.1)) { const s = p.w.s(); p.g.message(p.c, packUp(p.g.n & 65535, 2, s, clip.get(s[4])), t) } else if (k % 24 === 0) p.g.message(p.c, Uint8Array.of(1, p.g.n & 255, (p.g.n >> 8) & 255), t) } const b = process.cpuUsage(a); C.step(); const c = process.cpuUsage(a); if (rec) { one.push((c.user + c.system - b.user - b.system) / 1000); cpuUp[0] += (b.user + b.system) / 1000 } } }
await null; C.step(); for (let i = 0; i < 5; i++) await null; run(200, false); bytes = sends = 0; const w0 = C.busy.world, g0 = C.busy.gates.slice(), lb = C.busy.linkB; run(sec * 10, true)
one.sort((a, b) => a - b); const q = p => +one[Math.floor(one.length * p)].toFixed(2)
console.log(JSON.stringify({ N, dist, gates, stepP50: q(0.5), stepP99: q(0.99), upMsPerTick: +(cpuUp[0] / sec / 10).toFixed(2), KBpsPerPlayer: +(bytes / sec / N / 1024).toFixed(2), sendsPerSec: Math.round(sends / sec), worldMsPerTick: +((C.busy.world - w0) / sec / 10).toFixed(2), gateMsPerTick: +(C.busy.gates.reduce((a, v, i) => a + v - g0[i], 0) / sec / 10 / C.busy.gates.length).toFixed(2), linkKBps: Math.round((C.busy.linkB - lb) / sec / 1024) }))
