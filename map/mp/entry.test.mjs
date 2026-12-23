/* 先玩本機進度的那一頁，什麼時候能在原地接上雲端：只有「登入的就是這份進度的主人」。其餘一律不接，也不建立新訪客。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEntry } from './entry.mjs'

const A = 'aaaa', B = 'bbbb', AUTH = 'dengjie-sb-auth', KEPT = 'realm.map.auth'
const guest = id => ({ id, is_anonymous: true }), member = id => ({ id, is_anonymous: false })
const text = user => JSON.stringify({ refresh_token: 'r-' + user.id, user })
/* now：現在登入的人。refresh：換憑證的結果（帳號代號，或 error 代碼）。cloud：讀不讀得到雲端 */
function open(data, { now = null, refresh = 'refresh_token_not_found', cloud = 'ok', raw = null, leaving = false, used = '' } = {}) {
  const m = new Map(Object.entries(data)), X = { m, now, refresh, cloud, asked: [], backs: 0, signups: 0, told: [] }
  X.ready = createEntry({
    ls: { get: k => m.has(k) ? m.get(k) : null, set: (k, v) => v == null ? m.delete(k) : m.set(k, v) }, raw, leaving: () => leaving, used, back: () => { X.backs++ }, tell: w => X.told.push(w),
    client: async () => ({
      auth: {
        lastRefreshFailure: { old: 1 }, getSession: async () => ({ data: { session: X.now && { user: X.now } } }), signInAnonymously: async () => { X.signups++ },
        async refreshSession(s) { X.asked.push(s.refresh_token); return X.refresh.id ? { data: { session: { user: X.now = X.refresh } } } : { data: { session: null }, error: { code: X.refresh } } },
      },
      rpc: async () => ({ error: X.cloud === 'ok' ? null : { code: 'x' } }),
    }),
  })
  return X
}

test('主人回來了才接上；接上後不留憑證副本', async () => {
  for (const own of [{ 'realm.map.owner': A }, { mp_uid: A }]) {
    const x = open({ ...own, [KEPT]: text(guest(A)) }, { now: guest(A) })
    assert.equal(await x.ready(), true); assert.ok(!x.m.has(KEPT))
  }
})
test('登入的是別的帳號：永遠不接。它的雲端讀得到時只提醒一次', async () => {
  for (const own of [{ 'realm.map.owner': A }, { mp_uid: A }, {}]) {
    const x = open(own, { now: member(B), cloud: '斷線', raw: text(member(B)) })
    assert.equal(await x.ready(), false); assert.equal(x.backs, 0)
    x.cloud = 'ok'
    for (let i = 0; i < 3; i++) assert.equal(await x.ready(), false)
    assert.equal(x.backs, 1)
  }
})
test('第一次來的人照平常建立訪客；開頁時有憑證、有主人的都不算第一次來', async () => {
  assert.equal(await open({}).ready(), true)
  assert.equal(await open({}, { raw: text(member(B)) }).ready(), false)
  assert.equal(await open({ mp_uid: A }).ready(), false)
  assert.equal(await open({}, { now: guest(A), raw: text(guest(A)) }).ready(), true)   // 有訪客身分、還沒記下主人
})
test('換帳號、登出做到一半，或正要去 Google 登入：連憑證都不碰', async () => {
  for (const [data, o] of [[{ 'realm.map.switch': B }, {}], [{ 'realm.map.signout': A }, {}], [{}, { leaving: true }]]) {
    const x = open({ 'realm.map.owner': A, [KEPT]: text(guest(A)), ...data }, o)
    assert.equal(await x.ready(), false); assert.equal(x.asked.length, 0)
  }
})
test('等登入服務回應的時候，另一個分頁換了帳號或登出：不接，也不刪憑證副本', async () => {
  for (const [k, v] of [['realm.map.owner', B], ['realm.map.switch', B], ['realm.map.signout', A]]) {
    const x = open({ 'realm.map.owner': A, [KEPT]: text(guest(A)) }, { now: guest(A) }), wait = x.ready()
    x.m.set(k, v)
    assert.equal(await wait, false, k); assert.ok(x.m.has(KEPT))
  }
})
test('被元件刪掉的憑證：留一份，忙完再問就接上', async () => {
  const x = open({ 'realm.map.owner': A }, { raw: text(guest(A)), refresh: 'over_request_rate_limit' })
  assert.equal(await x.ready(), false); assert.equal(x.m.get(KEPT), text(guest(A)))
  assert.equal(await x.ready(), false); assert.equal(x.asked.length, 2)   // 服務忙：照排程再問
  x.refresh = guest(A)
  assert.equal(await x.ready(), true); assert.ok(!x.m.has(KEPT)); assert.equal(x.signups, 0)
})
test('伺服器說憑證真的不能用：這一頁不再問，留著下次開遊戲再試；別人的憑證不留也不用', async () => {
  const x = open({ 'realm.map.owner': A }, { raw: text(guest(A)) })
  for (let i = 0; i < 4; i++) assert.equal(await x.ready(), false)
  assert.equal(x.asked.length, 1); assert.ok(x.m.has(KEPT))
  const y = open({ 'realm.map.owner': A, [KEPT]: text(guest(B)) }, { raw: text(guest(B)) })
  assert.equal(await y.ready(), false); assert.equal(y.asked.length, 0)
})
test('用過的憑證還在原位：完全不碰登入元件；另一個分頁換成新的才接上', async () => {
  const x = open({ 'realm.map.owner': A, [AUTH]: text(guest(A)) }, { raw: text(guest(A)), used: 'r-' + A, now: guest(A) })
  for (let i = 0; i < 3; i++) assert.equal(await x.ready(), false)
  x.m.set(AUTH, JSON.stringify({ refresh_token: 'r-new', user: guest(A) }))
  assert.equal(await x.ready(), true); assert.equal(x.asked.length, 0)
})
test('為什麼還沒接上，說給右上角聽：憑證作廢、登入的是別的帳號、別的帳號的雲端恢復了', async () => {
  let x = open({ 'realm.map.owner': A }, { raw: text(guest(A)), refresh: 'over_request_rate_limit' }); await x.ready(); assert.deepEqual(x.told, [])
  x.refresh = 'refresh_token_not_found'; await x.ready(); assert.equal(x.told.at(-1), 'gone')
  x = open({ 'realm.map.owner': A }, { now: member(B), cloud: '斷線', raw: text(member(B)) }); await x.ready(); assert.equal(x.told.at(-1), 'other')
  x.cloud = 'ok'; await x.ready(); await x.ready(); assert.equal(x.told.at(-1), 'back')
})
