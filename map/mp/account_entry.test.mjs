/* 進不了遊戲的三條路（12-23 Astra 第八串）：帳號程式載不到、舊訪客憑證失效、登入了卻讀不到雲端角色。
   正式的 account.mjs ＋ 從 index.html 取出的標題放行程式，登入元件與雲端是假的。時間由測試撥動。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as sb from '../../js/sb/client.js'
import { startAccount } from './account.mjs'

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

class Store {
  constructor(init = {}) { this.m = new Map(Object.entries(init)) }
  get length() { return this.m.size }
  key(i) { return [...this.m.keys()][i] ?? null }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null }
  setItem(k, v) { this.m.set(k, String(v)) }
  removeItem(k) { this.m.delete(k) }
}
const flush = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r)) }

/* server：account（帳號程式 ok／404）、token（換憑證 ok 或錯誤代碼）、row（雲端存檔）、get（player_get ok／cut／hang） */
function open(t, local, server = {}) {
  const S = Object.assign({ account: 'ok', token: 'ok', row: CLOUD, get: 'ok', imports: [], tokens: 0, signups: 0, reloads: 0 }, server)
  const store = new Store(local), session = new Store(), els = {}, wins = {}
  const el = id => els[id] ||= { id, hidden: ['googleLogin', 'bNew', 'googleLogout', 'accountRetry'].includes(id), disabled: ['bStart', 'bNew'].includes(id), textContent: id === 'bStart' ? '開始試玩（訪客）' : '', remove() {} }
  const listeners = [], tell = (ev, s) => listeners.forEach(f => f(ev, s))
  const swap = async rt => {   // 登入元件換憑證：伺服器拒絕時自己把手上那份刪掉
    S.tokens++
    if (S.token === 'ok') { const s = JSON.parse(auth({ ...(S.who || guest(rt.slice(2))) })); store.setItem(AUTH, JSON.stringify(s)); tell('TOKEN_REFRESHED', s); return { data: { session: s, user: s.user }, error: null } }
    store.removeItem(AUTH); tell('SIGNED_OUT', null)
    return { data: { session: null, user: null }, error: { code: S.token } }
  }
  const client = {
    auth: {
      async getSession() {
        const s = JSON.parse(store.getItem(AUTH) || 'null')
        if (!s?.expired) return { data: { session: s }, error: null }
        const r = await swap(s.refresh_token)
        return { data: { session: r.data.session }, error: null }   // 開頁時元件已經先試過一次，問的時候只剩「沒有登入」
      },
      refreshSession: s => swap(s.refresh_token),
      async signInAnonymously() { S.signups++; const s = JSON.parse(auth(guest('new'))); store.setItem(AUTH, JSON.stringify(s)); return { data: { session: s, user: s.user }, error: null } },
      onAuthStateChange(f) { listeners.push(f) },
    },
    async rpc() { if (S.get === 'hang') await new Promise(ok => { S.release = ok }); return S.get === 'cut' ? { data: null, error: { message: 'Failed to fetch' } } : { data: S.row, error: null } },
  }
  sb.__reset(); sb.enableMapPKCE(); sb.__setClient(client)
  let now = 0; const timers = []
  const set = (f, ms) => { const o = { at: now + ms, f }; timers.push(o); return o }, clear = o => { const i = timers.indexOf(o); if (i >= 0) timers.splice(i, 1) }
  const globals = { document: { getElementById: el }, localStorage: store, sessionStorage: session, history: { replaceState() {} },
    location: { href: 'https://x/', search: '', reload() { S.reloads++ } }, addEventListener: (k, f) => { (wins[k] ||= []).push(f) }, dispatchEvent() {} }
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
    assert.ok(g.account?.local && window.RC_ENTRY, token); assert.match(g.text(), /登入已失效.*繼續玩/); assert.ok(!g.el('googleLogin').hidden)
    for (const k in local) assert.equal(g.store.getItem(k), local[k], k)
    assert.equal(g.S.signups, 0)
  }
})
test('憑證只有這台有：伺服器忙而被元件刪掉的那份，下次開遊戲放回去再試，恢復就接上', async t => {
  const first = open(t, { ...HERO, ...SYNC, 'realm.map.owner': A, [AUTH]: auth(guest(A), true) }, { token: 'over_request_rate_limit' })
  await first.wait(1000); assert.ok(first.account.local); assert.equal(first.store.getItem(AUTH), null)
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
test('一切正常時和原本一樣：不多問、不多寫、不留憑證副本', async t => {
  const local = { ...HERO, ...SYNC, 'realm.map.owner': A, mp_uid: A, [AUTH]: auth(guest(A)) }, g = open(t, local)
  await g.wait(1000)
  assert.ok(g.account && !g.account.local && !window.RC_ENTRY); assert.deepEqual(Object.fromEntries(g.store.m), local)
  const fresh = open(t, {}); await fresh.wait(1000); assert.ok(fresh.account && !fresh.account.local); assert.equal(fresh.store.length, 0)
})
