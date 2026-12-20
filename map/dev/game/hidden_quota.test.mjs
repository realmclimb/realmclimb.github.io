import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb, dayOf } from './hidden_quota_model.mjs'

// 這組測試驗證 dev/docs/hidden/hidden_quota.sql 的流程設計（模型見 hidden_quota_model.mjs）
test('名額：同一帳號同一天重複呼叫只擲一次；隔天（05:00 換日後）可以再擲', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0) // 台北 20:00
  const db = createDb({ rand: () => 0.99, now: () => t })
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'lose')
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'rolled')
  // 兩個分頁同時送
  const both = await Promise.all([db.hiddenTry('u1', 'ferry', '甲'), db.hiddenTry('u1', 'ferry', '甲')])
  assert.deepEqual(both.map((r) => r.result), ['rolled', 'rolled'])
  // 台北隔天 04:59 還算同一天，05:00 換日
  t = Date.UTC(2026, 11, 21, 20, 59)
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'rolled')
  t = Date.UTC(2026, 11, 21, 21, 0)
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'lose')
  assert.equal(db.rolls.length, 2)
})

test('名額：同一帳號擲中一次後再也拿不到第二個名額（owned）', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'win')
  t += 86400e3
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'owned')
  assert.equal(db.slots.length, 1)
})

test('名額：兩人同時搶最後一個名額，只有一人拿到，另一人看到名額滿（不扣他的擲骰）', async () => {
  const db = createDb({ rand: () => 0 })
  for (const u of ['a', 'b', 'c', 'd']) assert.equal((await db.hiddenTry(u, 'eighth', u)).result, 'win')
  const [x, y] = await Promise.all([db.hiddenTry('p', 'eighth', '甲'), db.hiddenTry('q', 'eighth', '乙')])
  assert.deepEqual([x.result, y.result].sort(), ['full', 'win'])
  assert.equal(db.slots.filter((r) => r.quest === 'eighth').length, 5)
  assert.equal(new Set(db.slots.map((r) => r.slot)).size, 5)
  // 拿到 full 的人今天的擲骰沒有被用掉
  const loser = x.result === 'full' ? 'p' : 'q'
  assert.equal(db.rolls.some((r) => r.uid === loser), false)
})

test('名額：全服唯一（1 名）十人同時搶，只寫入一筆', async () => {
  const db = createDb({ rand: () => 0 })
  const res = await Promise.all(Array.from({ length: 10 }, (_, i) => db.hiddenTry('u' + i, 'letter', '玩家' + i)))
  assert.equal(res.filter((r) => r.result === 'win').length, 1)
  assert.equal(res.filter((r) => r.result === 'full').length, 9)
  assert.equal(db.slots.length, 1)
})

test('名額：拿掉排隊鎖時，主鍵仍擋下同一序號的第二筆，失敗的那筆整筆回滾（連擲骰紀錄）', async () => {
  const db = createDb({ lock: false, rand: () => 0 })
  for (const u of ['a', 'b', 'c', 'd']) await db.hiddenTry(u, 'ferry', u)
  const res = await Promise.all([db.hiddenTry('p', 'ferry', '甲'), db.hiddenTry('q', 'ferry', '乙')])
  assert.equal(res.filter((r) => r.result === 'win').length, 1)
  assert.equal(res.filter((r) => r.result === 'error').length, 1)
  assert.equal(db.slots.filter((r) => r.quest === 'ferry').length, 5)
  const failed = res[0].result === 'error' ? 'p' : 'q'
  assert.equal(db.rolls.some((r) => r.uid === failed), false)
})

test('名額：沒登入或訪客帳號不能擲；未知任務拒絕', async () => {
  const db = createDb({ rand: () => 0 })
  assert.equal((await db.hiddenTry(null, 'ferry', '甲')).result, 'auth')
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲', { anonymous: true })).result, 'auth')
  assert.equal((await db.hiddenTry('u1', 'dragon', '甲')).result, 'bad')
  assert.equal(db.rolls.length, 0)
})

test('換日：台北時間早上 05:00', () => {
  assert.equal(dayOf(Date.UTC(2026, 11, 21, 20, 59, 59)), '2026-12-21')
  assert.equal(dayOf(Date.UTC(2026, 11, 21, 21, 0, 0)), '2026-12-22')
})
