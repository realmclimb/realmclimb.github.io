/* 平台層（二）：Cloudflare。GateDO＝門口（每個最多 GATE_CONNS 人），WorldDO＝唯一的世界。核心邏輯全部在 core/。
   人少時只會用到第 0 號門口；滿了才開下一個。玩家在哪個門口都看得到同一個世界。
   刻意不用休眠介面：有人在線就一直有訊息，休眠省不到；沒人在線時連線全關，物件自然被回收。
   還沒在真的 Cloudflare 上跑過，只用 test/cf.test.mjs 的假環境驗過接線。註解只用區塊註解。 */
import { World } from '../core/world.mjs'
import { Gate } from '../core/gate.mjs'
import { openLink, packLink } from '../core/link.mjs'
import { verifySupabaseToken } from '../core/auth.js'

const list = v => String(v || '').split(',').map(s => s.trim().toLowerCase().replace(/\/+$/, '')).filter(Boolean)
const originOk = (o, env) => !!o && list(env.ALLOWED_ORIGINS).includes(o.toLowerCase().replace(/\/+$/, ''))
const isWs = r => (r.headers.get('Upgrade') || '').toLowerCase() === 'websocket'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/world') return new Response('not found', { status: 404 })
    if (!isWs(request)) return new Response('expected websocket', { status: 426 })
    if (!originOk(request.headers.get('Origin'), env)) return new Response('origin not allowed', { status: 403 })
    const n = +env.GATES || 10, opt = { locationHint: env.LOCATION || 'apac-ne' }
    for (let i = 0; i < n; i++) { const r = await env.GATE.get(env.GATE.idFromName('gate-' + i), opt).fetch(new Request(request)); if (r.status !== 503) return r }
    return new Response('full', { status: 503 })
  },
}

export class GateDO {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.gate = null; this.link = null; this.max = +env.GATE_CONNS || 60; this.busy = null }
  /* 連到世界；同時很多人進來也只連一次。每次連線有自己的世代編號（turn），
     舊連線遲到的 message／error／close 一律先比對世代，不是目前這條就不理，才不會把剛建好的新門口踢掉 */
  join() {
    if (this.busy) return this.busy
    const turn = (this.turn = (this.turn || 0) + 1), now = () => this.turn === turn
    const busy = (async () => {
      const id = this.env.WORLD.idFromName('world'), r = await this.env.WORLD.get(id, { locationHint: this.env.LOCATION || 'apac-ne' }).fetch('https://world/link?gate=' + this.ctx.id + '&turn=' + turn, { headers: { Upgrade: 'websocket' } })
      const ws = r.webSocket; if (!ws) throw new Error('world link'); ws.accept(); ws.binaryType = 'arraybuffer'
      if (!now()) { try { ws.close(1000, 'stale') } catch (e) {} throw new Error('stale link') } /* 等待期間已經斷過、換了新的一條 */
      const gate = new Gate({ auth: this.env.AUTH_MODE || 'required', maxConns: this.max }, { verify: t => verifySupabaseToken(t, this.env), up: (it, b) => { if (!now()) return; try { ws.send(packLink(it, b)) } catch (e) { this.lost(turn) } } })
      this.gate = gate; this.link = ws
      ws.addEventListener('message', ev => { if (now()) gate.down(...openLink(ev.data)) }); ws.addEventListener('close', () => this.lost(turn)); ws.addEventListener('error', () => this.lost(turn))
      this.loop(gate)
    })()
    this.busy = busy; busy.catch(() => { if (this.busy === busy) this.busy = null }); return busy
  }
  /* 世界重啟：這裡的人全部請重連（前端會用亂數錯開），不留半套狀態。turn＝是哪一條連線斷的 */
  lost(turn = this.turn) {
    if (turn !== this.turn) return
    const g = this.gate, w = this.link; this.turn++; this.gate = this.link = this.busy = null; try { w?.close(1000, 'lost') } catch (e) {}
    if (g) for (const c of [...g.conns]) { try { c.ws.close(4010, 'restart') } catch (e) {} }
  }
  loop(g) {
    let next = Date.now(), n = 0, idle = 0
    const run = () => {
      if (this.gate !== g) return
      try { g.flush(); if (n++ % 2 === 0) g.fan() } catch (e) { console.error('gate', e.stack) }
      idle = g.conns.size ? 0 : idle + 1
      if (idle > 200) { return this.lost() } /* 十秒沒人就收掉 */
      next = Math.max(next + 50, Date.now()); setTimeout(run, next - Date.now())
    }
    setTimeout(run, 50)
  }
  async fetch(request) {
    if (this.gate && this.gate.conns.size >= this.max) return new Response('busy', { status: 503 })
    try { await this.join() } catch (e) { return new Response('world offline', { status: 502 }) }
    const [client, server] = Object.values(new WebSocketPair()), g = this.gate, c = g?.open(server, Date.now(), request.headers.get('CF-Connecting-IP') || '')
    if (!c) return new Response('busy', { status: 503 })
    server.accept(); server.binaryType = 'arraybuffer'
    server.addEventListener('message', ev => g.message(c, ev.data)); server.addEventListener('close', ev => g.closed(c, ev.code === 1000 || ev.code === 1001)); server.addEventListener('error', () => g.closed(c, false))
    return new Response(null, { status: 101, webSocket: client })
  }
}

export class WorldDO {
  /* 存在物件自己的資料庫：world＝動作快照（約 10 KB）、mob:編號＝那隻的傷害帳（500 人約 30 KB，有變才寫）、claims＝還沒領的憑據。
     物件重啟時先讀完才收連線 */
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.world = new World({ maxPlayers: +env.MAX_PLAYERS || 500 }); this.on = false
    ctx.blockConcurrencyWhile(async () => { try { this.world.load(Object.fromEntries(await ctx.storage.list())) } catch (e) { console.error('world load', e.stack) } })
  }
  keep() { const d = this.world.save(Date.now()); this.ctx.storage.put(d).catch(e => { this.world.unsave(d); console.error('world save', e.message) }) } /* 沒寫成功就留著，下一次再寫 */
  loop() {
    if (this.on) return; this.on = true; let next = Date.now()
    const run = () => { if (!this.world.gates.size) { this.on = false; if (this.world.dirty) this.keep(); return } try { this.world.tick(); if (this.world.due()) this.keep() } catch (e) { console.error('world', e.stack) } next = Math.max(next + 50, Date.now()); setTimeout(run, next - Date.now()) }
    setTimeout(run, 50)
  }
  async fetch(request) {
    if (!isWs(request)) return new Response('expected websocket', { status: 426 })
    const id = new URL(request.url).searchParams.get('gate'), [client, ws] = Object.values(new WebSocketPair()), W = this.world, me = {}
    ws.accept(); ws.binaryType = 'arraybuffer'
    if (W.gates.has(id)) W.detach(id) /* 同一個門口重啟：舊連線先收掉 */
    this.owner = this.owner || new Map(); this.owner.set(id, me)
    W.attach(id, (it, b) => { try { ws.send(packLink(it, b)) } catch (e) {} })
    const gone = () => { if (this.owner.get(id) === me) { this.owner.delete(id); W.detach(id) } }
    ws.addEventListener('message', ev => { if (this.owner.get(id) === me) W.up(id, ...openLink(ev.data)) }); ws.addEventListener('close', gone); ws.addEventListener('error', gone)
    this.loop(); return new Response(null, { status: 101, webSocket: client })
  }
}
