/* 單一世界的「唯一真相」：誰在線、編號、名額、排隊、聊天、隊伍可見關係、野獸主控與最後快照。
   不認識 WebSocket，只跟「門口」（gate.mjs）講話：
     門口 → 世界：up(門口, 事件陣列, 位置位元組)；世界 → 門口：attach 時給的 send(事件陣列, 位置位元組)。
   同一個程序裡直接呼叫；拆成多個 Durable Object 時由 platform/ 轉成網路訊息。
   註解只用區塊註解。 */
import { FULL, F_AWAY, F_READY, clipTable, r16, ux } from './proto.mjs'
import { buildGroups, pickOwner } from './mobs.mjs'
import { SOCIAL, mobRow, senbaRow } from './check.mjs'

export const WORLD_DEFAULTS = { maxPlayers: 500, maxWait: 300, maxPerUid: 2, graceMs: 5000, slotRestMs: 5000, inBudget: 0, maxHz: 10, mobEvery: 5 }
const EMPTY = new Uint8Array(0), DEAD = 6, J = JSON.stringify
const each = l => (Array.isArray(l) ? l.filter(Array.isArray) : [])

export class World {
  constructor(cfg = {}, now = Date.now()) {
    this.cfg = { ...WORLD_DEFAULTS, ...cfg }
    this.gates = new Map(); this.ents = new Map(); this.byPeer = new Map(); this.wait = []
    this.free = []; this.top = 0; this.clips = clipTable(); this.nClips = this.clips.names.length
    this.groups = buildGroups(cfg.homes); this.gidOf = new Map(); for (const g of this.groups) for (const id of g.ids) this.gidOf.set(id, g.gid)
    this.own = this.groups.map(() => ({ ent: null, epoch: 0, rows: new Map(), ats: new Map(), kills: new Map(), sen: new Map(), want: null, since: 0 }))
    this.out = []; this.bins = []; this.links = new Map(); this.linkDirty = false; this.n = 0; this.hz = 0; this.mobHold = 0; this.waitAt = 0; this.dirty = 0; this.savedAt = -1e9; this.alone = null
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
    own.push({ k: 'hz', v: this.hz }, { k: 'clips', l: this.clips.names.slice(this.nClips) })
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
        e.at = at; e.x = ux(r16(bin, o + 4)); e.y = ux(r16(bin, o + 6)); e.ready = !!(bin[o + 2] & F_READY); e.away = !!(bin[o + 2] & F_AWAY)
        e.last = bin.slice(o, o + FULL)
      }
      /* 極少數情況（斷線的同一拍）才需要剔除，平常整段轉出 */
      if (bad) { const keep = []; for (let o = 0; o + FULL <= bin.length; o += FULL) { const e = this.ents.get(r16(bin, o)); if (e && e.gate === gate && !e.lost) keep.push(...bin.subarray(o, o + FULL)) } bin = Uint8Array.from(keep) }
      if (bin.length) this.bins.push(bin)
    }
    for (const it of items) {
      if (it.k === 'hello') { this.hello(gate, it); continue }
      if (it.k === 'unwait') { this.wait = this.wait.filter(w => !(w.gate === gate && w.cid === it.cid)); continue }
      const e = this.ents.get(it.slot); if (!e || e.gate !== gate || e.cid !== it.cid) continue
      if (it.k === 'beat') e.at = now
      else if (it.k === 'stall') { e.stall = !!it.v; if (e.stall) this.mobAt = 0 } /* 對方收不到東西，不能繼續當野獸主控 */
      else if (it.k === 'bye') this.drop(e, it.clean)
      else if (it.k === 'meta') { Object.assign(e.meta, it.d); this.out.push({ k: 'meta', slot: e.slot, d: it.d }) }
      else if (it.k === 'soc') { Object.assign(e.soc, it.d); this.linkDirty = true; this.out.push({ k: 'soc', slot: e.slot, d: it.d }) }
      else if (it.k === 'say') this.say(e, it.t, it.n)
      else if (it.k === 'ev') this.out.push(it)
      else if (it.k === 'dmg') { Object.assign(e.dmg, it.d); this.routeDamage(e, it.d) }
      else if (it.k === 'mob') this.mobRows(e, it)
      else if (it.k === 'clip') this.clip(e, it.n)
    }
  }

  /* ---------- 進場、離場、排隊 ---------- */
  joinItem(e) { return { k: 'join', slot: e.slot, peer: e.peer, uid: e.uid, meta: e.meta, soc: e.soc } }
  hello(gate, h) {
    const c = this.cfg; let e = this.byPeer.get(h.peer)
    if (e && e.uid !== h.uid) return this.to(gate, { k: 'no', cid: h.cid, code: 'bad_hello', ws: 4005 }) /* 同編號卻是不同玩家：不准搶 */
    if (e) { /* 同一個分頁重連：沿用編號與狀態，別人看不到閃爍 */
      if (!e.lost) this.to(e.gate, { k: 'kick', slot: e.slot, cid: e.cid, code: 'replaced', ws: 4002 })
      e.gate = gate; e.cid = h.cid; e.lost = 0; e.stall = false; this.linkDirty = true
      if (h.meta) { Object.assign(e.meta, h.meta); this.out.push({ k: 'meta', slot: e.slot, d: h.meta }) }
      return this.to(gate, { k: 'ok', cid: h.cid, slot: e.slot, resumed: true })
    }
    const same = [...this.ents.values()].filter(x => x.uid === h.uid)
    for (const x of same) if (x.lost) this.remove(x) /* 重新整理頁面：上一頁留下的殘影立刻收掉 */
    const live = same.filter(x => !x.lost).sort((a, b) => a.born - b.born)
    while (live.length >= c.maxPerUid) { const x = live.shift(); this.to(x.gate, { k: 'kick', slot: x.slot, cid: x.cid, code: 'too_many', ws: 4006 }); this.remove(x) }
    if (this.ents.size >= c.maxPlayers || this.wait.length || (this.top >= 4095 && !(this.free[0]?.at <= this.now))) {
      if (this.wait.length >= c.maxWait) return this.to(gate, { k: 'no', cid: h.cid, code: 'full', ws: 4003 })
      this.wait.push({ gate, cid: h.cid, h }); this.waitAt = 0; return
    }
    this.admit(gate, h)
  }
  admit(gate, h) {
    let slot = 0
    if (this.free.length && this.free[0].at <= this.now) slot = this.free.shift().slot; else slot = ++this.top
    const e = { slot, peer: h.peer, uid: h.uid, gate, cid: h.cid, meta: h.meta || {}, soc: {}, dmg: {}, x: 0, y: 0, at: 0, gap: 0, ready: false, away: false, last: null, lost: 0, born: this.now, tok: 5, tokAt: this.now }
    this.ents.set(slot, e); this.byPeer.set(e.peer, e)
    if (this.ents.size === 2) this.mobHold = this.now + 1000 /* 第一位原本單機計算野獸，等他把位置送上來再指派 */
    this.out.push(this.joinItem(e)); this.to(gate, { k: 'ok', cid: h.cid, slot, resumed: false })
    /* 全服第一個人：野獸由他自己算，把世界保存的狀態（屍體補上沒人在線的時間）重送一次 */
    if (this.ents.size === 1) { this.alone = e; this.own.forEach((o, g) => { if (o.rows.size) this.out.push({ k: 'own', g, slot: -1, e: o.epoch, r: this.rowsNow(o) }) }) }
  }
  drop(e, clean) {
    this.release(e)
    if (clean || !this.cfg.graceMs) return this.remove(e)
    e.lost = this.now
  }
  release(e) { for (const o of this.own) if (o.ent === e) o.ent = null; this.mobAt = 0 }
  remove(e) {
    if (this.ents.get(e.slot) !== e) return
    this.release(e); this.ents.delete(e.slot); this.byPeer.delete(e.peer); this.links.delete(e.slot); this.linkDirty = true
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
  clip(e, n) {
    if (!/^[A-Za-z0-9_]{1,32}$/.test(n) || (e.nClip = (e.nClip || 0) + 1) > 8) return
    const had = this.clips.names.length; this.clips.add(n)
    if (this.clips.names.length > had) this.out.push({ k: 'clips', l: this.clips.names.slice(this.nClips) })
  }

  /* ---------- 可見關係：隊友、邀請對象互相永遠看得到（低頻）；出傷的人一定被該群主控看到 ---------- */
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
      if (e.dmg.d72?.length || e.dmg.sc72) for (const o of this.ownersFor(e)) add(o, e)
    }
    for (const [slot] of this.links) if (!next.has(slot)) this.out.push({ k: 'links', slot, l: [] })
    for (const [slot, s] of next) { const old = this.links.get(slot); if (!old || old.size !== s.size || [...s].some(x => !old.has(x))) this.out.push({ k: 'links', slot, l: [...s] }) }
    this.links = next
  }

  /* ---------- 野獸：每群一位主控 ---------- */
  ownersFor(e) {
    const s = new Set()
    for (const r of e.dmg.d72 || []) { const o = this.own[this.gidOf.get(r[0])]; if (o?.ent) s.add(o.ent) }
    if (e.dmg.sc72) for (const g of this.groups) if (Math.hypot(g.x - e.x, g.y - e.y) < g.r + 40 && this.own[g.gid].ent) s.add(this.own[g.gid].ent)
    return s
  }
  routeDamage(e, d) { this.linkDirty = true; for (const o of this.ownersFor(e)) if (o !== e) this.to(o.gate, { k: 'to', slot: o.slot, src: e.slot, d }) }
  mobRows(e, it) {
    /* 任期 -1＝全服只剩他一人時自己算的結果（血量、死亡、重生有變才送）。第二個人進場後，到這一群指派主控之前也還收，好把最後狀態交出來 */
    const o = this.own[it.g], solo = it.e === -1 && this.alone === e && (this.ents.size === 1 || this.now < this.mobHold + 4000)
    if (!o || (solo ? o.ent && o.ent !== e : o.ent !== e || o.epoch !== it.e)) return /* 交接後舊主控的快照一律不收 */
    for (const r of it.r) if (r[0] === 'senba' && r[5] === it.g) { o.sen.set(r[1], { r, at: this.now }); this.dirty = 2; const w = this.byPeer.get(r[1]); if (w && w !== e) this.to(w.gate, { k: 'sen', slot: w.slot, g: it.g, e: it.e, r: [r] }) }
    const r = []
    for (let x of it.r) {
      if (this.gidOf.get(x[0]) !== it.g) continue
      const old = o.rows.get(x[0]), kill = o.kills.get(x[0]); if (x[1] < (old?.[1] || 0) || (kill && x[1] < kill.gen)) continue
      if (kill && kill.gen === x[1] && x[6] !== DEAD) continue /* 這一代已經死過：不能復活再領一次 */
      if (x[6] === DEAD) x = this.receive(o, x)
      if (!old || old[1] !== x[1] || (old[6] === DEAD) !== (x[6] === DEAD)) this.dirty = 2; else if (old[5] !== x[5] && !this.dirty) this.dirty = 1
      o.rows.set(x[0], x); o.ats.set(x[0], this.now); r.push(x)
    }
    if (!r.length) return
    this.out.push({ k: 'rows', g: it.g, e: o.epoch, r, ...(solo ? { by: e.slot } : null) })
  }
  /* 獎勵收據：某隻某一代死亡時，誰出過多少傷。由世界保存，之後只能增加（遲到的傷害帳），不能改少或消失 */
  receive(o, x) {
    const k = o.kills.get(x[0]), book = new Map(), list = Array.isArray(x[24]) ? x[24] : []
    for (const p of (k?.gen === x[1] ? k.book : []).concat(list)) if (Array.isArray(p) && typeof p[0] === 'string' && Number.isFinite(p[1]) && !(book.get(p[0])?.[1] > p[1])) book.set(p[0], p)
    const b = [...book.values()].slice(0, 100); if (k?.gen !== x[1] || J(k.book) !== J(b)) { o.kills.set(x[0], { gen: x[1], book: b }); this.dirty = 2 }
    if (J(b) === J(list)) return x
    const y = x.slice(); y[24] = b; return y
  }
  receipt(id) { return this.own[this.gidOf.get(id)]?.kills.get(id) || null }
  /* 每隻各自從最後一份快照起算，屍體補上實際經過的時間（沒人主持、交接、伺服器停機都算），重生才不會被拖延 */
  rowsNow(o) { return [...o.rows.values()].map(r => { const s = (this.now - (o.ats.get(r[0]) ?? this.now)) / 1000; if (r[6] !== DEAD || s <= 0) return r; const c = r.slice(); c[7] = Math.min(1000, Math.round((r[7] + s) * 100) / 100); return c }) }

  /* ---------- 存檔：血量、重生代、收據、任期。平台層每拍問一次 due()，要存就把 save() 寫進不會消失的地方 ----------
     死亡、重生、千羽收據馬上存（最快 0.25 秒一次）；只有血量變動時 2 秒一次；沒變就不寫。 */
  due(now = this.now) { return this.dirty > 0 && now - this.savedAt >= (this.dirty > 1 ? 250 : 2000) }
  save(now = this.now) { this.dirty = 0; this.savedAt = now; return { v: 1, at: now, g: this.own.map(o => [o.epoch, [...o.rows.values()].map(r => [r, o.ats.get(r[0])]), [...o.kills].map(([id, k]) => [id, k.gen, k.book]), [...o.sen.values()].map(x => [x.r, x.at])]) } }
  load(d) {
    if (d?.v !== 1 || !Array.isArray(d.g)) return
    d.g.forEach((g, i) => {
      const o = this.own[i]; if (!o || !Array.isArray(g)) return
      if (Number.isSafeInteger(g[0])) o.epoch = g[0] + 1000 /* 最後幾次換手可能沒存到，任期一定要比外面見過的都大 */
      for (const [r, at] of each(g[1])) if (mobRow(r) && this.gidOf.get(r[0]) === i && Number.isFinite(at)) { o.rows.set(r[0], r); o.ats.set(r[0], at) }
      for (const [id, gen, book] of each(g[2])) if (this.gidOf.get(id) === i && Number.isSafeInteger(gen) && Array.isArray(book)) o.kills.set(id, { gen, book })
      for (const [r, at] of each(g[3])) if (senbaRow(r) && Number.isFinite(at)) o.sen.set(r[1], { r, at })
    })
  }
  assign() {
    if (this.now < this.mobHold) return
    const ents = [...this.ents.values()]
    for (const g of this.groups) {
      const o = this.own[g.gid], next = pickOwner(g, o, ents, this.now); if (next === o.ent && (next || o.idle)) continue
      o.ent = next; o.idle = !next; o.want = null; o.epoch++
      if (next) for (const r of this.rowsNow(o)) { o.rows.set(r[0], r); if (r[6] === DEAD) o.ats.set(r[0], this.now) }
      for (const [w, x] of o.sen) if (this.now - x.at > 30000) o.sen.delete(w)
      this.out.push({ k: 'own', g: g.gid, slot: next ? next.slot : -1, e: o.epoch, r: next ? [...o.rows.values(), ...[...o.sen.values()].map(x => x.r)] : [] })
      if (next) for (const e of ents) if (e !== next && (e.dmg.d72 || []).some(r => this.gidOf.get(r[0]) === g.gid)) { this.to(next.gate, { k: 'to', slot: next.slot, src: e.slot, d: e.dmg }); this.linkDirty = true }
    }
  }

  /* ---------- 每拍 ---------- */
  tick(now = Date.now()) {
    this.now = now; this.n++
    for (const e of [...this.ents.values()]) if (e.lost && now - e.lost >= this.cfg.graceMs) this.remove(e)
    this.queue(); if (this.ents.size === 1) this.alone = this.ents.values().next().value
    if (this.n % this.cfg.mobEvery === 0 || this.mobAt === 0) { this.mobAt = this.n; if (this.ents.size > 1) this.assign() }
    if (this.linkDirty) this.relink()
    /* 建議頻率：有上行預算（單一 Durable Object）時按人數平均降；只剩一人時請他安靜，讓物件可以休眠 */
    const n = this.ents.size, hz = n <= 1 ? 0 : Math.max(1, Math.min(this.cfg.maxHz, this.cfg.inBudget ? this.cfg.inBudget / n : 1e9))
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
