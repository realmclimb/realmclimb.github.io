import { touchControls } from './input.mjs'
import { NONE, attr, createWindow, cssVar, face, hasAvatars, flag, h, hide, num, setFace, setWeapon, sync, tabs, text, weapon, weaponName } from './social_kit.mjs'

// 好友視窗（12-26 製作人點頭的示範版）：左清單、右私訊。資料全部來自 window.RC_FRIEND（mp/friends.mjs），這裡只負責畫面。
// 沒登入或資料庫還沒裝時 enabled 是 false：不開視窗、不跳提示、不留按鈕。
// 名字、等級由伺服器隨名單帶來，同房時用眼前看到的（比較新）。外觀碼較長，存在這台電腦，face 變了才再要一次。
// 對方還沒回覆的邀請，伺服器不說他是誰，用送出時記下的名字。

export const MAX_TEXT = 120
const NEAR_M = 40, NAMES = 'mp_friend_names', KEEP_NAMES = 80, GAP_MS = 10 * 60000   // KEEP_NAMES：50 位好友加上封鎖的人，每筆約 0.7 KB

/* ---------- 規則（純函式，friends_ui.test.mjs 逐項測） ---------- */
export const short = (s, max = MAX_TEXT) => [...s].slice(0, max).join('')   // 照字數算，表情符號算一個字，和資料庫同一種算法
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
export const showCode = (s) => cleanCode(s).replace(/(.{4})(?=.)/g, '$1 ')
export const nameless = (handle) => NONE + '（' + String(handle || '').slice(0, 4).toUpperCase() + '）'
// 線上在前，再看有沒有未讀，再看最近往來
export function arrange(list) {
  const rank = (c) => (c.online ? 0 : 1)
  return list.filter((c) => c.status === 'friend').sort((a, b) => rank(a) - rank(b) || (b.unread > 0) - (a.unread > 0) || String(b.changed || '').localeCompare(String(a.changed || '')) || a.handle.localeCompare(b.handle))
}
export function when(ms, now = Date.now()) {
  const d = new Date(ms), n = new Date(now), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  if (!Number.isFinite(d.getTime())) return NONE
  const gap = Math.round((day(n) - day(d)) / 864e5), t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
  return (gap === 0 ? '今天 ' : gap === 1 ? '昨天 ' : d.getMonth() + 1 + '/' + d.getDate() + ' ') + t
}
// 每隔十分鐘以上插一次時間
export function withTimes(list, now) {
  const out = []
  let last = -Infinity
  for (const m of list) {
    const t = Date.parse(m.sent)
    if (t - last > GAP_MS) out.push({ k: 't' + m.seq, time: when(t, now) })
    if (Number.isFinite(t)) last = t
    out.push({ k: 'm' + m.seq, body: m.body, mine: !!m.mine })
  }
  return out
}
// 哪些好友多了未讀。第一次讀到名單時全部算「上線前收到的」，只給一張總結
export function arrivals(was, now) {
  if (!was) return []
  const old = new Map(was.map((c) => [c.id, c.unread || 0]))
  return now.filter((c) => c.status === 'friend' && c.unread > (old.get(c.id) || 0))
}
export const failText = (r, what) => (r?.reason === 'limit' ? { add: '加得太頻繁，或好友已滿 50 人，晚點再試', send: '傳得太快了，休息一下再傳' }[what] || '太頻繁了，晚點再試'
  : r?.reason === 'capacity' ? '私訊空間暫時滿了，晚點再試'
    : { add: '沒有送出。請確認好友碼，對方也要先綁定 Google', send: '沒有送出，請稍後再試', invite: '現在邀請不到他，請稍後再試' }[what] || '沒有完成，請稍後再試')

export function mountFriends({ toast = () => {}, onModal = () => {}, keyLabel = () => 'O', isKey = (c) => c === 'KeyO' } = {}) {
  const F = () => window.RC_FRIEND
  const touch = touchControls()
  let S = { enabled: false, linked: false, code: null, contacts: [], blocked: [] }, before = null
  let tab = 'f', cur = '', adding = false, ask = null, msg = '', msgT = 0, menu = false
  const talk = new Map(), told = new Map(), asked = new Set()   // 關係 id → 對話；id → 已提示到第幾則；這次遊戲已送過邀請的玩家
  let names = {}
  try { const v = JSON.parse(localStorage.getItem(NAMES) || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) names = v } catch {}

  // names[代號]＝[名字, 外觀碼, 等級, 外觀版本]
  function learn(handle, v) {
    if (!handle) return
    const old = Object.hasOwn(names, handle) && Array.isArray(names[handle]) ? names[handle] : [], now = [short(v.name || old[0] || '', 16), v.look ?? old[1] ?? '', v.lv ?? old[2] ?? null, v.face ?? old[3] ?? '']
    if (old.length && now.every((x, i) => x === old[i])) return
    delete names[handle]
    names[handle] = now
    const all = Object.keys(names)
    for (const k of all.slice(0, Math.max(0, all.length - KEEP_NAMES))) delete names[k]
    try { localStorage.setItem(NAMES, JSON.stringify(names)) } catch {}
  }
  const nearby = () => { try { return window.RC_PARTY?.nearby?.() || [] } catch { return [] } }
  let around = new Map(), asking = false
  function look() {
    around = new Map(nearby().map((n) => [n.peer, n]))
    for (const c of S.contacts) {
      const n = c.peer && around.get(c.peer)
      if (n) learn(c.handle, { name: n.name, look: n.look || undefined, lv: n.lv, face: n.look ? c.face : undefined })
      else if (c.name) learn(c.handle, { name: c.name, lv: c.lv })
    }
    faces()
  }
  // 拍照模組接上後才要外觀碼，沒有它要了也畫不出來
  async function faces() {
    if (asking || !hasAvatars() || !F()?.looks) return
    const list = S.contacts.filter((c) => c.face && names[c.handle]?.[3] !== c.face).slice(0, 50)
    if (!list.length) return
    asking = true
    const r = await F().looks(list)
    // 沒要到就等下一次名單變動，不連著問
    if (r.ok) { for (const c of list) learn(c.handle, { look: r.looks?.[c.handle] || '', face: c.face }); asking = false; paint() } else setTimeout(() => { asking = false }, 60000)
  }
  function info(c) {
    const n = (c.peer && around.get(c.peer)) || {}, k = Object.hasOwn(names, c.handle) ? names[c.handle] : []
    return { name: n.name || c.name || k[0] || nameless(c.handle), look: n.look || k[1] || '', lv: n.lv ?? c.lv ?? k[2] ?? null, weapon: n.weapon ?? null, region: n.region ?? null }
  }
  const friends = () => arrange(S.contacts)
  const current = () => S.contacts.find((c) => c.id === cur && c.status === 'friend')
  const seeing = (c) => win.isOpen && !adding && c?.id === cur && !document.hidden

  /* ===== 視窗 ===== */
  const win = createWindow({ id: 'rcFriend', title: '好友', onModal, keyLabel, isKey, allowed: () => S.enabled,
    onOpen() {
      ask = null; menu = false; say('')
      const fresh = friends().find((c) => c.unread > 0)
      if (!current() || fresh) cur = (fresh || friends()[0])?.id || ''
      if (fresh) tab = 'f'
      adding = !cur
      hideCard(); enter(); paint()
    } })
  const T = tabs([['f', '好友'], ['q', '邀請'], ['b', '封鎖']], (k) => { tab = k; adding = k === 'q' || (k === 'f' && !current()); ask = null; menu = false; if (k === 'f') enter(); paint() })
  const btn = (cls, label, act) => h('button', { type: 'button', class: cls, 'data-act': act }, label)
  const title = (t) => h('h3', null, t)
  const boxOn = h('div'), boxOff = h('div'), boxIn = h('div'), boxOut = h('div'), boxB = h('div')
  const L = { on: title('在線上'), off: title('離線'), in: title('想加你好友'), out: title('等對方接受'), b: title('已封鎖'), note: h('p', { class: 'note' }), add: btn('no', '加好友', 'add') }
  const list = h('div', { class: 'ls' }, L.on, boxOn, L.off, boxOff, L.in, boxIn, L.out, boxOut, L.b, boxB, L.note)
  const left = h('div', { class: 'lf' }, list, h('div', { class: 'addb' }, L.add))
  // 右：私訊
  const H = { pic: face(), name: h('h3'), sub: h('p'), invite: btn('go', '邀請組隊', 'invite'), more: h('button', { type: 'button', class: 'mo', 'data-act': 'more', 'aria-label': '更多' }, '⋯') }
  const pop = h('div', { class: 'pop', hidden: true }, btn('', '刪除好友', 'ask-remove'), btn('bad', '封鎖', 'ask-block'))
  const log = h('div', { class: 'log', role: 'log', 'aria-live': 'polite', tabindex: '0' }), empty = h('p', { class: 'emp' }), wait = h('p', { class: 'wt' }, '對方上線後會收到')
  const field = h('input', { class: 'in', name: 'msg', autocomplete: 'off', 'aria-label': '傳訊息' }), left120 = h('span', { class: 'n120' })
  const form = h('form', { class: 'sd' }, h('div', null, field, left120), h('button', { type: 'submit', class: 'go' }, '傳送'))
  const chat = h('div', { class: 'ch' }, h('div', { class: 'who' }, H.pic, h('div', null, H.name, H.sub), H.invite, H.more), pop, log, empty, wait, form)
  // 右：加好友
  const code = h('b', { class: 'code' }), codeF = h('input', { class: 'in', name: 'code', maxlength: '20', autocomplete: 'off', placeholder: '輸入對方的好友碼', 'aria-label': '輸入對方的好友碼' })
  const nearBox = h('div', { class: 'rows' }), nearNo = h('p', { class: 'note' }, '40 公尺內沒有其他玩家。')
  const codeForm = h('form', { class: 'cf' }, codeF, h('button', { type: 'submit', class: 'go' }, '加好友'))
  const addIn = h('div', { class: 'ad' }, title('我的好友碼'), h('div', { class: 'mine' }, code, btn('no', '複製', 'copy')), title('輸入好友碼'), codeForm, title('附近的玩家'), nearBox, nearNo)
  const guest = h('p', { class: 'emp guest' }, '綁定 Google 後就能加好友')
  // 再確認一次
  const askT = h('h3'), askP = h('p'), askY = btn('go bad', '', 'yes')
  const sure = h('div', { class: 'sure', hidden: true }, h('div', { role: 'alertdialog' }, askT, askP, h('div', { class: 'ac' }, askY, btn('no', '取消', 'no'))))
  const right = h('div', { class: 'rt' }, chat, addIn, guest, sure)
  const foot = h('div', { class: 'ft', role: 'status' })
  win.root.append(T.nav, h('div', { class: 'mn body' }, left, right), foot)

  function say(t) {
    msg = t || ''
    clearTimeout(msgT)
    if (msg) msgT = setTimeout(() => { msg = ''; paint() }, 4500)
  }
  const makeRow = (acts) => () => {
    const e = h(acts ? 'div' : 'button', { class: 'fr', type: acts ? null : 'button' })
    e.append((e.rcPic = face()), h('span', { class: 'tx' }, h('b', null, (e.rcName = h('span')), (e.rcLv = h('em'))), (e.rcSub = h('small'))), (e.rcEnd = h('span', { class: 'pair' }, ...(acts || []).map(([c, t, a]) => btn(c, t, a)))))
    if (!acts) e.rcEnd.append((e.rcNew = h('u')))
    return e
  }
  function paintPerson(e, c, sub) {
    const n = info(c), known = Number.isFinite(n.lv)
    e.rcId = c.id; e.rcHandle = c.handle
    setFace(e.rcPic, n.look); text(e.rcName, n.name)
    hide(e.rcLv, !c.online && !known); text(e.rcLv, 'Lv.' + num(n.lv))
    text(e.rcSub, sub ?? (c.online ? weaponName(n.weapon) + '・' + (n.region || NONE) : c.online === false ? '離線' : NONE))
    hide(e.rcSub, sub === '')
  }
  function paintFriend(e, c) {
    paintPerson(e, c)
    flag(e, 'off', !c.online); flag(e, 'sel', c.id === cur && !adding); attr(e, 'aria-current', c.id === cur && !adding ? 'true' : null)
    const n = seeing(c) ? 0 : c.unread || 0
    hide(e.rcNew, !n); text(e.rcNew, n > 99 ? '99+' : n || '')
  }
  const rowF = makeRow(null), rowIn = makeRow([['go', '接受', 'accept'], ['no', '婉拒', 'decline']]), rowOut = makeRow([]), rowB = makeRow([['no', '解除封鎖', 'unblock']])
  function makeNear(n) {
    const e = h('div', { class: 'rw' })
    e.append((e.rcPic = face()), h('b', null, (e.rcName = h('span')), (e.rcLv = h('em'))), (e.rcWp = weapon()), (e.rcDist = h('small')), (e.rcAdd = h('button', { type: 'button', class: 'no', 'data-peer': n.peer })))
    return e
  }
  function paintNear(e, n) {
    setFace(e.rcPic, n.look); text(e.rcName, n.name); text(e.rcLv, 'Lv.' + num(n.lv)); setWeapon(e.rcWp, n.weapon); text(e.rcDist, Math.round(n.dist) + ' 公尺')
    const is = S.contacts.some((c) => c.peer === n.peer && c.status === 'friend'), sent = asked.has(n.peer)
    text(e.rcAdd, is ? '已是好友' : sent ? '已送出' : '加好友'); attr(e.rcAdd, 'disabled', is || sent ? '' : null)
  }
  function paint() {
    if (!win.isOpen) return
    look()
    const all = friends(), on = all.filter((c) => c.online), off = all.filter((c) => !c.online)
    const inc = S.contacts.filter((c) => c.status === 'incoming'), out = S.contacts.filter((c) => c.status === 'outgoing')
    const c = current()
    if (tab === 'f' && !c && !adding) { cur = all[0]?.id || ''; adding = !cur; if (cur) enter() }
    const me = current(), hold = list.matches(':hover')
    text(win.count, on.length + ' 人在線上')
    T.set(tab); T.badge('f', all.reduce((a, q) => a + (seeing(q) ? 0 : q.unread || 0), 0)); T.badge('q', inc.length)
    const show = (el, box, items, make, draw, want) => { hide(el, !want || !items.length); hide(box, !want); if (want) sync(box, items, (q) => q.id || q.handle, make, draw, hold) }
    show(L.on, boxOn, on, rowF, paintFriend, tab === 'f'); show(L.off, boxOff, off, rowF, paintFriend, tab === 'f')
    show(L.in, boxIn, inc, rowIn, (e, q) => paintPerson(e, q, ''), tab === 'q'); show(L.out, boxOut, out, rowOut, (e, q) => paintPerson(e, q, ''), tab === 'q')
    show(L.b, boxB, S.blocked.map((handle) => ({ handle })), rowB, (e, q) => { paintPerson(e, q, ''); flag(e, 'off', true) }, tab === 'b')
    const none = tab === 'f' ? !all.length && '還沒有好友' : tab === 'q' ? !inc.length && !out.length && '沒有新的邀請' : !S.blocked.length && '沒有封鎖任何人'
    hide(L.note, !none); text(L.note, none || '')
    hide(L.add, tab === 'b' || !S.linked); flag(L.add, 'on', adding)
    // 右側：私訊、加好友、或訪客說明
    const pane = adding || !me ? 'add' : 'chat'
    hide(chat, pane !== 'chat'); hide(addIn, pane !== 'add' || !S.linked); hide(guest, pane !== 'add' || S.linked)
    if (pane === 'add' && S.linked) {
      text(code, showCode(S.code) || NONE)
      const near = nearby().filter((n) => Number.isFinite(n.dist) && n.dist <= NEAR_M).slice(0, 12)
      sync(nearBox, near, (n) => n.peer, makeNear, paintNear, nearBox.matches(':hover')); hide(nearNo, near.length)
    }
    if (pane === 'chat') paintChat(me)
    hide(sure, !ask)
    text(foot, msg || '其他玩家看不到你的私訊。請不要傳密碼或個人資料。'); flag(foot, 'say', msg)
  }
  function paintChat(c) {
    const n = info(c), t = talk.get(c.id) || { list: [], wait: [] }
    flag(chat, 'off', !c.online)
    setFace(H.pic, n.look); text(H.name, n.name)
    text(H.sub, c.online ? `等級 ${num(n.lv)}・${weaponName(n.weapon)}・${n.region || NONE}` : c.online === false ? '離線' : NONE)
    hide(H.invite, !c.online); hide(pop, !menu); attr(H.more, 'aria-expanded', menu)
    attr(field, 'placeholder', '傳訊息給' + n.name)
    const rows = [...withTimes(t.list), ...t.wait.map((q) => ({ k: 'w' + q.id, body: q.body, mine: true, going: true }))]
    const bottom = log.rcId !== c.id || log.scrollHeight - log.scrollTop - log.clientHeight < 40, tail = rows.at(-1)?.k
    log.rcId = c.id
    sync(log, rows, (q) => c.id + q.k, (q) => (q.time ? h('time') : h('div', { class: 'ms' + (q.mine ? ' me' : '') })), (e, q) => { text(e, q.time || q.body); flag(e, 'going', q.going) })
    if (bottom && log.rcTail !== c.id + tail) log.scrollTop = 1e6
    log.rcTail = c.id + tail
    hide(empty, rows.length); text(empty, t.ready ? '還沒有訊息，打個招呼吧' : t.bad ? '讀不到訊息，請稍後再試' : '讀取中…')
    const last = t.list.at(-1)
    hide(wait, c.online !== false || !last?.mine || last.seen || !!t.wait.length)
    count()
  }
  function count() { const n = [...field.value].length; hide(left120, n < 100); text(left120, n + ' / ' + MAX_TEXT) }

  /* ===== 對話 ===== */
  const room = (c) => { let t = talk.get(c.id); if (!t) talk.set(c.id, (t = { list: [], wait: [], ready: false, turn: 0 })); return t }
  async function load(c) {
    const t = room(c), turn = ++t.turn, r = await F().history(c)
    if (turn !== t.turn || talk.get(c.id) !== t) return null   // 中途登出、刪除或又讀了一次
    if (r.ok) { t.list = Array.isArray(r.messages) ? r.messages : []; t.ready = true; t.bad = false } else if (!t.ready) t.bad = true
    return r.ok ? t : null
  }
  async function seen(c) {
    const t = room(c), top = t.list.at(-1)?.seq
    const now = S.contacts.find((q) => q.id === c.id)
    if (!top || !now?.unread || t.reading || !seeing(c)) return
    t.reading = true
    try { await F().read(now, top) } finally { t.reading = false }
  }
  async function enter() {
    const c = current()
    if (!c) return
    if (await load(c)) { mark(c); await seen(c) }
    paint()
  }
  const mark = (c) => { const top = room(c).list.at(-1)?.seq; if (top) told.set(c.id, Math.max(told.get(c.id) || 0, top)) }
  const chatLine = (name, body, me) => dispatchEvent(new CustomEvent('rc:chat', { detail: { name, text: body, me, pm: true } }))
  let sendId = 0
  async function send(body) {
    const c = current()
    if (!c) return
    const t = room(c), one = { id: ++sendId, body }
    t.wait.push(one); paint(); log.scrollTop = 1e6
    const r = await F().send(c, body)
    if (r.ok) { chatLine('你對 ' + info(c).name + ' 悄悄說', body, true); await load(c); mark(c) }
    t.wait = t.wait.filter((q) => q !== one)
    if (!r.ok) { say(failText(r, 'send')); if (c.id === cur && !field.value) field.value = body }   // 沒送出就把字還給他
    paint()
  }

  /* ===== 收到私訊 ===== */
  const cardPic = face(), cardB = h('b'), cardP = h('p'), cardS = h('small'), whisper = h('button', { id: 'rcWhisper', type: 'button', hidden: true }, cardPic, h('span', null, cardB, cardP, cardS))
  document.body.append(whisper)
  let cardT = 0
  function card(id, name, body, lookCode, go = 'f') {
    whisper.rcId = id; whisper.rcGo = go
    setFace(cardPic, lookCode); text(cardB, name); text(cardP, body)
    const k = keyLabel(); text(cardS, touch || !k || k === NONE ? '' : '按 ' + k + ' 打開')
    const mm = document.querySelector('#mm:not(.big)')?.getBoundingClientRect()
    cssVar(whisper, '--right', mm?.width && mm.left > innerWidth / 2 && !touch ? Math.round(innerWidth - mm.left + 12) + 'px' : '16px')
    hide(whisper, false); whisper.style.animation = 'none'; void whisper.offsetWidth; whisper.style.animation = ''
    clearTimeout(cardT); cardT = setTimeout(hideCard, 6000)
  }
  function hideCard() { clearTimeout(cardT); hide(whisper, true) }
  whisper.addEventListener('click', () => {
    const { rcId: id, rcGo: go } = whisper
    win.open(true)
    if (!win.isOpen) return
    tab = go; adding = go === 'q'
    if (id) cur = id
    enter(); paint()
  })
  for (const k of ['pointerdown', 'mousedown', 'click', 'wheel']) whisper.addEventListener(k, (e) => e.stopPropagation())
  async function arrive(c) {
    if (seeing(c)) { if (await load(c)) { mark(c); await seen(c) } return paint() }
    if (!(await load(c))) return
    const from = told.get(c.id) || 0, fresh = room(c).list.filter((m) => !m.mine && !m.seen && m.seq > from).slice(-5)
    mark(c)
    if (!fresh.length) return
    look()
    const n = info(c)
    for (const m of fresh) chatLine(n.name + ' 悄悄說', m.body, false)
    if (!seeing(c)) card(c.id, n.name, fresh.at(-1).body, n.look)
    paint()
  }
  function take(next) {
    const was = before
    S = next
    if (touchB) hide(touchB, !S.enabled)
    if (!S.enabled) {   // 登出或資料庫沒裝：收乾淨，不留上一個人的對話
      before = null; talk.clear(); told.clear(); asked.clear(); cur = ''; field.value = ''; hideCard()
      return win.open(false)
    }
    before = S.contacts
    const live = new Set(S.contacts.map((c) => c.id))
    for (const id of talk.keys()) if (!live.has(id)) talk.delete(id)
    look()
    if (!was) {
      const c = arrange(S.contacts).filter((q) => q.unread > 0), n = c.reduce((a, q) => a + q.unread, 0)
      if (n) card(c[0].id, info(c[0]).name, '你有 ' + n + ' 則未讀私訊', info(c[0]).look)
    } else {
      for (const c of arrivals(was, S.contacts)) arrive(c)
      const old = new Set(was.map((c) => c.id + c.status))
      const inc = S.contacts.find((c) => c.status === 'incoming' && !old.has(c.id + 'incoming'))
      if (inc && !win.isOpen) card('', info(inc).name, '想加你好友', info(inc).look, 'q')
      for (const c of S.contacts) if (c.status === 'friend' && old.has(c.id + 'outgoing')) toast('你和 ' + info(c).name + ' 成為好友了')
    }
    paint()
  }

  /* ===== 操作 ===== */
  async function act(kind, c, row) {
    const n = c && info(c).name
    if (kind === 'add') { adding = !adding || !current(); ask = null; if (tab === 'b') tab = 'f' }
    else if (kind === 'copy') {
      let ok = false
      try { await navigator.clipboard.writeText(S.code || ''); ok = true } catch {}
      if (!ok) getSelection()?.selectAllChildren(code)
      say(ok ? '已複製好友碼' : '請按 Ctrl+C 複製好友碼')
    } else if (kind === 'more') menu = !menu
    else if (kind === 'ask-remove' || kind === 'ask-block') {
      menu = false; ask = { op: kind.slice(4), c }
      const del = ask.op === 'remove'
      text(askT, (del ? '刪除好友 ' : '封鎖 ') + n + '？'); text(askY, del ? '確定刪除' : '確定封鎖')
      text(askP, del ? '你們的私訊會一起刪掉，不能復原。' : '你們不再是好友，私訊會一起刪掉。對方不能再傳訊息或邀請你。')
    } else if (kind === 'no') ask = null
    else if (kind === 'yes') {
      const q = ask
      ask = null; paint()
      const r = await F()[q.op](q.c), who = info(q.c).name
      say(r.ok ? (q.op === 'remove' ? '已刪除好友 ' : '已封鎖 ') + who : failText(r))
    } else if (kind === 'invite') {
      const r = await F().invite(c)
      say(r.msg || (r.ok ? '已邀請 ' + n : failText(r, 'invite')))
    } else if (kind === 'accept' || kind === 'decline') {
      row.querySelectorAll('button').forEach((b) => { b.disabled = true })
      const r = await F()[kind](c)
      row.querySelectorAll('button').forEach((b) => { b.disabled = false })
      if (r.ok && kind === 'accept') { cur = c.id; tab = 'f'; adding = false; look(); enter(); say('你和 ' + info(c).name + ' 成為好友了') } else say(r.ok ? '已婉拒' : failText(r))
    } else if (kind === 'unblock') { const r = await F().unblock(row.rcHandle); say(r.ok ? '已解除封鎖 ' + info({ handle: row.rcHandle }).name : failText(r)) }
    paint()
  }
  async function add(who, person) {
    const had = new Set(S.contacts.map((c) => c.handle)), r = await F().add(who)
    if (r.ok) {
      if (person) { asked.add(person.peer); const c = S.contacts.find((q) => !had.has(q.handle) && q.status === 'outgoing'); if (c) learn(c.handle, person) } else codeF.value = ''
      say(person ? '已送出好友邀請給 ' + person.name : '已送出好友邀請')
    } else say(failText(r, 'add'))
    paint()
  }
  win.root.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (menu && !e.target.closest('.pop,.mo')) { menu = false; paint() }
    if (!b || b.disabled) return
    const row = b.closest('.fr'), kind = b.dataset.act
    if (b.dataset.peer) { const n = nearby().find((q) => q.peer === b.dataset.peer); if (n) { b.disabled = true; add({ peer: n.peer }, n).finally(() => { b.disabled = false; paint() }) } return }
    if (kind) return void act(kind, row ? S.contacts.find((c) => c.id === row.rcId) : current(), row)
    if (row?.rcId) { if (cur !== row.rcId) field.value = ''; cur = row.rcId; adding = false; ask = null; enter(); paint() }
  })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const v = short(field.value.trim())
    if (!v) return
    field.value = ''; field.focus(); send(v)
  })
  field.addEventListener('input', (e) => { if (!e.isComposing && [...field.value].length > MAX_TEXT) field.value = short(field.value); count() })
  codeForm.addEventListener('submit', (e) => {
    e.preventDefault()
    const v = cleanCode(codeF.value)
    if (v.length !== 12) say('好友碼是 12 個英文字母或數字')
    else if (v === S.code) say('這是你自己的好友碼')
    else return void add(v)
    paint()
  })
  // 和外面的聊天一樣，按 Enter 就開始打字
  win.root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.target.closest('button,input') && !chat.hidden) { e.preventDefault(); field.focus() } })
  let touchB = null
  if (touch) document.body.append((touchB = h('button', { id: 'rcFriendOpen', type: 'button', hidden: true, onclick: () => win.open() }, '好友')))

  // 多人模組比介面晚載入，等到了再接上
  let off = null
  const hook = setInterval(() => { if (F()?.subscribe) { clearInterval(hook); off = F().subscribe(take) } }, 500)
  if (F()?.subscribe) { clearInterval(hook); off = F().subscribe(take) }
  setInterval(() => { if (win.isOpen && !document.hidden) paint() }, 1000)
  addEventListener('rc:avatar', () => { look(); paint() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden && win.isOpen) enter() })

  return {
    toggle: () => win.open(), open: () => win.open(true), close: () => win.open(false), refresh: paint,
    get isOpen() { return win.isOpen }, get enabled() { return S.enabled }, stop() { clearInterval(hook); off?.() },
  }
}
