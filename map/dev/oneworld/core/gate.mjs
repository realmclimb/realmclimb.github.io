/* 門口：管一批玩家的連線。驗身分、擋惡意訊息、決定每個人看得到誰、多久更新一次、每拍合併成一包送出。
   手上有一份全世界的複本（由 world.mjs 餵），所以 500 人分在幾個門口都互相看得到。
   人再多也不隱藏，只降更新頻率：最近 40 人每拍（每秒 10 次）、再來 100 人每 3 拍（3.3 次）、其餘每 10 拍（1 次）。
   註解只用區塊註解。 */
import { BEAT, FULL, F_ANIM, F_AWAY, F_MODE, F_READY, F_SAFE, F_TIER, HEAD, POS, UP, r16, ux } from './proto.mjs'
import { buildGroups } from './mobs.mjs'
import { DAMAGE, META, SOCIAL, chatLines, isPeer, ledRow, mobRow, newEvents, pick, senbaRow } from './check.mjs'

export const GATE_DEFAULTS = {
  auth: 'required', maxConns: 1000, maxPerIp: 12, helloMs: 5000, idleMs: 70000, maxText: 32768, rate: 45, killSecs: 5, metaBps: 4096, metaBurst: 24576,
  view: 150, leave: 170, near: 40, mid: 100, nearR: 60, midR: 110, midEvery: 3, farEvery: 10, rebuildEvery: 10, enterPerTick: 25, loneHz: 2, lagTicks: 50, eventR: 110,
}
export const SLOTS = 4096 /* 同時存在的編號上限；世界端也用這個數字擋 */
const CELL = 85, BK = 256, LED_PART = 24000 /* 傷害帳整份補送時，每則最多這麼多字元 */, J = JSON.stringify
const key = (x, y) => (((x + 200) / CELL) | 0) * 64 + (((y + 200) / CELL) | 0)

export class Gate {
  /* env：{ id, verify(token) → {sub}、up(事件陣列, 位元組) 送往世界, stats } */
  constructor(cfg = {}, env = {}) {
    this.cfg = { ...GATE_DEFAULTS, ...cfg }; this.env = env; this.groups = buildGroups(cfg.homes); this.gidOf = new Map(this.groups.flatMap(g => g.ids.map(id => [id, g.gid])))
    this.conns = new Set(); this.byCid = new Map(); this.bySlot = new Map(); this.ips = new Map(); this.cid = Math.floor(Math.random() * 1e9) * 1000 /* 門口重啟後連線編號不會和上一輪撞號 */
    this.led = new Map(); this.slotOf = new Map() /* 傷害帳複本：野獸 → { gen, m: peer → 一筆文字 } */
    this.ents = new Map(); this.grid = new Map(); this.items = []; this.ub = new Uint8Array(FULL * 64); this.uo = 0; this.upIdx = new Map()
    this.n = 0; this.hz = 0; this.clips = []; this.mobs = []; this.roster = null; this.ro = []; this.rx = []
    this.fresh = []; this.say = []; this.metas = []; this.socs = []; this.evs = []; this.owns = []
    this.hist = new Uint16Array(BK); this.bk = new Uint8Array(SLOTS);
    /* 每人最新一筆已編好的 17 位元組放在同一張大表；posT／animT＝最後一次有變的拍號 */
    this.tab = new Uint8Array(SLOTS * FULL); this.posT = new Int32Array(SLOTS).fill(-999); this.animT = new Int32Array(SLOTS).fill(-999); this.buf = new Uint8Array(HEAD + SLOTS * FULL)
    this.stats = { rx: 0, rxB: 0, tx: 0, txB: 0, bad: 0, rate: 0, paused: 0, entries: 0 }
  }

  /* ---------- 連線 ---------- */
  open(ws, now = Date.now(), ip = '') {
    const k = this.ips.get(ip) || 0
    if (this.conns.size >= this.cfg.maxConns || (ip && k >= this.cfg.maxPerIp)) return null
    if (ip) this.ips.set(ip, k + 1)
    const c = { ws, ip, cid: ++this.cid, at: now, rx: now, st: 'new', slot: 0, peer: '', uid: '', sec: 0, cnt: 0, over: 0, warned: false, say: 0, ev: -1, tok: this.cfg.metaBurst, tokAt: now, pend: null,
      q: 0, askAt: 0, known: new Map(), kn: new Uint8Array(SLOTS), tier: new Map(), near: [], mid: [], far: [], want: [], force: [], links: null, dirty: true, hz: -1, ack: -1, ackAt: now, paused: false, mob: [], gone: false, first: false, base: 0, idx: this.cid % this.cfg.rebuildEvery }
    this.conns.add(c); this.byCid.set(c.cid, c); return c
  }
  send(c, data) { this.stats.tx++; this.stats.txB += data.length ?? data.byteLength; try { c.ws.send(data) } catch (e) {} }
  kill(c, ws, code) { if (c.gone) return; this.stats.bad += ws !== 4002; this.send(c, J({ t: 'err', code })); try { c.ws.close(ws, code) } catch (e) {} this.closed(c, true) }
  closed(c, clean) {
    if (c.gone) return; c.gone = true; this.conns.delete(c); this.byCid.delete(c.cid)
    if (c.ip) { const k = this.ips.get(c.ip) - 1; k > 0 ? this.ips.set(c.ip, k) : this.ips.delete(c.ip) }
    if (c.st === 'on') { if (this.bySlot.get(c.slot) === c) this.bySlot.delete(c.slot); this.items.push({ k: 'bye', slot: c.slot, cid: c.cid, clean: !!clean }) }
    else if (c.st === 'wait') this.items.push({ k: 'unwait', cid: c.cid })
  }

  /* ---------- 收訊息 ---------- */
  message(c, data, now = Date.now()) {
    if (c.gone) return; c.rx = now; const f = this.cfg
    if (data === 'ping') { this.send(c, 'pong'); return }
    this.stats.rx++; this.stats.rxB += typeof data === 'string' ? data.length : data.byteLength
    const sec = (now / 1000) | 0; if (sec !== c.sec) { c.over = c.cnt > f.rate && sec === c.sec + 1 ? c.over + 1 : 0; c.sec = sec; c.cnt = 0; c.warned = false }
    if (++c.cnt > f.rate) { this.stats.rate++; if (!c.warned) { c.warned = true; this.send(c, '{"t":"err","code":"rate"}') } if (c.over + 1 >= f.killSecs) this.kill(c, 4004, 'rate'); return }
    if (typeof data !== 'string') return this.binary(c, data instanceof Uint8Array ? data : new Uint8Array(data), now)
    if (data.length > f.maxText) return this.kill(c, 1009, 'too_large')
    let m; try { m = JSON.parse(data) } catch (e) { this.stats.bad++; return }
    if (!m || typeof m !== 'object') return
    if (c.st === 'new') { if (m.t === 'hello') this.hello(c, m, now); return }
    if (c.st === 'on' && m.t === 'p' && m.d && typeof m.d === 'object') this.patch(c, m.d, data.length, now)
    else if (c.st === 'on' && m.t === 'sync') { if (now - c.askAt >= 1000) { c.askAt = now; c.need = true } } /* 前端發現漏了一則：下一拍給完整名單 */
    else if (c.st === 'on' && m.t === 'got' && Array.isArray(m.l)) { const l = m.l.slice(0, 200).filter(x => Array.isArray(x) && Number.isSafeInteger(x[0]) && Number.isSafeInteger(x[1])); if (l.length) this.items.push({ k: 'got', slot: c.slot, cid: c.cid, l }) }
    else if (c.st === 'on' && m.t === 'clip' && typeof m.n === 'string') this.items.push({ k: 'clip', slot: c.slot, cid: c.cid, n: m.n })
  }
  async hello(c, h, now) {
    if (h.v !== 2 || !isPeer(h.peer)) return this.kill(c, 4005, 'bad_hello')
    c.st = 'auth'; let uid = h.uid
    if (this.cfg.auth !== 'off') { try { uid = (await this.env.verify(h.token)).sub } catch (e) { return this.kill(c, 4005, 'auth') } }
    if (c.gone) return
    if (typeof uid !== 'string' || !uid || uid.length > 64) return this.kill(c, 4005, 'bad_hello')
    c.st = 'wait'; c.peer = h.peer; c.uid = uid
    this.items.push({ k: 'hello', cid: c.cid, peer: h.peer, uid, meta: h.d && typeof h.d === 'object' ? pick(h.d, META) : null })
  }
  binary(c, b, now) {
    if (c.st !== 'on' || b[0] !== 1 || (b.length !== UP && b.length !== BEAT)) { this.stats.bad++; return }
    const ack = r16(b, 1); if (ack !== c.ack) { c.ack = ack; c.ackAt = now } /* 只有拍號真的前進才算收得到：下行卡住時上行仍會照送舊拍號 */
    if (b.length === BEAT) { this.items.push({ k: 'beat', slot: c.slot, cid: c.cid }); return }
    /* 同一拍收到兩筆：只留新的（位置本來就是狀態，不是累積量） */
    let o = this.upIdx.get(c.slot)
    if (o === undefined) { o = this.uo; if (o + FULL > this.ub.length) { const n = new Uint8Array(this.ub.length * 2); n.set(this.ub); this.ub = n } this.uo += FULL; this.upIdx.set(c.slot, o) }
    const u = this.ub; u[o] = c.slot & 255; u[o + 1] = c.slot >> 8; u[o + 2] = b[3] & (F_READY | F_MODE | F_SAFE | F_AWAY); u[o + 3] = 0
    for (let i = 0; i < 13; i++) u[o + 4 + i] = b[4 + i]
    c.sampleAt = now
  }
  patch(c, d, bytes, now) {
    const it = { slot: c.slot, cid: c.cid }
    /* 順序固定：自己出的傷 → 傷害帳增量 → 野獸快照。世界看到「死了」之前，名單一定已經到齊 */
    const dmg = pick(d, DAMAGE); if (dmg) this.items.push({ k: 'dmg', ...it, d: dmg })
    if (Array.isArray(d.l72)) for (const g of d.l72.slice(0, 32)) if (Array.isArray(g) && Array.isArray(g[2]) && Number.isInteger(g[0]) && Number.isInteger(g[1])) { const l = g[2].slice(0, 64).filter(ledRow); if (l.length) this.items.push({ k: 'led', ...it, g: g[0], e: g[1], l }) }
    if (Array.isArray(d.w72)) { /* 主控的野獸快照：前端已按群分好 [[群, 任期, [列…]]…] */
      for (const g of d.w72.slice(0, 32)) if (Array.isArray(g) && Array.isArray(g[2]) && Number.isInteger(g[0]) && Number.isInteger(g[1])) { const r = g[2].slice(0, 64).filter(r => mobRow(r) || senbaRow(r)); if (r.length) this.items.push({ k: 'mob', ...it, g: g[0], e: g[1], r }) }
    }
    if (d.say) for (const [n, t] of chatLines(d.say, c.say)) { c.say = n; this.items.push({ k: 'say', ...it, n, t }) }
    if (d.e72 && c.ev < 0) c.ev = Array.isArray(d.e72) && d.e72.length ? +d.e72[d.e72.length - 1]?.[0] || 0 : 0 /* 剛連上的第一份是歷史，不重播 */
    else if (d.e72) { const l = newEvents(d.e72, d.crit72, d.blade72, c.ev); if (l.length) { c.ev = l[l.length - 1][0][0]; this.items.push({ k: 'ev', ...it, l }) } }
    /* 名字、外觀、隊伍是狀態：超過流量配額就先合併起來等，不丟 */
    const st = pick(d, META), so = pick(d, SOCIAL)
    if (st || so) { c.pend = { m: { ...c.pend?.m, ...st }, s: { ...c.pend?.s, ...so } }; this.flushMeta(c, now) }
  }
  flushMeta(c, now) {
    const f = this.cfg; c.tok = Math.min(f.metaBurst, c.tok + ((now - c.tokAt) / 1000) * f.metaBps); c.tokAt = now
    const { m, s } = c.pend, size = J(m).length + J(s).length; if (size > c.tok) return
    c.tok -= size; c.pend = null
    const e = this.ents.get(c.slot), diff = (d, old) => { let o = null; for (const k in d) if (!old || J(old[k]) !== J(d[k])) (o || (o = {}))[k] = d[k]; return o }
    const dm = diff(m, e?.meta), ds = diff(s, e?.soc)
    if (dm) this.items.push({ k: 'meta', slot: c.slot, cid: c.cid, d: dm }); if (ds) this.items.push({ k: 'soc', slot: c.slot, cid: c.cid, d: ds })
  }

  /* 送往世界（合一模式每拍一次；分開模式每 50 毫秒一次） */
  flush(now = Date.now()) {
    for (const c of this.conns) {
      if (c.st === 'on' && c.pend) this.flushMeta(c, now)
      else if (c.st === 'new' && now - c.at > this.cfg.helloMs) this.kill(c, 4001, 'no_hello')
    }
    if (this.n % 50 === 0) for (const c of this.conns) if (now - Math.max(c.rx, c.ws.lastPing?.() || 0) > this.cfg.idleMs) { try { c.ws.close(4007, 'idle') } catch (e) {} this.closed(c, false) }
    const bin = this.ub.slice(0, this.uo)
    for (const [slot, o] of this.upIdx) { const c = this.bySlot.get(slot); if (c) bin[o + 3] = Math.min(254, Math.max(0, (now - c.sampleAt) >> 2)) }
    this.uo = 0; this.upIdx.clear()
    const it = this.items; this.items = []
    if (it.length || bin.length) this.env.up(it, bin)
  }

  /* ---------- 收世界的更新 ---------- */
  down(items, bin, now = Date.now()) {
    const T = this.n + 1
    for (const it of items) {
      const e = it.slot > 0 ? this.ents.get(it.slot) : null
      switch (it.k) {
        case 'join': this.slotOf.set(it.peer, it.slot); if (!e) this.ents.set(it.slot, { slot: it.slot, peer: it.peer, uid: it.uid, meta: { ...it.meta }, soc: { ...it.soc }, js: '', x: 0, y: 0, cell: -1, at: 0, buf: this.tab.subarray(it.slot * FULL, it.slot * FULL + FULL) }); if (!e) { this.posT[it.slot] = this.animT[it.slot] = -999 } this.ro.push(it.slot); this.roster = null; break
        case 'leave': if (e) { if (this.slotOf.get(e.peer) === it.slot) this.slotOf.delete(e.peer); this.uncell(e); this.ents.delete(it.slot); this.rx.push(it.slot); this.roster = null; for (const c of this.bySlot.values()) this.forget(c, it.slot) } break
        case 'meta': if (e) { Object.assign(e.meta, it.d); e.js = ''; this.metas.push(it); if ('n' in it.d || 'lv' in it.d) { this.ro.push(it.slot); this.roster = null } } break
        case 'soc': if (e) { Object.assign(e.soc, it.d); this.socs.push(it) } break
        case 'say': this.say.push([it.peer, it.n, it.t]); break
        case 'ev': if (e) this.evs.push({ e, js: '[' + it.slot + ',' + J(it.l) + ']' }); break
        case 'links': { const c = this.bySlot.get(it.slot); (this.linkOf || (this.linkOf = new Map())).set(it.slot, it.l); if (c) { c.relinked = it.l.filter(x => !c.links?.includes(x)).concat(c.relinked || []); c.links = it.l; c.dirty = true } break }
        case 'own': { const g = this.mobs[it.g] || (this.mobs[it.g] = { rows: new Map() }); g.slot = it.slot; g.e = it.e; g.by = 0; for (const r of it.r) if (r[0] !== 'senba') g.rows.set(r[0], { t: T, js: J(r) }); this.owns.push(it); break }
        case 'rows': { const g = this.mobs[it.g]; if (g && g.e === it.e) { g.by = it.by || 0; for (const r of it.r) g.rows.set(r[0], { t: T, js: J(r) }) } break }
        case 'to': { const c = this.bySlot.get(it.slot); if (c) { const t = c.to || (c.to = new Map()); t.set(it.src, { ...t.get(it.src), ...it.d }) } break }
        case 'led': this.ledIn(it); break
        case 'pay': { const c = this.bySlot.get(it.slot); if (c) (c.pay || (c.pay = [])).push(...it.r); break }
        case 'ask': { const c = this.bySlot.get(it.slot); if (c) (c.ask || (c.ask = [])).push([it.g, it.id]); break }
        case 'sen': { const c = this.bySlot.get(it.slot); if (c) (c.sen || (c.sen = [])).push('[' + it.g + ',' + it.e + ',' + J(it.r) + ']'); break }
        case 'hz': if (!this.hz) for (const c of this.bySlot.values()) c.ackAt = now; this.hz = it.v; break
        case 'clips': this.clips = it.l; this.clipT = T; break
        case 'ok': this.enter(it, now); break
        case 'wait': { const c = this.byCid.get(it.cid); if (c) this.send(c, J({ t: 'wait', pos: it.pos, max: it.max })); break }
        case 'no': { const c = this.byCid.get(it.cid); if (c) { c.st = 'no'; this.kill(c, it.ws, it.code) } break }
        case 'kick': { const c = this.byCid.get(it.cid); if (c) { c.st = 'no'; if (this.bySlot.get(c.slot) === c) this.bySlot.delete(c.slot); this.kill(c, it.ws, it.code) } break }
      }
    }
    for (let o = 0; o + FULL <= bin.length; o += FULL) {
      const e = this.ents.get(r16(bin, o)); if (!e) continue
      const b = e.buf; let anim = !e.at
      for (let i = 11; i < FULL && !anim; i++) if (i !== 12 && i !== 13 && b[i] !== bin[o + i]) anim = true
      /* 倍率 0＝手動對時的攻擊片段：片段時間每筆都要送 */
      if (!anim && bin[o + 14] === 50 && (b[12] !== bin[o + 12] || b[13] !== bin[o + 13])) anim = true
      if ((b[2] ^ bin[o + 2]) & (F_MODE | F_SAFE | F_AWAY)) anim = true
      for (let i = 0; i < FULL; i++) b[i] = bin[o + i]
      e.at = now - bin[o + 3] * 4; this.posT[e.slot] = T; if (anim) this.animT[e.slot] = T
      const x = ux(r16(b, 4)), y = ux(r16(b, 6)), c = this.bySlot.get(e.slot)
      if (c && Math.abs(x - e.x) + Math.abs(y - e.y) > 15) c.dirty = true /* 傳送：馬上重算看得到誰 */
      e.x = x; e.y = y; const k = key(x, y); if (k !== e.cell) { this.uncell(e); e.cell = k; let s = this.grid.get(k); if (!s) this.grid.set(k, (s = new Set())); s.add(e) }
    }
  }
  /* 傷害帳增量：只轉給本人與看得到他的隊友；主控自己送來的不送回去。沒有人需要看到別人的帳，500 人圍毆時才不會塞爆 */
  ledIn(it) {
    let l = this.led.get(it.id); if (!l || it.gen > l.gen) this.led.set(it.id, (l = { gen: it.gen, m: new Map() })); if (it.gen < l.gen) return
    for (const p of it.r) {
      const js = J(p), slot = this.slotOf.get(p[0]); l.m.set(p[0], js); if (!slot) continue
      const give = s => { const c = this.bySlot.get(s); if (c && s !== it.by) { const m = c.leds || (c.leds = new Map()), k = it.id + '|' + p[0]; m.set(k, [it.id, it.gen, js]) } }
      give(slot); const L = this.linkOf?.get(slot); if (L) for (const s of L) if (this.owner(it.g) !== s) give(s)
    }
  }
  owner(g) { return this.mobs[g]?.slot }
  /* 補給某人這幾位玩家（自己、新隊友）在每隻野獸上的帳 */
  ledFor(c, peers) { const m = c.leds || (c.leds = new Map()); for (const [id, l] of this.led) if (this.owner(this.gidOf.get(id)) !== c.slot) for (const p of peers) { const js = l.m.get(p); if (js) m.set(id + '|' + p, [id, l.gen, js]) } }
  /* 接手主控：先把這一群每隻的完整帳本分批送完，再送「換主控」，前端才開始算 */
  ledAll(c, g) {
    let buf = '', n = 0; const out = () => { if (buf) this.send(c, '{"t":"w","q":' + ++c.q + (c.again ? ',"part":1' : '') + ',"led":[' + buf + ']}'); buf = '' }
    for (const id of this.groups[g].ids) {
      const l = this.led.get(id); if (!l || !l.m.size) continue; let part = [], size = 0, first = 1
      const cut = () => { buf += (buf ? ',' : '') + '[' + id + ',' + l.gen + ',[' + part.join() + '],' + (first ? 1 : 2) + ']'; first = 0; part = []; n += size; size = 0; if (buf.length > LED_PART) out() }
      for (const js of l.m.values()) { part.push(js); size += js.length; if (size > LED_PART) cut() }
      if (part.length) cut()
    }
    out()
  }
  uncell(e) { const s = this.grid.get(e.cell); if (s) { s.delete(e); if (!s.size) this.grid.delete(e.cell) } }
  forget(c, slot) { c.kn[slot] = 0; const held = !!c.held?.delete(slot); if (c.known.delete(slot) || held) (c.out || (c.out = [])).push(slot); if (c.tier.delete(slot)) { for (const k of ['near', 'mid', 'far']) c[k] = c[k].filter(s => s !== slot); c.want = c.want.filter(e => e.slot !== slot) } }
  enter(it, now) {
    const c = this.byCid.get(it.cid); if (!c) { this.items.push({ k: 'bye', slot: it.slot, cid: it.cid, clean: true }); return }
    const old = this.bySlot.get(it.slot); if (old && old !== c) { old.st = 'no'; this.kill(old, 4002, 'replaced') }
    c.st = 'on'; c.slot = it.slot; c.first = true; c.dirty = true; c.ackAt = now; c.ack = -1; c.links = this.linkOf?.get(it.slot) || null; c.resumed = it.resumed; this.bySlot.set(it.slot, c)
  }

  /* ---------- 興趣範圍：每人每秒重算一次（分散在 10 拍），只掃附近的格子 ---------- */
  rebuild(c) {
    const f = this.cfg, me = this.ents.get(c.slot); c.dirty = false; if (!me || !me.at) { c.dirty = true; return }
    const cand = [], H = this.hist.fill(0), B = this.bk, R = f.leave, X = me.x, Y = me.y, k = BK / R
    const x0 = Math.floor((X - R + 200) / CELL), x1 = Math.floor((X + R + 200) / CELL), y0 = Math.floor((Y - R + 200) / CELL), y1 = Math.floor((Y + R + 200) / CELL)
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
      const s = this.grid.get(gx * 64 + gy); if (!s) continue
      for (const e of s) {
        if (e === me) continue
        const d = Math.hypot(e.x - X, e.y - Y), t = c.tier.get(e.slot); if (d >= R || (d > f.view && !t)) continue /* 150 公尺進、170 公尺出 */
        const b = Math.min(BK - 1, ((t === 1 ? d * 0.88 : t === 2 ? d * 0.94 : d) * k) | 0) /* 已在較近級的人打折，避免在邊界來回換級 */
        B[e.slot] = b; H[b]++; cand.push(e)
      }
    }
    /* 名額由近到遠一桶一桶給。輪到放不下整桶的那一桶時，照固定順序補滿剩下的名額（以前整桶掉到下一級，500 人同一點就全部變成每秒 1 次）。
       桶內順序：已在這一級的人優先，再依「和自己的編號差」。站著不動名單就不變，而且每個人補到的不是同樣那幾十人 */
    const cut = (b, n, from) => { const l = []; for (const e of cand) if (B[e.slot] === b && !(from && from.has(e.slot))) l.push(e); const rank = e => (c.tier.get(e.slot) || 4) * SLOTS + ((e.slot - c.slot) & (SLOTS - 1)); l.sort((a, b) => rank(a) - rank(b)); return new Set(l.slice(0, n).map(e => e.slot)) }
    let nb = 0, sum = 0; const lim1 = Math.min(BK, (f.nearR * k) | 0), lim2 = Math.min(BK, (f.midR * k) | 0)
    while (nb < lim1 && sum + H[nb] <= f.near) sum += H[nb++]
    const fill1 = nb < lim1 && sum < f.near ? cut(nb, f.near - sum) : null; if (fill1) { sum += fill1.size; H[nb] -= fill1.size }
    let mb = nb, sm = 0; while (mb < lim2 && sm + H[mb] <= f.mid) sm += H[mb++]
    const fill2 = mb < lim2 && sm < f.mid ? cut(mb, f.mid - sm, fill1) : null
    const tier = new Map(), near = [], mid = [], far = [], want = []
    const put = (e, t) => { if (tier.has(e.slot)) return; tier.set(e.slot, t); (t === 1 ? near : t === 2 ? mid : far).push(e.slot); if (!c.known.has(e.slot)) want.push(e); else if (c.tier.get(e.slot) !== t) c.force.push(e.slot) }
    for (const e of cand) put(e, B[e.slot] < nb || fill1?.has(e.slot) ? 1 : B[e.slot] < mb || fill2?.has(e.slot) ? 2 : 3)
    if (c.links) for (const s of c.links) { const e = this.ents.get(s); if (e && e !== me && e.at) put(e, 3) }
    for (const s of c.known.keys()) if (!tier.has(s)) { c.known.delete(s); c.kn[s] = 0; (c.out || (c.out = [])).push(s) }
    if (c.held) { for (const s of c.held) if (!tier.has(s)) { c.held.delete(s); (c.out || (c.out = [])).push(s) } if (!c.held.size) c.held = null }
    if (want.length > 1) want.sort((a, b) => Math.hypot(a.x - X, a.y - Y) - Math.hypot(b.x - X, b.y - Y))
    c.tier = tier; c.near = near; c.mid = mid; c.far = far; c.want = want
  }

  rosterJs() { return this.roster || (this.roster = J([...this.ents.values()].map(e => [e.slot, e.peer, e.meta.n || '旅人', e.meta.lv || 0]))) }
  welcome(c, now) {
    c.first = false; c.base = this.n; c.mark = true; c.leds = null; this.ledFor(c, [c.peer, ...this.mates(c)])
    this.send(c, '{"t":"welcome","v":2,"peer":' + J(c.peer) + ',"slot":' + c.slot + ',"now":' + now + ',"resumed":' + !!c.resumed + ',"hz":' + this.hz + ',"clips":' + J(this.clips) + ',"own":' + this.ownJs() + ',"roster":' + this.rosterJs() + '}')
  }

  /* ---------- 每拍送出：每人最多一則文字＋一則二進位 ---------- */
  fan(now = Date.now()) {
    const T = ++this.n, f = this.cfg, S = this.stats, buf = this.buf
    let ro = ''
    if (T % 10 === 0 && (this.ro.length || this.rx.length)) {
      const l = [...new Set(this.ro)].map(s => this.ents.get(s)).filter(Boolean).map(e => [e.slot, e.peer, e.meta.n || '旅人', e.meta.lv || 0])
      ro = ',"ro":' + J(l) + ',"rx":' + J(this.rx); this.ro = []; this.rx = []
    }
    const say = this.say.length ? ',"say":' + J(this.say) : '', clips = this.clipT === T ? ',"clips":' + J(this.clips) : ''
    for (const e of this.ents.values()) if (T - this.posT[e.slot] < f.farEvery + 2) e.buf[3] = Math.min(254, Math.max(0, (now - e.at) >> 2))
    for (const c of this.bySlot.values()) {
      if (c.first) this.welcome(c, now)
      /* 對方收不動（5 秒沒回報新拍號）：先停送。資料都是狀態，恢復後補最新的就好，不會越積越多 */
      const lag = c.ack < 0 ? T - c.base : (T - c.ack) & 65535
      if (lag > f.lagTicks && now - c.ackAt > 3000 && this.hz > 0) { if (!c.paused) { c.paused = true; S.paused++; this.items.push({ k: 'stall', slot: c.slot, cid: c.cid, v: 1 }) } if (T % 10 === 0) this.probe(c, T, buf); continue }
      if (c.paused || c.need) this.resume(c)
      if (c.dirty || (T + c.idx) % f.rebuildEvery === 0) this.rebuild(c)
      this.text(c, T, ro, say, clips); this.pos(c, T, buf)
    }
    this.say = []; this.metas = []; this.socs = []; this.evs = []; this.owns = []
  }
  /* 停送期間只送空的位置包：對方收到就會回報拍號，才知道通了。不送任何狀態，免得送了一半以為對方已經知道 */
  probe(c, T, buf) { buf[0] = 2; buf[1] = T & 255; buf[2] = (T >> 8) & 255; buf[3] = Math.round(this.hz * 10); buf[4] = buf[5] = 0; buf[6] = c.q & 255; this.send(c, buf.slice(0, HEAD)) }
  /* 恢復：漏掉的名單、外觀、任期、野獸整份重給，並附上「現在看得到的完整編號」（vis），前端把不在裡面的角色刪掉。
     已認識的人再收一次 in 當成全量更新，不會重建角色。
     held＝名單上有、但外觀還沒輪到補送的人（每拍 25 人，500 人要約 2 秒）：這段空窗裡離線或走遠也要通知前端刪掉 */
  resume(c) {
    if (c.paused) this.items.push({ k: 'stall', slot: c.slot, cid: c.cid, v: 0 })
    c.paused = c.need = false; c.again = c.mark = true; c.leds = null; this.ledFor(c, [c.peer, ...this.mates(c)]); this.items.push({ k: 'claims', slot: c.slot, cid: c.cid }); c.dirty = false; c.known.clear(); c.kn.fill(0); c.out = null; c.mob = []; c.force = []; this.rebuild(c); c.held = new Set(c.tier.keys())
  }
  mates(c) { return (c.links || []).map(s => this.ents.get(s)?.peer).filter(Boolean) }
  ownJs() { return J(this.mobs.map((g, i) => [i, g.slot > 0 ? this.ents.get(g.slot)?.peer || '' : '', g.e])) }
  text(c, T, ro, say, clips) {
    let s = ro + say + clips
    const mine = []; if (c.again) this.mobs.forEach((g, i) => { if (g?.slot === c.slot) mine.push(i) }); else for (const it of this.owns) if (it.slot === c.slot) mine.push(it.g)
    for (const g of mine) this.ledAll(c, g)
    let set = this.owns.length ? this.owns.map(it => [it.g, it.slot > 0 ? this.ents.get(it.slot)?.peer || '' : '', it.e, it.slot === c.slot ? it.r : []]) : null
    /* 恢復連線的人如果正主持著野獸：把該群目前的快照也附上，免得他漏掉了指派那一則 */
    if (c.again) for (const g of mine) if (!set?.some(x => x[0] === g)) (set || (set = [])).push([g, c.peer, this.mobs[g].e, [...this.mobs[g].rows.values()].map(r => JSON.parse(r.js))])
    if (c.again) { c.again = false; s = say + ',"clips":' + J(this.clips) + ',"roster":' + this.rosterJs() + ',"own":' + this.ownJs() + ',"vis":' + J([...c.tier.keys()]) }
    if (c.mark) { c.mark = false; s += ',"full":1' } /* 這一則之後，前端手上就是完整狀態 */
    const me = this.ents.get(c.slot), up = []
    if (c.want.length) {
      const l = c.want.splice(0, this.cfg.enterPerTick), a = []
      for (const e of l) {
        if (this.ents.get(e.slot) !== e) continue
        c.known.set(e.slot, T); c.held?.delete(e.slot); c.kn[e.slot] = 1; c.force.push(e.slot)
        a.push('[' + e.slot + ',' + J(e.peer) + ',' + (c.uid === e.uid ? 1 : 0) + ',' + (e.js || (e.js = J(e.meta))) + (this.linked(c, e.slot) ? ',' + J(e.soc) : '') + ']')
      }
      if (a.length) s += ',"in":[' + a.join() + ']'
    }
    /* 別人對我主持的野獸出的傷：對方還沒出現在我的名單上就先留著（500 人同時進場要約 2 秒），不能丟 */
    if (c.to) { for (const [src, d] of c.to) if (c.known.has(src)) { up.push('[' + src + ',' + J(d) + ']'); c.to.delete(src) } else if (!this.ents.has(src)) c.to.delete(src); if (!c.to.size) c.to = null }
    /* 這一拍才進來的人已帶最新外觀（known＝T），不重複送 */
    const seen = k => { const t = c.known.get(k); return t !== undefined && t !== T }
    for (const m of this.metas) if (seen(m.slot)) up.push('[' + m.slot + ',' + (m.js || (m.js = J(m.d))) + ']')
    for (const m of this.socs) if (seen(m.slot) && this.linked(c, m.slot)) up.push('[' + m.slot + ',' + (m.js || (m.js = J(m.d))) + ']')
    if (c.relinked) { for (const k of c.relinked) if (seen(k)) up.push('[' + k + ',' + J(this.ents.get(k).soc) + ']'); this.ledFor(c, c.relinked.map(k => this.ents.get(k)?.peer).filter(Boolean)); c.relinked = null }
    if (up.length) s += ',"up":[' + up.join() + ']'
    if (c.out) { s += ',"out":' + J(c.out); c.out = null }
    if (this.evs.length && me) { const l = []; for (const v of this.evs) if (v.e !== me && c.known.has(v.e.slot) && Math.hypot(v.e.x - me.x, v.e.y - me.y) < this.cfg.eventR) l.push(v.js); if (l.length) s += ',"ev":[' + l.join() + ']' }
    /* 主控換人：全員收到，只有接手的人另外收到該群最後快照 */
    if (set) s += ',"set":' + J(set)
    if (c.leds) { const by = new Map(); for (const [id, gen, js] of c.leds.values()) { const k = id + ',' + gen; by.set(k, (by.get(k) ? by.get(k) + ',' : '') + js) } s += ',"led":[' + [...by].map(([k, v]) => '[' + k + ',[' + v + '],0]').join() + ']'; c.leds = null }
    if (c.pay) { s += ',"pay":' + J(c.pay); c.pay = null }
    if (c.ask) { s += ',"ask":' + J(c.ask); c.ask = null }
    if (me) s += this.mobText(c, me, T)
    if (s) this.send(c, '{"t":"w","q":' + ++c.q + s + '}')
  }
  linked(c, slot) { return !!c.links && c.links.includes(slot) }
  mobText(c, me, T) {
    let s = c.sen ? c.sen.join() : ''; c.sen = null
    for (let g = 0; g < this.mobs.length; g++) {
      const m = this.mobs[g], G = this.groups[g]; if (!m || !m.rows.size || !G) continue
      const d = Math.hypot(G.x - me.x, G.y - me.y) - G.r; if (d > 170) continue
      if (m.slot === c.slot || m.by === c.slot) { /* 自己送上來的不送回去 */ c.mob[g] = T; continue }
      const last = c.mob[g] || 0; if (d > 60 && T - last < 5) continue
      const l = []; for (const r of m.rows.values()) if (r.t > last) l.push(r.js)
      if (l.length) { s += (s ? ',' : '') + '[' + g + ',' + m.e + ',[' + l.join() + ']]'; c.mob[g] = T }
    }
    return s ? ',"mob":[' + s + ']' : ''
  }
  pos(c, T, buf) {
    const f = this.cfg, tab = this.tab, posT = this.posT, animT = this.animT, kn = c.kn; let o = HEAD, n = 0
    const put = (s, len, t) => { const b = s * FULL; for (let i = 0; i < len; i++) buf[o + i] = tab[b + i]; buf[o + 2] = (tab[b + 2] & (F_MODE | F_SAFE | F_AWAY)) | (t << 1) | (len === FULL ? F_ANIM : 0); o += len; n++ }
    /* 剛進範圍或剛換級的人：先補一筆完整的，免得漏掉換級前的最後變化。kn＝2 表示這一拍已補過 */
    const fr = c.force; if (fr.length) { for (const s of fr) if (kn[s] === 1 && this.ents.get(s)?.at) { kn[s] = 2; put(s, FULL, c.tier.get(s) || 3) } }
    const run = (l, per, t) => { for (let i = 0, L = l.length; i < L; i++) { const s = l[i]; if (T - posT[s] >= per || kn[s] !== 1 || (per > 1 && (s + T) % per)) continue; put(s, T - animT[s] < per ? FULL : POS, t) } }
    run(c.near, 1, 1); run(c.mid, f.midEvery, 2); run(c.far, f.farEvery, 3)
    if (fr.length) { for (const s of fr) if (kn[s]) kn[s] = 1; c.force = [] }
    const hz = this.hz === 0 ? 0 : c.tier.size ? this.hz : Math.min(this.hz, f.loneHz)
    if (!n && hz === c.hz && T % 20) return
    c.hz = hz; buf[0] = 2; buf[1] = T & 255; buf[2] = (T >> 8) & 255; buf[3] = Math.round(hz * 10); buf[4] = n & 255; buf[5] = n >> 8; buf[6] = c.q & 255
    this.stats.entries += n; this.send(c, buf.slice(0, o))
  }
}
