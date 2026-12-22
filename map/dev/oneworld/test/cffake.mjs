/* 假的 Cloudflare：WebSocketPair、物件存根、Response(101)、物件資料庫。註解只用區塊註解。 */
export class Sock { constructor() { this.readyState = 1; this.l = {}; this.peer = null } accept() {} addEventListener(k, f) { (this.l[k] ||= []).push(f) } emit(k, e) { this['on' + k]?.(e); for (const f of this.l[k] || []) f(e) }
  send(d) { if (this.readyState !== 1) throw Error('closed'); const x = typeof d === 'string' ? d : d.slice().buffer; setTimeout(() => this.peer.readyState === 1 && this.peer.emit('message', { data: x }), 1) }
  close(code = 1000, reason = '') { if (this.readyState > 1) return; this.readyState = 3; const p = this.peer; setTimeout(() => { if (p.readyState < 3) { p.readyState = 3; p.emit('close', { code, reason }) } this.emit('close', { code, reason }) }, 1) } }
globalThis.WebSocketPair = class { constructor() { const a = new Sock(), b = new Sock(); a.peer = b; b.peer = a; this[0] = a; this[1] = b } }
const RealResponse = globalThis.Response
globalThis.Response = class extends RealResponse { constructor(b, o = {}) { super(b, o.status === 101 ? { ...o, status: 200 } : o); if (o.status === 101) { Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = o.webSocket } } }
globalThis.Request = class { constructor(u, o) { if (u.url) return u; this.url = u; this.headers = new Headers(o?.headers) } }

/* late：各連線關閉通知要晚多少毫秒才送到對面 */
export function cloud(GateDO, WorldDO, cfg = {}) {
  const store = {}, made = {}
  const disk = id => { const S = (store[id] ||= new Map()); return { storage: { get: async k => structuredClone(S.get(k)), list: async () => new Map([...S].map(([k, v]) => [k, structuredClone(v)])), put: async (k, v) => { for (const [a, b] of typeof k === 'string' ? [[k, v]] : Object.entries(k)) S.set(a, structuredClone(b)) } }, blockConcurrencyWhile: f => f() } }
  const env = { ALLOWED_ORIGINS: 'https://a.test', AUTH_MODE: 'off', MAX_PLAYERS: '500', ...cfg }
  const ns = (name, K) => ({ idFromName: n => name + n, get: id => ({ fetch: async (u, o) => (made[id] ||= new K({ id, ...disk(id) }, env)).fetch(typeof u === 'string' ? new Request(u, o) : u) }) })
  env.GATE = ns('G', GateDO); env.WORLD = ns('W', WorldDO); return { env, made, store }
}
