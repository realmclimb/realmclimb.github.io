/* 晚到的人：分開量「場上每個人多久看到他」與「他多久看齊全場」。虛擬時間，只含伺服器節拍，不含網路與下載。node bench/late.mjs 人數 門口數。註解只用區塊註解。 */
import { cluster } from '../platform/node_server.mjs'
import { HEAD, packUp, r16, readEntry } from '../core/proto.mjs'
const [N = 499, gates = 0] = process.argv.slice(2).map(Number); let t = 1.7e12; Date.now = () => t
const C = cluster({ gates, gate: { auth: 'off' }, world: { maxPlayers: 600 } }), P = [], out = {}; let slot = 0, t0 = 0
const add = i => { const g = C.gates[i % C.gates.length], p = { name: 0, see: 0, seen: new Map(), names: new Set() }; p.c = g.open({ send(d) {
  if (typeof d === 'string') { if (!t0) return; const m = JSON.parse(d); for (const e of m.in || []) { p.names.add(e[0]); if (e[0] === slot && !p.name) p.name = t } return }
  if (!t0) return; let o = HEAD; for (let n = r16(d, 4); n--;) { o = readEntry(d, o, out); if (out.id === slot && !p.see && p.name) p.see = t; if (!p.seen.has(out.id)) p.seen.set(out.id, t) } }, close() {} }, t)
  p.g = g; g.message(p.c, JSON.stringify({ t: 'hello', v: 2, peer: 'p' + i, uid: 'u' + i, d: { g: 'm1', n: '玩家' + i, k: 'QUJD'.repeat(110) } }), t); p.i = i; P.push(p); return p }
const pos = p => p.g.message(p.c, packUp(p.g.n & 65535, 2, [565 + (p.i % 25), 245 + (p.i / 25 | 0), 0, t / 1e3 % 6, 'MH_RUN', 0, 1, 0, 0, 1000], 26), t), step = () => { t += 100; for (const p of P) if (p.c.st === 'on') pos(p); C.step() }
for (let i = 0; i < N; i++) add(i); await null; C.step(); for (let i = 0; i < 5; i++) await null; for (let k = 0; k < 80; k++) step()
t0 = t; const me = add(N); for (let i = 0; i < 5; i++) await null; for (let k = 0; k < 80; k++) { step(); slot ||= me.c.slot; if (me.names.size === N && !me.done) me.done = t }
const w = P.slice(0, N).map(p => p.see - t0).sort((a, b) => a - b); console.log(JSON.stringify({ kind: 'late', 場上人數: N, gates, 別人看到他: { 中位: w[N >> 1], 最慢: w[N - 1] }, 他看齊全場: me.done - t0, 他看到的人數: me.names.size }))
