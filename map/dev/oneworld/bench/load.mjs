/* 壓測主程式：node bench/load.mjs '{"mode":"new","n":500,"dist":"plaza","sec":12}'  → 印一行 JSON。
   玩家端只做協定需要的最少工作，另抽樣 8 位完整解碼量延遲（送出那一刻 → 對方收到那一刻，不含真實網路）。註解只用區塊註解。 */
import { fork } from 'node:child_process'
import { createRequire } from 'node:module'
import os from 'node:os'
import { CLIPS, HEAD, packBeat, packUp, qx, r16, readEntry } from '../core/proto.mjs'
import { buildGroups } from '../core/mobs.mjs'
import { mobRow, walker } from './walk.mjs'
const { WebSocket } = createRequire('/home/claude/lab/node_modules/ws/')('ws')
const o = { mode: 'new', n: 100, dist: 'scatter', sec: 12, gates: 0, budget: 0, always: false, ...JSON.parse(process.argv[2] || '{}') }
const wait = ms => new Promise(r => setTimeout(r, ms)), clip = new Map(CLIPS.map((c, i) => [c, i])), G = buildGroups(), LOOK = Buffer.from('x'.repeat(330)).toString('base64')
const load0 = os.loadavg()[0].toFixed(2)
const srv = fork(new URL('./srv.mjs', import.meta.url), { execArgv: ['--max-old-space-size=700'], env: { ...process.env, MODE: o.mode, GATES: o.gates, GATE_CONNS: o.gates ? Math.ceil(o.n / o.gates) : 1000, IN_BUDGET: o.budget, TICK: o.tick || '' } })
let blown = null; const port = await new Promise(ok => srv.on('message', m => { if (m.port) ok(m.port); if (m.blown) blown = m.blown }))
try { (await import('node:child_process')).execSync('taskset -cp 0 ' + srv.pid + '; taskset -cp 1 ' + process.pid, { stdio: 'ignore' }) } catch (e) {}
const near = G.map(() => 0), sentAt = new Map(), lat = { 1: [], 2: [], 3: [], all: [] }, C = []; let measuring = false, rxN = 0, rxB = 0
const mark = (id, x, y) => { let m = sentAt.get(id); if (!m) sentAt.set(id, (m = new Map())); m.set(x * 65536 + y, performance.now()); if (m.size > 60) m.delete(m.keys().next().value) }
const got = (id, x, y, tier) => { const t = sentAt.get(id)?.get(x * 65536 + y); if (t !== undefined && measuring) { const d = performance.now() - t; (lat[tier] || lat.all).push(d); if (tier) lat.all.push(d) } }
const pre = i => 'mjk3l0aaa-' + String(i).padStart(4, '0'), uid = i => '11111111-1111-4111-8111-' + String(i).padStart(12, '0')
function client(i) {
  const plaza = o.dist === 'same' ? 'same' : o.dist === 'plaza' || (o.dist === 'six' && i % 10 < 6), sample = i % Math.max(1, Math.floor(o.n / 8)) === 0 && i / Math.max(1, Math.floor(o.n / 8)) < 8
  const c = { i, w: walker(i, plaza, o.always), hz: 10, tick: 0, slot: 0, ok: false, own: new Map(), next: 0, seq: 0, last: 0, hb: 0, frame: 0 }, ws = new WebSocket('ws://127.0.0.1:' + port, { perMessageDeflate: false }); c.ws = ws
  const meta = { g: 'm1', n: '玩家' + i, k: LOOK, style: 'plain', cloak: '', cosmetics: 0, lv: 5, mv: 7, tt: null, ci: null, enchant: null }
  ws.on('open', () => ws.send(JSON.stringify(o.mode === 'new' ? { t: 'hello', v: 2, peer: pre(i), uid: uid(i), d: meta } : { t: 'hello', v: 1, peer: pre(i), tab: pre(i), uid: uid(i), guest: false, kind: 'viewer' })))
  ws.on('error', () => {})
  const out = {}, lastAt = new Map()
  ws.on('message', (d, bin) => {
    if (measuring) { rxN++; rxB += d.length }
    if (o.mode === 'new') {
      if (bin) { c.tick = r16(d, 1); c.hz = d[3] / 10; if (sample) { let p = HEAD; for (let n = r16(d, 4); n--;) { const at = p; p = readEntry(d, p, out); const X = r16(d, at + 4), Y = r16(d, at + 6), K = X * 65536 + Y; if (lastAt.get(out.id) !== K) { lastAt.set(out.id, K); got(out.id, X, Y, (out.flags >> 1) & 3) } } } return }
      if (!c.ok || d.includes('"set"')) { const m = JSON.parse(d); if (m.t === 'welcome') { c.ok = true; c.slot = m.slot; for (const [g, p, e] of m.own) if (p === pre(i)) c.own.set(g, e) } for (const [g, p, e] of m.set || []) if (p === pre(i)) c.own.set(g, e); else c.own.delete(g) }
    } else if (!c.ok) { if (d.includes('"welcome"')) { c.ok = true; ws.send(JSON.stringify({ t: 'm', e: 'f', d: { p: pre(i), u: uid(i), s: ++c.seq, d: { ...meta, s: c.w.s(), b72: [1, 1, 0, 0] } } })) } }
    else if (sample) { const m = JSON.parse(d), s = m.d?.d?.s; if (s) got(m.from, Math.round(s[0] * 100), Math.round(s[1] * 100), 0) }
  })
  return c
}
let lastT = performance.now(), n = 0, dirty = 0, stopped = false
function drive() {
  if (stopped) return; const now = performance.now(), dt = Math.min(0.3, (now - lastT) / 1000); lastT = now; n++
  for (const c of C) {
    const ch = c.w.step(dt); c.ch = c.ch || ch; if (!c.ok || c.ws.readyState !== 1) continue
    if (o.mode === 'new') {
      const gap = 1000 / Math.max(0.5, c.hz)
      if (c.ch && now >= c.next) { c.ch = false; c.next = Math.max(c.next + gap, now); const s = c.w.s(); mark(c.slot, qx(s[0]), qx(s[1])); c.ws.send(packUp(c.tick, 2 | (c.w.fight ? 8 : 0), s, clip.get(s[4]))); c.hb = now }
      else if (!c.ch && c.last !== 0 && c.stop !== c.w.left && !c.w.moving && c.idle !== 1) { c.idle = 1; const s = c.w.s(); c.ws.send(packUp(c.tick, 2, s, clip.get(s[4]))); c.hb = now }
      else if (now - c.hb > 2400) { c.hb = now; c.ws.send(packBeat(c.tick)) }
      if (c.w.moving) c.idle = 0; c.last = 1
      if (c.own.size && now >= (c.mobNext || 0)) { c.mobNext = now + gap; const w = []; for (const [g, e] of c.own) { const m = G[g]; if (Math.hypot(m.x - c.w.x, m.y - c.w.y) < m.r + 60) w.push([g, e, m.ids.map(id => mobRow(id, n, pre(c.i)))]) } if (w.length) c.ws.send(JSON.stringify({ t: 'p', d: { w72: w } })) }
    } else {
      /* 現行前端：頻率＝max(3, min(10, 100／人數))；站著每 0.9 秒一次心跳欄位；最小編號那位再帶全地圖 56 隻快照 */
      if (now < c.next) continue; const d = {}; let any = false
      if (c.ch) { d.s = c.w.s(); mark(pre(c.i), Math.round(d.s[0] * 100), Math.round(d.s[1] * 100)); any = true; c.ch = false }
      if (now - c.hb > 900) { c.hb = now; d.b72 = [++c.frame, 1, 0, 0]; any = true }
      if (c.i === 0) { d.w72 = G.flatMap(m => m.ids.map(id => mobRow(id, n, pre(0)))); any = true }
      if (any) { c.next = now + 1000 / Math.max(3, Math.min(10, 100 / o.n)); c.ws.send(JSON.stringify({ t: 'm', e: 'p', d: { p: pre(c.i), u: uid(c.i), s: ++c.seq, d } })) }
    }
  }
  setTimeout(drive, Math.max(1, 20 - (performance.now() - now)))
}
drive()
const tj = performance.now()
for (let i = 0; i < o.n; i++) { C.push(client(i)); if (i % 10 === 9) await wait(o.mode === 'new' ? 40 : 60) }
for (let i = 0; i < 100 && !blown && C.some(c => !c.ok); i++) await wait(100)
const joined = C.filter(c => c.ok).length, joinS = (performance.now() - tj) / 1000
await wait(blown ? 0 : 6000)
const cpu = process.cpuUsage(); if (!blown) srv.send('reset'); measuring = true; const tm = performance.now(); for (let i = 0; i < o.sec * 5 && !blown; i++) await wait(200)
measuring = false; const sec = (performance.now() - tm) / 1000, cc = process.cpuUsage(cpu)
const res = blown ? null : await new Promise(ok => { srv.on('message', m => m.res && ok(m.res)); srv.on('exit', () => ok(null)); srv.send('end') })
stopped = true; for (const k in lat) lat[k].sort((a, b) => a - b); const Q = (a, p) => (a.length ? +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1) : null)
console.log(JSON.stringify({ ...o, load0, joined, joinS: +joinS.toFixed(1), blown, res, gotN: Math.round(rxN / sec), downKBps: +(rxB / sec / o.n / 1024).toFixed(2), clientCpu: Math.round((cc.user + cc.system) / 1e4 / sec), lat: Object.fromEntries(Object.entries(lat).map(([k, a]) => [k, [a.length, Q(a, 0.5), Q(a, 0.99)]])) }))
srv.kill(); process.exit()
