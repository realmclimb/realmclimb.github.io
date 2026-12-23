/* 進不了遊戲的三條路（12-23 Astra 第八串）：帳號程式載不到、舊訪客憑證失效、登入了卻讀不到雲端角色。
   正式的 account.mjs ＋ 從 index.html 取出的標題放行程式，登入元件與雲端是假的。時間由測試撥動。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as sb from '../../js/sb/client.js'
import { startAccount } from './account.mjs'
import { contents, kindOf, pastList, pastDrop, roomFor, SPARE, stash } from './backup.mjs'
import { fnv } from './progress.mjs'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)))
const gateSource = cut('const accountReady=', 'function titleGate(')
const SLOW = +(/stuck\(\)\},(\d+)\)/.exec(gateSource)?.[1] || 8000)   // 一直沒有回應時，多久讓人先玩
const A = 'aaaa', B = 'bbbb', AUTH = 'dengjie-sb-auth'
const HERO = { rc_cid: 'ca', rc_name: '旅人', rc_look: 'e30=', rc_grow: '{"lv":3}', rc_inv_ca: '背包' }
const SYNC = { mp_sv: '5', mp_svc: '5', mp_svh: 'h5' }
const guest = id => ({ id, is_anonymous: true, identities: [] })
const member = id => ({ id, is_anonymous: false, identities: [{ provider: 'google', identity_data: { full_name: '艾柏' } }] })
const auth = (user, expired = false) => JSON.stringify({ access_token: 't', refresh_token: 'r-' + user.id, expired, user })
const CLOUD = { map1: { v: 2, sv: 9, t: 9, cid: 'cb', dev: 'x', ls: { rc_cid: 'cb', rc_name: '雲端', rc_look: 'e30=', rc_grow: '{"lv":8}' } } }

// account.mjs 會一直等另一個分頁寫入新憑證：測試結束就不必等它。等六秒的那次縮短
const interval = globalThis.setInterval, timeout = globalThis.setTimeout
globalThis.setInterval = (...a) => { const t = interval(...a); t.unref?.(); return t }
globalThis.setTimeout = (f, ms, ...a) => timeout(f, ms === 6000 ? 3 : ms, ...a)

class Store {
  constructor(init = {}) { this.m = new Map(Object.entries(init)) }
  get length() { return this.m.size }
  key(i) { return [...this.m.keys()][i] ?? null }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null }
  // fuse＝再寫幾次之後分頁就被關掉（之後什麼都寫不進去）；ops＝寫了幾次
  step() { if (this.fuse === 0) throw Error('分頁已關閉'); if (this.fuse > 0) this.fuse--; this.ops = (this.ops || 0) + 1 }
  setItem(k, v) { this.step(); this.m.set(k, String(v)) }
  removeItem(k) { this.step(); this.m.delete(k) }
}
const flush = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r)) }

/* server：account（帳號程式 ok／404）、token（換憑證 ok 或錯誤代碼）、row（雲端存檔）、get（player_get ok／cut／hang） */
function open(t, local, server = {}) {
  const S = Object.assign({ account: 'ok', token: 'ok', row: CLOUD, get: 'ok', imports: [], tokens: 0, signups: 0, reloads: 0, asked: [] }, server)
  const store = Object.assign(new Store(local), { fuse: server.fuse }), session = new Store(), els = {}, wins = {}
  // 選擇視窗：S.pick(按鈕文字們) 回傳要按第幾個，-1 是取消。createElement 只有它會用到
  const dialog = els.accountChoice = { p: {}, sw: { value: 'switch' }, more: [], returnValue: '', querySelector: q => q === 'p' ? dialog.p : q === 'form' ? form : dialog.sw,
    showModal() { if (dialog.more.length) S.asked.push(dialog.more.map(b => b.textContent)); const n = dialog.more.length ? (S.pick || (() => -1))(S.asked.at(-1)) : -1; dialog.returnValue = n < 0 ? S.yes && !dialog.more.length ? 'switch' : '' : dialog.more[n].value; queueMicrotask(() => dialog.onclose()) } }
  const form = { querySelector: () => dialog.sw, appendChild: b => dialog.more.push(b) }
  const el = id => els[id] ||= { id, hidden: ['googleLogin', 'bNew', 'googleLogout', 'accountRetry'].includes(id), disabled: ['bStart', 'bNew'].includes(id), textContent: id === 'bStart' ? '開始試玩（訪客）' : '', remove() {} }
  const listeners = [], tell = (ev, s) => listeners.forEach(f => f(ev, s))
  const swap = async rt => {   // 登入元件換憑證：伺服器拒絕時自己把手上那份刪掉
    S.tokens++
    if (S.token === 'ok') { const s = JSON.parse(auth({ ...(S.who || guest(rt.slice(2))) })); store.setItem(AUTH, JSON.stringify(s)); tell('TOKEN_REFRESHED', s); return { data: { session: s, user: s.user }, error: null } }
    if (S.token === 'offline') return { data: { session: null, user: null }, error: { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' } }   // 斷線時元件不刪
    store.removeItem(AUTH); tell('SIGNED_OUT', null)
    return { data: { session: null, user: null }, error: { name: 'AuthApiError', status: S.token === 'over_request_rate_limit' ? 429 : 400, code: S.token } }
  }
  const client = {
    auth: {
      async getSession() {
        const s = JSON.parse(store.getItem(AUTH) || 'null')
        if (!s?.expired) return { data: { session: s }, error: null }
        const r = await swap(s.refresh_token)
        return { data: { session: r.data.session }, error: S.token === 'offline' ? r.error : null }   // 開頁時元件已經先試過一次，問的時候只剩「沒有登入」
      },
      refreshSession: s => swap(s.refresh_token),
      async signInAnonymously() { S.signups++; const s = JSON.parse(auth(guest('new'))); store.setItem(AUTH, JSON.stringify(s)); return { data: { session: s, user: s.user }, error: null } },
      async signOut() { store.removeItem(AUTH); tell('SIGNED_OUT', null); return { error: null } },
      onAuthStateChange(f) { listeners.push(f) },
    },
    async rpc() { if (S.get === 'hang') await new Promise(ok => { S.release = ok }); return S.get === 'cut' ? { data: null, error: { message: 'Failed to fetch' } } : { data: S.row, error: null } },
  }
  sb.__reset(); sb.enableMapPKCE(); sb.__setClient(client)
  let now = 0; const timers = []
  const set = (f, ms) => { const o = { at: now + ms, f }; timers.push(o); return o }, clear = o => { const i = timers.indexOf(o); if (i >= 0) timers.splice(i, 1) }
  const globals = { document: { getElementById: el, querySelectorAll: () => [], createElement: () => ({ style: {}, remove() { dialog.more.splice(dialog.more.indexOf(this), 1) } }) }, localStorage: store, sessionStorage: session, history: { replaceState() {} },
    location: { href: 'https://x/', search: '', reload() { S.reloads++ } }, addEventListener: (k, f) => { (wins[k] ||= []).push(f) }, removeEventListener() {}, dispatchEvent() {} }
  const old = {}
  for (const k in globals) { old[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: globals[k], configurable: true, writable: true }) }
  globalThis.window = globalThis; delete globalThis.RC_ENTRY; delete globalThis.RCMP
  t.after(() => { for (const k in old) old[k] ? Object.defineProperty(globalThis, k, old[k]) : delete globalThis[k] })
  const warn = console.warn; console.warn = () => {}; t.after(() => { console.warn = warn })
  // 瀏覽器會記住失敗的模組：同一個網址在這一頁不會再抓
  const known = {}, imp = async url => { if (S.account === 'hang') await new Promise(() => {}); if (!(url in known)) { S.imports.push(url); known[url] = S.account === 'ok' } if (!known[url]) throw Error('Failed to fetch dynamically imported module'); return { startAccount } }
  const ready = new Function('imp', 'localOnly', 'bootRetry', 'ccSaved', 'rcAliases', 'fetch', 'setTimeout', 'clearTimeout',
    gateSource.replaceAll('import(', 'imp(') + ';return accountReady')(imp, false, { remove() {} },
    () => !!(store.getItem('rc_look') && store.getItem('rc_name')), { imports: { './mp/account.mjs': 'account' } },
    async () => ({ ok: S.files || S.account === 'ok', headers: new Map([['Content-Type', 'text/javascript']]) }), set, clear)
  t.after(() => S.release?.())   // 真的十五秒逾時還在等，放掉它，測試才會馬上結束
  const G = { S, store, el, account: undefined, text: () => el('accountStatus').textContent,
    async wait(ms = 0) { await flush(); const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const o = timers[0]; if (!o || o.at > end) break; timers.shift(); now = o.at; o.f(); await flush() } now = end; await flush() },
    can: () => !el('bStart').disabled && typeof el('bStart').onclick === 'function' || !!G.account }
  ready.then(a => { G.account = a })
  return G
}

test('帳號程式 404：第一次來的人能開始，不會被另外建立身分', async t => {
  const g = open(t, {}, { account: 404 })
  await g.wait(1000)
  assert.ok(g.can()); assert.equal(g.el('bStart').textContent, '開始試玩（訪客）')
  g.el('bStart').onclick(); await g.wait()
  assert.ok(g.account.local && g.account.go && window.RC_ENTRY); assert.equal(g.S.signups, 0)
})
test('帳號程式 404：老玩家能繼續，本機進度一個字都不動', async t => {
  const local = { ...HERO, ...SYNC, 'realm.map.owner': A, mp_uid: A, [AUTH]: auth(guest(A)) }, g = open(t, local, { account: 404 })
  await g.wait(1000)
  assert.ok(g.can()); assert.equal(g.el('bStart').textContent, '繼續冒險'); assert.match(g.el('ttlS').textContent, /旅人/)
  g.el('bStart').onclick(); await g.wait(120000)
  assert.ok(g.account.local); assert.deepEqual(Object.fromEntries(g.store.m), local); assert.equal(g.S.signups, 0)
})
test('帳號程式只是一時載不到：換網址重抓，恢復後自動接上，玩家不用做任何事', async t => {
  const g = open(t, { ...HERO, ...SYNC, 'realm.map.owner': A, [AUTH]: auth(guest(A)) }, { account: 404 })
  await g.wait(1000); g.S.account = 'ok'; await g.wait(6000)
  assert.ok(g.account && !g.account.local && !window.RC_ENTRY); assert.ok(g.el('accountRetry').hidden)
  assert.equal(new Set(g.S.imports).size, g.S.imports.length)   // 每次重試都是新網址
})
test('一直沒有回應（帳號程式、讀雲端角色）：十秒內就能先玩', async t => {
  for (const server of [{ account: 'hang' }, { get: 'hang' }]) {
    const g = open(t, { ...HERO, 'realm.map.owner': A, [AUTH]: auth(member(B)) }, server)
    await g.wait(SLOW - 100); assert.ok(!g.can()); await g.wait(200); assert.ok(SLOW <= 10000 && g.can())
  }
})
test('檔案都拿得到、這一頁卻載不進來（瀏覽器記住失敗）：整頁重新載入一次，不會一直重整', async t => {
  const g = open(t, {}, { account: 404, files: true })
  await g.wait(1000); assert.equal(g.S.reloads, 1)
  await g.wait(300000); assert.equal(g.S.reloads, 1); assert.ok(g.can())
})

test('登入的帳號讀不到雲端角色：先玩這台原本的角色，不會混進帳號', async t => {
  const local = { ...HERO, ...SYNC, 'realm.map.owner': A, mp_uid: A, [AUTH]: auth(member(B)) }, g = open(t, local, { get: 'cut' })
  await g.wait(1000)
  assert.ok(g.can()); assert.match(g.text(), /已登入.*雲端角色.*不會混進帳號/)
  g.el('bStart').onclick(); await g.wait()
  assert.ok(g.account.local && window.RC_ENTRY); assert.deepEqual(Object.fromEntries(g.store.m), local)
  g.S.get = 'ok'; await g.wait(120000)   // 進了遊戲之後才讀到：這一頁不能換掉本機資料
  assert.deepEqual(Object.fromEntries(g.store.m), local)
})
test('帳號程式載不到時也分得出：這份進度是登入的人的，還是別的帳號的', async t => {
  for (const [id, user, text] of [[{ 'realm.map.owner': A }, guest(A), /接上後再存到雲端/], [{ mp_uid: A }, member(B), /不會混進帳號/], [{}, member(B), /不會混進帳號/], [{}, guest(A), /接上後再存到雲端/]]) {
    const g = open(t, { ...HERO, ...id, [AUTH]: auth(user) }, { account: 404 })
    await g.wait(1000); assert.match(g.text(), text)
  }
})
test('登入的帳號讀不到雲端角色：還在標題就自己恢復，原本的角色留備份', async t => {
  const g = open(t, { ...HERO, ...SYNC, 'realm.map.owner': A, mp_uid: A, [AUTH]: auth(member(B)) }, { get: 'cut' })
  await g.wait(1000); g.S.get = 'ok'; await g.wait(6000)
  assert.ok(g.account.linked && !g.account.local); assert.equal(g.store.getItem('rc_name'), '雲端'); assert.equal(g.store.getItem('realm.map.owner'), B)
  assert.equal(JSON.parse(g.store.getItem('realm.map.local.' + A)).rc_inv_ca, '背包')
})
test('正在讀雲端角色時玩家等不及先玩了：遲來的回應不能換掉本機資料', async t => {
  const local = { ...HERO, 'realm.map.owner': A, [AUTH]: auth(member(B)) }, g = open(t, local, { get: 'hang' })
  await g.wait(SLOW + 1000); g.el('bStart').onclick(); await g.wait()
  g.S.release(); await g.wait(1000)
  assert.deepEqual(Object.fromEntries(g.store.m), local); assert.ok(g.account.local)
})
test('登入中、這台沒有角色：不能當成新訪客從頭開始；讀到雲端後自動放行', async t => {
  for (const extra of [{}, { 'realm.map.owner': A }]) {
    const g = open(t, { ...extra, [AUTH]: auth(member(B)) }, { get: 'cut' })
    await g.wait(60000)
    assert.ok(!g.can() && g.el('bStart').disabled); assert.match(g.text(), /自動重試/)
    g.S.get = 'ok'; await g.wait(61000)
    assert.equal(g.store.getItem('rc_name'), '雲端'); assert.equal(g.S.signups, 0)
  }
})
test('換帳號、登出做到一半：不讓人先玩，免得兩份進度混在一起', async t => {
  for (const [k, account] of [['realm.map.switch', 'ok'], ['realm.map.signout', 404]]) {
    const g = open(t, { ...HERO, 'realm.map.owner': A, [k]: B, [AUTH]: auth(member(B)) }, { get: 'cut', account })
    await g.wait(20000); assert.ok(!g.can(), k)
  }
})

test('舊訪客憑證失效：能繼續玩，進度與版本記號都在，也不會另建身分', async t => {
  for (const id of [{ mp_uid: A }, { 'realm.map.owner': A, mp_uid: A }]) for (const token of ['refresh_token_not_found', 'over_request_rate_limit', '沒有憑證']) {
    const local = { ...HERO, ...SYNC, ...id }, g = open(t, token === '沒有憑證' ? local : { ...local, [AUTH]: auth(guest(A), true) }, { token })
    await g.wait(1000)
    assert.ok(g.account?.local && window.RC_ENTRY, token); assert.match(g.text(), token === 'over_request_rate_limit' ? /連不上.*先用這台電腦/ : /登入已失效.*繼續玩/); assert.ok(!g.el('googleLogin').hidden)
    for (const k in local) assert.equal(g.store.getItem(k), local[k], k)
    assert.equal(g.S.signups, 0)
  }
})
test('憑證只有這台有：伺服器忙而被元件刪掉的那份，下次開遊戲放回去再試，恢復就接上', async t => {
  const first = open(t, { ...HERO, ...SYNC, 'realm.map.owner': A, [AUTH]: auth(guest(A), true) }, { token: 'over_request_rate_limit' })
  await first.wait(1000); assert.ok(first.account.local); assert.equal(JSON.parse(first.store.getItem(AUTH) || first.store.getItem('realm.map.auth')).user.id, A)
  const next = open(t, Object.fromEntries(first.store.m)); await next.wait(1000)
  assert.ok(next.account && !next.account.local); assert.equal(JSON.parse(next.store.getItem(AUTH)).user.id, A); assert.equal(next.store.getItem('realm.map.auth'), null)
})
test('留著的憑證只給原主：登出、換了擁有者就不放回去', async t => {
  const kept = { 'realm.map.auth': auth(guest(A)) }
  const out = open(t, { ...HERO, ...kept, 'realm.map.owner': A, 'realm.map.signout': A }); await out.wait(1000)
  assert.equal(out.store.getItem('realm.map.auth'), null); assert.equal(out.store.getItem(AUTH), null); assert.ok(!out.account.local)
  const other = open(t, { ...HERO, ...kept, 'realm.map.owner': B }); await other.wait(1000)
  assert.equal(other.store.getItem(AUTH), null); assert.ok(other.account.local)
})
test('憑證失效又沒有角色：訪客從頭開始、舊身分的記號不帶過去；登入過 Google 的要重新登入', async t => {
  const g = open(t, { ...SYNC, rc_qual: 'low', 'realm.map.owner': A, mp_uid: A, [AUTH]: auth(guest(A), true) }, { token: 'refresh_token_not_found' })
  await g.wait(1000); assert.ok(g.account && !g.account.local)
  for (const k of ['realm.map.owner', 'mp_uid', 'mp_sv', 'mp_svc', 'mp_svh']) assert.equal(g.store.getItem(k), null, k)
  assert.equal(g.store.getItem('rc_qual'), 'low')
  const m = open(t, { 'realm.map.owner': B, [AUTH]: auth(member(B), true) }, { token: 'refresh_token_not_found' })
  await m.wait(20000); assert.ok(!m.can()); assert.match(m.text(), /請重新登入/); assert.ok(!m.el('googleLogin').hidden)
})
test('另一個分頁搶先換了憑證：不說失效、不重送用過的；等得到就接上，等不到先玩', async t => {
  const local = { ...HERO, ...SYNC, 'realm.map.owner': A, [AUTH]: auth(guest(A), true) }
  const g = open(t, local, { token: 'refresh_token_already_used' }); await g.wait(1000); await new Promise(r => timeout(r, 30)); await g.wait(1)
  assert.ok(g.account.local); assert.match(g.text(), /^另一個分頁可能正在更新登入狀態/); assert.equal(window.RC_ENTRY.used, 'r-' + A); assert.equal(g.S.signups, 0)
  assert.equal(JSON.parse(g.store.getItem(AUTH)).refresh_token, 'r-' + A)   // 舊的還放著：另一頁要看到它在，才肯存新的
  const n = g.S.tokens; await g.wait(120000); assert.equal(g.S.tokens, n)
})
test('趁憑證讀不到時，任何模組都不能另建新訪客', async t => {
  const g = open(t, { ...HERO, 'realm.map.owner': A, [AUTH]: auth(guest(A), true) }, { token: 'refresh_token_not_found' }); await g.wait(1000)
  await assert.rejects(sb.ensureSession()); assert.equal(g.S.signups, 0); assert.equal(g.store.getItem('realm.map.owner'), A)
})
test('所有組合都守住底線：不混帳號、不丟身分、不動本機進度', async t => {
  let n = 0
  for (const token of ['ok', 'offline', 'over_request_rate_limit', 'whatever', 'refresh_token_not_found', 'refresh_token_already_used'])
    for (const owner of ['', A]) for (const who of [null, guest(A), member(A), guest(B), member(B)]) for (const character of [false, true]) for (const switching of [false, true]) for (const kind of ['', 'guest:' + A, 'google:' + A]) {
      const local = { ...character ? HERO : { rc_qual: 'low' }, ...owner ? { 'realm.map.owner': A, ...SYNC } : {}, ...switching ? { 'realm.map.switch': B } : {}, ...kind ? { 'realm.map.kind': kind } : {}, ...who ? { [AUTH]: auth(who, true) } : {} }
      const g = open(t, local, { token, who, get: 'cut' }), at = JSON.stringify({ token, owner, who, character, switching, kind }); await g.wait(500); n++
      if (token.includes('used')) { await new Promise(r => timeout(r, 12)); await g.wait(1) }
      const unsure = who?.id === A && ['offline', 'over_request_rate_limit', 'whatever', 'refresh_token_already_used'].includes(token)
      for (const k in HERO) assert.equal(g.store.getItem(k), character ? HERO[k] : null, at)   // 雲端都讀不到：本機一個字都不能動
      if (owner) assert.ok(g.store.getItem('realm.map.owner') === A || !character && !unsure, at)
      if (owner && (character || unsure)) assert.equal(g.S.signups, 0, at)
      if (switching) assert.ok(!g.can(), at)
      if (owner === A && who?.id === A && character) assert.ok(switching || g.can(), at)
      if (owner === A && who?.id === A && (character || unsure) && !switching) assert.equal(JSON.parse(g.store.getItem(AUTH) || g.store.getItem('realm.map.auth')).user.id, A, at)   // 憑證還留著
      if (g.account && !g.account.local && owner && character) assert.ok(who?.id === A && token === 'ok', at)   // 直接接雲端只限原主
    }
  assert.ok(n >= 700, String(n))
})
test('一切正常時和原本一樣：不多問、不多寫、不留憑證副本', async t => {
  const local = { ...HERO, ...SYNC, 'realm.map.owner': A, mp_uid: A, [AUTH]: auth(guest(A)) }, g = open(t, local)
  await g.wait(1000)
  assert.ok(g.account && !g.account.local && !window.RC_ENTRY)
  assert.deepEqual(Object.fromEntries(g.store.m), { ...local, 'realm.map.kind': 'guest:' + A, mp_svo: A })   // 只多了主人的種類與存檔起點
  const fresh = open(t, {}); await fresh.wait(1000); assert.ok(fresh.account && !fresh.account.local); assert.equal(fresh.store.length, 0)
})

/* 12-23 Astra 第二輪 P1：切換帳號、登出時，還沒上雲的進度只剩這台的備份。切回來要接得上，任何時候都不能被較舊的蓋掉 */
const LOCALS = 'realm.map.local.'
const save = (lv, cid = 'ca') => ({ rc_cid: cid, rc_name: '甲' + cid, rc_look: 'e30=', rc_grow: '{"lv":' + lv + '}' })
const cloudOf = (sv, lv, cid = 'ca') => ({ map1: { v: 2, sv, t: sv, cid, dev: 'x', ls: save(lv, cid) } })
// 從雲端第 sv 版（synced 級）玩到 lv 級、還沒上雲
const played = (sv, synced, lv, cid = 'ca') => ({ ...save(lv, cid), mp_sv: String(sv), mp_svc: String(sv), mp_svh: fnv(JSON.stringify(contents(save(synced)))), mp_uid: A })
const level = store => JSON.parse(store.getItem('rc_grow')).lv
const past = g => JSON.parse(g.store.getItem('realm.map.past.' + A)).map(x => JSON.parse(x.raw))
const copies = (g, id = A) => [...g.store.m].filter(([k]) => k.startsWith(LOCALS + id)).map(([, v]) => JSON.parse(JSON.parse(v).rc_grow).lv)
const asUser = (g, user) => ({ ...Object.fromEntries(g.store.m), [AUTH]: auth(user) })
async function to(t, data, user, row, server = {}) { const g = open(t, { ...data, [AUTH]: auth(user) }, { row, ...server }); await g.wait(1000); return g }

test('甲離線玩到四級、切到乙、切回甲：用四級接續並且會補存；再切來切去備份不會被三級蓋掉', async t => {
  let g = await to(t, { ...played(5, 3, 4), 'realm.map.owner': A }, member(B), CLOUD)
  assert.equal(g.store.getItem('rc_name'), '雲端'); assert.deepEqual(copies(g), [4])
  g = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3))
  assert.equal(level(g.store), 4); assert.equal(g.S.asked.length, 0); assert.match(g.text(), /已接回/)
  assert.ok(+g.store.getItem('mp_sv') > 5); assert.equal(g.store.getItem('mp_svc'), '5'); assert.equal(g.store.getItem('mp_uid'), A)   // 會補送、依據第 5 版
  g = await to(t, asUser(g, member(B)), member(B), CLOUD); assert.deepEqual(copies(g), [4])
  g = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3)); assert.equal(level(g.store), 4)
})
test('已經中招的人（目前是雲端三級、備份是四級）：切走時不蓋掉四級，切回來就接上', async t => {
  let g = await to(t, { ...played(5, 3, 3), 'realm.map.owner': A, [LOCALS + A]: JSON.stringify(played(5, 3, 4)) }, member(B), CLOUD)
  assert.deepEqual(copies(g), [4])
  g = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3)); assert.equal(level(g.store), 4)
})
test('登出版本：沒上雲的四級，登出、當訪客、再登入都接得上；登出兩次也只有一份', async t => {
  let g = open(t, { ...played(5, 3, 4), 'realm.map.owner': A, 'realm.map.signout': A, [AUTH]: auth(member(A)) }); await g.wait(1000)
  assert.deepEqual(copies(g), [4]); assert.equal(g.store.getItem('rc_name'), null)
  g = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3)); assert.equal(level(g.store), 4)
  g = open(t, { ...asUser(g, member(A)), 'realm.map.signout': A }); await g.wait(1000); assert.deepEqual(copies(g), [4])
  g = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3)); assert.equal(level(g.store), 4)
})
test('標題按登出時先備份一次、重新整理後又備份一次：同一段進度只留最新的一份', async t => {
  const g = await to(t, { ...played(5, 3, 4), 'realm.map.owner': A }, member(A), cloudOf(5, 3))
  g.S.pick = undefined
  const { stash } = await import('./backup.mjs'), local = () => Object.fromEntries([...g.store.m].filter(([k]) => /^(rc_|mp_)/.test(k)))
  stash(g.store, A, local()); g.store.setItem('rc_grow', '{"lv":5}'); stash(g.store, A, local())
  assert.deepEqual(copies(g), [5])
})
const fork = { 'realm.map.owner': B, ...save(8, 'cb'), mp_sv: '9', mp_svc: '9', mp_svh: fnv(JSON.stringify(contents(save(8, 'cb')))), [LOCALS + A]: JSON.stringify(played(5, 3, 4)) }
test('兩邊各有新進度：讓玩家看到兩邊再選；選哪一份就用哪一份，另一份留著', async t => {
  let g = await to(t, fork, member(A), cloudOf(7, 6), { pick: () => 0 })
  assert.equal(g.S.asked.length, 1); assert.match(g.S.asked[0][0], /雲端.*6 級/); assert.match(g.S.asked[0][1], /這台電腦.*4 級/)
  assert.equal(level(g.store), 6); assert.deepEqual(copies(g), [])
  assert.equal(JSON.parse(past(g)[0].rc_grow).lv, 4)
  g = await to(t, fork, member(A), cloudOf(7, 6), { pick: () => 1 })
  assert.equal(level(g.store), 4); assert.equal(g.store.getItem('mp_svc'), '7'); assert.ok(+g.store.getItem('mp_sv') > 7); assert.equal(g.store.getItem('mp_pick'), '7')
  assert.equal(JSON.parse(past(g)[0].rc_grow).lv, 6)
})
test('選擇時取消：不能開始、不會變成先玩，本機、備份、雲端都沒動；再選一次就能繼續', async t => {
  const g = await to(t, fork, member(A), cloudOf(7, 6)), before = JSON.stringify([...g.store.m].filter(([k]) => k !== AUTH))
  await g.wait(60000)
  assert.ok(!g.account); assert.match(g.text(), /還沒選擇/); assert.equal(g.S.asked.length, 1)
  assert.equal(before, JSON.stringify([...g.store.m].filter(([k]) => k !== AUTH))); assert.deepEqual(copies(g), [4]); assert.equal(g.store.getItem('realm.map.owner'), B)
  g.S.pick = () => 1; g.el('bStart').onclick(); await g.wait(); assert.equal(level(g.store), 4); assert.ok(g.account)
})
test('選擇期間另一個分頁換了帳號：照舊畫面的選擇不算，不動任何一份', async t => {
  const g = await to(t, fork, member(A), cloudOf(7, 6))
  g.S.pick = () => { g.store.setItem('realm.map.owner', 'cccc'); return 0 }
  g.el('bStart').onclick(); await g.wait(); assert.ok(!g.account); assert.deepEqual(copies(g), [4]); assert.equal(g.store.getItem('rc_cid'), 'cb')
})
test('重新創角、換過角色、基準不明、備份別的帳號的記號：都不自動決定', async t => {
  for (const [name, copy, row] of [['這台重新創角', played(5, 3, 1, 'cn'), cloudOf(5, 3)], ['別台重新創角', played(5, 3, 4), cloudOf(8, 1, 'cz')],
    ['沒有基準', { ...save(4) }, cloudOf(5, 3)], ['記號是別人的', { ...played(5, 3, 4), mp_uid: B }, cloudOf(5, 3)], ['雲端版本倒退', played(5, 3, 4), cloudOf(4, 2)]]) {
    const g = await to(t, { ...fork, [LOCALS + A]: JSON.stringify(copy) }, member(A), row)
    assert.equal(g.S.asked.length, 1, name); assert.ok(!g.account, name); assert.equal(JSON.stringify(copy), g.store.getItem(LOCALS + A), name)
  }
})
test('備份早就在雲端：照常讀雲端，不多問；雲端沒有存檔就用備份', async t => {
  let g = await to(t, { ...fork, [LOCALS + A]: JSON.stringify(played(5, 3, 3)) }, member(A), cloudOf(9, 8)); assert.equal(level(g.store), 8); assert.equal(g.S.asked.length, 0)
  g = await to(t, { ...fork, [LOCALS + A]: JSON.stringify(played(5, 4, 4)) }, member(A), cloudOf(6, 4)); assert.equal(g.S.asked.length, 0)
  g = await to(t, fork, member(A), {}); assert.equal(level(g.store), 4); assert.equal(g.S.asked.length, 0)
})
test('兩份都沒上雲（舊版留下的）：各放一份，切回來三選一；空間不足就不換帳號', async t => {
  const now = { ...played(5, 3, 7), 'realm.map.owner': A, [LOCALS + A]: JSON.stringify(played(5, 3, 4)) }
  let g = await to(t, now, member(B), CLOUD); assert.deepEqual(copies(g).sort(), [4, 7])
  g = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3), { pick: list => list.findIndex(x => x.includes('7 級')) })
  assert.equal(g.S.asked[0].length, 3); assert.equal(level(g.store), 7); assert.deepEqual(copies(g), [])
  assert.equal(past(g).length, 3)
  g = open(t, { ...now, [AUTH]: auth(member(B)) }); const put = g.store.setItem.bind(g.store); g.store.setItem = (k, v) => { if (k.startsWith(LOCALS)) throw Error('滿了'); put(k, v) }
  await g.wait(20000); assert.equal(level(g.store), 7); assert.equal(g.store.getItem('realm.map.owner'), A); assert.deepEqual(copies(g), [4])
})
test('寫到一半關頁：重開照樣接回四級', async t => {
  const g = open(t, { ...fork, [AUTH]: auth(member(A)) }, { row: cloudOf(5, 3) }), put = g.store.setItem.bind(g.store); let off = false
  g.store.setItem = (k, v) => { if (off || k === 'rc_grow' && v.includes('4')) { off = true; throw Error('關頁') } put(k, v) }
  await g.wait(100); assert.ok(off); assert.deepEqual(copies(g), [4])
  const next = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3)); assert.equal(level(next.store), 4); assert.equal(next.store.getItem('realm.map.switch'), null)
})

test('殘缺、讀不懂的舊備份：原封不動留著、選擇視窗看得到；缺編號的選了就能接續', async t => {
  const { rc_cid, ...lost } = played(5, 3, 4), old = JSON.stringify({ ...lost, rc_inv_ca: '背包' })
  // 目前這份要離開：不能蓋掉任何一種認不得的原件
  for (const text of [old, '{"rc_name":', JSON.stringify({ ...save(4), rc_grow: '壞掉' }), JSON.stringify({ rc_inv_ca: '背包' }), '[]']) {
    const g = await to(t, { ...played(5, 3, 7), 'realm.map.owner': A, [LOCALS + A]: text }, member(B), CLOUD)
    assert.equal(g.store.getItem(LOCALS + A), text); assert.equal(JSON.parse(JSON.parse(g.store.getItem(LOCALS + A + '.2')).rc_grow).lv, 7)
    const back = await to(t, asUser(g, member(A)), member(A), cloudOf(5, 3))   // 取消：都在
    assert.equal(back.S.asked[0].length, 3, text); assert.equal(back.store.getItem(LOCALS + A), text)
  }
  let g = await to(t, { ...fork, [LOCALS + A]: old }, member(A), cloudOf(5, 3), { pick: () => 1 })
  assert.match(g.S.asked[0][1], /這台電腦.*4 級/); assert.equal(level(g.store), 4); assert.equal(g.store.getItem('rc_cid'), 'ca'); assert.equal(g.store.getItem('rc_inv_ca'), '背包')
  // 選了雲端：讀不懂的那份收起來，內容一個字不少
  g = await to(t, { ...fork, [LOCALS + A]: '{"rc_name":' }, member(A), cloudOf(5, 3), { pick: () => 0 })
  assert.match(g.S.asked[0][1], /讀不出來/); assert.equal(JSON.parse(g.store.getItem('realm.map.past.' + A))[0].raw, '{"rc_name":')
  // 只有設定、沒有角色的不算
  g = await to(t, { ...fork, [LOCALS + A]: '{"rc_qual":"low"}' }, member(A), cloudOf(5, 3)); assert.equal(g.S.asked.length, 0)
})
test('只有認得的純設定可以換掉；其餘每一種怪形狀都原字串保留、另開新鍵、選擇視窗看得到但不能選', async t => {
  assert.equal(kindOf({}), 'none'); assert.equal(kindOf({ rc_qual: 'low', mp_sv: '1', mp_line: 'x' }), 'none')
  const shapes = [{ rc_cid: 'ca', rc_look: 'e30=', mp_pos: '{"X":1,"Y":2}' }, { rc_cid: 'ca' }, { mp_pos: '{}' }, { mp_common: '{"ls":{}}' }, { rc_wp: '[1]' }, { rc_someday: '1' }, { v: 2, ls: save(4) }, { v: 2, sv: 5, cid: 'ca', ls: save(4), pos: null },
    { ...save(4), rc_grow: { lv: 4 } }, { ...save(4), rc_name: ['甲'] }, { ...save(4), rc_inv_ca: { gold: 1 } }, { rc_name: '甲', rc_grow: '{"lv":4}', rc_inv_x: '1', rc_inv_y: '1' }, { rc_qual: 1 },
    { ...save(4), v: 2, ls: save(4) }, { ...played(5, 3, 4), note: '別版本加的' }, { ...played(5, 3, 4), mp_guest: '旅人1' }, { ...save(4), 'realm.map.owner': A }]
  for (const shape of shapes) {
    const text = JSON.stringify(shape); assert.equal(kindOf(shape), 'odd', text)
    let g = await to(t, { ...played(5, 3, 7), 'realm.map.owner': A, [LOCALS + A]: text }, member(B), CLOUD)
    assert.equal(g.store.getItem(LOCALS + A), text); assert.ok(g.store.getItem(LOCALS + A + '.2').includes('lv'))
    g = await to(t, { ...fork, [LOCALS + A]: text }, member(A), cloudOf(5, 3))
    assert.match(g.S.asked[0][1], /讀不出來/, text); assert.equal(g.store.getItem(LOCALS + A), text)
    const forced = await to(t, { ...fork, [LOCALS + A]: text }, member(A), cloudOf(5, 3), { pick: () => 1 })   // 硬選：不換，什麼都沒動
    assert.ok(!forced.account || forced.account.go, text); assert.equal(forced.store.getItem(LOCALS + A), text); assert.equal(forced.store.getItem('rc_cid'), 'cb')
    g = await to(t, { ...fork, [LOCALS + A]: text }, member(A), cloudOf(5, 3), { pick: () => 0 })
    assert.equal(JSON.parse(g.store.getItem('realm.map.past.' + A))[0].raw, text); assert.ok(![...g.store.m.values()].some(v => v.includes('[object')))
  }
  // 缺編號、補得回來的：可以選，選了原件也還在
  const { rc_cid, ...lost } = save(4), g = await to(t, { ...fork, [LOCALS + A]: JSON.stringify(lost) }, member(A), cloudOf(5, 3), { pick: () => 1 })
  assert.equal(level(g.store), 4); assert.ok(JSON.parse(g.store.getItem('realm.map.past.' + A)).some(x => x.raw === JSON.stringify(lost)))
})
test('不管自動接回或玩家選的，原字串都一字不差搬進歷史備份；一樣的不重複、舊的不刪；放不下就留在原位', async t => {
  const text = fork[LOCALS + A], raws = g => JSON.parse(g.store.getItem('realm.map.past.' + A)).map(x => x.raw)
  let g = await to(t, fork, member(A), cloudOf(5, 3)); assert.equal(level(g.store), 4); assert.deepEqual(raws(g), [text]); assert.deepEqual(copies(g), [])
  g = await to(t, { ...fork, ['realm.map.past.' + A]: JSON.stringify([{ raw: '很久以前的' }, { raw: text }]) }, member(A), cloudOf(5, 3)); assert.deepEqual(raws(g), ['很久以前的', text])
  g = await to(t, { ...fork, ['realm.map.past.' + A]: '壞掉的歷史' }, member(A), cloudOf(5, 3)); assert.deepEqual(raws(g), [text, '壞掉的歷史'])
  g = open(t, { ...fork, [AUTH]: auth(member(A)) }, { row: cloudOf(5, 3) }); const put = g.store.setItem.bind(g.store)
  g.store.setItem = (k, v) => { if (v.includes('realm.map.past.')) throw Error('滿了'); put(k, v) }
  await g.wait(1000); assert.equal(level(g.store), 4); assert.equal(g.store.getItem(LOCALS + A), text); assert.equal(g.store.getItem('realm.map.past.' + A), null)
})
test('登出做到一半關頁、又重新登入同一個帳號：新的憑證留著，直接接回四級；舊的那次登入照樣清掉', async t => {
  const token = sid => { const s = JSON.parse(auth(member(A))); s.access_token = 'h.' + Buffer.from(JSON.stringify({ session_id: sid })).toString('base64url') + '.s'; return JSON.stringify(s) }
  for (const step of ['剛記下登出', '清到一半']) for (const [sid, stay] of [['s-new', true], ['s-old', false], [undefined, false]]) {
    const g = open(t, { ...ofA, 'realm.map.signout': A + '#s-old', [AUTH]: token('s-old') }, { row: cloudOf(5, 3), fuse: step === '清到一半' ? 9 : 0 }); await g.wait(1000)
    const next = open(t, { ...Object.fromEntries(g.store.m), [AUTH]: token(sid) }, { row: cloudOf(5, 3) }); await next.wait(1000)
    if (stay) { assert.equal(level(next.store), 4); assert.ok(next.account.linked) } else { assert.equal(next.store.getItem(AUTH), null); assert.deepEqual(copies(next), [4]); assert.equal(next.store.getItem('rc_name'), null) }
  }
})
test('舊版登出清到一半留下的殘骸：不會蓋掉完整備份，也不會變成一級補存上去', async t => {
  for (const synced of [3, 4]) {   // 四級有沒有上過雲都一樣
    const whole = played(5, synced, 4), { rc_grow, mp_svh, ...rest } = whole
    let g = open(t, { ...rest, 'realm.map.owner': A, 'realm.map.signout': A, [LOCALS + A]: JSON.stringify(whole) }); await g.wait(1000)
    assert.deepEqual(copies(g), [4])
    g = await to(t, asUser(g, member(A)), member(A), cloudOf(5, synced)); assert.equal(level(g.store), 4)
  }
})

/* 步驟表（backup.mjs 開頭）逐步切斷：在每一次寫入前關頁，重開時再在每一次寫入前關頁，第三次才讓它做完。 */
const ofA = { ...played(5, 3, 4), rc_inv_ca: '背包', rc_quest_act1_ca: '02', 'realm.map.owner': A }
const ofB = { ...fork, rc_inv_cb: '乙的背包', [LOCALS + A]: JSON.stringify({ ...played(5, 3, 4), rc_inv_ca: '背包', rc_quest_act1_ca: '02' }) }
const FLOWS = {
  '甲換到乙': { data: ofA, user: member(B), row: CLOUD },
  '登出甲': { data: { ...ofA, 'realm.map.signout': A }, user: member(A), row: cloudOf(5, 3) },
  '乙換回甲（自動接續）': { data: ofB, user: member(A), row: cloudOf(5, 3) },
  '乙換回甲（選這台的）': { data: ofB, user: member(A), row: cloudOf(7, 6), pick: list => list.findIndex(x => x.includes('這台') && x.includes('4 級')) },
  '乙換回甲（選雲端的）': { data: ofB, user: member(A), row: cloudOf(7, 6), pick: () => 0 },
  '訪客甲換到乙，甲已有另一份備份': { data: { ...ofA, rc_grow: '{"lv":7}', [LOCALS + A]: JSON.stringify(played(5, 3, 4)) }, user: member(B), row: CLOUD },
}
const roleOf = store => JSON.stringify([...store.m].filter(([k]) => k.startsWith('rc_')).sort())
// 整個瀏覽器裡找得到的甲的四級（本機、備份、玩家沒選的、還沒做完的待辦）
const holds = (store, lv = 4) => [...store.m].some(([k, v]) => k.startsWith('realm.map.') && v.replaceAll('\\', '').includes('{"lv":' + lv + '}')) || store.getItem('rc_cid') === 'ca' && level(store) === lv
for (const [name, f] of Object.entries(FLOWS)) test('每兩步之間關頁都保得住：' + name, async t => {
  const start = async (data, fuse) => { const g = open(t, data, { row: f.row, pick: f.pick, fuse }); await g.wait(1000); return g }
  const first = { ...f.data, [AUTH]: auth(f.user) }, whole = await start(first), good = new Set([roleOf(new Store(f.data)), roleOf(whole.store)])
  const total = whole.store.ops; assert.ok(total > 5)
  const look = async (g, at) => {
    assert.ok(holds(g.store), at + '：四級不見了')
    // 這時帳號程式剛好載不到：能按開始的話，內容一定是完整的那一份，不會讓人玩半份
    const p = open(t, Object.fromEntries(g.store.m), { account: 404 }); await p.wait(1000)
    if (p.can()) assert.ok(good.has(roleOf(p.store)), at + '：讓人玩到清了一半的角色')
  }
  let cuts = 0
  for (let n = 0; n < total; n++) {
    const one = await start(first, n), left = Object.fromEntries(one.store.m)
    assert.equal(one.store.fuse, 0); await look(one, name + ' 第 ' + n + ' 步')
    for (let m = 0; ; m++) {
      const two = await start(left, m); if (two.store.fuse > 0 || two.store.ops < m) break
      if (m % 3 === 0) await look(two, name + ' 第 ' + n + '、' + m + ' 步')
      if (m > 200) assert.fail('一直做不完')
      const end = await start(Object.fromEntries(two.store.m))
      assert.equal(roleOf(end.store), roleOf(whole.store), name + ' 第 ' + n + '、' + m + ' 步之後結果不同')
      cuts++; assert.ok(holds(end.store)); assert.equal(end.store.getItem('realm.map.switch'), null); assert.equal(end.store.getItem('realm.map.signout'), null); assert.equal(end.store.getItem('realm.map.room'), null)
    }
  }
  t.diagnostic('切斷 ' + total + ' 處，連續切兩次共 ' + cuts + ' 種')
  // 做完之後回到甲（雲端還是三級）：四級接得上，或列在選項裡
  if (name.startsWith('甲') || name.startsWith('登出')) assert.equal(level((await to(t, asUser(whole, member(A)), member(A), cloudOf(5, 3))).store), 4)
})
test('在標題按登出，每一步關頁：四級都在；沒完成的登出就當沒發生或做完', async t => {
  for (let n = 0; ; n++) {
    const g = await to(t, ofA, member(A), cloudOf(5, 3), { yes: true }); g.store.ops = 0; g.store.fuse = n
    void g.el('googleLogout').onclick(); await g.wait(2000)
    const done = g.store.fuse > 0; assert.ok(holds(g.store), n + '')
    const next = open(t, Object.fromEntries(g.store.m), { row: cloudOf(5, 3) }); await next.wait(1000); assert.ok(holds(next.store))
    const back = await to(t, asUser(next, member(A)), member(A), cloudOf(5, 3)); assert.equal(level(back.store), 4, '第 ' + n + ' 步')
    if (done) break
    assert.ok(n < 50)
  }
})
test('備份寫不進去：不登出、不換帳號，角色照舊能玩', async t => {
  const g = open(t, { ...ofA, 'realm.map.signout': A }), put = g.store.setItem.bind(g.store); g.store.setItem = (k, v) => { if (k.startsWith(LOCALS)) throw Error('滿了'); put(k, v) }
  await g.wait(1000); assert.equal(level(g.store), 4); assert.equal(g.store.getItem('realm.map.signout'), null); assert.ok(g.can())
})

/* 12-23 歷史備份的清理：從不自動刪、只由玩家一份一份選；空間不夠時存檔優先 */
const PASTS = 'realm.map.past.'
class Small extends Store {   // 有上限的儲存空間（鍵＋值的字元數），超過就丟錯，跟瀏覽器一樣
  constructor(init, cap) { super(init); this.cap = cap }
  get used() { return [...this.m].reduce((n, [k, v]) => n + k.length + v.length, 0) }
  setItem(k, v) { v = String(v); if (this.used - (this.m.has(k) ? k.length + this.m.get(k).length : 0) + k.length + v.length > this.cap) throw Object.assign(Error('滿了'), { name: 'QuotaExceededError' }); super.setItem(k, v) }
}
test('清理清單：逐份有時間、名字、等級；讀不懂的也列得出來；可能還沒上雲的那份不列', () => {
  const T = 1766400000000, s = new Store({ 'realm.map.owner': A, [LOCALS + A]: JSON.stringify(played(5, 3, 9)), rc_grow: '{"lv":3}',
    [PASTS + A]: JSON.stringify([{ raw: JSON.stringify({ ...save(6), mp_svt: String(T) }) }, { raw: '{"rc_name":', at: T + 5 }]), [PASTS + B]: '壞掉的歷史' })
  const list = pastList(s)
  assert.deepEqual(list.map(b => [b.name, b.lv, b.t, b.other]), [['', 0, 0, true], ['甲ca', 6, T, false], ['', 0, T + 5, false]])
  assert.ok(!list.some(b => b.lv === 9)); assert.ok(list.every(b => b.size === b.raw.length))
})
test('只刪玩家選的那一份：其他的、目前的角色、還沒上雲的備份一個字都不動；選了之後別的分頁又放進新的也不會弄丟', () => {
  const raws = [4, 5, 6].map(n => JSON.stringify(save(n))), s = new Store({ ...HERO, [LOCALS + A]: 'x', [PASTS + A]: JSON.stringify(raws.map(raw => ({ raw }))) })
  const picks = pastList(s).filter(b => b.lv === 5), rest = () => JSON.parse(s.getItem(PASTS + A)).map(o => o.raw)
  s.setItem(PASTS + A, JSON.stringify([{ raw: '剛放進來的' }, ...raws.map(raw => ({ raw }))]))
  pastDrop(s, picks); assert.deepEqual(rest(), ['剛放進來的', raws[0], raws[2]])
  pastDrop(s, pastList(s)); assert.equal(s.getItem(PASTS + A), null)
  assert.deepEqual(Object.fromEntries(s.m), { ...HERO, [LOCALS + A]: 'x' })
})
test('量剩餘空間：量完不留東西，量不下也不動到別的', () => {
  const s = new Small({ ...HERO }, 5000)
  assert.equal(roomFor(s, 4000), true); assert.equal(roomFor(s, 6000), false); assert.deepEqual(Object.fromEntries(s.m), HERO)
})
test('歷史備份放進去之後剩太少：寧可留在原位，把空間留給存檔；切回來的四級照樣接上', async t => {
  const local = { ...save(3), 'realm.map.owner': B, mp_uid: B, [LOCALS + A]: JSON.stringify(played(5, 3, 4)) }
  for (const [extra, moved] of [[SPARE + 40000, true], [SPARE / 2, false]]) {
    const g = open(t, { ...local, [AUTH]: auth(member(A)) }, { row: cloudOf(5, 3) }), cap = [...g.store.m].reduce((n, [k, v]) => n + k.length + v.length, 0) + extra
    const small = new Small({}, cap); small.m = g.store.m; g.store.setItem = (k, v) => small.setItem(k, v)
    await g.wait(1000)
    assert.equal(level(g.store), 4); assert.equal(g.store.getItem(PASTS + A) !== null, moved); assert.equal(g.store.getItem(LOCALS + A) === null, moved)
    assert.ok(roomFor(small, moved ? SPARE : 20000))   // 做完還有空間給之後的存檔
  }
})
test('空間滿了、換帳號前的備份放不下：不換、目前的角色一個字不動，說清楚是空間滿了；清完自動換過去', async t => {
  const g = open(t, { ...HERO, ...SYNC, 'realm.map.owner': A, mp_uid: A, [AUTH]: auth(member(B)) }), before = Object.fromEntries(g.store.m)
  const small = new Small({}, [...g.store.m].reduce((n, [k, v]) => n + k.length + v.length, 0) + 60); small.m = g.store.m; g.store.setItem = (k, v) => small.setItem(k, v)
  await g.wait(1000)
  const now = Object.fromEntries(g.store.m); delete now.mp_line; assert.deepEqual(now, before)
  assert.match(g.text(), /空間滿了.*先玩這台電腦原本的角色.*清理舊備份/); assert.ok(g.can())
  small.cap = 1e6; await g.wait(10000); assert.equal(g.store.getItem('rc_name'), '雲端'); assert.equal(copies(g).length, 1)
})
test('空間滿了先玩：右上角的原因是空間滿了；憑證作廢、連不上、登入別的帳號各有自己的原因', async t => {
  const mine = { ...HERO, ...SYNC, 'realm.map.owner': A, mp_uid: A }
  for (const [data, server, why] of [
    [{ [AUTH]: auth(guest(A), true) }, { token: 'refresh_token_not_found' }, 'gone'], [{ [AUTH]: auth(guest(A), true) }, { token: 'refresh_token_already_used' }, 'used'],
    [{ [AUTH]: auth(guest(A)) }, { account: 404 }, 'down'], [{ [AUTH]: auth(member(B)) }, { get: 'cut' }, 'other'], [{ [AUTH]: auth(member(B)) }, { cap: 60 }, 'full'], [{}, {}, 'gone'] ]) {
    const g = open(t, { ...mine, ...data }, server)
    if (server.cap) { const small = new Small({}, [...g.store.m].reduce((n, [k, v]) => n + k.length + v.length, 0) + server.cap); small.m = g.store.m; g.store.setItem = (k, v) => small.setItem(k, v) }
    await g.wait(1000); await new Promise(r => timeout(r, 40)); await g.wait(9000); if (!g.account) { g.el('bStart').onclick(); await g.wait() }
    assert.equal(window.RC_ENTRY?.why, why)
  }
})
