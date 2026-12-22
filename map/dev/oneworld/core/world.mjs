/* 單一世界的「唯一真相」：誰在線、編號、名額、排隊、聊天、隊伍可見關係、野獸主控與最後快照。
   不認識 WebSocket，只跟「門口」（gate.mjs）講話：
     門口 → 世界：up(門口, 事件陣列, 位置位元組)；世界 → 門口：attach 時給的 send(事件陣列, 位置位元組)。
   同一個程序裡直接呼叫；拆成多個 Durable Object 時由 platform/ 轉成網路訊息。
   註解只用區塊註解。 */
import { FULL, F_AWAY, F_READY, clipTable, r16, ux } from './proto.mjs'
import { buildGroups, pickOwner } from './mobs.mjs'
import { SOCIAL, isPeer, mobRow, senbaRow } from './check.mjs'

export const WORLD_DEFAULTS = { maxPlayers: 500, maxWait: 300, maxPerUid: 2, graceMs: 5000, slotRestMs: 5000, inBudget: 0, maxHz: 10, mobEvery: 5 }
const EMPTY = new Uint8Array(0), DEAD = 6, J = JSON.stringify
const CLAIM_MS = 1800000, SEEN_MS = 600000
const each = l => (Array.isArray(l) ? l.filter(Array.isArray) : [])

export class World {
  constructor(cfg = {}, now = Date.now()) {
    this.cfg = { ...WORLD_DEFAULTS, ...cfg }
    this.gates = new Map(); this.ents = new Map(); this.byPeer = new Map(); this.wait = []
    this.free = []; this.top = 0; this.clips = clipTable(); this.nClips = this.clips.names.length
    this.groups = buildGroups(cfg.homes); this.gidOf = new Map(); for (const g of this.groups) for (const id of g.ids) this.gidOf.set(id, g.gid)
    this.own = this.groups.map(() => ({ ent: null, epoch: 0, rows: new Map(), ats: new Map(), sen: new Map(), want: null, since: 0 }))
    this.out = []; this.bins = []; this.links = new Map(); this.linkDirty = false; this.n = 0; this.hz = 0; this.mobHold = 0; this.waitAt = 0; this.dirty = 0; this.savedAt = -1e9; this.alone = null
    /* 傷害帳與死亡結算由世界持有，和高頻的動作快照分開。leds：野獸 → 這一代誰出過多少傷；kills：最近死亡那一代的完整名單；
       claims：每位出傷者自己的領獎憑據（領了會回報，沒回報就一直重送，最久留三十分鐘）；seen：誰真的對哪隻出過手 */
    this.leds = new Map(); this.kills = new Map(); this.claims = new Map(); this.seen = new Map(); this.dirtyIds = new Set(); this.dirtyClaims = false
    this.now = now
  }
  get online() { return this.ents.size }
  to(gate, item) { const g = this.gates.get(gate); if (g) g.own.push(item) }

  /* ---------- 門口 ---------- */
  attach(id, send) {
    const own = []
    for (const e of this.ents.values()) own.push(this.joinItem(e))
    for (const [slot, set] of this.links) own.push({ k: 'links', slot, l: [...set] })
    for (const [id, l] of this.leds) own.push({ k: 'led', g: this.gidOf.get(id), id, gen: l.gen, r: [...l.m].map(([p, v]) => [p, v[0], v[1], v[2]]) })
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
      else if (it.k === 'dmg') { Object.assign(e.dmg, it.d); this.note(e, it.d); this.routeDamage(e, it.d) }
      else if (it.k === 'led') this.ledger(e, it)
      else if (it.k === 'got') this.got(e, it.l)
      else if (it.k === 'claims') this.offer(e)
      else if (it.k === 'mob') this.mobRows(e, it)
      else if (it.k === 'clip') this.clip(e, it.n)
    }
  }

  /* ---------- 進場、離場、排隊 ---------- */
  joinItem(e) { return { k: 'join', slot: e.slot, peer: e.peer, uid: e.uid, meta: e.meta, soc: e.soc } }
  hello(gate, h) {
    const c = this.cfg, e = this.byPeer.get(h.peer), w = this.wait.find(w => w.h.peer === h.peer)
    if ((e && e.uid !== h.uid) || (w && w.h.uid !== h.uid)) return this.to(gate, { k: 'no', cid: h.cid, code: 'bad_hello', ws: 4005 }) /* 同編號卻是不同玩家：不准搶 */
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
    this.release(e); e.gate = gate; e.cid = h.cid; e.lost = 0; e.stall = false; e.ready = false; this.linkDirty = true
    if (h.meta) { Object.assign(e.meta, h.meta); this.out.push({ k: 'meta', slot: e.slot, d: h.meta }) }
    this.to(gate, { k: 'ok', cid: h.cid, slot: e.slot, resumed: true }); this.offer(e)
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
    const e = { slot, peer: h.peer, uid: h.uid, gate, cid: h.cid, meta: h.meta || {}, soc: {}, dmg: {}, x: 0, y: 0, at: 0, gap: 0, ready: false, away: false, last: null, lost: 0, born: this.now, tok: 5, tokAt: this.now }
    this.ents.set(slot, e); this.byPeer.set(e.peer, e)
    if (this.ents.size === 2) this.mobHold = this.now + 1000 /* 第一位原本單機計算野獸，等他把位置送上來再指派 */
    this.out.push(this.joinItem(e)); this.to(gate, { k: 'ok', cid: h.cid, slot, resumed: false }); this.offer(e)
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
  /* 這個人現在能不能替這一群說話：主控＋任期相符；任期 -1＝全服只剩他一人時自己算的結果（血量、死亡、重生有變才送）。
     第二個人進場後，到這一群指派主控之前也還收，好把最後狀態交出來。交接後舊主控的一律不收 */
  may(e, it) {
    const o = this.own[it.g], solo = it.e === -1 && this.alone === e && (this.ents.size === 1 || this.now < this.mobHold + 4000)
    return o && (solo ? !o.ent || o.ent === e : o.ent === e && o.epoch === it.e) ? { o, solo } : null
  }
  mobRows(e, it) {
    const m = this.may(e, it); if (!m) return; const { o, solo } = m
    for (const r of it.r) if (r[0] === 'senba' && r[5] === it.g) { o.sen.set(r[1], { r, at: this.now }); this.dirty = 2; const w = this.byPeer.get(r[1]); if (w && w !== e) this.to(w.gate, { k: 'sen', slot: w.slot, g: it.g, e: it.e, r: [r] }) }
    const r = []
    for (let x of it.r) {
      if (this.gidOf.get(x[0]) !== it.g) continue
      const old = o.rows.get(x[0]), kill = this.kills.get(x[0]); if (x[1] < (old?.[1] || 0) || (kill && x[1] < kill.gen)) continue
      if (kill && kill.gen === x[1] && x[6] !== DEAD) continue /* 這一代已經死過：不能復活再領一次 */
      if (x[6] === DEAD) this.die(e, it.g, x)
      if (x[24]?.length) { x = x.slice(); x[24] = [] }
      if (!old || old[1] !== x[1] || (old[6] === DEAD) !== (x[6] === DEAD)) this.dirty = 2; else if (old[5] !== x[5] && !this.dirty) this.dirty = 1
      o.rows.set(x[0], x); o.ats.set(x[0], this.now); r.push(x)
    }
    if (!r.length) return
    this.out.push({ k: 'rows', g: it.g, e: o.epoch, r, ...(solo ? { by: e.slot } : null) })
  }

  /* ---------- 傷害帳、死亡結算、領獎憑據 ---------- */
  person(p, uid) { let s = this.seen.get(p); if (!s) this.seen.set(p, (s = { uid, hits: new Set(), sc: false, at: 0 })); s.at = this.now; return s }
  /* 記下誰真的出過手：主控送來的帳本要對得上，不能憑空多出人來 */
  note(e, d) {
    const s = this.person(e.peer, e.uid); if (d.sc72) s.sc = true
    for (const r of d.d72 || []) { const k = r[0] + ':' + r[1]; if (!s.hits.has(k)) { s.hits.add(k); if (s.hits.size > 400) s.hits.delete(s.hits.values().next().value) } }
  }
  /* 主控送來的帳本增量。數字只增不減；這一代已經死了還補到的人照樣有憑據 */
  ledger(e, it) {
    const ok = this.may(e, it); if (!ok) return
    for (const [id, gen, list] of it.l) {
      if (this.gidOf.get(id) !== it.g) continue
      let l = this.leds.get(id); if (l && gen < l.gen) continue
      if (!l || gen > l.gen) this.leds.set(id, (l = { gen, m: new Map() }))
      const kill = this.kills.get(id), r = []
      for (const [who, total, sen, acc] of list) {
        const p = typeof who === 'number' ? this.ents.get(who)?.peer : who; if (!isPeer(p)) continue
        const old = l.m.get(p), s = this.seen.get(p)
        if (!old && p !== e.peer && !(s && (s.sc || s.hits.has(id + ':' + gen)))) continue /* 沒出過手的人 */
        const v = old ? [Math.max(old[0], total), Math.max(old[1], sen), Math.max(old[2], acc), old[3]] : [total, sen, acc, this.byPeer.get(p)?.uid ?? s?.uid ?? '']
        if (old && old[0] === v[0] && old[1] === v[1] && old[2] === v[2]) continue
        l.m.set(p, v); r.push([p, v[0], v[1], v[2]]); if (kill?.gen === gen) this.claim(p, id, gen, v)
      }
      if (!r.length) continue
      this.dirtyIds.add(id); this.dirty = Math.max(this.dirty, kill?.gen === gen ? 2 : 1); this.out.push({ k: 'led', g: it.g, id, gen, r, by: e.slot })
    }
  }
  /* 死亡：依世界手上的完整名單結算，每人一張憑據。主控報的人數或總傷害比世界多，代表帳本漏了，請他整份重送 */
  die(e, g, x) {
    const id = x[0], gen = x[1]; let l = this.leds.get(id); if (!l || l.gen < gen) this.leds.set(id, (l = { gen, m: new Map() })); if (l.gen !== gen) return
    let k = this.kills.get(id)
    if (k?.gen !== gen) { this.kills.set(id, (k = { gen, book: l.m, asked: 0, askAt: -1e9 })); this.dirtyIds.add(id); for (const [p, v] of l.m) this.claim(p, id, gen, v) }
    const [n, sum] = x[24] || []; if (!(n > 0) || k.asked >= 5 || this.now - k.askAt < 500) return
    let have = 0; for (const v of l.m.values()) have += v[0]
    if (n > l.m.size || sum > have) { k.asked++; k.askAt = this.now; this.to(e.gate, { k: 'ask', slot: e.slot, g, id }) }
  }
  claim(p, id, gen, [total, , , uid]) {
    const key = id + ':' + gen; let c = this.claims.get(p); if (!c) this.claims.set(p, (c = { uid, l: new Map(), done: new Set() }))
    if (c.done.has(key) || c.l.has(key)) return
    c.l.set(key, [id, gen, total, this.now]); this.dirtyClaims = true; this.dirty = 2
    const e = this.byPeer.get(p); if (e && !e.lost && e.uid === c.uid) this.to(e.gate, { k: 'pay', slot: e.slot, r: [[id, gen, total]] })
  }
  offer(e) { const c = this.claims.get(e.peer); if (c?.l.size && c.uid === e.uid && !e.lost) this.to(e.gate, { k: 'pay', slot: e.slot, r: [...c.l.values()].map(v => v.slice(0, 3)) }) }
  got(e, list) {
    const c = this.claims.get(e.peer); if (!c || c.uid !== e.uid) return
    for (const [id, gen] of list) { const key = id + ':' + gen; if (!c.l.delete(key)) continue; c.done.add(key); if (c.done.size > 200) c.done.delete(c.done.values().next().value); this.dirtyClaims = true; this.dirty = Math.max(this.dirty, 1) }
  }
  /* 沒回報領到的每五秒重送；太久沒人領的清掉 */
  chase() {
    for (const [p, c] of this.claims) { for (const [k, v] of c.l) if (this.now - v[3] > CLAIM_MS) { c.l.delete(k); this.dirtyClaims = true } const e = this.byPeer.get(p); if (e) this.offer(e); else if (!c.l.size) this.claims.delete(p) }
    for (const [p, s] of this.seen) if (!this.byPeer.has(p) && this.now - s.at > SEEN_MS) this.seen.delete(p); else if (this.byPeer.has(p)) s.at = this.now
  }
  receipt(id) { const k = this.kills.get(id); return k ? { gen: k.gen, book: [...k.book].map(([p, v]) => [p, v[0]]) } : null }
  /* 每隻各自從最後一份快照起算，屍體補上實際經過的時間（沒人主持、交接、伺服器停機都算），重生才不會被拖延 */
  rowsNow(o) { return [...o.rows.values()].map(r => { const s = (this.now - (o.ats.get(r[0]) ?? this.now)) / 1000; if (r[6] !== DEAD || s <= 0) return r; const c = r.slice(); c[7] = Math.min(1000, Math.round((r[7] + s) * 100) / 100); return c }) }

  /* ---------- 存檔 ----------
     平台層每拍問一次 due()，要存就把 save() 回傳的「鍵 → 值」寫進不會消失的地方；寫失敗要呼叫 unsave()。
     死亡、重生、收據馬上存（最快 0.25 秒一次）；只有血量或傷害帳變動時 2 秒一次；沒變就不寫。
     world＝所有動作快照（小）；mob:編號＝那一隻的傷害帳與死亡名單，有變才寫；claims＝還沒領的憑據。 */
  due(now = this.now) { return this.dirty > 0 && now - this.savedAt >= (this.dirty > 1 ? 250 : 2000) }
  save(now = this.now, all = false) {
    const d = { world: { v: 2, at: now, g: this.own.map(o => [o.epoch, [...o.rows.values()].map(r => [r, o.ats.get(r[0])]), [...o.sen.values()].map(x => [x.r, x.at])]) } }
    const flat = m => [...m].map(([p, v]) => [p, ...v])
    for (const id of all ? new Set([...this.leds.keys(), ...this.kills.keys()]) : this.dirtyIds) { const l = this.leds.get(id), k = this.kills.get(id); d['mob:' + id] = { l: l ? [l.gen, flat(l.m)] : null, k: k ? [k.gen, k.book === l?.m ? null : flat(k.book)] : null } }
    if (all || this.dirtyClaims) d.claims = [...this.claims].map(([p, c]) => [p, c.uid, [...c.l.values()], [...c.done].slice(-50)])
    this.dirty = 0; this.savedAt = now; this.dirtyIds.clear(); this.dirtyClaims = false; return d
  }
  unsave(d) { this.dirty = 2; for (const k in d) if (k.startsWith('mob:')) this.dirtyIds.add(+k.slice(4)); else if (k === 'claims') this.dirtyClaims = true }
  load(all) {
    const d = all?.world
    if (d?.v === 2 && Array.isArray(d.g)) d.g.forEach((g, i) => {
      const o = this.own[i]; if (!o || !Array.isArray(g)) return
      if (Number.isSafeInteger(g[0])) o.epoch = g[0] + 1000 /* 最後幾次換手可能沒存到，任期一定要比外面見過的都大 */
      for (const [r, at] of each(g[1])) if (mobRow(r) && this.gidOf.get(r[0]) === i && Number.isFinite(at)) { o.rows.set(r[0], r); o.ats.set(r[0], at) }
      for (const [r, at] of each(g[2])) if (senbaRow(r) && Number.isFinite(at)) o.sen.set(r[1], { r, at })
    })
    const book = l => new Map(each(l).filter(p => isPeer(p[0]) && Number.isFinite(p[1])).map(p => [p[0], [p[1], p[2] || 0, p[3] || 0, String(p[4] || '')]]))
    for (const key in all || {}) {
      const id = key.startsWith('mob:') ? +key.slice(4) : NaN, v = all[key]; if (!this.gidOf.has(id) || !v) continue
      if (Array.isArray(v.l) && Number.isSafeInteger(v.l[0])) this.leds.set(id, { gen: v.l[0], m: book(v.l[1]) })
      if (Array.isArray(v.k) && Number.isSafeInteger(v.k[0])) this.kills.set(id, { gen: v.k[0], book: v.k[1] ? book(v.k[1]) : this.leds.get(id)?.m || new Map(), asked: 0, askAt: -1e9 })
    }
    for (const [p, uid, l, done] of each(all?.claims)) if (isPeer(p) && typeof uid === 'string') this.claims.set(p, { uid, l: new Map(each(l).map(v => [v[0] + ':' + v[1], v])), done: new Set(Array.isArray(done) ? done : []) })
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
    if (this.n % 50 === 0) this.chase()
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
