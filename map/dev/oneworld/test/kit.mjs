/* 測試用小環境：真的伺服器核心＋真的 room.js 與 transport-world.js，中間是記憶體假網路；時間由測試推進。註解只用區塊註解。 */
import { cluster } from '../platform/node_server.mjs'
import { worldTransport } from '../client/js/sb/transport-world.js'
import { createRoom } from '../client/map/mp/room.js'
import { packUp } from '../core/proto.mjs'
import { groupOf } from '../client/map/mp/mob_groups.mjs'

export function kit(t, opts = {}) {
  let now = 1_700_000_000_000; const jobs = []
  t.mock.method(Date, 'now', () => now); t.mock.method(performance, 'now', () => now - 1_699_999_000_000)
  const lag = opts.lag || 1, later = (f, ms) => { const j = { f, at: now + ms }; jobs.push(j); return j }, cancel = j => { const i = jobs.indexOf(j); if (i >= 0) jobs.splice(i, 1) }
  const make = () => cluster({ gate: { auth: 'off', ...opts.gate }, world: { fight: opts.strict ? undefined : { loose: true, hp: { wolf: opts.hp || 332, boar: 332, deer: 332, ibex: 332 } }, ...opts.world }, gates: opts.gates, verify: opts.verify })
  let C = make(); const net = { down: false, conns: 0 }, socks = new Set()
  class WS {
    constructor() {
      net.conns++; this.readyState = 0; this.tx = []
      if (net.down) { later(() => { this.readyState = 3; this.onclose?.({ code: 1006 }) }, 1); return }
      const G = C.gates.length > 1 ? C.gates[net.conns % C.gates.length] : C.gates[0], me = this
      this.g = G; this.srv = { send(d) { const x = typeof d === 'string' ? d : d.slice().buffer; if (!me.choke) later(() => me.readyState === 1 && me.onmessage?.({ data: x }), lag) }, close(code, reason) { later(() => { if (me.readyState < 3) { me.readyState = 3; me.onclose?.({ code, reason }) } }, 1) } }
      socks.add(this); this.c = G.open(this.srv, now, opts.ip?.() || ''); if (!this.c) { this.srv.close(4003, 'full'); return }
      later(() => { this.readyState = 1; this.onopen?.() }, 1)
    }
    send(d) { if (this.readyState === 1) { const x = typeof d === 'string' ? d : d.slice(); later(() => this.g.message(this.c, x, now), lag) } }
    close(code) { if (this.readyState > 1) return; this.readyState = 3; this.g.closed(this.c, code === 1000 || code === 1001, now); later(() => this.onclose?.({ code: code || 1005 }), 1) }
    cut() { this.readyState = 3; this.g.closed(this.c, false, now); later(() => this.onclose?.({ code: 1006 }), 1) } /* 網路突然斷 */
  }
  let tickAt = now
  async function run(ms) {
    const end = now + ms
    while (now < end) {
      now += 10; if (now - tickAt >= 100) { tickAt = now; C.step() }
      for (;;) { const i = jobs.findIndex(j => j.at <= now); if (i < 0) break; const [j] = jobs.splice(i, 1); j.f(); await null; await null }
      for (let i = 0; i < 6; i++) await null
    }
  }
  function player(id, x = 565, y = 255, o = {}) {
    const p = { id, says: [], states: [], ws: null }
    class W extends WS { constructor(u) { super(u); p.ws = this } }
    p.room = createRoom({ peerId: id, now: () => now, setTimeout: later, clearTimeout: cancel, random: () => 0.5, getUid: async () => o.uid || 'u-' + id, getCid: () => o.cid || '',
      transport: async e => { const tr = worldTransport({ ...e, url: 'x', random: () => 0.5, WebSocket: W, groupOf, getToken: async () => o.token || null }); tr.world.chat = m => p.says.push(m.name + '：' + m.text); tr.world.change = s => p.states.push(s); return tr } })
    p.s = [x, y, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000]
    p.at = (nx, ny, clip = 'MH_RUN') => { p.s = [nx, ny, 0, 0, clip, 0, 1, 0, 0, 1000]; p.room.presence({ s: p.s }) }
    p.sees = () => p.room.peers().filter(q => !q.sameTab && Array.isArray(q.presence.s)).map(q => q.peer).sort()
    p.of = q => p.room.peers().find(z => z.peer === q)?.presence
    p.room.presence({ g: 'm1', n: o.name || id, k: 'bG9vaw==', lv: 5, mv: 7, s: p.s, b72: [1, 1, 0, 0] })
    return p
  }
  /* 世界與門口整個重啟：先存檔、換一套新的、讀回存檔，所有連線斷掉 */
  function restart() { const disk = JSON.parse(JSON.stringify(C.world.save(now, true))); const old = [...socks]; socks.clear(); C = make(); C.world.now = now; C.world.load(disk); for (const w of old) if (w.readyState < 3) { w.readyState = 3; later(() => w.onclose?.({ code: 1006 }), 1) } }
  /* 只講協定的簡單玩家：人數很多時用，不跑前端。收到的領獎憑據放在 pays，會回報已領。hit 送攻擊請求（total 是累計傷害，move 是招式） */
  function bot(id, x, y, o = {}) {
    const b = { id, pays: [], acks: [], vit: new Map(), hits: 0, x, y, n: 0, seq: {}, sum: {} }, w = new WS(); b.ws = w
    w.onopen = () => w.send(JSON.stringify({ t: 'hello', v: 2, peer: id, uid: o.uid || 'u-' + id, who: o.cid, d: { lv: o.lv ?? 20, g: 'm1', n: id, mv: o.mv ?? 9 } }))
    w.onmessage = e => { if (typeof e.data !== 'string') { const u = new Uint8Array(e.data); b.tick = u[1] | (u[2] << 8); return } if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.t === 'welcome') b.on = true; if (m.ack) b.acks.push(...m.ack); if (m.hit) b.hits += m.hit.length; for (const v of m.vit || []) b.vit.set(v[0], v); if (m.pay) { b.pays.push(...m.pay); if (!o.deaf) w.send(JSON.stringify({ t: 'got', l: m.pay.map(p => p[0]) })) } }
    b.beat = () => { if (b.on) w.send(packUp(b.tick || 0, o.flags ?? 0, [b.x, b.y, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000], 24)) }
    b.raw = d => w.send(JSON.stringify({ t: 'p', d }))
    b.blow = (id, gen, d, move = 'a0', o = {}) => { const k = id + ':' + gen, seq = b.seq[k] || 0; b.seq[k] = seq + 1; b.raw({ d72: [[id, gen, 0, o.seq ?? seq, [[d, o.forced ?? d, o.force ?? 0, 0, 0, 0, 0, 0, 1, o.crit ?? 0, move, o.cast ?? ++b.n]]]] }) }
    b.hit = (id, gen, total) => { const k = id + ':' + gen; b.blow(id, gen, total - (b.sum[k] || 0)); b.sum[k] = total }
    return b
  }
  return { get C() { return C }, get W() { return C.world }, run, player, bot, restart, net, WS, clock: () => now, later }
}
