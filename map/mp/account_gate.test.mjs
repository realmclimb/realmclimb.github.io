// 標題放行規則：先逐格對照表格，再把所有組合跑一遍，守住「不混帳號、不丟身分」。
import test from 'node:test'
import assert from 'node:assert/strict'
import { gate, failure, storedUser } from './account_gate.mjs'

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
  for (const outcome of ['user', 'down', 'gone', 'other']) for (const switching of [false, true]) for (const owner of ['', 'A'])
    for (const stored of [undefined, 'A', 'B']) for (const user of outcome === 'user' ? ['A', 'B'] : [undefined])
      for (const linked of [false, true]) for (const character of [false, true]) for (const kind of ['', 'guest', 'google'])
        for (const accepted of [null, 'A', 'B']) {
          const s = { outcome, switching, owner, stored, user, linked, character, kind, accepted }, way = gate(s), at = JSON.stringify(s)
          n++
          if (switching) assert.ok(['blocked', 'login', 'activate'].includes(way), at)
          if (way === 'play' && owner) assert.equal(user, owner, at)
          if (way === 'offline') assert.ok(owner && stored === owner && character && outcome === 'down', at)
          if (way === 'local') assert.ok(accepted === owner && outcome === 'gone' && kind !== 'google', at)
          if (outcome === 'down') assert.ok(way === 'offline' || way === 'blocked', at)   // 連不上時絕不丟掉或更換身分
        }
  assert.ok(n > 800)
})

test('只有伺服器明確說作廢才算作廢', () => {
  const auth = (status, code, message = '') => Object.assign(new Error(message), { name: 'AuthApiError', __isAuthError: true, status, code })
  for (const e of [auth(400, 'refresh_token_not_found'), auth(400, undefined, 'Invalid Refresh Token: Already Used'), auth(403, 'session_not_found')]) assert.equal(failure(e), 'gone')
  for (const e of [auth(402, 'exceed_quota'), auth(429, 'over_request_rate_limit'), auth(540, undefined, 'project paused'), auth(400, 'whatever'),
    Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 }), Object.assign(new Error('x'), { code: 'timeout' }), new TypeError('Failed to fetch')]) assert.equal(failure(e), 'down')
  for (const e of [new Error('登入身分已變更'), new DOMException('full', 'QuotaExceededError'), null]) assert.equal(failure(e), 'other')
})

test('讀不懂的登入資料當成沒有', () => {
  for (const v of [null, '', '{', '{}', '{"user":{"id":"A"}}']) assert.equal(storedUser(v), null)
  assert.equal(storedUser('{"refresh_token":"r","user":{"id":"A"}}').id, 'A')
})
