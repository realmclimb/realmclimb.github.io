/* 壓測用伺服器程序：MODE=new（單一世界核心）或 old（現行中繼 Room 原始碼，只把人數上限放開）。由 load.mjs 啟動，透過程序間訊息回報。註解只用區塊註解。 */
import { createRequire } from 'node:module'
import http from 'node:http'
import fs from 'node:fs'
const { WebSocketServer } = createRequire('/home/claude/lab/node_modules/ws/')('ws')
const q = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0)
let steps = [], lates = [], cpus = [], cpu0, t0, snap = () => ({}), S0
const reset = () => { steps = []; lates = []; cpus = []; cpu0 = process.cpuUsage(); t0 = performance.now(); S0 = snap() }
if (process.env.MODE === 'new') {
  const { serve } = await import('../platform/node_server.mjs')
  const s = await serve({ WebSocketServer, gates: +process.env.GATES || 0, tickMs: +process.env.TICK || 100, gate: { ...(process.env.TICK === '50' && { midEvery: 6, farEvery: 20, rebuildEvery: 20, lagTicks: 100, enterPerTick: 13 }), auth: 'off', maxPerIp: 0, maxConns: +process.env.GATE_CONNS || 1000 }, world: { maxPlayers: 600, ...(process.env.BRAWL && { fight: { hp: { wolf: 1e8 } } }), inBudget: +process.env.IN_BUDGET || 0 }, onStep: (ms, late, cpu) => { steps.push(ms); lates.push(late); cpus.push(cpu) } })
  snap = () => { const o = { rx: 0, rxB: 0, tx: 0, txB: 0, entries: 0, paused: 0, rate: 0, bad: 0 }; for (const g of s.gates) for (const k in o) o[k] += g.stats[k]; o.world = s.busy.world; o.gates = s.busy.gates.slice(); o.linkB = s.busy.linkB; o.linkN = s.busy.linkN; o.online = s.world.online; Object.assign(o, Object.fromEntries(Object.entries(s.world.fight.stats).map(([k, v]) => ['hit_' + k, v]))); return o }
  process.send({ port: s.port })
} else {
  const f = new URL('./.old_room.mjs', import.meta.url)
  fs.writeFileSync(f, fs.readFileSync('/tmp/rv/relay/src/index.js', 'utf8').replace(/import \{ DurableObject \} from 'cloudflare:workers';/, 'class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}').replace("'./auth.js'", "'../core/auth.js'"))
  globalThis.WebSocketRequestResponsePair = class {}
  const { Room } = await import(f), socks = new Set(), st = { rx: 0, rxB: 0, tx: 0, txB: 0 }
  const R = new Room({ setWebSocketAutoResponse() {}, getWebSockets: () => [...socks], acceptWebSocket() {}, storage: { getAlarm: async () => 1, setAlarm: async () => {} } }, { MAX_PEERS: '1000' })
  const srv = http.createServer(), wss = new WebSocketServer({ server: srv, perMessageDeflate: false })
  wss.on('connection', ws => {
    const w = { get readyState() { return ws.readyState }, send(d) { st.tx++; st.txB += d.length; ws.send(d) }, close(c, r) { ws.close(c, r) }, att: null, serializeAttachment(a) { this.att = a }, deserializeAttachment() { return this.att } }
    socks.add(w); R.setInfo(w, { hello: false, at: Date.now() })
    ws.on('message', d => { const s = d.toString(); if (s === 'ping') return; st.rx++; st.rxB += s.length; const t = performance.now(); R.webSocketMessage(w, s); steps.push(performance.now() - t) }); ws.on('close', c => { socks.delete(w); R.webSocketClose(w, c) }); ws.on('error', () => {})
  })
  /* 送不出去的資料會堆在記憶體。超過 250 MB 就判定撐不住，免得拖垮整台機器 */
  setInterval(() => { let b = 0; for (const w of wss.clients) b += w.bufferedAmount; st.backlog = b; if (b > 250e6 || process.memoryUsage().rss > 900e6) { process.send({ blown: Math.round(b / 1e6) }); process.exit() } }, 200)
  let next = performance.now() + 100; setInterval(() => { const n = performance.now(); lates.push(n - next); next = n + 100 }, 100)
  snap = () => ({ ...st, online: socks.size }); srv.listen(0, '127.0.0.1', () => process.send({ port: srv.address().port }))
}
process.on('message', m => {
  if (m === 'reset') return reset()
  if (m === 'end') {
    const sec = (performance.now() - t0) / 1000, c = process.cpuUsage(cpu0), s = snap(), d = {}; for (const k in s) d[k] = typeof s[k] === 'number' && k !== 'online' && k !== 'backlog' ? (s[k] - (S0[k] || 0)) / sec : s[k]
    if (s.gates) d.gates = s.gates.map((v, i) => (v - S0.gates[i]) / sec / 10)
    steps.sort((a, b) => a - b); lates.sort((a, b) => a - b); cpus.sort((a, b) => a - b)
    process.send({ res: { sec, cpu: (c.user + c.system) / 1e4 / sec, cpu50: q(cpus, 0.5), cpu95: q(cpus, 0.95), cpuMax: q(cpus, 1), p50: q(steps, 0.5), p95: q(steps, 0.95), p99: q(steps, 0.99), max: q(steps, 1), late50: q(lates, 0.5), late95: q(lates, 0.95), late99: q(lates, 0.99), rss: Math.round(process.memoryUsage().rss / 1e6), ...d } }); process.exit()
  }
})
