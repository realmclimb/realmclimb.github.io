// 標題放行規則：先逐格對照表格，再把所有組合跑一遍，守住「不混帳號、不丟身分」。
import test from 'node:test'
import assert from 'node:assert/strict'
import { gate, failure, storedUser, freshCredential, awaitFresh, standing, recheckCredential, settle, WAITING } from './account_gate.mjs'

const base = { outcome: 'down', switching: false, owner: 'A', user: undefined, linked: false, stored: 'A', character: true, kind: 'guest', accepted: null }
const rows = [
  ['服務故障，角色和憑證都在', {}, 'offline'],
  ['服務故障，Google 帳號', { kind: 'google' }, 'offline'],
  ['服務故障，還沒有角色', { character: false }, 'blocked'],
  ['服務故障，換帳號標記還在', { switching: true }, 'blocked'],
  ['服務故障，憑證已是乙、進度還是甲', { stored: 'B' }, 'blocked'],
  ['服務故障，憑證不在', { stored: undefined }, 'blocked'],
  ['服務故障，沒有擁有者', { owner: '' }, 'blocked'],
  ['訪客憑證作廢，第一次', { outcome: 'gone' }, 'choose'],
  ['訪客憑證作廢，已同意只存本機', { outcome: 'gone', accepted: 'A' }, 'local'],
  ['同意的是別的擁有者，要重問', { outcome: 'gone', accepted: 'B' }, 'choose'],
  ['不知道是哪一種帳號', { outcome: 'gone', kind: '' }, 'choose'],
  ['Google 憑證作廢', { outcome: 'gone', kind: 'google' }, 'login'],
  ['作廢，換帳號標記還在', { outcome: 'gone', switching: true, accepted: 'A' }, 'login'],
  ['作廢，沒有角色', { outcome: 'gone', character: false }, 'fresh'],
  ['全新玩家', { outcome: 'gone', owner: '', stored: undefined }, 'play'],
  ['查到同一個人', { outcome: 'user', user: 'A' }, 'play'],
  ['查到另一個人', { outcome: 'user', user: 'B' }, 'activate'],
  ['查到同一個人，但切換沒做完', { outcome: 'user', user: 'A', switching: true }, 'activate'],
  ['第一次在這台用 Google 登入', { outcome: 'user', user: 'B', owner: '', linked: true }, 'activate'],
  ['新訪客第一次有身分', { outcome: 'user', user: 'B', owner: '' }, 'play'],
  ['其他錯誤', { outcome: 'other' }, 'blocked'],
]
for (const [name, change, want] of rows) test('放行表：' + name, () => assert.equal(gate({ ...base, ...change }), want))

test('所有組合都守住底線', () => {
  let n = 0
  for (const outcome of ['user', 'down', 'unknown', 'gone', 'used', 'other']) for (const switching of [false, true]) for (const owner of ['', 'A'])
    for (const stored of [undefined, 'A', 'B']) for (const user of outcome === 'user' ? ['A', 'B'] : [undefined])
      for (const linked of [false, true]) for (const character of [false, true]) for (const kind of ['', 'guest', 'google'])
        for (const accepted of [null, 'A', 'B']) {
          const s = { outcome, switching, owner, stored, user, linked, character, kind, accepted }, way = gate(s), at = JSON.stringify(s)
          n++
          if (switching) assert.ok(['blocked', 'login', 'activate'].includes(way), at)
          if (way === 'play' && owner) assert.equal(user, owner, at)
          if (way === 'offline') assert.ok(owner && stored === owner && character && ['down', 'unknown', 'used'].includes(outcome), at)
          if (way === 'local') assert.ok(accepted === owner && outcome === 'gone' && kind !== 'google', at)
          if (['down', 'unknown', 'used'].includes(outcome)) assert.ok(way === 'offline' || way === 'blocked', at)   // 連不上時絕不丟掉或更換身分
        }
  assert.ok(n > 800)
})

const auth = (status, code, message = '') => Object.assign(new Error(message), { name: 'AuthApiError', __isAuthError: true, status, code })
test('只有伺服器明確說作廢才算作廢', () => {
  for (const e of [auth(400, 'refresh_token_not_found'), auth(400, 'refresh_token_not_found', 'x'), auth(403, 'session_not_found')]) assert.equal(failure(e), 'gone')
  for (const e of [auth(402, 'exceed_quota'), auth(429, 'over_request_rate_limit'), auth(540, undefined, 'project paused'),
    Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 }), Object.assign(new Error('x'), { code: 'timeout' }), new TypeError('Failed to fetch')]) assert.equal(failure(e), 'down')
  for (const e of [new Error('登入身分已變更'), new DOMException('full', 'QuotaExceededError'), null]) assert.equal(failure(e), 'other')
})

test('憑證已被用掉＝可能是另一個分頁剛換新，獨立算「待確認」，不當成作廢', () => {
  for (const e of [auth(400, 'refresh_token_already_used'), auth(400, undefined, 'Invalid Refresh Token: Already Used')]) assert.equal(failure(e), 'used')
  // 等不到另一個分頁：先玩本機進度，不能變成「作廢」的那幾條路
  assert.equal(gate({ ...base, outcome: 'used' }), 'offline')
  assert.equal(gate({ ...base, outcome: 'used', kind: 'google' }), 'offline')
  assert.equal(gate({ ...base, outcome: 'used', character: false }), 'blocked')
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
  assert.equal(gate({ ...base, outcome: 'unknown' }), 'offline')
  assert.equal(gate({ ...base, outcome: 'unknown', character: false }), 'blocked')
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
