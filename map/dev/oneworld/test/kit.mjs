/* 測試用小環境：真的伺服器核心＋真的 room.js 與 transport-world.js，中間是記憶體假網路；時間由測試推進。註解只用區塊註解。 */
import { cluster } from '../platform/node_server.mjs'
import { worldTransport } from '../client/js/sb/transport-world.js'
import { createRoom } from '../client/map/mp/room.js'
import { groupOf } from '../client/map/mp/mob_groups.mjs'

export function kit(t, opts = {}) {
  let now = 1_700_000_000_000; const jobs = []
  t.mock.method(Date, 'now', () => now); t.mock.method(performance, 'now', () => now - 1_699_999_000_000)
  const later = (f, ms) => { const j = { f, at: now + ms }; jobs.push(j); return j }, cancel = j => { const i = jobs.indexOf(j); if (i >= 0) jobs.splice(i, 1) }
  const C = cluster({ gate: { auth: 'off', ...opts.gate }, world: opts.world, gates: opts.gates, verify: opts.verify })
  const net = { down: false, conns: 0 }
  class WS {
    constructor() {
      net.conns++; this.readyState = 0; this.tx = []
      if (net.down) { later(() => { this.readyState = 3; this.onclose?.({ code: 1006 }) }, 1); return }
      const G = C.gates.length > 1 ? C.gates[net.conns % C.gates.length] : C.gates[0], me = this
      this.g = G; this.srv = { send(d) { const x = typeof d === 'string' ? d : d.slice().buffer; if (!me.choke) later(() => me.readyState === 1 && me.onmessage?.({ data: x }), 1) }, close(code, reason) { later(() => { if (me.readyState < 3) { me.readyState = 3; me.onclose?.({ code, reason }) } }, 1) } }
      this.c = G.open(this.srv, now, opts.ip?.() || ''); if (!this.c) { this.srv.close(4003, 'full'); return }
      later(() => { this.readyState = 1; this.onopen?.() }, 1)
    }
    send(d) { if (this.readyState === 1) { const x = typeof d === 'string' ? d : d.slice(); later(() => this.g.message(this.c, x, now), 1) } }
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
    p.room = createRoom({ peerId: id, now: () => now, setTimeout: later, clearTimeout: cancel, random: () => 0.5, getUid: async () => o.uid || 'u-' + id,
      transport: async e => { const tr = worldTransport({ ...e, url: 'x', random: () => 0.5, WebSocket: W, groupOf, getToken: async () => o.token || null }); tr.world.chat = m => p.says.push(m.name + '：' + m.text); tr.world.change = s => p.states.push(s); return tr } })
    p.s = [x, y, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000]
    p.at = (nx, ny, clip = 'MH_RUN') => { p.s = [nx, ny, 0, 0, clip, 0, 1, 0, 0, 1000]; p.room.presence({ s: p.s }) }
    p.sees = () => p.room.peers().filter(q => !q.sameTab && Array.isArray(q.presence.s)).map(q => q.peer).sort()
    p.of = q => p.room.peers().find(z => z.peer === q)?.presence
    p.room.presence({ g: 'm1', n: o.name || id, k: 'bG9vaw==', lv: 5, mv: 7, s: p.s, b72: [1, 1, 0, 0] })
    return p
  }
  return { C, W: C.world, run, player, net, WS, clock: () => now, later }
}
