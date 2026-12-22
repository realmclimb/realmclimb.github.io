import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { waitMs, retryAfter, listen, createRetry, KICK_GAP } from './cloud_retry.mjs'

const total = (why, n) => { let s = 0; for (let i = 0; i < n; i++) s += waitMs(why, i, .5); return s }
test('依錯誤性質安排：斷線幾秒內就再試，額度用完每 20 秒，都不會拖到一分鐘才問第二次', () => {
  assert.ok(waitMs({ code: 'unavailable' }, 0, 1) < 2500)
  assert.ok(total({ status: 503 }, 3) <= 15000)
  for (const status of [402, 540]) for (let n = 0; n < 10; n++) assert.ok(waitMs({ status }, n, 1) <= 23000)
  assert.ok(waitMs({ status: 402 }, 40, 0) >= 50000)
  assert.ok(waitMs({ status: 429 }, 0, 1) <= 12000)
})
test('429 照伺服器要求的時間：不提早；秒數、日期都看得懂；離譜的值有上限', () => {
  for (const r of [0, .5, 1]) assert.ok(waitMs({ status: 429, after: 45000 }, 7, r) >= 45000 && waitMs({ status: 429, after: 45000 }, 0, r) <= 46000)
  assert.equal(retryAfter('30'), 30000)
  assert.equal(retryAfter('Thu, 01 Jan 1970 00:01:00 GMT', 0), 60000)
  for (const v of [null, '', '0', '-5', 'soon']) assert.equal(retryAfter(v), 0)
  assert.ok(waitMs({ status: 429, after: 9e9 }, 0, 0) <= 600000)
})
test('旁聽只記往雲端的請求，回應原封不動，別的網址不受影響', async () => {
  const answers = { 'https://c/x': new Response('甲', { status: 429, headers: { 'Retry-After': '12' } }), 'https://o/y': new Response('乙', { status: 500 }) }
  const win = { fetch: async u => answers[u] || Promise.reject(new TypeError('Failed to fetch')) }
  const last = listen(win, u => u.startsWith('https://c/'), () => 7)
  assert.equal(await (await win.fetch('https://c/x')).text(), '甲')
  assert.deepEqual(last, { status: 429, code: '', after: 12000, at: 7 })
  await win.fetch('https://o/y')
  assert.equal(last.status, 429)
  await assert.rejects(win.fetch('https://c/down'))
  assert.deepEqual(last, { status: 0, code: 'unavailable', after: 0, at: 7 })
})
test('排程：回前景、網路回來、按重試都立刻檢查一次，連按不會連發；成功後重新算', () => {
  let t = 0, runs = 0, pending = null
  const r = createRetry({ run: () => runs++, now: () => t, rnd: () => .5, set: (f, ms) => (pending = { f, ms }), clear: () => { pending = null } })
  assert.equal(r.fail({ status: 540 }), 20000)
  assert.ok(r.kick()); assert.equal(runs, 1); assert.equal(pending, null)
  t = KICK_GAP - 1; assert.equal(r.kick(), false); assert.equal(runs, 1)
  t = KICK_GAP; r.kick(); assert.equal(runs, 2)
  r.fail({ code: 'unavailable' }); r.ok(); assert.equal(r.fail({ code: 'unavailable' }), 2000)
  pending.f(); assert.equal(runs, 3)
})
test('登入元件對失敗的憑證有一分鐘冷卻；account.mjs 要清的欄位還在（換版時會在這裡擋下）', () => {
  const sdk = readFileSync(new URL('../../js/sb/vendor/supabase.js', import.meta.url), 'utf8')
  assert.match(sdk, /this\.lastRefreshFailure&&this\.lastRefreshFailure\.refreshToken===/)
  assert.match(readFileSync(new URL('./account.mjs', import.meta.url), 'utf8'), /auth\.lastRefreshFailure = null/)
})
