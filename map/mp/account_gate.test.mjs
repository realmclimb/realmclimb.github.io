// 登入憑證出問題時的原因判斷。能不能進遊戲、不混帳號、不丟身分的所有組合在 account_entry.test.mjs。
import test from 'node:test'
import assert from 'node:assert/strict'
import { failure, storedUser, freshCredential, awaitFresh, standing, recheckCredential, settle, WAITING } from './account_gate.mjs'

const auth = (status, code, message = '') => Object.assign(new Error(message), { name: 'AuthApiError', __isAuthError: true, status, code })
test('只有伺服器明確說作廢才算作廢', () => {
  for (const e of [auth(400, 'refresh_token_not_found'), auth(400, 'refresh_token_not_found', 'x'), auth(403, 'session_not_found')]) assert.equal(failure(e), 'gone')
  for (const e of [auth(402, 'exceed_quota'), auth(429, 'over_request_rate_limit'), auth(540, undefined, 'project paused'),
    Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 }), Object.assign(new Error('x'), { code: 'timeout' }), new TypeError('Failed to fetch')]) assert.equal(failure(e), 'down')
  for (const e of [new Error('登入身分已變更'), new DOMException('full', 'QuotaExceededError'), null]) assert.equal(failure(e), 'other')
})

test('憑證已被用掉＝可能是另一個分頁剛換新，獨立算「待確認」，不當成作廢', () => {
  for (const e of [auth(400, 'refresh_token_already_used'), auth(400, undefined, 'Invalid Refresh Token: Already Used')]) assert.equal(failure(e), 'used')
  assert.match(WAITING, /^另一個分頁可能正在更新登入狀態，進度已保留在本機。請稍候或重新登入。$/)
})

const cred = (id, t) => JSON.stringify({ refresh_token: t, user: { id } })
test('新憑證：要和失敗的那份不同；同一份、讀不懂、沒有都不算', () => {
  assert.equal(freshCredential(cred('A', 'new'), 'old').id, 'A')
  for (const v of [cred('A', 'old'), null, '{']) assert.equal(freshCredential(v, 'old'), null)
})
test('另一個分頁 1.2 秒後才寫入：等得到；一直沒有就回 null；事件來了立刻確認，不等輪詢', async () => {
  let text = null, wake
  const run = (ms, every) => awaitFresh({ read: () => text, failed: 'old', ms, every, on: f => { wake = f; return () => { wake = null } } })
  setTimeout(() => { text = cred('A', 'new') }, 1200)
  const t = Date.now(); assert.equal((await run(6000, 100)).id, 'A'); assert.ok(Date.now() - t < 1600)
  assert.equal(wake, null)
  text = null; assert.equal(await run(80, 20), null)
  const p = run(60000, 50000); text = cred('A', 'n2'); wake(); assert.equal((await p).id, 'A')
  text = cred('A', 'n3'); assert.equal((await run(60000, 50000)).id, 'A')
})

test('讀不懂的登入資料當成沒有', () => {
  for (const v of [null, '', '{', '{}', '{"user":{"id":"A"}}']) assert.equal(storedUser(v), null)
  assert.equal(storedUser('{"refresh_token":"r","user":{"id":"A"}}').id, 'A')
})

test('看不懂的 4xx 是「狀態不明」：不說作廢、不說斷網，憑證留著', () => {
  for (const e of [auth(400, 'whatever'), auth(403, 'bad_jwt'), auth(422, undefined, '?')]) assert.equal(failure(e), 'unknown')
})

// 一個瀏覽器的本機資料，加上可以卡住的第二次 refresh
function world(error) {
  const w = { text: cred('A', 'old'), ownerNow: 'A', leaving: false, dropped: 0, verified: 0 }
  w.look = () => standing({ text: w.text, failed: 'old', owner: 'A', ownerNow: w.ownerNow, leaving: w.leaving })
  w.run = () => recheckCredential({ look: w.look, refresh: () => new Promise((ok, no) => { w.answer = () => error ? no(error) : ok() }),
    verify: async () => { w.verified++; if (w.verifyError) throw w.verifyError }, keep: () => { w.kept = true }, drop: () => { w.dropped++; w.text = null } })
  return w
}
const dead = auth(400, 'refresh_token_not_found', 'x')
test('時間窗一：第二次 refresh 還沒回來，另一個分頁換好新憑證 → 重新驗證，不回作廢、不刪新憑證', async () => {
  for (const e of [dead, auth(400, 'refresh_token_already_used')]) {
    const w = world(e), p = w.run()
    w.text = cred('A', 'new'); w.answer()
    assert.equal(await p, 'user'); assert.equal(w.verified, 1); assert.equal(w.dropped, 0)
    assert.equal(w.text, cred('A', 'new'))
  }
  const w = world(dead), p = w.run(); w.verifyError = auth(503); w.text = cred('A', 'new'); w.answer()
  assert.equal(await p, 'down'); assert.equal(w.dropped, 0)
})
test('時間窗一：這段時間登出或換了擁有者 → 不恢復舊資料', async () => {
  for (const change of [w => { w.leaving = true }, w => { w.ownerNow = 'B' }, w => { w.text = cred('B', 'new') }]) {
    const w = world(dead), p = w.run(); change(w); w.answer()
    assert.equal(await p, 'left'); assert.equal(w.verified, 0); assert.equal(w.dropped, 0); assert.ok(!w.kept)
  }
  // 連「成功」也一樣：成功的是舊擁有者的
  const w = world(null), p = w.run(); w.leaving = true; w.answer(); assert.equal(await p, 'left')
})
test('沒有任何變化才是真的作廢', async () => {
  const w = world(dead), p = w.run(); w.answer(); assert.equal(await p, 'gone'); assert.equal(w.dropped, 1)
})
test('時間窗二：已經查到作廢、畫面還沒跳出來時才換新 → 不說失效；登出或換人 → 重新開始', async () => {
  const act = () => { const did = []; return { did, lost: () => did.push('lost'), restored: () => did.push('restored'), left: () => did.push('left'), wait: () => did.push('wait') } }
  for (const result of ['gone', 'used']) {
    const w = world(dead); let a = act()
    w.text = null; settle(result, w.look, a); assert.deepEqual(a.did, [result === 'gone' ? 'lost' : 'wait'])   // 明確作廢才說失效
    w.text = cred('A', 'new'); a = act(); settle(result, w.look, a); assert.deepEqual(a.did, ['restored'])
    w.leaving = true; a = act(); settle(result, w.look, a); assert.deepEqual(a.did, ['left'])
    w.leaving = false; w.text = cred('B', 'x'); a = act(); settle(result, w.look, a); assert.deepEqual(a.did, ['left'])
  }
  const a = act(); settle('down', () => 'same', a); settle('unknown', () => 'same', a); assert.deepEqual(a.did, [])
})
