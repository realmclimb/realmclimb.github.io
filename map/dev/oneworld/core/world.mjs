/* 單一世界的「唯一真相」：誰在線、編號、名額、排隊、聊天、隊伍可見關係、野獸主控與最後快照。
   不認識 WebSocket，只跟「門口」（gate.mjs）講話：
     門口 → 世界：up(門口, 事件陣列, 位置位元組)；世界 → 門口：attach 時給的 send(事件陣列, 位置位元組)。
   同一個程序裡直接呼叫；拆成多個 Durable Object 時由 platform/ 轉成網路訊息。
   註解只用區塊註解。 */
import { FULL, F_AWAY, F_READY, r16, ux } from './proto.mjs'
import { buildGroups, pickOwner } from './mobs.mjs'
import { SOCIAL, mobRow } from './check.mjs'
import { Fight } from './fight.mjs'
import { Claims, whoKey } from './claims.mjs'

export const WORLD_DEFAULTS = { maxPlayers: 500, maxWait: 300, maxPerUid: 2, graceMs: 5000, slotRestMs: 5000, inBudget: 0, maxHz: 10, mobEvery: 5, saveMs: [250, 2000] /* 存檔間隔：死亡、重生、領獎／只有血量變 */,
  joins: 8, joinMs: 5000 /* 同帳號連線額度：最多連幾次、多久補一次 */, tieMs: 24 * 3600e3, maxTies: 4000 /* 分頁編號記住是誰的，記多久、最多幾筆 */, fixMs: 700 /* 位置連續不收多久才請前端回去 */ }
const EMPTY = new Uint8Array(0), DEAD = 6, J = JSON.stringify
const each = l => (Array.isArray(l) ? l.filter(Array.isArray) : [])

export class World {
  constructor(cfg = {}, now = Date.now()) {
    this.cfg = { ...WORLD_DEFAULTS, ...cfg }
    this.gates = new Map(); this.ents = new Map(); this.byPeer = new Map(); this.wait = []
    this.free = []; this.top = 0; this.ties = new Map(); this.tieDirty = false; this.tieAt = 0; this.doors = new Map(); this.errors = 0
    this.groups = buildGroups(cfg.homes); this.gidOf = new Map(); for (const g of this.groups) for (const id of g.ids) this.gidOf.set(id, g.gid)
    this.own = this.groups.map(() => ({ ent: null, epoch: 0, rows: new Map(), ats: new Map(), want: null, since: 0 }))
    this.out = []; this.bins = []; this.links = new Map(); this.linkDirty = false; this.n = 0; this.hz = 0; this.mobHold = 0; this.waitAt = 0; this.dirty = 0; this.savedAt = -1e9; this.alone = null
    /* 生命、死亡、重生、貢獻全部在 fight；領獎憑據在 claims，綁帳號＋角色＋結算編號 */
    this.claims = new Claims(); this.byKey = new Map(); this.born = now.toString(36) + Math.floor(Math.random() * 46656).toString(36).padStart(3, '0') /* 這個世界的編號：存檔弄丟重來時，結算編號才不會和以前撞號 */
    this.hits = new Map(); this.vits = new Set(); this.turn = 0
    this.fight = new Fight(cfg.homes, cfg.fight, {
      hit: (m, e, row) => { const g = this.gidOf.get(m.id); let l = this.hits.get(g); if (!l) this.hits.set(g, (l = [])); l.push([m.id, m.gen, e.slot, ...row]); this.dirty = Math.max(this.dirty, 1) },
      vit: m => { this.vits.add(m); this.dirty = Math.max(this.dirty, 1) }, sen: (e, r) => this.to(e.gate, { k: 'sen', slot: e.slot, r }),
      ack: (e, m, no, l) => this.to(e.gate, { k: 'ack', slot: e.slot, r: [m.id, m.gen, no, m.led.get(e.key) || 0, l] }), dead: m => this.die(m),
    })
    this.now = now
  }
  get online() { return this.ents.size }
  to(gate, item) { const g = this.gates.get(gate); if (g) g.own.push(item) }

  /* ---------- 門口 ---------- */
  attach(id, send) {
    const own = []
    for (const e of this.ents.values()) own.push(this.joinItem(e))
    for (const [slot, set] of this.links) own.push({ k: 'links', slot, l: [...set] })
    this.own.forEach((o, g) => own.push({ k: 'own', g, slot: o.ent?.slot ?? -1, e: o.epoch, r: this.rowsNow(o) }))
    own.push({ k: 'vit', l: [...this.fight.mobs.values()].map(m => [this.gidOf.get(m.id), this.fight.vital(m, this.now)]) }, { k: 'born', v: this.born }, { k: 'hz', v: this.hz })
    /* 已在線的人的最後位置也要補，否則站著不動的人新門口看不到 */
    const bin = new Uint8Array(this.ents.size * FULL); let o = 0
    for (const e of this.ents.values()) if (e.last) { bin.set(e.last, o); bin[o + 3] = 254; o += FULL }
    this.gates.set(id, { send, own, bin: bin.subarray(0, o) })
  }
  detach(id) {
    this.gates.delete(id); this.wait = this.wait.filter(w => w.gate !== id)
    for (const e of this.ents.values()) if (e.gate === id && !e.lost) this.drop(e, false)
  }

  up(gate, items, bin, now = Date.now()) {
    this.now = now
    if (bin && bin.length) {
      let bad = false
      for (let o = 0; o + FULL <= bin.length; o += FULL) {
        const e = this.ents.get(r16(bin, o))
        if (!e || e.gate !== gate || e.lost) { bad = true; continue }
        const at = now - bin[o + 3] * 4
        if (e.at) e.gap = e.gap * 0.8 + Math.min(3000, at - e.at) * 0.2
        const x = ux(r16(bin, o + 4)), y = ux(r16(bin, o + 6))
        if (this.fight.moved(e, x, y, now)) { e.x = x; e.y = y } else { /* 不收：別人看到的停在上一個位置（動作照轉），過 0.7 秒還是不對就請他回來 */
          bin.set(e.last.subarray(4, 10), o + 4); if (now - e.off >= this.cfg.fixMs && now - (e.fixAt || 0) >= this.cfg.fixMs) { e.fixAt = now; this.to(gate, { k: 'fix', slot: e.slot, p: [e.x, e.y, Math.round(r16(e.last, 8) * 2 - 20000) / 100] }) }
        }
        e.at = at; e.ready = !!(bin[o + 2] & F_READY); e.away = !!(bin[o + 2] & F_AWAY)
        e.last = bin.slice(o, o + FULL)
      }
      /* 極少數情況（斷線的同一拍）才需要剔除，平常整段轉出 */
      if (bad) { const keep = []; for (let o = 0; o + FULL <= bin.length; o += FULL) { const e = this.ents.get(r16(bin, o)); if (e && e.gate === gate && !e.lost) keep.push(...bin.subarray(o, o + FULL)) } bin = Uint8Array.from(keep) }
      if (bin.length) this.bins.push(bin)
    }
    /* 一筆出錯只斷那一個人，後面的人照常處理 */
    for (const it of items) try { this.one(gate, it, now) } catch (err) { if (this.errors++ < 20) console.error('世界處理', it.k, err.stack); const e = this.ents.get(it.slot); if (e && e.gate === gate) { this.to(gate, { k: 'kick', slot: e.slot, cid: e.cid, code: 'error', ws: 1011 }); this.drop(e, false) } }
  }
  one(gate, it, now) {
    if (it.k === 'hello') return this.hello(gate, it)
    if (it.k === 'unwait') { this.wait = this.wait.filter(w => !(w.gate === gate && w.cid === it.cid)); return }
    const e = this.ents.get(it.slot); if (!e || e.gate !== gate || e.cid !== it.cid) return
    if (it.k === 'beat') e.at = now
    else if (it.k === 'stall') { e.stall = !!it.v; if (e.stall) this.mobAt = 0 } /* 對方收不到東西，不能繼續當野獸主控 */
    else if (it.k === 'bye') this.drop(e, it.clean)
    else if (it.k === 'meta') { Object.assign(e.meta, it.d); this.out.push({ k: 'meta', slot: e.slot, d: it.d }) }
    else if (it.k === 'soc') { Object.assign(e.soc, it.d); this.linkDirty = true; this.out.push({ k: 'soc', slot: e.slot, d: it.d }) }
    else if (it.k === 'say') this.say(e, it.t, it.n)
    else if (it.k === 'ev') this.out.push(it)
    else if (it.k === 'dmg') { if (it.d.d72) this.fight.strike(e, it.d.d72, it.d.dBlade72, now); if (it.d.sc72) this.fight.cranes(e, it.d.sc72, now) }
    else if (it.k === 'got') { if (this.claims.got(e.key, it.l) + this.claims.got(whoKey(e.uid), it.l)) this.dirty = Math.max(this.dirty, 1) }
    else if (it.k === 'claims') this.offerTo(e)
    else if (it.k === 'mob') this.mobRows(e, it)
  }

  /* ---------- 進場、離場、排隊 ---------- */
  joinItem(e) { return { k: 'join', slot: e.slot, peer: e.peer, uid: e.uid, meta: e.meta, soc: e.soc } }
  hello(gate, h) {
    const c = this.cfg, e = this.byPeer.get(h.peer), w = this.wait.find(w => w.h.peer === h.peer), tie = this.ties.get(h.peer)
    if ((e && e.uid !== h.uid) || (w && w.h.uid !== h.uid) || (tie && tie[0] !== h.uid)) return this.to(gate, { k: 'no', cid: h.cid, code: 'bad_hello', ws: 4005 }) /* 同編號卻是不同玩家：不准搶，本人離線期間也不行（編號是公開的） */
    if (!this.knock(h.uid)) return this.to(gate, { k: 'no', cid: h.cid, code: 'busy', ws: 4003 }) /* 一直斷線重連的，半分鐘後再來 */
    if (e) return this.resume(e, gate, h)
    if (w) { /* 排隊中重連：換成新連線，順位不變 */
      if (w.gate !== gate || w.cid !== h.cid) this.to(w.gate, { k: 'kick', slot: 0, cid: w.cid, code: 'replaced', ws: 4002 })
      w.gate = gate; w.cid = h.cid; w.h = h; this.waitAt = 0; return
    }
    this.limit(h.uid, c.maxPerUid - 1)
    if (this.ents.size >= c.maxPlayers || this.wait.length || (this.top >= 4095 && !(this.free[0]?.at <= this.now))) {
      if (this.wait.length >= c.maxWait) return this.to(gate, { k: 'no', cid: h.cid, code: 'full', ws: 4003 })
      this.wait.push({ gate, cid: h.cid, h, at: this.now }); this.waitAt = 0; return
    }
    this.admit(gate, h)
  }
  /* 同一個分頁重連：沿用編號與狀態，別人看不到閃爍 */
  resume(e, gate, h) {
    if (!e.lost) this.to(e.gate, { k: 'kick', slot: e.slot, cid: e.cid, code: 'replaced', ws: 4002 })
    this.release(e); this.rekey(e, h.who); e.gate = gate; e.cid = h.cid; e.lost = 0; e.stall = false; e.ready = false; this.linkDirty = true; this.tie(e)
    const d = {}; let n = 0; for (const k in h.meta) if (J(h.meta[k]) !== J(e.meta[k])) { d[k] = h.meta[k]; n++ } /* 沒改的名字、外觀不再播一次 */
    if (n) { Object.assign(e.meta, d); this.out.push({ k: 'meta', slot: e.slot, d }) }
    this.to(gate, { k: 'ok', cid: h.cid, slot: e.slot, resumed: true }); this.offerTo(e)
  }
  /* 同帳號的連線（在場上的加上排隊中的）最多留 keep 條，從最舊的開始請走 */
  limit(uid, keep, waiting = true) {
    for (const x of [...this.ents.values()]) if (x.uid === uid && x.lost) this.remove(x) /* 重新整理頁面：上一頁留下的殘影立刻收掉 */
    const l = [...this.ents.values()].filter(x => x.uid === uid).map(x => ({ at: x.born, x })); if (waiting) for (const w of this.wait) if (w.h.uid === uid) l.push({ at: w.at, w })
    l.sort((a, b) => a.at - b.at)
    while (l.length > keep) { const { x, w } = l.shift(); this.to((x || w).gate, { k: 'kick', slot: x?.slot || 0, cid: (x || w).cid, code: 'too_many', ws: 4006 }); if (x) this.remove(x); else this.wait.splice(this.wait.indexOf(w), 1) }
  }
  admit(gate, h) {
    /* 排隊期間情況可能變了：peer 已在場上、同帳號已滿，都在進場這一刻重新檢查 */
    const had = this.byPeer.get(h.peer); if (had) return had.uid === h.uid ? this.resume(had, gate, h) : this.to(gate, { k: 'no', cid: h.cid, code: 'bad_hello', ws: 4005 })
    this.limit(h.uid, this.cfg.maxPerUid - 1, false)
    let slot = 0
    if (this.free.length && this.free[0].at <= this.now) slot = this.free.shift().slot; else slot = ++this.top
    const e = { slot, peer: h.peer, uid: h.uid, gate, cid: h.cid, meta: h.meta || {}, soc: {}, key: '', x: 0, y: 0, at: 0, gap: 0, ready: false, away: false, last: null, lost: 0, born: this.now, tok: 5, tokAt: this.now }
    /* 這是同帳號的第幾條連線：出手節奏與冷卻記在這底下，重連或換角色編號都接著算 */
    const used = new Set(); for (const x of this.ents.values()) if (x.uid === h.uid) used.add(x.lane); let n = 0; while (used.has(h.uid + '#' + n)) n++; e.lane = h.uid + '#' + n
    this.ents.set(slot, e); this.byPeer.set(e.peer, e); this.rekey(e, h.who); this.tie(e)
    if (this.ents.size === 2) this.mobHold = this.now + 1000 /* 第一位原本單機計算野獸，等他把位置送上來再指派 */
    this.out.push(this.joinItem(e)); this.to(gate, { k: 'ok', cid: h.cid, slot, resumed: false }); this.offerTo(e)
    /* 全服第一個人：野獸由他自己算，把世界保存的狀態（屍體補上沒人在線的時間）重送一次 */
    if (this.ents.size === 1) { this.alone = e; this.own.forEach((o, g) => { if (o.rows.size) this.out.push({ k: 'own', g, slot: -1, e: o.epoch, r: this.rowsNow(o) }) }) }
  }
  /* 分頁編號是誰的：離線後也記著，不讓別的帳號拿去用（本人就回不來了） */
  tie(e) { this.ties.delete(e.peer); this.ties.set(e.peer, [e.uid, this.now]); this.tieDirty = true; while (this.ties.size > this.cfg.maxTies) { const k = [...this.ties.keys()].find(p => !this.byPeer.has(p)); if (k === undefined) break; this.ties.delete(k) } }
  knock(uid) { const c = this.cfg; let d = this.doors.get(uid); if (!d) this.doors.set(uid, (d = { n: c.joins, at: this.now })); d.n = Math.min(c.joins, d.n + (this.now - d.at) / c.joinMs); d.at = this.now; if (d.n < 1) return false; d.n--; return true }
  /* 這條連線現在代表哪個角色（同帳號換角色要重連） */
  rekey(e, cid) { const k = whoKey(e.uid, cid); if (e.key === k) return; this.unkey(e); e.key = k; let s = this.byKey.get(k); if (!s) this.byKey.set(k, (s = new Set())); s.add(e) }
  unkey(e) { const s = this.byKey.get(e.key); if (s) { s.delete(e); if (!s.size) this.byKey.delete(e.key) } }
  drop(e, clean) {
    this.release(e)
    if (clean || !this.cfg.graceMs) return this.remove(e)
    e.lost = this.now
  }
  release(e) { for (const o of this.own) if (o.ent === e) o.ent = null; this.mobAt = 0 }
  remove(e) {
    if (this.ents.get(e.slot) !== e) return
    this.release(e); this.unkey(e); this.ents.delete(e.slot); this.byPeer.delete(e.peer); this.links.delete(e.slot); this.linkDirty = true; this.tie(e)
    this.free.push({ slot: e.slot, at: this.now + this.cfg.slotRestMs }); this.out.push({ k: 'leave', slot: e.slot })
  }
  queue() {
    while (this.wait.length && this.ents.size < this.cfg.maxPlayers) { const w = this.wait.shift(); this.waitAt = 0; if (this.gates.has(w.gate)) this.admit(w.gate, w.h) }
    if (this.wait.length && this.now - this.waitAt >= 2000) { this.waitAt = this.now; this.wait.forEach((w, i) => this.to(w.gate, { k: 'wait', cid: w.cid, pos: i + 1, max: this.cfg.maxPlayers })) }
  }

  /* ---------- 聊天（全服） ---------- */
  say(e, t, n) {
    if (n <= (e.sayN || 0)) return; e.sayN = n /* 重連後前端會把最近幾句再送一次 */
    e.tok = Math.min(5, e.tok + (this.now - e.tokAt) / 1500); e.tokAt = this.now
    if (e.tok < 1) return; e.tok--
    this.out.push({ k: 'say', slot: e.slot, peer: e.peer, n: e.meta.n || '旅人', t })
  }

  /* ---------- 可見關係：隊友、邀請對象互相永遠看得到（低頻） ---------- */
  relink() {
    this.linkDirty = false
    const next = new Map(), add = (a, b) => { if (a === b) return; let s = next.get(a.slot); if (!s) next.set(a.slot, (s = new Set())); s.add(b.slot) }
    const P = p => this.byPeer.get(p)
    for (const e of this.ents.values()) {
      const { pty, pinv, pans } = e.soc
      for (const v of (pinv || []).concat(pans || [])) { const o = P(v.to); if (o) { add(e, o); add(o, e) } }
      if (pty?.id) {
        const L = P(pty.ld); if (L && L !== e) { add(e, L); add(L, e) }
        if (L === e) { const m = pty.m.map(P).filter(x => x && x.soc.pty?.id === pty.id); for (const a of m) for (const b of m) add(a, b) }
      }
    }
    for (const [slot] of this.links) if (!next.has(slot)) this.out.push({ k: 'links', slot, l: [] })
    for (const [slot, s] of next) { const old = this.links.get(slot); if (!old || old.size !== s.size || [...s].some(x => !old.has(x))) this.out.push({ k: 'links', slot, l: [...s] }) }
    this.links = next
  }

  /* ---------- 野獸：每群一位主控 ---------- */
  /* 這個人現在能不能替這一群說話：主控＋任期相符；任期 -1＝全服只剩他一人時由他送野獸的位置與動作（打怪時才送）。
     第二個人進場後，到這一群指派主控之前也還收，好把最後狀態交出來。交接後舊主控的一律不收 */
  may(e, it) {
    const o = this.own[it.g], solo = it.e === -1 && this.alone === e && (this.ents.size === 1 || this.now < this.mobHold + 4000)
    return o && (solo ? !o.ent || o.ent === e : o.ent === e && o.epoch === it.e) ? { o, solo } : null
  }
  near(x, y, r) { for (const e of this.ents.values()) if (!e.lost && e.at && Math.hypot(e.x - x, e.y - y) < r) return true; return false }
  mobRows(e, it) {
    const m = this.may(e, it); if (!m) return; const { o, solo } = m, r = []
    for (const raw of it.r) {
      if (this.gidOf.get(raw[0]) !== it.g) continue
      const x = this.fight.row(e, raw, this.now, (X, Y, R) => this.near(X, Y, R)); if (!x) continue
      if (!this.dirty && !o.rows.has(x[0])) this.dirty = 1; o.rows.set(x[0], x); o.ats.set(x[0], this.now); r.push(x)
    }
    if (e.odd > 30) { e.odd = 0; this.ban(e) } /* 一直送不合理的位置：一分鐘內不讓他主持 */
    if (r.length) this.out.push({ k: 'rows', g: it.g, e: o.epoch, r, ...(solo ? { by: e.slot } : null) })
  }
  ban(e) { e.banned = this.now + 60000; this.release(e) }

  /* ---------- 死亡結算、領獎憑據 ---------- */
  sid(m) { return this.born + '.' + m.id + '.' + m.gen }
  die(m) {
    const sid = this.sid(m), g = this.gidOf.get(m.id), o = this.own[g], c = this.fight.corpse(m, o.rows.get(m.id), this.now), give = (key, kind, total) => { if (this.claims.add(key, sid, m.id, m.gen, kind, total, this.now)) this.offer(key) }
    o.rows.set(m.id, c); o.ats.set(m.id, this.now); this.out.push({ k: 'rows', g, e: o.epoch, r: [c], all: 1 }); this.dirty = 2;
    for (const [key, total] of m.led) give(key, 1, total)
    for (const key of this.fight.shares(m, k => this.mates(k))) give(key, 2, 0)
  }
  /* 同隊：兩邊都說自己在同一隊，而且都在隊長的名單上 */
  mates(key) {
    const out = []; for (const e of this.byKey.get(key) || []) {
      const t = e.soc.pty; if (!t?.id) continue; const L = this.byPeer.get(t.ld), list = L?.soc.pty?.id === t.id ? L.soc.pty.m : null; if (!list?.includes(e.peer)) continue
      for (const p of list) { const x = this.byPeer.get(p); if (x && x !== e && !x.lost && x.at && x.soc.pty?.id === t.id) out.push(x) }
    } return out
  }
  /* 把這個角色還沒領的送給他的一條連線（最新的優先，沒回報就輪流），不會兩個分頁同時發 */
  offer(key, next = 0) {
    const l = this.claims.list(key); if (!l.length) return
    const uid = key.slice(0, key.lastIndexOf('|')), on = [...(this.byKey.get(key) || (key.endsWith('|') ? [...this.ents.values()].filter(e => e.uid === uid) : []))].filter(e => !e.lost).sort((a, b) => b.born - a.born); if (!on.length) return
    const e = on[next % on.length]; this.to(e.gate, { k: 'pay', slot: e.slot, r: l })
  }
  /* 進場、恢復連線：這個角色的，加上還沒有角色編號時得到的 */
  offerTo(e) { for (const k of new Set([e.key, whoKey(e.uid)])) { const l = this.claims.list(k); if (l.length) this.to(e.gate, { k: 'pay', slot: e.slot, r: l }) } }
  /* 沒回報領到的每五秒重送 */
  chase() { this.turn++; for (const k of this.byKey.keys()) this.offer(k, this.turn); for (const e of this.ents.values()) if (!e.lost && !e.key.endsWith('|')) { const l = this.claims.list(whoKey(e.uid)); if (l.length) this.to(e.gate, { k: 'pay', slot: e.slot, r: l }) } if (this.turn % 12 === 0) { this.claims.expire(this.now); this.fight.sweep(this.now); for (const [p, t] of this.ties) if (!this.byPeer.has(p) && this.now - t[1] > this.cfg.tieMs) this.ties.delete(p); for (const [u, d] of this.doors) if (this.now - d.at > this.cfg.joins * this.cfg.joinMs) this.doors.delete(u) } }
  receipt(id) { const m = this.fight.mobs.get(id); return m?.dead ? { sid: this.sid(m), gen: m.gen, book: [...m.led] } : null }
  /* 每隻各自從最後一份快照起算，屍體補上實際經過的時間（沒人主持、交接、伺服器停機都算），重生才不會被拖延 */
  rowsNow(o) { return [...o.rows.values()].map(r => { const m = this.fight.mobs.get(r[0]); if (m.dead) return this.fight.corpse(m, r, this.now); if (r[5] === m.hp && r[1] === m.gen) return r; const c = r.slice(); c[1] = m.gen; c[5] = m.hp; return c }) }

  /* ---------- 存檔 ----------
     平台層每拍問一次 due()，要存就把 save() 回傳的「鍵 → 值」寫進不會消失的地方；寫失敗要呼叫 unsave()。
     死亡、重生、領獎馬上存（最快 0.25 秒一次）；只有血量變動時 2 秒一次；沒變就不寫。
     world＝世界編號、任期與動作快照（小）；mob:編號＝那一隻的生命、重生代、貢獻名單，有變才寫；pay:格＝還沒領的憑據，分 32 格；
     ties＝最近十五分鐘在線的分頁編號是誰的，最快十秒寫一次。 */
  due(now = this.now) { return this.dirty > 0 && now - this.savedAt >= this.cfg.saveMs[this.dirty > 1 ? 0 : 1] }
  save(now = this.now, all = false) {
    const d = { world: { v: 3, at: now, born: this.born, g: this.own.map(o => [o.epoch, [...o.rows.values()].map(r => [r, o.ats.get(r[0])])]), sen: [...this.fight.casts].filter(([, c]) => now - c.seen < 40000) }, ...this.fight.save(all), ...this.claims.save(all) }
    if (all || (this.tieDirty && now - this.tieAt >= 10000)) { d.ties = [...this.ties].filter(([p, t]) => this.byPeer.has(p) || now - t[1] < 900000).map(([p, t]) => [p, t[0]]); this.tieDirty = false; this.tieAt = now }
    this.dirty = 0; this.savedAt = now; return d
  }
  unsave(d) { this.dirty = 2; if (d.ties) this.tieDirty = true; this.fight.unsave(d); this.claims.unsave(d) }
  load(all) {
    const d = all?.world; this.fight.load(all); this.claims.load(all); for (const [p, u] of each(all?.ties)) if (typeof p === 'string' && typeof u === 'string' && !this.byPeer.has(p)) this.ties.set(p, [u, this.now])
    if (d?.v !== 3) return
    if (typeof d.born === 'string' && d.born) this.born = d.born
    each(d.g).forEach((g, i) => {
      const o = this.own[i]; if (!o) return
      if (Number.isSafeInteger(g[0])) o.epoch = g[0] + 1000 /* 最後幾次換手可能沒存到，任期一定要比外面見過的都大 */
      for (const [r, at] of each(g[1])) { const m = mobRow(r) && this.gidOf.get(r[0]) === i && this.fight.mobs.get(r[0]); if (!m || !Number.isFinite(at)) continue; if (m.dead) { o.rows.set(r[0], this.fight.corpse(m, r, at)); o.ats.set(r[0], at); continue } r[1] = m.gen; r[5] = m.hp; if (r[6] === DEAD) continue; m.x = r[2]; m.y = r[3]; o.rows.set(r[0], r); o.ats.set(r[0], at) }
    })
    /* 門口在讀檔前就接上了：讀到的生命與世界編號要再送一次 */
    this.out.push({ k: 'born', v: this.born }); for (const m of this.fight.mobs.values()) if (m.moved) this.vits.add(m)
    for (const [p, c] of each(d.sen)) if (typeof p === 'string' && Array.isArray(c?.hits) && Number.isSafeInteger(c.seq)) this.fight.casts.set(p, c)
  }
  assign() {
    if (this.now < this.mobHold) return
    const ents = [...this.ents.values()]
    for (const m of this.fight.mobs.values()) if (m.dead) { const o = this.own[this.gidOf.get(m.id)].ent; if (o && this.fight.late(m, this.now, (x, y, r) => this.near(x, y, r))) this.ban(o) }
    for (const g of this.groups) {
      const o = this.own[g.gid], next = pickOwner(g, o, ents, this.now); if (next === o.ent && (next || o.idle)) continue
      o.ent = next; o.idle = !next; o.want = null; o.epoch++
      if (next) for (const r of this.rowsNow(o)) { o.rows.set(r[0], r); o.ats.set(r[0], this.now) }
      this.out.push({ k: 'own', g: g.gid, slot: next ? next.slot : -1, e: o.epoch, r: next ? [...o.rows.values()] : [] })
    }
  }

  /* ---------- 每拍 ---------- */
  tick(now = Date.now()) {
    this.now = now; this.n++
    for (const e of [...this.ents.values()]) if (e.lost && now - e.lost >= this.cfg.graceMs) this.remove(e)
    this.queue(); if (this.ents.size === 1) this.alone = this.ents.values().next().value
    if (this.n % this.cfg.mobEvery === 0 || this.mobAt === 0) { this.mobAt = this.n; if (this.ents.size > 1) this.assign() }
    if (this.n % 50 === 0) this.chase()
    if (this.linkDirty) this.relink(); if (this.tieDirty && now - this.tieAt >= 10000) this.dirty = Math.max(this.dirty, 1)
    if (this.vits.size) { this.out.push({ k: 'vit', l: [...this.vits].map(m => [this.gidOf.get(m.id), this.fight.vital(m, now)]) }); this.vits.clear() }
    if (this.hits.size) { for (const [g, l] of this.hits) this.out.push({ k: 'hit', g, l }); this.hits.clear() }
    /* 建議頻率：有上行預算（單一 Durable Object）時按人數平均降；只剩一人時請他安靜，讓物件可以休眠 */
    const n = this.ents.size, hz = n <= 1 ? 0 : Math.max(0.5, Math.min(this.cfg.maxHz, this.cfg.inBudget ? this.cfg.inBudget / n : 1e9))
    if (Math.abs(hz - this.hz) > 0.05) { this.hz = hz; this.out.push({ k: 'hz', v: hz }) }
    let bin = EMPTY
    if (this.bins.length === 1) bin = this.bins[0]
    else if (this.bins.length) { let len = 0; for (const b of this.bins) len += b.length; bin = new Uint8Array(len); let o = 0; for (const b of this.bins) { bin.set(b, o); o += b.length } }
    const out = this.out; this.out = []; this.bins = []
    for (const g of this.gates.values()) {
      const own = g.own; g.own = []
      let b = bin; if (g.bin) { if (g.bin.length) { b = new Uint8Array(g.bin.length + bin.length); b.set(g.bin); b.set(bin, g.bin.length) } g.bin = null; g.send(own.concat(out.filter(i => i.k !== 'join' || !own.some(x => x.k === 'join' && x.slot === i.slot))), b); continue }
      if (own.length || out.length || b.length) g.send(own.length ? out.concat(own) : out, b)
    }
  }
}
export { SOCIAL }
