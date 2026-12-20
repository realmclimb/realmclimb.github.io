import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb, dayOf } from './hidden_quota_model.mjs'

// 這組測試驗證 dev/docs/hidden/hidden_quota.sql（v2）的流程設計（模型見 hidden_quota_model.mjs）
const held = (db, q) => db.slots.filter((s) => s.quest === q && s.status !== 'free')

test('名額：同一帳號同一天只有一個結果（重複呼叫、兩個分頁同時送都回同一個）；05:00 換日後可以再擲', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0) // 台北 20:00
  let roll = 0.99
  const db = createDb({ rand: () => roll, now: () => t })
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'lose')
  roll = 0 // 就算這時候擲一定中，同一天也只回原結果
  const again = await db.hiddenTry('u1', 'ferry', '甲')
  assert.deepEqual([again.result, again.again], ['lose', true])
  const both = await Promise.all([db.hiddenTry('u1', 'ferry', '甲'), db.hiddenTry('u1', 'ferry', '乙（換角色）')])
  assert.deepEqual(both.map((r) => r.result), ['lose', 'lose'])
  t = Date.UTC(2026, 11, 21, 20, 59) // 台北隔天 04:59 還算同一天
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'lose')
  t = Date.UTC(2026, 11, 21, 21, 0) // 05:00 換日
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'win')
  assert.equal(db.rolls.length, 2)
})

test('名額：擲中後保留 48 小時（重連回 held 接著做）；完成後是 owned；超過 48 小時沒完成就釋出給別人', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  assert.equal((await db.hiddenTry('u1', 'letter', '甲', {})).result, 'not_ready')
  db.post('u1')
  t += 24 * 3600e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲')).result, 'win')
  t += 3600e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲')).result, 'held')
  // 48 小時沒完成：別人擲中時釋出
  t += 48 * 3600e3
  db.post('u2')
  t += 24 * 3600e3
  assert.equal((await db.hiddenTry('u2', 'letter', '乙')).result, 'win')
  assert.equal((await db.finish('u1', 'letter')).result, 'expired')
  assert.equal((await db.finish('u2', 'letter')).result, 'done')
  t += 86400e3
  assert.equal((await db.hiddenTry('u2', 'letter', '乙')).result, 'owned')
  db.post('u3')
  t += 24 * 3600e3
  const f = await db.hiddenTry('u3', 'letter', '丙')
  assert.deepEqual([f.result, f.names], ['full', ['乙']])
})

test('名額：郵筒要投信後 23～25 小時內回來才擲；擲過（不論中不中）那封信就用掉', async () => {
  let t = Date.UTC(2026, 11, 21, 13, 0)
  const db = createDb({ rand: () => 0.99, now: () => t })
  db.post('u1')
  t += 22 * 3600e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲')).result, 'not_ready')
  t += 3 * 3600e3 + 60e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲')).result, 'not_ready')
  db.post('u1')
  t += 24 * 3600e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲')).result, 'lose')
  t += 86400e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲')).result, 'not_ready')
})

test('名額：兩人同時搶最後一個位置，只有一人拿到，另一人回 full（不寫他的擲骰紀錄）', async () => {
  const db = createDb({ rand: () => 0 })
  for (const u of ['a', 'b', 'c', 'd']) assert.equal((await db.hiddenTry(u, 'eighth', u)).result, 'win')
  const [x, y] = await Promise.all([db.hiddenTry('p', 'eighth', '甲'), db.hiddenTry('q', 'eighth', '乙')])
  assert.deepEqual([x.result, y.result].sort(), ['full', 'win'])
  assert.equal(held(db, 'eighth').length, 5)
  const loser = x.result === 'full' ? 'p' : 'q'
  assert.equal(db.rolls.some((r) => r.uid === loser), false)
})

test('名額：全服唯一十人同時搶，只有一人佔到', async () => {
  let t = Date.UTC(2026, 11, 21, 13, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  for (let i = 0; i < 10; i++) db.post('u' + i)
  t += 24 * 3600e3
  const res = await Promise.all(Array.from({ length: 10 }, (_, i) => db.hiddenTry('u' + i, 'letter', '玩家' + i)))
  assert.equal(res.filter((r) => r.result === 'win').length, 1)
  assert.equal(res.filter((r) => r.result === 'full').length, 9)
  assert.equal(held(db, 'letter').length, 1)
})

test('名額：拿掉排隊鎖時，位置狀態檢查仍擋下第二個人，失敗那筆整筆回滾（連擲骰紀錄）', async () => {
  const db = createDb({ lock: false, rand: () => 0 })
  for (const u of ['a', 'b', 'c', 'd']) await db.hiddenTry(u, 'ferry', u)
  const res = await Promise.all([db.hiddenTry('p', 'ferry', '甲'), db.hiddenTry('q', 'ferry', '乙')])
  assert.equal(res.filter((r) => r.result === 'win').length, 1)
  assert.equal(res.filter((r) => r.result === 'error').length, 1)
  assert.equal(held(db, 'ferry').length, 5)
  const failed = res[0].result === 'error' ? 'p' : 'q'
  assert.equal(db.rolls.some((r) => r.uid === failed), false)
})

test('發獎：每個名額只一筆發獎紀錄，重複完成回同一筆；記號補發', async () => {
  const db = createDb({ rand: () => 0 })
  await db.hiddenTry('u1', 'ferry', '甲')
  const a = await db.finish('u1', 'ferry')
  db.ack('u1', 'ferry', 'title')
  const b = await db.finish('u1', 'ferry')
  assert.equal(db.rewards.length, 1)
  assert.deepEqual([a.parts, b.parts], [{}, { title: true }])
})

test('名額（Astra 必過項）：同一帳號跨天、換角色都不能佔第二個位置；保留逾期被釋出後，舊的完成與領獎請求一律拒絕', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲')).result, 'win')
  t += 86400e3
  assert.equal((await db.hiddenTry('u1', 'ferry', '乙（換角色）')).result, 'held')
  assert.equal(db.slots.filter((s) => s.uid === 'u1').length, 1)
  // 保留逾期，被別人擲中時釋出（拿走同一個位置）
  t += 48 * 3600e3
  for (const u of ['a', 'b', 'c', 'd', 'e']) await db.hiddenTry(u, 'ferry', u)
  assert.equal(db.slots.some((s) => s.uid === 'u1'), false)
  assert.equal((await db.finish('u1', 'ferry')).result, 'expired')
  assert.equal(db.ack('u1', 'ferry', 'title').result, 'none')
  assert.equal(db.rewards.length, 0)
  // 完成之後跨天再叫：owned，不會拿第二個
  assert.equal((await db.finish('a', 'ferry')).result, 'done')
  t += 86400e3
  assert.equal((await db.hiddenTry('a', 'ferry', 'a2')).result, 'owned')
  assert.equal(db.ack('a', 'ferry', 'title').result, 'ok')
})

test('名額：沒登入或訪客不能搶名額（need_google）；未知任務拒絕', async () => {
  const db = createDb({ rand: () => 0 })
  assert.equal((await db.hiddenTry(null, 'ferry', '甲')).result, 'need_google')
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲', { anonymous: true })).result, 'need_google')
  assert.equal((await db.hiddenTry('u1', 'dragon', '甲')).result, 'bad')
  assert.equal(db.rolls.length, 0)
})

test('換日：台北時間早上 05:00', () => {
  assert.equal(dayOf(Date.UTC(2026, 11, 21, 20, 59, 59)), '2026-12-21')
  assert.equal(dayOf(Date.UTC(2026, 11, 21, 21, 0, 0)), '2026-12-22')
})

test('天氣：伺服器版 hidden_weather_kind 的移植（JS 鏡像）跟遊戲 weather.mjs 排程完全一致', async () => {
  const { segmentAt } = await import('./weather.mjs')
  const { sqlWeatherKind } = await import('./hidden_quota_model.mjs')
  let t = Date.UTC(2026, 11, 1),
    rain = 0
  for (let i = 0; i < 6000; i++) {
    t += 37 * 60000 + 13000 // 每 37 分 13 秒取一次樣，跨約 155 天
    const a = segmentAt(t).seg.kind,
      b = sqlWeatherKind(t)
    assert.equal(b, a, new Date(t).toISOString())
    if (a === 'rain') rain++
  }
  assert.ok(rain > 300 && rain < 900, '小雨約一成：' + rain)
})
