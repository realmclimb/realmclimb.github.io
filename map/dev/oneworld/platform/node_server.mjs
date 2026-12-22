/* 平台層（一）：一般主機上的 Node 程序。核心邏輯全部在 core/，這裡只接 WebSocket 與計時器。
   GATES=0（預設）：門口與世界在同一個程序直接呼叫，對應「丙：一台主機」與「甲：單一 Durable Object」。
   GATES=10：同一程序裡放 10 個門口，彼此只用序列化後的資料往來，用來量「乙」每個物件各自的負載。
   註解只用區塊註解。 */
import http from 'node:http'
import { readFileSync, renameSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { World } from '../core/world.mjs'
import { Gate } from '../core/gate.mjs'
import { TICK_MS } from '../core/proto.mjs'
import { pathToFileURL } from 'node:url'

export function cluster({ gates = 0, world = {}, gate = {}, verify, wire = gates > 0 } = {}) {
  const W = new World(world), list = [], busy = { world: 0, gates: Array(Math.max(1, gates)).fill(0), linkB: 0, linkN: 0 }
  const clock = () => performance.now()
  for (let i = 0; i < Math.max(1, gates); i++) {
    const pass = (items, bin) => { if (!wire) return [items, bin]; const s = JSON.stringify(items); busy.linkN++; busy.linkB += s.length + bin.length; return [JSON.parse(s), bin.slice()] }
    const g = new Gate(gate, { id: i, verify, up: (it, b) => { const [x, y] = pass(it, b), t = clock(); W.up(i, x, y); const d = clock() - t; busy.world += d; busy.gates[i] -= d } })
    W.attach(i, (it, b) => { const [x, y] = pass(it, b), t = clock(); g.down(x, y); const d = clock() - t; busy.gates[i] += d; busy.world -= d })
    list.push(g)
  }
  /* 任何一段出錯都只丟掉這一拍的那一段，不能讓整個伺服器停掉 */
  let errors = 0; const safe = f => { try { f() } catch (e) { if (errors++ < 50) console.error('這一拍出錯', e.stack) } }
  const step = () => {
    const now = Date.now(); let t = clock()
    list.forEach((g, i) => { t = clock(); safe(() => g.flush(now)); busy.gates[i] += clock() - t })
    t = clock(); safe(() => W.tick(now)); busy.world += clock() - t
    list.forEach((g, i) => { t = clock(); safe(() => g.fan(now)); busy.gates[i] += clock() - t })
  }
  return { world: W, gates: list, step, busy }
}

/* 野獸的血量、重生代、獎勵收據寫進檔案：先寫暫存檔再改名，寫到一半斷電也不會弄壞舊的 */
export function keeper(W, file) {
  let busy = null
  try { W.load(JSON.parse(readFileSync(file, 'utf8'))) } catch (e) { if (e.code !== 'ENOENT') console.error('世界存檔讀不進來，從頭開始', e.message) }
  const write = () => (busy = writeFile(file + '.tmp', JSON.stringify(W.save(Date.now(), true))).then(() => renameSync(file + '.tmp', file)).catch(e => { W.dirty = 2; console.error('世界存檔', e.message) }).finally(() => { busy = null }))
  return { step() { if (!busy && W.due(Date.now())) write() }, async flush() { await busy; if (W.dirty) await write() } }
}

export function serve({ stateFile, port = 0, host = '127.0.0.1', WebSocketServer, onStep, origins, tickMs = TICK_MS, ...opts }) {
  const C = cluster(opts), disk = stateFile ? keeper(C.world, stateFile) : null, srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ ok: true, online: C.world.online, wait: C.world.wait.length })) })
  const wss = new WebSocketServer({ server: srv, maxPayload: 65536, perMessageDeflate: false, autoPong: false })
  wss.on('connection', (ws, req) => {
    if (origins && !origins.includes(req.headers.origin)) return ws.close(1008, 'origin')
    /* 名額：先填滿前面的門口，人少時只動到一個 */
    const g = C.gates.length === 1 ? C.gates[0] : C.gates.find(x => x.conns.size < x.cfg.maxConns); const c = g && g.open(ws, Date.now(), (opts.trustProxy && req.headers['cf-connecting-ip']) || req.socket.remoteAddress || '')
    if (!c) return ws.close(4003, 'full')
    /* 一條連線的訊息處理出錯，只斷那一條 */
    const take = d => { const t = performance.now(); try { g.message(c, d) } catch (e) { g.stats.errors++; if (g.stats.errors < 50) console.error('訊息處理出錯', e.stack); g.kill(c, 1011, 'error') } C.busy.gates[C.gates.indexOf(g)] += performance.now() - t }
    ws.on('message', (d, bin) => take(bin ? d : d.toString())); ws.on('ping', () => { if (!c.gone && g.meter(c, 8, Date.now())) ws.pong() }) /* 瀏覽器不會送協定層的心跳，有人灌就一起算則數 */
    ws.on('close', code => g.closed(c, code === 1000 || code === 1001)); ws.on('error', () => {})
  })
  /* 固定節拍：落後就跳過，不補跑，避免越追越慢 */
  let next = performance.now() + tickMs, stop = false
  const loop = () => { if (stop) return; const t0 = performance.now(), late = t0 - next, u = onStep && process.cpuUsage(); C.step(); disk?.step(); const t1 = performance.now(); if (onStep) { const v = process.cpuUsage(u); onStep(t1 - t0, late, (v.user + v.system) / 1000) } next += tickMs; if (t1 > next) next = t1 + tickMs; setTimeout(loop, Math.max(0, next - performance.now())) }
  setTimeout(loop, tickMs)
  return new Promise(ok => srv.listen(port, host, () => ok({ ...C, port: srv.address().port, wss, disk, close() { stop = true; for (const w of wss.clients) w.terminate(); wss.close(); srv.close() } })))
}

/* 直接執行：PORT、HOST、MAX_PLAYERS、STATE_FILE（野獸存檔路徑）、AUTH_MODE（預設 required）、SUPABASE_URL、ORIGINS、
   MAX_PER_IP（同一個來源位址最多幾條，預設 40，0＝不限）、TRUST_PROXY=1（前面有 Cloudflare 代理時才開，改看它給的來源位址） */
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const env = process.env, { WebSocketServer } = createRequire(env.WS_FROM || import.meta.url)('ws')
  const { verifySupabaseToken } = await import('../core/auth.js')
  const s = await serve({ port: +env.PORT || 8787, host: env.HOST || '127.0.0.1', WebSocketServer, origins: env.ORIGINS?.split(','), stateFile: env.STATE_FILE, trustProxy: env.TRUST_PROXY === '1', gates: +env.GATES || 0,
    world: { maxPlayers: +env.MAX_PLAYERS || 500 }, gate: { auth: env.AUTH_MODE || 'required', maxPerIp: +(env.MAX_PER_IP ?? 40) }, verify: t => verifySupabaseToken(t, env) })
  console.log('單一世界伺服器：埠', s.port)
  if (!env.STATE_FILE) console.warn('沒有設定 STATE_FILE：重啟後野獸狀態與還沒領的獎勵會消失，正式使用一定要設在不會清掉的磁碟')
  for (const k of ['SIGTERM', 'SIGINT']) process.on(k, async () => { await s.disk?.flush(); process.exit(0) }) /* 更新重啟前把最後狀態寫完 */
}
