/* 門口：管一批玩家的連線。驗身分、擋惡意訊息、決定每個人看得到誰、多久更新一次、每拍合併成一包送出。
   手上有一份全世界的複本（由 world.mjs 餵），所以 500 人分在幾個門口都互相看得到。
   人再多也不隱藏，只降更新頻率：最近 40 人每拍（每秒 10 次）、再來 100 人每 3 拍（3.3 次）、其餘每 10 拍（1 次）。
   註解只用區塊註解。 */
import { BEAT, FULL, F_ANIM, F_AWAY, F_MODE, F_READY, F_SAFE, F_TIER, HEAD, POS, UP, r16, ux } from './proto.mjs'
import { buildGroups } from './mobs.mjs'
import { DAMAGE, META, SOCIAL, chatLines, cidOk, isPeer, mobRow, newEvents, pick, sidOk } from './check.mjs'

export const GATE_DEFAULTS = {
  auth: 'required', maxConns: 1000, maxPerIp: 12 /* 0＝不限 */, helloMs: 5000, idleMs: 70000, maxText: 32768, rate: 45, maxBps: 131072 /* 平均每秒最多收幾則、多少位元組；一口氣主持最多野獸約 95 KB */, burst: 4 /* 可以先存幾秒的量：線路停三、四秒再一起到不算灌訊息 */, killSecs: 5,
  metaBps: 600, metaBurst: 16384 /* 名字、外觀、隊伍：會轉給看得到的每個人，所以收得少 */, looks: 4, lookMs: 5000 /* 換外觀的次數：最多存幾次、多久補一次（別人的電腦要重建角色） */, syncs: 2, syncMs: 10000 /* 要完整名單的次數 */,
  maxQueue: 1572864, stuckMs: 60000 /* 送不出去堆在記憶體的上限；堆超過一分鐘就斷線 */, salt: true /* 拍號加亂數，只有測試會關 */, lies: 20,
  view: 150, leave: 170, near: 40, mid: 100, nearR: 60, midR: 110, midEvery: 3, farEvery: 10, rebuildEvery: 10, enterPerTick: 25, loneHz: 2, lagTicks: 50, eventR: 110,
}
export const SLOTS = 4096 /* 同時存在的編號上限；世界端也用這個數字擋 */
const CELL = 85, BK = 256, J = JSON.stringify
const LOOKS = ['k', 'n', 'style', 'cloak', 'cosmetics', 'tt'] /* 改這些，別人的電腦要重建角色或名牌 */
const key = (x, y) => (((x + 200) / CELL) | 0) * 64 + (((y + 200) / CELL) | 0)

export class Gate {
  /* env：{ id, verify(token) → {sub}、up(事件陣列, 位元組) 送往世界, stats } */
  constructor(cfg = {}, env = {}) {
    this.cfg = { ...GATE_DEFAULTS, ...cfg }; this.env = env; this.groups = buildGroups(cfg.homes)
    this.conns = new Set(); this.byCid = new Map(); this.bySlot = new Map(); this.ips = new Map(); this.cid = Math.floor(Math.random() * 1e9) * 1000 /* 門口重啟後連線編號不會和上一輪撞號 */
    this.vits = this.groups.map(() => new Map()); this.hitq = new Map(); this.born = '' /* 野獸生命（世界給的）、這一拍被打中的紀錄、世界編號 */
    this.ents = new Map(); this.grid = new Map(); this.items = []; this.ub = new Uint8Array(FULL * 64); this.uo = 0; this.upIdx = new Map()
    this.n = 0; this.hz = 0; this.mobs = []; this.roster = null; this.ro = []; this.rx = []
    this.fresh = []; this.say = []; this.metas = []; this.socs = []; this.evs = []; this.owns = []
    this.hist = new Uint16Array(BK); this.bk = new Uint8Array(SLOTS);
    /* 每人最新一筆已編好的 17 位元組放在同一張大表；posT／animT＝最後一次有變的拍號 */
    this.tab = new Uint8Array(SLOTS * FULL); this.posT = new Int32Array(SLOTS).fill(-999); this.animT = new Int32Array(SLOTS).fill(-999); this.buf = new Uint8Array(HEAD + SLOTS * FULL)
    this.stats = { rx: 0, rxB: 0, tx: 0, txB: 0, bad: 0, rate: 0, paused: 0, entries: 0, lies: 0, errors: 0 }
  }

  /* ---------- 連線 ---------- */
  open(ws, now = Date.now(), ip = '') {
    const k = this.ips.get(ip) || 0
    if (this.conns.size >= this.cfg.maxConns || (ip && this.cfg.maxPerIp && k >= this.cfg.maxPerIp)) return null
    if (ip) this.ips.set(ip, k + 1)
    const c = { ws, ip, cid: ++this.cid, at: now, rx: now, st: 'new', slot: 0, peer: '', uid: '', sec: 0, cnt: 0, over: 0, warnAt: 0, tokN: this.cfg.rate * this.cfg.burst, tokB: this.cfg.maxBps * this.cfg.burst, metAt: now, say: 0, ev: -1, tok: this.cfg.metaBurst, looks: this.cfg.looks, tokAt: now, pend: null, mine: { m: {}, s: {} },
      q: 0, asks: this.cfg.syncs, askAt: now, salts: [], raw: 0, lies: 0, stuckAt: 0, faults: 0, known: new Map(), kn: new Uint8Array(SLOTS), tier: new Map(), near: [], mid: [], far: [], want: [], force: [], links: null, dirty: true, hz: -1, ack: -1, ackAt: now, paused: false, mob: [], vit: [], gone: false, first: false, base: 0, idx: this.cid % this.cfg.rebuildEvery }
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
  /* 則數與位元組都有上限（心跳也算），超過的不處理，並通知前端過兩秒重送一份完整狀態。
     連續五秒都超過，或一秒內被丟掉十秒的量，就斷線。cnt＝這一秒丟掉幾則 */
  meter(c, size, now) {
    const f = this.cfg, dt = Math.max(0, now - c.metAt) / 1000, sec = (now / 1000) | 0; this.stats.rx++; this.stats.rxB += size; c.metAt = now
    c.tokN = Math.min(f.rate * f.burst, c.tokN + dt * f.rate); c.tokB = Math.min(f.maxBps * f.burst, c.tokB + dt * f.maxBps)
    if (sec !== c.sec) { c.over = c.cnt && sec === c.sec + 1 ? c.over + 1 : 0; c.sec = sec; c.cnt = 0 }
    if (c.tokN >= 1 && c.tokB >= size) { c.tokN--; c.tokB -= size; c.rx = now; return true }
    this.stats.rate++; c.cnt++; if (now - c.warnAt >= 1000) { c.warnAt = now; this.send(c, '{"t":"err","code":"rate"}') }
    if (c.over + 1 >= f.killSecs || c.cnt > f.rate * 10) this.kill(c, 4004, 'rate'); return false
  }
  message(c, data, now = Date.now()) {
    if (c.gone) return; const f = this.cfg; if (!this.meter(c, typeof data === 'string' ? data.length : data.byteLength, now)) return
    if (data === 'ping') { this.send(c, 'pong'); return }
    if (typeof data !== 'string') return this.binary(c, data instanceof Uint8Array ? data : new Uint8Array(data), now)
    if (data.length > f.maxText) return this.kill(c, 1009, 'too_large')
    let m; try { m = JSON.parse(data) } catch (e) { this.stats.bad++; return }
    if (!m || typeof m !== 'object') return
    if (c.st === 'new') { if (m.t === 'hello') this.hello(c, m, now); return }
    if (c.st === 'on' && m.t === 'p' && m.d && typeof m.d === 'object') this.patch(c, m.d, data.length, now)
    else if (c.st === 'on' && m.t === 'sync') c.need = true /* 前端發現漏了一則：給完整名單。一份可能有 300 KB，額度用完就晚一點給，不會不給 */
    else if (c.st === 'on' && m.t === 'got' && Array.isArray(m.l)) { const l = m.l.slice(0, 200).filter(sidOk); if (l.length) this.items.push({ k: 'got', slot: c.slot, cid: c.cid, l }) }
  }
  async hello(c, h, now) {
    if (h.v !== 2 || !isPeer(h.peer)) return this.kill(c, 4005, 'bad_hello')
    c.st = 'auth'; let uid = h.uid
    if (this.cfg.auth !== 'off') { try { uid = (await this.env.verify(h.token)).sub } catch (e) { return this.kill(c, 4005, 'auth') } }
    if (c.gone) return
    if (typeof uid !== 'string' || !uid || uid.length > 64) return this.kill(c, 4005, 'bad_hello')
    c.st = 'wait'; c.peer = h.peer; c.uid = uid; const meta = h.d && typeof h.d === 'object' ? pick(h.d, META) : null; c.mine.m = { ...meta }
    this.items.push({ k: 'hello', cid: c.cid, peer: h.peer, uid, who: cidOk(h.who) ? h.who : '', meta })
  }
  binary(c, b, now) {
    if (c.st !== 'on' || b[0] !== 1 || (b.length !== UP && b.length !== BEAT)) { this.stats.bad++; return }
    /* 只有拍號真的前進才算收得到：下行卡住時上行仍會照送舊拍號，那種不算 */
    const raw = r16(b, 1); if (raw !== c.raw) { c.raw = raw; const t = this.unsalt(c, raw); if (t >= 0) { if (c.ack < 0 || (((t - c.ack) & 65535) && ((t - c.ack) & 65535) < 32768)) { c.ack = t; c.ackAt = now } } else if (raw) { this.stats.lies++; if (++c.lies > this.cfg.lies) return this.kill(c, 4004, 'ack') } }
    if (b.length === BEAT) { this.items.push({ k: 'beat', slot: c.slot, cid: c.cid }); return }
    /* 同一拍收到兩筆：只留新的（位置本來就是狀態，不是累積量） */
    let o = this.upIdx.get(c.slot)
    if (o === undefined) { o = this.uo; if (o + FULL > this.ub.length) { const n = new Uint8Array(this.ub.length * 2); n.set(this.ub); this.ub = n } this.uo += FULL; this.upIdx.set(c.slot, o) }
    const u = this.ub; u[o] = c.slot & 255; u[o + 1] = c.slot >> 8; u[o + 2] = b[3] & (F_READY | F_MODE | F_SAFE | F_AWAY); u[o + 3] = 0
    for (let i = 0; i < 13; i++) u[o + 4 + i] = b[4 + i]
    c.sampleAt = now
  }
  /* 拍號混一個每 32 拍換一次的亂數，只有真的收到資料的人才報得出來。
     不收資料卻一直說「我收到了」的人，伺服器會以為線路正常而一直送，資料全堆在記憶體裡 */
  salt(c, T) { if (!this.cfg.salt) return 0; const k = (T & 65535) >> 5; if (c.salts[0]?.[0] !== k) { c.salts.unshift([k, Math.floor(Math.random() * 65535) + 1]); if (c.salts.length > 4) c.salts.pop() } return c.salts[0][1] }
  unsalt(c, v) { if (!this.cfg.salt) return v; for (const [k, s] of c.salts) if (((v ^ s) & 65535) >> 5 === k) return (v ^ s) & 65535; return -1 }
  patch(c, d, bytes, now) {
    const it = { slot: c.slot, cid: c.cid }
    /* 順序固定：攻擊請求 → 野獸快照 */
    const dmg = pick(d, DAMAGE); if (dmg) this.items.push({ k: 'dmg', ...it, d: dmg })
    if (Array.isArray(d.w72)) { /* 主控的野獸快照：前端已按群分好 [[群, 任期, [列…]]…] */
      for (const g of d.w72.slice(0, 32)) if (Array.isArray(g) && Array.isArray(g[2]) && Number.isInteger(g[0]) && Number.isInteger(g[1])) { const r = g[2].slice(0, 64).filter(mobRow); if (r.length) this.items.push({ k: 'mob', ...it, g: g[0], e: g[1], r }) }
    }
    if (d.say) for (const [n, t] of chatLines(d.say, c.say)) { c.say = n; this.items.push({ k: 'say', ...it, n, t }) }
    if (d.e72 && c.ev < 0) c.ev = Array.isArray(d.e72) && d.e72.length ? +d.e72[d.e72.length - 1]?.[0] || 0 : 0 /* 剛連上的第一份是歷史，不重播 */
    else if (d.e72) { const l = newEvents(d.e72, d.crit72, d.blade72, c.ev); if (l.length) { c.ev = l[l.length - 1][0][0]; this.items.push({ k: 'ev', ...it, l }) } }
    /* 名字、外觀、隊伍是狀態：超過流量配額就先合併起來等，不丟 */
    const st = pick(d, META), so = pick(d, SOCIAL)
    if (st || so) { c.pend = { m: { ...c.pend?.m, ...st }, s: { ...c.pend?.s, ...so } }; this.flushMeta(c, now) }
  }
  flushMeta(c, now) {
    const f = this.cfg; c.tok = Math.min(f.metaBurst, c.tok + ((now - c.tokAt) / 1000) * f.metaBps); c.looks = Math.min(f.looks, c.looks + (now - c.tokAt) / f.lookMs); c.tokAt = now
    /* 和「自己上次送出去的」比，不和名單比：名單要下一拍才更新，一拍內開了又關會被當成沒變 */
    const diff = (d, old) => { let o = null; for (const k in d) if (J(old[k]) !== J(d[k])) (o || (o = {}))[k] = d[k]; return o }
    let dm = diff(c.pend.m, c.mine.m), later = null; const ds = diff(c.pend.s, c.mine.s), look = dm && LOOKS.some(k => k in dm)
    if (look && c.looks < 1) { later = {}; for (const k of LOOKS) if (k in dm) { later[k] = dm[k]; delete dm[k] } if (!Object.keys(dm).length) dm = null }
    const size = (dm ? J(dm).length : 0) + (ds ? J(ds).length : 0); if (size > c.tok) return
    c.tok -= size; if (look && !later) c.looks--; c.pend = later && { m: later, s: {} }
    if (dm) { Object.assign(c.mine.m, dm); this.items.push({ k: 'meta', slot: c.slot, cid: c.cid, d: dm }) } if (ds) { Object.assign(c.mine.s, ds); this.items.push({ k: 'soc', slot: c.slot, cid: c.cid, d: ds }) }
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
        case 'join': if (!e) this.ents.set(it.slot, { slot: it.slot, peer: it.peer, uid: it.uid, meta: { ...it.meta }, soc: { ...it.soc }, js: '', x: 0, y: 0, cell: -1, at: 0, buf: this.tab.subarray(it.slot * FULL, it.slot * FULL + FULL) }); if (!e) { this.posT[it.slot] = this.animT[it.slot] = -999 } this.ro.push(it.slot); this.roster = null; break
        case 'leave': if (e) { this.uncell(e); this.ents.delete(it.slot); this.rx.push(it.slot); this.roster = null; for (const c of this.bySlot.values()) this.forget(c, it.slot) } break
        case 'meta': if (e) { Object.assign(e.meta, it.d); e.js = ''; this.metas.push(it); if ('n' in it.d || 'lv' in it.d) { this.ro.push(it.slot); this.roster = null } } break
        case 'soc': if (e) { Object.assign(e.soc, it.d); this.socs.push(it) } break
        case 'say': this.say.push([it.peer, it.n, it.t]); break
        case 'ev': if (e) this.evs.push({ e, js: '[' + it.slot + ',' + J(it.l) + ']' }); break
        case 'links': { const c = this.bySlot.get(it.slot); (this.linkOf || (this.linkOf = new Map())).set(it.slot, it.l); if (c) { c.relinked = it.l.filter(x => !c.links?.includes(x)).concat(c.relinked || []); c.links = it.l; c.dirty = true } break }
        case 'own': { const g = this.mobs[it.g] || (this.mobs[it.g] = { rows: new Map() }); g.slot = it.slot; g.e = it.e; g.by = 0; for (const r of it.r) if (r[0] !== 'senba') g.rows.set(r[0], { t: T, js: J(r) }); this.owns.push(it); break }
        case 'rows': { const g = this.mobs[it.g]; if (g && g.e === it.e) { g.by = it.by || 0; for (const r of it.r) g.rows.set(r[0], { t: T, js: J(r) }) } break }
        case 'born': this.born = it.v; break
        case 'vit': for (const [g, v] of it.l) this.vits[g].set(v[0], { t: T, js: J(v) }); break
        case 'hit': { const q = this.hitq.get(it.g); if (q) q.push(...it.l); else this.hitq.set(it.g, it.l.slice()); break }
        case 'ack': { const c = this.bySlot.get(it.slot); if (c) (c.acks || (c.acks = [])).push(it.r); break }
        case 'pay': { const c = this.bySlot.get(it.slot); if (c) { const m = c.pay || (c.pay = new Map()); for (const r of it.r) m.set(r[0], r) } break }
        case 'sen': { const c = this.bySlot.get(it.slot); if (c) c.sen = it.r; break }
        case 'fix': { const c = this.bySlot.get(it.slot); if (c) c.fix = it.p; break } /* 位置不對，請前端回到這裡 */
        case 'hz': if (!this.hz) for (const c of this.bySlot.values()) c.ackAt = now; this.hz = it.v; break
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
    c.first = false; c.base = this.n; c.mark = true; c.vit = []
    this.send(c, '{"t":"welcome","v":2,"peer":' + J(c.peer) + ',"slot":' + c.slot + ',"born":' + J(this.born) + ',"now":' + now + ',"resumed":' + !!c.resumed + ',"hz":' + this.hz + ',"own":' + this.ownJs() + ',"roster":' + this.rosterJs() + '}')
  }

  /* ---------- 每拍送出：每人最多一則文字＋一則二進位 ---------- */
  fan(now = Date.now()) {
    const T = ++this.n, f = this.cfg, S = this.stats, buf = this.buf
    let ro = ''
    if (T % 10 === 0 && (this.ro.length || this.rx.length)) {
      const l = [...new Set(this.ro)].map(s => this.ents.get(s)).filter(Boolean).map(e => [e.slot, e.peer, e.meta.n || '旅人', e.meta.lv || 0])
      ro = ',"ro":' + J(l) + ',"rx":' + J(this.rx); this.ro = []; this.rx = []
    }
    const say = this.say.length ? ',"say":' + J(this.say) : ''
    for (const e of this.ents.values()) if (T - this.posT[e.slot] < f.farEvery + 2) e.buf[3] = Math.min(254, Math.max(0, (now - e.at) >> 2))
    for (const c of this.bySlot.values()) try {
      if (c.first) this.welcome(c, now)
      /* 對方收不動（5 秒沒回報新拍號）：先停送。資料都是狀態，恢復後補最新的就好，不會越積越多 */
      const lag = c.ack < 0 ? T - c.base : (T - c.ack) & 65535, full = (c.ws.bufferedAmount || 0) > f.maxQueue
      if (full) { c.stuckAt ||= now; if (now - c.stuckAt > f.stuckMs) { this.kill(c, 4007, 'stuck'); continue } } else c.stuckAt = 0
      if (full || (lag > f.lagTicks && now - c.ackAt > 3000 && this.hz > 0)) { if (!c.paused) { c.paused = true; S.paused++; this.items.push({ k: 'stall', slot: c.slot, cid: c.cid, v: 1 }) } if (T % 10 === 0 && !full) this.probe(c, T, buf); continue }
      if (c.need) { c.asks = Math.min(f.syncs, c.asks + (now - c.askAt) / f.syncMs); c.askAt = now }
      if (c.paused || (c.need && c.asks >= 1)) { if (!c.paused) c.asks--; this.resume(c) }
      if (c.dirty || (T + c.idx) % f.rebuildEvery === 0) this.rebuild(c)
      this.text(c, T, ro, say); this.pos(c, T, buf); c.faults = 0
    } catch (e) { if (this.stats.errors++ < 50) console.error('送出時出錯', e.stack); if (++c.faults > 20) this.kill(c, 1011, 'error') } /* 一個人的資料有問題，不能連累排在後面的人 */
    this.say = []; this.metas = []; this.socs = []; this.evs = []; this.owns = []; this.hitq.clear()
  }
  /* 停送期間只送空的位置包：對方收到就會回報拍號，才知道通了。不送任何狀態，免得送了一半以為對方已經知道 */
  probe(c, T, buf) { const t = T ^ this.salt(c, T); buf[0] = 2; buf[1] = t & 255; buf[2] = (t >> 8) & 255; buf[3] = Math.round(this.hz * 10); buf[4] = buf[5] = 0; buf[6] = c.q & 255; this.send(c, buf.slice(0, HEAD)) }
  /* 恢復：漏掉的名單、外觀、任期、野獸整份重給，並附上「現在看得到的完整編號」（vis），前端把不在裡面的角色刪掉。
     已認識的人再收一次 in 當成全量更新，不會重建角色。
     held＝名單上有、但外觀還沒輪到補送的人（每拍 25 人，500 人要約 2 秒）：這段空窗裡離線或走遠也要通知前端刪掉 */
  resume(c) {
    if (c.paused) this.items.push({ k: 'stall', slot: c.slot, cid: c.cid, v: 0 })
    c.paused = c.need = false; c.again = c.mark = true; c.vit = []; this.items.push({ k: 'claims', slot: c.slot, cid: c.cid }); c.dirty = false; c.known.clear(); c.kn.fill(0); c.out = null; c.mob = []; c.force = []; this.rebuild(c); c.held = new Set(c.tier.keys())
  }
  ownJs() { return J(this.mobs.map((g, i) => [i, g.slot > 0 ? this.ents.get(g.slot)?.peer || '' : '', g.e])) }
  text(c, T, ro, say) {
    let s = ro + say
    const mine = []; if (c.again) this.mobs.forEach((g, i) => { if (g?.slot === c.slot) mine.push(i) }); else for (const it of this.owns) if (it.slot === c.slot) mine.push(it.g)
    let set = this.owns.length ? this.owns.map(it => [it.g, it.slot > 0 ? this.ents.get(it.slot)?.peer || '' : '', it.e, it.slot === c.slot ? it.r : []]) : null
    /* 恢復連線的人如果正主持著野獸：把該群目前的快照也附上，免得他漏掉了指派那一則 */
    if (c.again) for (const g of mine) if (!set?.some(x => x[0] === g)) (set || (set = [])).push([g, c.peer, this.mobs[g].e, [...this.mobs[g].rows.values()].map(r => JSON.parse(r.js))])
    if (c.again) { c.again = false; s = say + ',"roster":' + this.rosterJs() + ',"own":' + this.ownJs() + ',"vis":' + J([...c.tier.keys()]) }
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
    /* 這一拍才進來的人已帶最新外觀（known＝T），不重複送 */
    const seen = k => { const t = c.known.get(k); return t !== undefined && t !== T }
    for (const m of this.metas) if (seen(m.slot)) up.push('[' + m.slot + ',' + (m.js || (m.js = J(m.d))) + ']')
    for (const m of this.socs) if (seen(m.slot) && this.linked(c, m.slot)) up.push('[' + m.slot + ',' + (m.js || (m.js = J(m.d))) + ']')
    if (c.relinked) { for (const k of c.relinked) if (seen(k)) up.push('[' + k + ',' + J(this.ents.get(k).soc) + ']'); c.relinked = null }
    if (up.length) s += ',"up":[' + up.join() + ']'
    if (c.out) { s += ',"out":' + J(c.out); c.out = null }
    if (this.evs.length && me) { const l = []; for (const v of this.evs) if (v.e !== me && c.known.has(v.e.slot) && Math.hypot(v.e.x - me.x, v.e.y - me.y) < this.cfg.eventR) l.push(v.js); if (l.length) s += ',"ev":[' + l.join() + ']' }
    /* 主控換人：全員收到，只有接手的人另外收到該群最後快照 */
    if (set) s += ',"set":' + J(set)
    if (c.acks) { s += ',"ack":' + J(c.acks); c.acks = null }
    if (c.sen) { s += ',"sen":' + J(c.sen); c.sen = null }
    if (c.fix) { s += ',"fix":' + J(c.fix); c.fix = null }
    if (c.pay) { s += ',"pay":' + J([...c.pay.values()]); c.pay = null }
    if (me) s += this.mobText(c, me, T)
    if (s) this.send(c, '{"t":"w","q":' + ++c.q + s + '}')
  }
  linked(c, slot) { return !!c.links && c.links.includes(slot) }
  mobText(c, me, T) {
    let s = '', v = '', h = ''
    for (let g = 0; g < this.mobs.length; g++) {
      const m = this.mobs[g], G = this.groups[g]; if (!m || !G) continue
      const d = Math.hypot(G.x - me.x, G.y - me.y) - G.r, host = m.slot === c.slot || m.by === c.slot || this.ents.size === 1; if (d > 170 && !host) continue
      /* 生命：有變就給範圍內每個人，主控也一樣（他自己算的只是預測） */
      const vl = c.vit[g] || 0; for (const x of this.vits[g].values()) if (x.t > vl) v += (v ? ',' : '') + x.js; c.vit[g] = T
      const q = this.hitq.get(g); if (q && (host || d < 60)) { const t = host ? this.blows(q, c.slot) : q.pub ?? (q.pub = this.shows(q)); if (t) h += (h ? ',' : '') + t }
      if (!m.rows.size) continue
      if (m.slot === c.slot || m.by === c.slot) { /* 自己送上來的不送回去 */ c.mob[g] = T; continue }
      const last = c.mob[g] || 0; if (d > 60 && T - last < 5) continue
      const l = []; for (const r of m.rows.values()) if (r.t > last) l.push(r.js)
      if (l.length) { s += (s ? ',' : '') + '[' + g + ',' + m.e + ',[' + l.join() + ']]'; c.mob[g] = T }
    }
    return (v ? ',"vit":[' + v + ']' : '') + (s ? ',"mob":[' + s + ']' : '') + (h ? ',"hit":[' + h + ']' : '')
  }
  /* 給旁觀的人看的命中：每群每拍最多 16 下（跟原本一人最多 16 筆特效同一個量），整群共用同一段文字 */
  shows(q) { const l = []; for (let i = q.length; i-- && l.length < 16;) if (!q[i][13]) l.push(J(q[i].slice(0, 7))); return l.join() }
  /* 給主控：每一下都要，他要算擊退與僵直。自己的刀在本機已經算過，只補自己的紙鶴 */
  blows(q, slot) { const l = []; for (const x of q) if (x[2] !== slot || x[13]) l.push(J(x)); return l.join() }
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
    c.hz = hz; const t = T ^ this.salt(c, T); buf[0] = 2; buf[1] = t & 255; buf[2] = (t >> 8) & 255; buf[3] = Math.round(hz * 10); buf[4] = n & 255; buf[5] = n >> 8; buf[6] = c.q & 255
    this.stats.entries += n; this.send(c, buf.slice(0, o))
  }
}
