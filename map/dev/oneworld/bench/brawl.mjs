/* 500 人圍毆同一隻狼：量主控的上下行與伺服器每拍時間。node bench/brawl.mjs 人數 每秒幾擊。每一刀都走真的檢查。純核心、虛擬時間。註解只用區塊註解。 */
import { cluster } from '../platform/node_server.mjs'
import { packUp } from '../core/proto.mjs'
import { buildGroups } from '../core/mobs.mjs'
const [N = 500, HIT = 2] = process.argv.slice(2).map(Number), G = buildGroups().find(g => g.ids.includes(100)); let t = Date.now(); Date.now = () => t
const C = cluster({ gate: { auth: 'off' }, world: { maxPlayers: 600, fight: { hp: { wolf: 1e8 } } } }), g = C.gates[0], P = [], J = JSON.stringify, seq = new Array(N).fill(0); let down = 0, up = 0, all = 0, rec = false, max = 0
for (let i = 0; i < N; i++) { const c = g.open({ send(d) { if (rec) { all += d.length; if (i === 0) down += d.length } }, close() {} }, t); g.message(c, J({ t: 'hello', v: 2, peer: 'mjk3l0aaa-' + String(i).padStart(4, '0'), uid: 'u' + i, d: { g: 'm1', n: '玩家' + i, k: 'QUJD'.repeat(110) } }), t); P.push(c) }
const say = (c, o) => { const s = J({ t: 'p', d: o }); if (rec && c === P[0]) { up += s.length; max = Math.max(max, s.length) } g.message(c, s, t) }, ms = []
await null; C.step(); for (let i = 0; i < 5; i++) await null
for (let k = 0; k < 400; k++) {
  t += 100; rec = k >= 200; const a = process.cpuUsage()
  P.forEach((c, i) => { g.message(c, packUp(g.n & 65535, i ? 0 : 2, [300 + Math.cos(i) * (1 + i % 5), 262 + Math.sin(i) * (1 + i % 5), 0, k / 9 % 6, 'MH_A1', 0, 1, 1, k % 99, 1000], 36), t); if (i && k > 60 && (k * HIT + i) % 10 < HIT) say(c, { d72: [[100, 1, 0, seq[i], [[12, 24, 1, 0, 1, 0, 0, 0, 1, 0, 'a' + seq[i] % 2, ++seq[i]]]]] }) })
  C.step(); const b = process.cpuUsage(a); if (rec) ms.push((b.user + b.system) / 1000)
}
ms.sort((a, b) => a - b); console.log(J({ kind: 'brawl', N, HIT, 主控: C.world.own[G.gid].ent?.peer === P[0].peer, 名單: C.world.fight.mobs.get(100).led.size, 收下: C.world.fight.stats.ok, 退回: C.world.fight.stats.pace + C.world.fight.stats.range + C.world.fight.stats.cap + C.world.fight.stats.shape + C.world.fight.stats.move, 全服每秒收到刀數: (N - 1) * HIT, 主控下行KBps: Math.round(down / 20 / 1024), 主控上行KBps: Math.round(up / 20 / 1024), 單則最大KB: +(max / 1024).toFixed(1), 每人平均下行KBps: +(all / 20 / N / 1024).toFixed(1), 每拍P50: ms[100], 每拍P99: ms[197] }))
