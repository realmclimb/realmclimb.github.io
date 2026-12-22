/* 單一世界傳輸層 v2。介面和 transport-ws.js 相同（start／send／resync／bye／reconnect／destroy），
   所以 map/mp/room.js 幾乎不用改：伺服器送來的「進範圍／更新／離開」在這裡翻成原本的 f／p 訊息與成員表。
   另外提供 world：線上人數、全服名單、全服聊天、連線狀態、每群野獸的主控與快照。
   註解只用區塊註解。 */
import { F_AWAY, F_MODE, F_READY, F_SAFE, HEAD, clipTable, packBeat, packUp, r16, readEntry } from './proto.mjs'

const BACKOFF = [500, 1000, 2000, 5000, 10000]
export function worldTransport(env) {
  const { peerId, url } = env, now = env.now || (() => Date.now()), rnd = env.random || Math.random, clock = env.clock || (() => performance.now())
  const st = env.setTimeout || ((f, ms) => setTimeout(f, ms)), ct = env.clearTimeout || (t => clearTimeout(t))
  const WS = env.WebSocket || (typeof WebSocket !== 'undefined' ? WebSocket : null)
  let h = null, uid = null, ws = null, gen = 0, ok = false, dead = false, stopped = false, tries = 0, retryT = null, timers = [], lastRx = 0, tick = 0, hz = 10, clips = clipTable(), beatAt = 0, meta = {}, askClip = new Set(), q = 0, askAt = 0
  const bySlot = new Map(), out = { id: 0 }
  const LIMIT = 28000 /* 單則上限 32 KB，留一點給外框 */, pack = (field, by) => { for (const x of by) ws.send(JSON.stringify({ t: 'p', d: { [field]: x } })) }
  let feedLost = false
  const world = {
    synced: false, /* 連上（或恢復）之後，伺服器說「到這裡為止是完整狀態」才是 true */
    get hz() { return hz }, /* 目前上傳頻率，也等於近處玩家的更新頻率 */
    roster: new Map(), state: 'connecting', info: {}, owners: [], feed: [], rows: 0, chat: null, change: null,
    get online() { return ok ? world.roster.size : 0 },
    peerOf: g => world.owners[g]?.[0] || '', /* 這群野獸的主控（peer）；空字串＝沒人主持 */
    epochOf: g => world.owners[g]?.[1] || 0,
    /* 全服只剩自己時，野獸的血量、死亡、重生仍要交給世界保存（任期 -1）。rows：mobsync 打包好的列 */
    keep(rows) {
      if (!ok || ws?.readyState !== 1) return false; const by = new Map()
      for (const r of rows) { const g = (env.groupOf || (() => 0))(r[0]); if (!by.has(g)) by.set(g, [g, -1, []]); by.get(g)[2].push(r) }
      try { ws.send(JSON.stringify({ t: 'p', d: { w72: [...by.values()] } })) } catch (e) { return false } return true
    },
    /* 傷害帳增量，要比「死了」那一列先送。list：[[群, 任期, 野獸, 重生代, [[peer, 總傷害, 千羽, 已確認序號]…]]…]。
       在線的人用兩位元組以內的編號代替名字；太長就分批。回傳 false＝沒送出，下次整批重試（數字是累計，重送無害） */
    ledger(list) {
      if (!ok || ws?.readyState !== 1) return false; const out = []; let cur = [], size = 0
      for (const [g, e, id, gen, l] of list) for (let i = 0; i < l.length; i += 250) {
        const part = l.slice(i, i + 250).map(p => [world.roster.get(p[0])?.slot || p[0], p[1], p[2], p[3]]), n = JSON.stringify(part).length + 30
        if (cur.length && (size + n > LIMIT || cur.length >= 32)) { out.push(cur); cur = []; size = 0 } cur.push([g, e, [[id, gen, part]]]); size += n
      }
      if (cur.length) out.push(cur); try { pack('l72', out) } catch (e) { return false } return true
    },
    got(l) { try { if (ok && ws?.readyState === 1) ws.send(JSON.stringify({ t: 'got', l })) } catch (e) {} }, /* 回報已領獎 */
    /* mobsync 每拍取走：{ g, peer, epoch, set, rows }、{ led }、{ pay }、{ ask } */
    take() { const f = world.feed; world.feed = []; if (feedLost) { world.synced = false; lost(); return [] } return f },
  }
  const setState = (s, info = {}) => { world.state = s; world.info = info; try { world.change?.(s, info) } catch (e) {} }
  const clearTimers = () => { for (const t of timers) ct(t); timers = [] }
  let ghosts = new Set() /* 重連後還沒重新送到的舊識：先留三秒，免得角色模型整批拆掉又重建 */
  const members = () => { const l = [...bySlot.values()].map(p => ({ peer: p.peer, uid: p.mine ? uid : null, kind: 'viewer', guest: false })); for (const p of ghosts) l.push({ peer: p, uid: null, kind: 'viewer', guest: false }); h.members(l) }

  function connect() {
    if (dead || stopped || !WS) return
    const my = ++gen; ok = false; let w
    if (world.state !== 'wait') setState('connecting')
    try { w = ws = new WS(url); w.binaryType = 'arraybuffer' } catch (e) { return retry() }
    w.onopen = async () => {
      lastRx = now(); let token = null
      try { token = await Promise.race([Promise.resolve(env.getToken ? env.getToken() : null), new Promise(r => setTimeout(() => r(null), 4000))]) } catch (e) {}
      if (my !== gen || w.readyState !== 1) return
      w.send(JSON.stringify({ t: 'hello', v: 2, peer: peerId, uid, token: token || undefined, d: meta }))
      const ping = () => { if (my !== gen) return; if (now() - lastRx > 45000) { try { w.close() } catch (e) {} return } try { w.send('ping') } catch (e) {} timers[0] = st(ping, 20000) }
      timers[0] = st(ping, 20000)
      /* 站著不動也要回報「收到第幾拍」，伺服器才知道這條線還通 */
      const beat = () => { if (my !== gen) return; if (ok && hz > 0 && now() - beatAt >= 2400) { beatAt = now(); try { w.send(packBeat(tick)) } catch (e) {} } timers[1] = st(beat, 500) }
      timers[1] = st(beat, 500)
    }
    w.onmessage = ev => { if (my !== gen) return; lastRx = now(); const d = ev.data; if (typeof d === 'string') { if (d !== 'pong') text(d) } else binary(d instanceof Uint8Array ? d : new Uint8Array(d)) }
    w.onerror = () => {}
    w.onclose = ev => {
      if (my !== gen) return; clearTimers(); const was = ok, code = ev?.code; ok = false; world.synced = false; gen++
      if (env.stats) env.stats.wsError = { code, at: now(), reason: ev?.reason || '', tries: code === 4005 && ev?.reason !== 'auth' ? 9 : tries } /* tries：連線狀態看它決定要不要顯示「多人暫停」 */
      if (was) h.status(false)
      if (code === 4002) { stopped = true; return setState('replaced') } /* 同一分頁的新連線已接手 */
      if (code === 4006) { stopped = true; return setState('too_many') } /* 同帳號在別處開了第三條連線 */
      if (code === 4005) { if (ev.reason === 'auth' && tries < 3) return retry(); stopped = true; return setState('auth') }
      retry(code === 4003 ? 30000 : 0)
    }
  }
  function retry(ms) {
    if (dead || stopped || retryT) return
    /* 伺服器重啟時幾百人同時斷線：重試時間加亂數錯開 */
    const wait = ms || BACKOFF[Math.min(tries, 4)] * (0.6 + rnd() * 0.8); tries++; setState(ms ? 'full' : 'offline', { at: now() + wait })
    retryT = st(() => { retryT = null; connect() }, wait)
  }

  const roster = l => { for (const [slot, peer, n, lv] of l) world.roster.set(peer, { slot, peer, n, lv: lv || null }) }
  function text(raw) {
    let m; try { m = JSON.parse(raw) } catch (e) { return }
    if (m.t === 'wait') return setState('wait', { pos: m.pos, max: m.max })
    if (m.t === 'err') { if (env.stats) env.stats.wsError = { code: m.code, at: now() }; return }
    const clipsIn = l => { clips = clipTable(l) }
    if (m.clips) clipsIn(m.clips)
    if (m.t === 'welcome') {
      ok = true; tries = 0; tick = 0; q = 0; world.synced = false; feedLost = false; hz = m.hz || 0; for (const p of bySlot.values()) ghosts.add(p.peer); bySlot.clear(); if (ghosts.size) timers[2] = st(() => { ghosts.clear(); members() }, 3000); world.roster.clear(); roster(m.roster || []); world.owners = []; world.feed = []; for (const [g, p, e] of m.own || []) own(g, p, e, [])
      setState('on'); members(); return h.status(true)
    }
    if (m.t !== 'w' || !ok) return
    if (m.part) { q = m.q; return feed({ led: m.led }) } /* 恢復時分批補的帳本：後面緊接著完整名單 */
    if (m.vis) { const see = new Set(m.vis); for (const s of [...bySlot.keys()]) if (!see.has(s)) bySlot.delete(s); ghosts.clear(); members() } /* 恢復連線：伺服器給的完整名單以外都刪掉 */
    else if (m.q !== q + 1) lost()
    q = m.q
    if (m.roster) { world.roster.clear(); roster(m.roster) }
    if (m.rx) for (const s of m.rx) for (const [p, r] of world.roster) if (r.slot === s) world.roster.delete(p)
    if (m.ro) roster(m.ro)
    let ch = false
    if (m.out) for (const s of m.out) ch = bySlot.delete(s) || ch
    if (m.in) for (const [slot, peer, mine, d, soc] of m.in) {
      for (const [s, p] of bySlot) if (p.peer === peer && s !== slot) bySlot.delete(s)
      ghosts.delete(peer); const old = bySlot.get(slot); bySlot.set(slot, { peer, mine, seq: old?.seq || 0, first: true, d: { ...d, ...soc }, s: null, flags: -1, ring: [], crit: 0, blade: 0 }); ch = true
    }
    if (ch) members()
    if (m.up) for (const [slot, d] of m.up) { const p = bySlot.get(slot); if (!p) continue; if (p.first) Object.assign(p.d, d); else emit(p, d) }
    if (m.ev) for (const [slot, l] of m.ev) { const p = bySlot.get(slot); if (p) events(p, l) }
    if (m.say) for (const [peer, n, t] of m.say) if (peer !== peerId) world.chat?.({ peer, name: n, text: t })
    if (m.led) feed({ led: m.led })
    if (m.set) for (const [g, p, e, r] of m.set) own(g, p, e, r)
    if (m.own) for (const [g, p, e] of m.own) own(g, p, e, [])
    if (m.mob) for (const [g, e, r] of m.mob) { world.rows += r.length; feed({ g, peer: world.peerOf(g), epoch: e, set: false, rows: r }) }
    if (m.pay) feed({ pay: m.pay })
    if (m.ask) feed({ ask: m.ask })
    if (m.full) { world.synced = true; feedLost = false }
  }
  /* 背景分頁不會來取：堆太多就整批丟掉，回前景時向伺服器要一份完整的，記憶體不會一直長 */
  function feed(f) { if (world.feed.length >= 600) { world.feed = []; feedLost = true } if (!feedLost) world.feed.push(f) }
  /* 文字序號接不上：中間漏了進出名單，要一份完整的（最多每秒一次） */
  function lost() { const t = now(); if (t - askAt < 1000) return; askAt = t; try { ws.send('{"t":"sync"}') } catch (e) {} }
  function own(g, peer, epoch, rows) { const o = world.owners[g]; if (o && o[0] === peer && o[1] === epoch) return; world.owners[g] = [peer, epoch]; feed({ g, peer, epoch, set: true, rows }) }
  /* 逐筆事件 → 還原成遊戲原本讀的「最近 16 筆」環與旗標 */
  function events(p, l) {
    for (const [e, f] of l) { p.ring.push([e, f]); if (p.ring.length > 16) p.ring.shift() }
    let crit = 0, blade = 0; for (const [, f] of p.ring) { crit = crit * 2 + (f & 1); blade = blade * 8 + (f >> 1) }
    const d = { e72: p.ring.map(x => x[0]), crit72: crit, blade72: blade }
    if (p.first) Object.assign(p.d, d); else emit(p, d)
  }
  function emit(p, d) { h.message('p', { p: p.peer, u: p.mine ? uid : p.peer, s: ++p.seq, d, at: p.at, tier: p.tier }) }

  function binary(b) {
    if (!ok || b[0] !== 2) return
    tick = r16(b, 1); const was = hz; hz = b[3] / 10; if (hz !== was) h.rate?.(hz)
    if (b[6] !== (q & 255)) lost()
    let o = HEAD; const t = clock()
    for (let n = r16(b, 4); n > 0; n--) {
      o = readEntry(b, o, out); const p = bySlot.get(out.id); if (!p) continue
      const s = p.s ? p.s.slice() : [0, 0, 0, 0, 'Idle', 0, 1, 0, 0, 1000]
      s[0] = out.x; s[1] = out.y; s[2] = out.h; s[3] = Math.round(out.f * 1000) / 1000
      if (out.anim) { s[4] = clips.names[out.clip] ?? 'Idle'; s[5] = out.time; s[6] = out.rate; s[7] = out.once; s[8] = out.rs; s[9] = out.blade }
      p.s = s; p.at = t - out.age; p.tier = (out.flags >> 1) & 3
      const d = { s }, f = out.flags & (F_MODE | F_SAFE | F_AWAY)
      if (f !== p.flags) { p.flags = f; d.b72 = f & F_AWAY ? null : [tick, 1, +!!(f & F_MODE), +!!(f & F_SAFE)]; d.w72 = null }
      if (p.first) { p.first = false; h.message('f', { p: p.peer, u: p.mine ? uid : p.peer, s: ++p.seq, d: { ...p.d, ...d }, at: p.at, tier: p.tier }); p.d = null } else emit(p, d)
    }
  }

  /* 上傳：位置與動作走 17 位元組；野獸快照依群分開並附任期；其餘欄位走文字 */
  let my = null, flags = F_AWAY
  const rowsSent = new Map(), ID2G = env.groupOf || (() => 0)
  function send(event, payload) {
    if (!ws || !ok || ws.readyState !== 1) return false
    if (event !== 'p' && event !== 'f') return true /* 補快照由伺服器負責，不用再互相要 */
    const d = payload.d || {}, rest = {}; let pos = event === 'f', n = 0
    if ('b72' in d) { const b = d.b72; const f = Array.isArray(b) ? (b[1] ? F_READY : 0) | (b[2] ? F_MODE : 0) | (b[3] ? F_SAFE : 0) : F_AWAY; if (f !== flags) { flags = f; pos = true } }
    if (Array.isArray(d.s)) { my = d.s; pos = true }
    for (const k in d) if (k !== 's' && k !== 'b72' && k !== 'w72' && k !== 'mobFrame' && k !== 'hb') { rest[k] = d[k]; n++; if (KEEP.has(k)) meta[k] = d[k] }
    if (Array.isArray(d.w72)) {
      const by = new Map()
      for (const r of d.w72) { const g = r[0] === 'senba' ? r[5] : ID2G(r[0]), id = r[0] === 'senba' ? 'senba' + r[1] + '|' + g : r[0]; if (world.peerOf(g) !== peerId) continue; const j = JSON.stringify(r), e = world.epochOf(g); if (rowsSent.get(id) === e + j) continue; rowsSent.set(id, e + j); if (!by.has(g)) by.set(g, [g, e, []]); by.get(g)[2].push(r) }
      /* 一則最多 28 KB、每段最多 64 列（伺服器的上限）；百人各有千羽收據時一則放不下，前面幾批先送 */
      let cur = [], size = 0; for (const [g, e, l] of by.values()) for (let i = 0; i < l.length;) { const part = []; let m = 0; while (i < l.length && part.length < 64) { const k = JSON.stringify(l[i]).length + 1; if (m && size + m + k > LIMIT) break; part.push(l[i++]); m += k } cur.push([g, e, part]); size += m; if (i < l.length || size > LIMIT || cur.length >= 32) { try { pack('w72', [cur]) } catch (e) { return false } cur = []; size = 0 } }
      if (cur.length) { rest.w72 = cur; n++ }
    }
    try {
      if (n) ws.send(JSON.stringify({ t: 'p', d: rest }))
      if (pos && my) {
        let c = clips.code(my[4]); if (c < 0) { if (!askClip.has(my[4])) { askClip.add(my[4]); ws.send(JSON.stringify({ t: 'clip', n: my[4] })) } c = 0 }
        ws.send(packUp(tick, flags, my, c)); beatAt = now()
      } else if (!n && hz > 0) { ws.send(packBeat(tick)); beatAt = now() }
    } catch (e) { return false }
    return true
  }
  return {
    name: 'world', graceMs: 0, authoritative: true, world, hz: () => hz, send,
    start(handlers, info) { h = handlers; uid = info.uid; connect() },
    resync() {},
    bye() { try { if (ws) ws.close(1000) } catch (e) {} },
    reconnect() { if (dead || stopped) return; gen++; clearTimers(); const w = ws; try { if (w) w.close() } catch (e) {} if (retryT) { ct(retryT); retryT = null } tries = 0; ok = false; h.status(false); connect() },
    destroy() { dead = true; gen++; clearTimers(); if (retryT) ct(retryT); try { if (ws) ws.close(1000) } catch (e) {} ok = false },
  }
}
/* 重連時跟著 hello 一起送，別人不會看到短暫沒名字的角色 */
const KEEP = new Set(['g', 'n', 'k', 'style', 'tt', 'ci', 'cosmetics', 'cloak', 'lv', 'enchant', 'mv'])
export default worldTransport
