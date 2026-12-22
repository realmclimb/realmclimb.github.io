/* 遠端玩家走路順不順：把 mp.js 真正的 ingest／interp 切出來跑，60 格畫面，一個人以 7.2 公尺／秒走弧線 60 秒。
   量：畫面上每格速度的變動（標準差／平均）、停格比例、相對真實位置落後多久。註解只用區塊註解。 */
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { ease, gapOf, lagOf } from '../client/map/mp/remote_time.mjs'
const load = path => { const s = readFileSync(path, 'utf8'), a = s.indexOf('function ingest('), b = s.indexOf('/* 每格：把畫面時間'), c = s.indexOf('function push(r'), d = s.indexOf('function playAnim('), ctx = { performance: { now: () => ctx.t }, prepareAction() {}, NS: 8, AQ: 8, SEND_MS: 100, INTERP_MS: 150, gapOf, lagOf, ease, t: 0, room: { world: { hz: 10 } } }; runInNewContext(s.slice(a, b) + s.slice(c, d) + ';this.ingest=ingest;this.interp=interp', ctx); return ctx }
const R = () => ({ ns: 0, hd: 0, tx: [], ty: [], th: [], tf: [], tm: [], x: 0, y: 0, h: 0, f: 0, aq: { blade: [], n: [], t: [], ts: [], once: [], rs: [], at: [], h: 0, cnt: 0 } })
const pos = t => [500 + 80 * Math.cos(t / 1000 * 0.09), 500 + 80 * Math.sin(t / 1000 * 0.09)]
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
function run(name, file, { up, batch, every = 1, tier = 0, jitter = 8, stamp, hz = 10 }) {
  const c = load(file), r = R(); c.room.world.hz = hz; const q = []; let lastTick = 0, latest = null, n = 0
  for (let t = 0; t < 62000; t += up) { const at = t + 30 + rnd() * jitter; q.push({ srv: at, s: [...pos(t), 0, 0, 'MH_RUN', 0, 1, 0, 0, 1000] }) }
  const recv = []; if (!batch) for (const m of q) recv.push({ t: m.srv + 1, s: m.s })
  else { let i = 0; for (let T = 0; T < 62000; T += batch) { while (i < q.length && q[i].srv <= T) latest = q[i++]; if (latest && ++n % every === 0) recv.push({ t: T + 16 + rnd() * jitter, s: latest.s, age: T - latest.srv }) } }
  recv.sort((a, b) => a.t - b.t); let i = 0, px, py; const v = [], lagMs = []
  for (let t = 0; t < 60000; t += 1000 / 60) { c.t = t; while (i < recv.length && recv[i].t <= t) { const m = recv[i++]; stamp ? c.ingest(r, m.s, m.t - m.age, tier) : c.ingest(r, m.s) } if (tier) r.lag = ease(r.lag || 150, lagOf(tier, hz), 1 / 60); c.interp(r, t); if (t > 8000) { v.push(Math.hypot(r.x - px, r.y - py) * 60); const a = Math.atan2(r.y - 500, r.x - 500), b = (t / 1000 * 0.09); lagMs.push((((b - a) % 6.28318 + 9.42478) % 6.28318 - 3.14159) / 0.09 * 1000) } px = r.x; py = r.y }
  const m = v.reduce((a, b) => a + b) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length), L = lagMs.sort((a, b) => a - b)
  console.log(JSON.stringify({ name, 速度變動: (sd / m * 100).toFixed(1) + '%', 停格: (v.filter(x => x < 0.7).length / v.length * 100).toFixed(1) + '%', 落後中位毫秒: Math.round(L[L.length >> 1]) }))
}
const O = '/tmp/rv/map/mp/mp.js', N = new URL('../client/map/mp/mp.js', import.meta.url)
run('現行，10 人以內（每秒 10 次）', O, { up: 100 }); run('現行，24 人（每秒 4.2 次）', O, { up: 240 }); run('現行，34 人以上（每秒 3 次）', O, { up: 333 })
run('每拍合併但前端不改', O, { up: 100, batch: 100 })
run('單一世界 近', N, { up: 100, batch: 100, tier: 1, stamp: 1 }); run('單一世界 中', N, { up: 100, batch: 100, every: 3, tier: 2, stamp: 1 }); run('單一世界 遠', N, { up: 100, batch: 100, every: 10, tier: 3, stamp: 1 })
run('甲案 500 人（每秒 1.6 次上傳）近', N, { up: 625, batch: 100, tier: 1, stamp: 1, hz: 1.6 })
