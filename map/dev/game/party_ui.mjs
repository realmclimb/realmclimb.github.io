import { paintPrompts, touchControls } from './input.mjs'
import { NONE, attr, createWindow, cssVar, face, flag, h, hide, num, setFace, setWeapon, sync, tabs, text, weapon, weaponName } from './social_kit.mjs'
import { describe, vitals } from '../../mp/party_sync.mjs'

// 組隊畫面（12-26 製作人點頭的示範版）：左側隊友血魔球、組隊視窗、邀請卡。
// 連線與名單在 mp/mp.js 的 window.RC_PARTY，這裡只讀它、只畫。舊版玩家缺的欄位一律顯示「—」，不猜。

export const SHARE_M = 40
const LOW = .3
const INVITE_S = 60

/* ---------- 規則（純函式，party_ui.test.mjs 逐項測） ---------- */
export const ratio = (v, max) => (Number.isFinite(v) && max > 0 ? Math.max(0, Math.min(1, v / max)) : 0)
// 倒地最優先；血低和太遠可以同時成立，血低閃紅光、文字寫距離
export function mateState(m) {
  const down = m.dead === true, low = !down && Number.isFinite(m.hp) && m.hp > 0 && ratio(m.hp, m.maxHp) < LOW
  return { down, low, far: !down && m.far === true, know: Number.isFinite(m.hp) && Number.isFinite(m.maxHp) }
}
// 41 公尺以內但已超過 40 的也要寫 41，不能一邊說太遠、一邊寫 40
export const metres = (m) => (Number.isFinite(m.dist) ? (m.far ? Math.ceil(m.dist) : Math.round(m.dist)) + ' 公尺' : '')
export function mateLine(m) {
  const s = mateState(m), d = metres(m)
  if (s.down) return d ? '倒地・' + d : '倒地'
  if (s.far) return '較遠・' + d
  return s.low ? '生命危險' : d || NONE
}
export const mateOrder = (list) => list.filter((m) => !m.me && m.online)
// 兩份名單比對，說出隊長換人、誰離線。只在同一隊、自己也連著線時比
export function changes(was, now) {
  if (!was || !was.id || was.id !== now.id || !was.live || !now.live) return []
  const out = [], old = new Map(was.members.map((m) => [m.peer, m])), cur = new Map(now.members.map((m) => [m.peer, m]))
  const lead = cur.get(now.leader), prev = old.get(was.leader)
  if (lead && prev && was.leader !== now.leader) {
    const gone = cur.get(was.leader), who = lead.me ? '你' : lead.name
    if (!gone) out.push(prev.name + ' 離開隊伍，由' + who + '接任隊長')
    else if (!gone.online) out.push(prev.name + ' 離線，由最早入隊的' + who + '接任隊長')
    else if (!prev.me) out.push(who + ' 成為隊長')
  }
  for (const m of now.members) if (!m.me && !m.online && old.get(m.peer)?.online && m.peer !== was.leader) out.push(m.name + ' 離線，席位先保留')
  return out
}
// 箭頭跟著鏡頭轉。沿最短的方向走，跨過正後方時不會倒轉一整圈
export function turn(from, to) {
  if (!Number.isFinite(from)) return to
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

/* ---------- 零件 ---------- */
const orb = () => {
  const hp = h('i', { class: 'hp' }), mp = h('i', { class: 'mp' }), e = h('span', { class: 'gl' }, h('span', { class: 'liq' }, hp, mp), h('span', { class: 'ring' }))
  e.fill = (m) => { cssVar(hp, '--v', ratio(m.hp, m.maxHp).toFixed(3)); cssVar(mp, '--v', ratio(m.mp, m.maxMp).toFixed(3)) }
  return e
}
const crown = () => h('i', { class: 'cr', hidden: true })
function pointTo(e, m) {
  hide(e, !Number.isFinite(m.angle))
  if (Number.isFinite(m.angle)) cssVar(e, '--r', (e.rcTurn = turn(e.rcTurn, m.angle)).toFixed(2) + 'rad')
}

export function mountParty({ toast = () => {}, onModal = () => {}, keyLabel = () => 'P', isKey = (c) => c === 'KeyP', inviteKey = () => '中鍵＋右鍵' } = {}) {
  const P = () => window.RC_PARTY
  const touch = touchControls()
  let sel = '', tab = 'party', msg = '', msgT = 0, was = null

  /* ===== 視窗 ===== */
  const win = createWindow({ id: 'rcParty', title: '隊伍', onModal, keyLabel, isKey, onOpen() { say(''); paint() }, onClose() { hideTip() } })
  const T = tabs([['party', '隊伍'], ['raid', '攻略團']], (k) => { tab = k; paint() })
  const seats = Array.from({ length: 6 }, (_, i) => {
    const cr = crown(), lv = h('em'), pic = face(lv), name = h('strong'), sub = h('small')
    const hp = h('i', { class: 'hpb' }), mp = h('i', { class: 'mpb' }), bars = h('span', { class: 'bars' }, hp, mp)
    const e = h('button', { type: 'button', class: 'seat' }, cr, pic, name, sub, bars)
    e.addEventListener('click', () => {
      if (e.rcPeer) { sel = e.rcPeer; return paint() }
      const field = who.disabled ? null : who
      field ? field.focus() : say(why())
    })
    return { e, cr, lv, pic, name, sub, hp, mp, bars }
  })
  const rows = h('div', { class: 'rows' }), none = h('p', { class: 'note' })
  const who = h('input', { class: 'in', name: 'who', maxlength: '16', placeholder: '輸入玩家名稱', 'aria-label': '輸入玩家名稱', autocomplete: 'off' })
  const askB = h('button', { type: 'submit', class: 'no' }, '邀請')
  const ask = h('form', { class: 'nmq', 'data-f': true }, who, askB)
  const book = h('div', { class: 'bk' },
    h('div', { class: 'sh' }, h('h3', null, '同行的人'), h('div', { class: 'seats' }, ...seats.map((s) => s.e))),
    h('div', { class: 'sh nr' }, h('h3', null, '附近的玩家'), rows, none, ask))
  // 右側隊員卡
  const D = {
    back: face(), pic: face(), kind: h('p', { class: 'kd' }), name: h('h3'), hp: h('b', { class: 'hpn' }), hpM: h('span'), mp: h('b', { class: 'mpn' }), mpM: h('span'),
    wp: weapon(), wpn: h('span'), at: h('dd'), dist: h('dd'), distT: h('dt', null, '距離'), share: h('dd'), shareT: h('dt', null, '共享經驗'),
    mark: h('button', { type: 'button', class: 'go', 'data-mark': true }, '在小地圖標出位置'),
    lead: h('button', { type: 'button', class: 'no', 'data-lead': true }, '交給他當隊長'),
    kick: h('button', { type: 'button', class: 'no', 'data-kick': '' }, '移出隊伍'),
    leave: h('button', { type: 'button', class: 'no wide', 'data-leave': true }, '離開隊伍'),
  }
  D.back.className = 'bl'
  const card = h('aside', { class: 'ct' }, D.back,
    h('div', { class: 't' }, D.pic, h('div', null, D.kind, D.name)),
    h('div', { class: 'nm' }, h('div', null, h('small', null, '生命'), D.hp, D.hpM), h('div', null, h('small', null, '魔力'), D.mp, D.mpM)),
    h('dl', null, h('dt', null, '武器'), h('dd', null, D.wp, D.wpn), h('dt', null, '位置'), D.at, D.distT, D.dist, D.shareT, D.share),
    h('div', { class: 'ac' }, D.mark, D.lead, D.kick, D.leave))
  const main = h('div', { class: 'mn body' }, book, card, h('div', { class: 'rd' }, h('b', null, '攻略團'), h('span', null, '最多 100 人，即將開放')))
  const foot = h('div', { class: 'ft', role: 'status' })
  win.root.append(T.nav, main, foot)

  // 沒有隊伍時名單是空的，自己那格直接讀本機
  function myself() {
    const H = window.__mpHost
    let lv = null, name = '你', look = ''
    try { lv = window.__grow?.get().lv ?? null } catch {}
    try { name = (localStorage.getItem('rc_name') || '').trim().slice(0, 16) || localStorage.getItem('mp_guest') || '你'; look = localStorage.getItem('rc_look') || '' } catch {}
    const base = { peer: 'me', me: true, online: true, name, look, lv }
    try { return { ...base, ...describe(H, vitals(H), H.P.X, H.P.Y) } } catch { return base }
  }
  const state = () => P()?.state?.() || { members: [], invited: [], incoming: [] }
  function why() {
    const st = state()
    return !P()?.online ? '目前沒有連線，無法組隊。' : st.id && !st.isLeader ? '只有隊長可以邀請' : ''
  }
  function say(t) {
    msg = t || ''
    clearTimeout(msgT)
    if (msg) msgT = setTimeout(() => { msg = ''; paint() }, 4000)
  }
  function paintSeat(s, m, wait, isSel) {
    const e = s.e, st = m && mateState(m)
    e.rcPeer = m ? m.peer : ''
    attr(e, 'data-peer', m ? m.peer : null)
    flag(e, 'em', !m); flag(e, 'wait', wait); flag(e, 'off', m && !m.online); flag(e, 'down', m && m.online && st.down); flag(e, 'low', m && m.online && st.low); flag(e, 'sel', isSel)
    hide(s.cr, !m?.leader); hide(s.bars, !m); hide(s.lv, !m)
    setFace(s.pic, m?.look)
    text(s.name, m ? m.name : wait ? wait.name : '空位')
    text(s.sub, m ? (!m.online ? '離線' : st.down ? '倒地' : m.me ? '你' : weaponName(m.weapon)) : wait ? '邀請中・' + wait.left + ' 秒' : '邀請同伴')
    if (!m) return
    text(s.lv, num(m.lv))
    cssVar(s.hp, '--v', ratio(m.hp, m.maxHp).toFixed(3)); cssVar(s.mp, '--v', ratio(m.mp, m.maxMp).toFixed(3))
  }
  function paintCard(m, st) {
    const s = mateState(m), on = m.online, mine = !!m.me
    flag(card, 'off', !on)
    setFace(D.back, m.look); setFace(D.pic, m.look)
    text(D.kind, (!on ? '離線' : m.leader ? '隊長' : st.id ? '隊員' : '你') + '・等級 ' + num(m.lv))
    text(D.name, m.name)
    text(D.hp, num(m.hp)); text(D.hpM, ' / ' + num(m.maxHp)); text(D.mp, num(m.mp)); text(D.mpM, ' / ' + num(m.maxMp))
    setWeapon(D.wp, m.weapon); text(D.wpn, weaponName(m.weapon))
    text(D.at, on ? (m.region || NONE) + (s.down ? '・倒地' : '') : '離線')
    for (const e of [D.distT, D.dist, D.shareT, D.share]) hide(e, mine || !on)
    text(D.dist, metres(m) || NONE)
    text(D.share, m.far == null ? NONE : m.far ? '太遠，收不到' : '可以共享')
    flag(D.share, 'bad', m.far); flag(D.share, 'good', m.far === false)
    const boss = st.isLeader && !mine
    hide(D.mark, mine || !on); text(D.mark, window.RC_PARTY_MARK === m.peer ? '取消小地圖標記' : '在小地圖標出位置')
    hide(D.lead, !boss || !on); hide(D.kick, !boss); attr(D.kick, 'data-kick', m.peer); flag(D.kick, 'wide', !on)
    hide(D.leave, !mine || !st.id)
  }
  function paintRow(e, n) {
    setFace(e.rcPic, n.look)
    text(e.rcName, n.name); text(e.rcLv, 'Lv.' + num(n.lv)); setWeapon(e.rcWp, n.weapon); text(e.rcDist, metres(n) || NONE)
    text(e.rcAsk, n.wait ? '邀請中' : '邀請'); attr(e.rcAsk, 'disabled', n.wait || !n.can ? '' : null)
  }
  function makeRow(n) {
    const e = h('div', { class: 'rw' })
    e.append((e.rcPic = face()), h('b', null, (e.rcName = h('span')), (e.rcLv = h('em'))), (e.rcWp = weapon()), (e.rcDist = h('small')),
      (e.rcAsk = h('button', { type: 'button', class: 'no', 'data-inv': n.peer }, '邀請')))
    return e
  }
  function paint() {
    if (win.root.hidden) return
    const st = state(), online = !!P()?.online, list = st.members.length ? st.members : [myself()]
    text(win.count, tab === 'raid' ? '上限 100 人' : list.length + ' / 6')
    T.set(tab); flag(win.root, 'raid', tab === 'raid')
    const m = list.find((q) => q.peer === sel) || list.find((q) => q.me) || list[0]
    sel = m.peer
    seats.forEach((s, i) => paintSeat(s, list[i], i < list.length ? null : st.invited[i - list.length], list[i] === m))
    paintCard(m, st)
    const can = online && (!st.id || st.isLeader) && !st.pending
    const near = online ? (P().nearby?.() || []).filter((n) => !n.inParty).slice(0, 12).map((n) => ({ ...n, can, wait: st.invited.some((v) => v.peer === n.peer) })) : []
    sync(rows, near, (n) => n.peer, makeRow, paintRow, rows.matches(':hover'))
    hide(none, near.length)
    text(none, !online ? '目前沒有連線，無法組隊。' : st.id ? '附近沒有隊伍以外的玩家。' : '附近沒有其他玩家。')
    attr(who, 'disabled', can ? null : ''); attr(askB, 'disabled', can ? null : ''); attr(ask, 'title', can ? null : why())
    text(foot, msg || (st.pending && online ? (st.provisional ? '待確認：等原隊友回來核對名單' : '已接受邀請，等待隊長確認……') : `隊友擊倒灰狼、野豬或野鹿時，${SHARE_M} 公尺內共享全額一般經驗。首殺加成與掉落需自己出傷。`))
    flag(foot, 'say', msg)
    attr(who, 'title', touch ? null : `也可以對準玩家，按 ${inviteKey()} 邀請組隊`)
  }
  ask.addEventListener('submit', (e) => {
    e.preventDefault()
    const v = who.value.trim(), r = v ? P()?.invite(v) : { msg: '先輸入玩家名稱' }
    if (r?.ok) who.value = ''
    if (r) say(r.msg)
    paint()
  })
  win.root.addEventListener('click', (e) => {
    const b = e.target.closest('button'), X = b?.dataset
    if (!b || b.disabled) return
    if (X.inv) { const r = P()?.invite(X.inv); if (r) say(r.msg) }
    else if (X.kick) P()?.kick(X.kick)
    else if ('lead' in X) { const r = P()?.promote?.(sel); if (r) say(r.msg) }
    else if ('leave' in X) P()?.leave()
    else if ('mark' in X) mark(sel)
    else return
    paint()
  })
  // 小地圖（index.html 的 drawMinimap）看 RC_PARTY_MARK，把那位隊友的藍點加上金圈
  function mark(peer) {
    const on = window.RC_PARTY_MARK !== peer, m = state().members.find((q) => q.peer === peer)
    window.RC_PARTY_MARK = on ? peer : ''
    say(on ? '已在小地圖標出 ' + m?.name : '已取消小地圖標記')
  }

  /* ===== 左側隊友列 ===== */
  const frame = h('div', { id: 'rcPartyFrame', hidden: true }), tip = h('div', { id: 'rcPartyTip', hidden: true })
  const tipA = h('b'), tipB = h('span'), tipC = h('span'), tipD = h('em', null, `超過 ${SHARE_M} 公尺，收不到共享經驗`)
  tip.append(tipA, tipB, tipC, tipD)
  let over = ''
  function makeMate() {
    const e = h('button', { type: 'button', class: 'mt' })
    e.append((e.rcOrb = orb()), (e.rcLv = h('span', { class: 'lv' })), h('span', { class: 'tx' }, h('strong', null, (e.rcCr = crown()), (e.rcName = h('span'))),
      h('small', null, (e.rcAr = h('i', { class: 'ar' })), (e.rcSay = h('span')))), (e.rcWp = weapon()))
    return e
  }
  function paintMate(e, m) {
    const s = mateState(m)
    e.rcPeer = m.peer
    flag(e, 'low', s.low); flag(e, 'down', s.down); flag(e, 'far', s.far); flag(e, 'dim', !s.know)
    e.rcOrb.fill(m)
    text(e.rcLv, num(m.lv)); hide(e.rcCr, !m.leader); text(e.rcName, m.name)
    text(e.rcSay, mateLine(m)); setWeapon(e.rcWp, m.weapon)
    if (s.down || s.far) pointTo(e.rcAr, m); else hide(e.rcAr, true)
    attr(e, 'aria-label', m.name + '，等級 ' + num(m.lv))
    if (over === m.peer) paintTip(e, m)
  }
  function paintTip(e, m) {
    text(tipA, m.name); text(tipB, '等級 ' + num(m.lv) + '　' + weaponName(m.weapon) + '　' + (m.region || NONE))
    text(tipC, `生命 ${num(m.hp)} / ${num(m.maxHp)}　魔力 ${num(m.mp)} / ${num(m.maxMp)}`)
    hide(tipD, !m.far)
    const r = e.getBoundingClientRect()
    tip.style.left = Math.round(r.right + 10) + 'px'; tip.style.top = Math.round(r.top) + 'px'
    hide(tip, false)
  }
  function hideTip() { over = ''; hide(tip, true) }
  frame.addEventListener('pointerover', (e) => { const b = e.target.closest('.mt'); if (b && e.pointerType !== 'touch') { over = b.rcPeer; paintFrame() } })
  frame.addEventListener('pointerleave', hideTip)
  frame.addEventListener('click', (e) => { const b = e.target.closest('.mt'); if (b) { sel = b.rcPeer; tab = 'party'; hideTip(); win.open(true) } })
  function paintFrame(st = state()) {
    const list = st.id ? mateOrder(st.members) : []
    hide(frame, !list.length)
    if (over && !list.some((m) => m.peer === over)) hideTip()
    if (list.length || frame.firstChild) sync(frame, list, (m) => m.peer, makeMate, paintMate)
  }

  /* ===== 邀請卡 ===== */
  const inv = h('div', { id: 'rcPartyInv' }), since = new Map()
  function makeInv(v) {
    const e = h('div', { class: 'card', 'data-p': v.peer })
    e.append((e.rcPic = face()), h('div', null, (e.rcWho = h('b')), ' 邀請你加入隊伍', (e.rcSub = h('small'))),
      h('div', { class: 'bt' }, (e.rcYes = h('button', { type: 'button', class: 'go', 'data-acc': true }, '接受')), (e.rcNo = h('button', { type: 'button', class: 'no', 'data-dec': true }, '婉拒'))))
    return e
  }
  function paintInv(st = state()) {
    const list = st.incoming || [], live = new Set(list.map((v) => v.peer))
    for (const p of since.keys()) if (!live.has(p)) since.delete(p)
    const near = list.length ? P()?.nearby?.() || [] : [], before = inv.childElementCount, first = inv.firstElementChild
    sync(inv, list, (v) => v.peer, makeInv, (e, v) => {
      if (!since.has(v.peer)) since.set(v.peer, Date.now())
      const n = near.find((q) => q.peer === v.peer) || {}, left = v.left ?? Math.max(0, INVITE_S - Math.floor((Date.now() - since.get(v.peer)) / 1000))
      setFace(e.rcPic, n.look); text(e.rcWho, v.name)
      text(e.rcSub, `等級 ${num(n.lv)}・${weaponName(n.weapon)}・${v.size > 1 ? '目前 ' + v.size + ' 人' : '新隊伍'}・剩 ${left} 秒`)
      const top = v === list[0]
      attr(e.rcYes, 'data-rckey', top ? 'yes' : null); attr(e.rcNo, 'data-rckey', top ? 'no' : null)
    })
    if (before !== inv.childElementCount || first !== inv.firstElementChild) paintPrompts()
  }
  inv.addEventListener('click', (e) => {
    const b = e.target.closest('button'), c = e.target.closest('.card')
    if (!b || !c) return
    if ('acc' in b.dataset) P()?.accept(c.dataset.p)
    else P()?.decline(c.dataset.p)
    refresh()
  })
  for (const t of ['pointerdown', 'mousedown', 'click', 'wheel']) for (const e of [inv, frame]) e.addEventListener(t, (ev) => ev.stopPropagation())
  document.body.append(inv, frame, tip)
  // 教學佔用同一欄。隊友人數改變時讓邀請卡排在名單下方
  new ResizeObserver(() => {
    cssVar(inv, '--party-offset', frame.hidden ? '0px' : Math.ceil(frame.getBoundingClientRect().height + 8) + 'px')
  }).observe(frame)
  if (touch) document.body.append(h('button', { id: 'rcPartyOpen', type: 'button', onclick: () => win.open() }, '組隊'))

  /* ===== 更新 ===== */
  function watch(st) {
    const now = { id: st.id, leader: st.leader, live: !!P()?.online, members: st.members.map((m) => ({ peer: m.peer, name: m.name, online: m.online, me: m.me })) }
    for (const t of changes(was, now)) { say(t); toast(t) }
    was = now
    if (window.RC_PARTY_MARK && !st.members.some((m) => m.peer === window.RC_PARTY_MARK && m.online)) window.RC_PARTY_MARK = ''
  }
  function refresh() { const st = state(); watch(st); paintFrame(st); paintInv(st); paint() }
  addEventListener('rc:party', (e) => {
    const d = e.detail || {}
    if (d.msg) { say(d.msg); toast(d.msg) }
    if (d.type === 'invite') { since.delete(d.from); toast(d.name + (touch ? ' 邀請你加入隊伍' : ' 邀請你加入隊伍（畫面左側可接受或婉拒）')) }
    refresh()
  })
  addEventListener('rc:avatar', () => refresh())
  // 左側每秒八次（箭頭要跟得上轉鏡頭），視窗每秒四次，邀請倒數每秒一次。只改有變的值，沒有隊伍時幾乎不花時間
  let n = 0
  setInterval(() => {
    if (document.hidden) return
    n++
    if (!frame.hidden && !win.isOpen) paintFrame()
    if (n % 2 === 0) paint()
    if (n % 8 === 0) refresh()
  }, 125)

  return {
    toggle: () => win.open(),
    open: () => win.open(true),
    close: () => win.open(false),
    get isOpen() { return win.isOpen },
    refresh,
    // 滾輪＋右鍵：邀請準心（或游標）附近的玩家
    invitePoint(sx, sy) {
      const api = P()
      if (!api?.online) return toast('目前沒有連線，無法組隊')
      const peer = api.pick(sx, sy)
      if (!peer) return toast('沒有對準其他玩家（把準心移到玩家身上）')
      toast(api.invite(peer).msg)
      refresh()
    },
  }
}
