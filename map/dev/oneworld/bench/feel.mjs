/* 出手到看見確認要多久（真的前端接真的伺服器，虛擬時間；LAG＝單程網路毫秒）：主控倒地、跟隨者跳字、血量同步、領獎。註解只用區塊註解。 */
import { mock } from 'node:test'
import { kit } from '../test/kit.mjs'
import { fighter, play } from '../test/fighter.mjs'
const LAG = +process.argv[2] || 0, HP = 310, k = kit({ mock }, { strict: true, lag: LAG }), a = fighter(k, 'aa', 301, 264, { hp: HP }), z = fighter(k, 'zz', 299, 260, { hp: HP }), P = [a, z], out = { 跳字: [], 對方血量: [] }
for (const p of P) p.room.presence({ lv: 20 }); await play(k, P, 6000)
const wait = async ok => { const t = k.clock(); for (let i = 0; i < 400; i++) { if (i % 10 === 0) for (const p of P) p.sync.tick(0.11); await k.run(10); if (ok()) return k.clock() - t } return null }
for (let i = 0; i < 20; i++) { const n = z.nums.length, h = a.mobs[0].cb.hp; await k.run((i * 37) % 100); z.strike(0, 5, 'a' + (i % 2)); const t = k.clock(); let num = 0, hp = 0; await wait(() => { if (!num && z.nums.length > n) num = k.clock() - t; if (!hp && a.mobs[0].cb.hp < h) hp = k.clock() - t; return num && hp }); out.跳字.push(num); out.對方血量.push(hp); await play(k, P, 400) }
const med = l => l.sort((x, y) => x - y)[l.length >> 1]; for (let i = 0; i < 6; i++) { a.strike(0, 30, 'a' + (i % 2)); await play(k, P, 500) } a.strike(0, a.mobs[0].cb.hp); const fell = a.mobs[0].cb.st === 'dead' ? 0 : null, t = await wait(() => a.awards.length)
console.log(JSON.stringify({ 單程網路毫秒: LAG, 跟隨者跳字中位: med(out.跳字), 別人看到血量中位: med(out.對方血量), 主控倒地: fell, 主控領獎: t, 跟隨者領獎: z.awards.length })); process.exit()
