/* 驗收用的世界伺服器：真的 WebSocket，正式規則（strict），每個玩家各走一條代理線路，可以加延遲、抖動、靜默斷線、硬斷。
   用法：node test/world_cli.mjs 線路數；從標準輸入一行一個 JSON 命令，結果一行一個 JSON。只給本機驗收用。註解只用區塊註解。 */
import net from 'node:net'
import { createRequire } from 'node:module'
import { serve } from '../platform/node_server.mjs'
import { packUp, readEntry, r16, HEAD } from '../core/proto.mjs'
const { WebSocketServer, WebSocket } = createRequire('/home/claude/lab/node_modules/ws/')('ws')
const steps = [], opt = JSON.parse(process.env.WORLD || '{}')
const S = await serve({ WebSocketServer, gate: { auth: 'off', maxPerIp: 0, ...opt.gate }, world: opt.world || {}, onStep: ms => { steps.push(ms); if (steps.length > 6000) steps.shift() } }), W = S.world, F = W.fight, say = o => process.stdout.write(JSON.stringify(o) + '\n')

/* 代理線路：delay 單程毫秒、jitter 額外亂數、hold 靜默（資料卡在路上，不通知任何一邊）、kill 直接切斷 */
const lines = []
function line(i) {
  const L = { delay: 0, jitter: 0, hold: false, deny: false, socks: new Set(), up: 0, down: 0 }; lines.push(L)
  const pipe = (from, to, key) => {
    let at = 0; const q = []
    const flush = () => { while (q.length && q[0][0] <= performance.now() && !L.hold) { const [, d] = q.shift(); if (!to.destroyed) to.write(d) } if (q.length) setTimeout(flush, L.hold ? 50 : Math.max(1, q[0][0] - performance.now())) }
    from.on('data', d => { L[key] += d.length; at = Math.max(at, performance.now() + L.delay + Math.random() * L.jitter); q.push([at, d]); if (q.length === 1) setTimeout(flush, Math.max(0, at - performance.now())) })
  }
  const srv = net.createServer(a => {
    if (L.deny) return a.destroy()
    const b = net.connect(S.port, '127.0.0.1'), pair = { a, b }; a.setNoDelay(true); b.setNoDelay(true); L.socks.add(pair); pipe(a, b, 'up'); pipe(b, a, 'down')
    const end = () => { L.socks.delete(pair); a.destroy(); b.destroy() }; for (const s of [a, b]) { s.on('error', end); s.on('close', end) }
  })
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)))
}
const ports = []; for (let i = 0; i < (+process.argv[2] || 3); i++) ports.push(await line(i))

/* 簡單的假玩家：站著或繞圈，讓場上有很多人。看得到誰、收到幾筆都記下來 */
const bots = []
function bot(o) {
  const b = { ...o, on: false, tick: 0, seen: new Set(), n: 0 }, ws = new WebSocket('ws://127.0.0.1:' + S.port, { perMessageDeflate: false }); b.ws = ws; bots.push(b)
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: 2, peer: o.peer, uid: o.uid || 'u-' + o.peer, who: 'c1', d: { g: 'm1', n: o.n || o.peer, k: o.k || '', lv: o.lv || 10, mv: 9, style: o.style || 'plain', cloak: o.cloak || '' } })))
  ws.on('message', (d, bin) => { if (bin) { b.tick = r16(d, 1); if (o.look) { const out = {}; let p = HEAD; for (let n = r16(d, 4); n--;) { p = readEntry(d, p, out); b.seen.add(out.id) } } return } if (!b.on && d.includes('"welcome"')) { const m = JSON.parse(d); b.on = true; b.slot = m.slot } })
  ws.on('error', () => {}); return b
}
let walkT = null
const CLIP = { idle: 24, walk: 25, run: 26, atk: 36 }
function walk() {
  if (walkT) return; let k = 0
  walkT = setInterval(() => { k++; bots.forEach((b, i) => {
    if (!b.on || b.ws.readyState !== 1) return
    if (b.still) { if (k % 20 === i % 20) b.ws.send(packUp(b.tick, 0, [b.x, b.y, b.h || 0, b.f || 0, 'MH_IDLE0', 0, 1, 0, 0, 0], CLIP.idle)); return }
    const w = 7.2 / (b.r || 3) * 0.1 * (b.pace || 0.6); b.a = (b.a ?? i) + w; const x = b.x + Math.cos(b.a) * (b.r || 3), y = b.y + Math.sin(b.a) * (b.r || 3)
    b.ws.send(packUp(b.tick, 0, [x, y, b.h || 0, Math.atan2(-Math.sin(b.a), -Math.cos(b.a)), 'MH_RUN', 0, 1, 0, 0, 0], CLIP.run))
  }) }, 100)
}

const q = (a, p) => (a.length ? +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2) : 0)
function state() {
  const s = steps.slice().sort((a, b) => a - b), g = S.gates[0]
  return { now: Date.now(), online: W.online, wait: W.wait.length, born: W.born, stats: F.stats, gate: { ...g.stats, conns: g.conns.size }, step: { n: s.length, p50: q(s, 0.5), p95: q(s, 0.95), max: q(s, 1) }, rss: Math.round(process.memoryUsage().rss / 1048576),
    players: [...W.ents.values()].map(e => ({ slot: e.slot, peer: e.peer, uid: e.uid, key: e.key, x: e.x, y: e.y, lost: !!e.lost, ready: e.ready, away: e.away, n: e.meta.n, warp: e.warp ? Date.now() - e.warp : null })).slice(0, 20),
    mobs: Object.fromEntries([...F.mobs.values()].filter(m => m.moved).map(m => [m.id, { hp: m.hp, gen: m.gen, dead: m.dead, x: m.x, y: m.y, led: [...m.led] }])), own: W.own.map((o, i) => [i, o.ent?.peer || '', o.epoch]).filter(o => o[1]), claims: [...W.claims.m].map(([k, l]) => [k, [...l.keys()]]), lines: lines.map(l => ({ up: l.up, down: l.down, n: l.socks.size })) }
}
say({ port: S.port, ports })
let buf = ''; process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) run(JSON.parse(l)) } })
function run(c) {
  if (c.c === 'state') return say(state())
  if (c.c === 'net') { const L = lines[c.i]; for (const k of ['delay', 'jitter', 'hold', 'deny']) if (k in c) L[k] = c[k]; if (c.kill) for (const p of [...L.socks]) { p.a.destroy(); p.b.destroy() } return say({ ok: 1 }) }
  if (c.c === 'bots') { for (const b of c.list) bot(b); walk(); return say({ ok: bots.length }) }
  if (c.c === 'bye') { for (const b of bots.splice(0)) b.ws.close(1000); return say({ ok: 1 }) }
  if (c.c === 'steps') { steps.length = 0; return say({ ok: 1 }) }
  if (c.c === 'botsee') return say(bots.map(b => ({ on: b.on, seen: b.seen.size })))
  say({ err: c.c })
}
