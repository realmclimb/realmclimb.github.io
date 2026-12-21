import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb, dayOf, FINAL } from './hidden_quota_model.mjs'
import { createStepSender } from './hidden_server.mjs'

// 這組測試驗證 dev/docs/hidden/hidden_quota.sql（v4）的流程設計（模型見 hidden_quota_model.mjs）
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

// 走完任務：進度從 0 一步一步記到最後一步再完成（伺服器只收前進一步、交件要恰好等於最終步驟）
async function walk(db, uid, quest, res, to = FINAL[quest]) {
  for (let k = 0; k <= to; k++) await db.progress(uid, quest, res, k)
}
async function complete(db, uid, quest, res, cid = 'c-' + uid) {
  await walk(db, uid, quest, res)
  return db.finish(uid, quest, res, cid)
}

test('名額：擲中後保留 48 小時（重連回 held 附保留編號）；完成後是 owned；超過 48 小時沒完成就釋出給別人', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  assert.equal((await db.hiddenTry('u1', 'letter', '甲')).result, 'not_ready')
  db.post('u1')
  t += 24 * 3600e3
  const w = await db.hiddenTry('u1', 'letter', '甲')
  assert.equal(w.result, 'win')
  t += 3600e3
  const h = await db.hiddenTry('u1', 'letter', '甲')
  assert.deepEqual([h.result, h.res], ['held', w.res])
  t += 48 * 3600e3
  db.post('u2')
  t += 24 * 3600e3
  const w2 = await db.hiddenTry('u2', 'letter', '乙')
  assert.equal(w2.result, 'win')
  assert.equal((await complete(db, 'u1', 'letter', w.res)).result, 'expired')
  assert.equal((await complete(db, 'u2', 'letter', w2.res)).result, 'done')
  t += 86400e3
  assert.equal((await db.hiddenTry('u2', 'letter', '乙')).result, 'owned')
  db.post('u3')
  t += 24 * 3600e3
  const f = await db.hiddenTry('u3', 'letter', '丙')
  assert.deepEqual([f.result, f.names], ['full', ['乙']])
})

test('名額：郵筒要投信後 23～25 小時內、而且是投信的同一個角色回來才擲；擲過那封信就用掉', async () => {
  let t = Date.UTC(2026, 11, 21, 13, 0)
  const db = createDb({ rand: () => 0.99, now: () => t })
  db.post('u1', 'X')
  t += 22 * 3600e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲', { cid: 'X' })).result, 'not_ready')
  t += 3 * 3600e3 + 60e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲', { cid: 'X' })).result, 'not_ready')
  db.post('u1', 'X')
  t += 24 * 3600e3
  // Astra 實測：X 投信、Y 擲骰 → 要擋下
  assert.equal((await db.hiddenTry('u1', 'letter', '乙', { cid: 'Y' })).result, 'not_ready')
  assert.equal((await db.hiddenTry('u1', 'letter', '甲', { cid: 'X' })).result, 'lose')
  t += 86400e3
  assert.equal((await db.hiddenTry('u1', 'letter', '甲', { cid: 'X' })).result, 'not_ready')
})

// v8（審查 P2）：其他位置都只是保留中（還沒做完）→ 搶輸的人回 busy（不是 full：名額還沒滿）
test('名額：兩人同時搶最後一個位置，只有一人拿到，另一人回 busy（其他位置只是保留中；不寫他的擲骰紀錄）', async () => {
  const db = createDb({ rand: () => 0 })
  for (const u of ['a', 'b', 'c', 'd']) assert.equal((await db.hiddenTry(u, 'eighth', u)).result, 'win')
  const [x, y] = await Promise.all([db.hiddenTry('p', 'eighth', '甲'), db.hiddenTry('q', 'eighth', '乙')])
  assert.deepEqual([x.result, y.result].sort(), ['busy', 'win'])
  assert.equal(held(db, 'eighth').length, 5)
  const loser = x.result === 'busy' ? 'p' : 'q'
  assert.equal(db.rolls.some((r) => r.uid === loser), false)
})

test('名額：全服唯一十人同時搶，只有一人佔到', async () => {
  let t = Date.UTC(2026, 11, 21, 13, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  for (let i = 0; i < 10; i++) db.post('u' + i)
  t += 24 * 3600e3
  const res = await Promise.all(Array.from({ length: 10 }, (_, i) => db.hiddenTry('u' + i, 'letter', '玩家' + i)))
  assert.equal(res.filter((r) => r.result === 'win').length, 1)
  assert.equal(res.filter((r) => r.result === 'busy').length, 9) // v8：唯一的位置是保留中（還沒做完）→ busy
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

test('發獎：每個名額只一筆發獎紀錄，重複完成回同一筆；記號補發；沒走到最後一步不能完成', async () => {
  const db = createDb({ rand: () => 0 })
  const w = await db.hiddenTry('u1', 'ferry', '甲')
  assert.equal((await db.finish('u1', 'ferry', w.res, 'c-u1')).result, 'not_finished')
  const a = await complete(db, 'u1', 'ferry', w.res)
  db.ack('u1', 'ferry', w.res, 'title')
  const b = await db.finish('u1', 'ferry', w.res, 'c-u1')
  assert.equal(db.rewards.length, 1)
  assert.deepEqual([a.parts, b.parts], [{}, { title: true }])
  // 角色不同、保留編號不同都不算
  assert.equal((await db.finish('u1', 'ferry', w.res, 'c-other')).result, 'expired')
  assert.equal((await db.finish('u1', 'ferry', 'res-x', 'c-u1')).result, 'expired')
})

test('名額（Astra 必修 1）：逾期後同一帳號重新擲中，舊保留的進度、完成、領獎請求都被拒絕，只有新的保留編號有效', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  const old = await db.hiddenTry('u1', 'ferry', '甲')
  t += 49 * 3600e3 // 逾期、隔天
  const neu = await db.hiddenTry('u1', 'ferry', '甲')
  assert.equal(neu.result, 'win')
  assert.notEqual(neu.res, old.res)
  assert.equal((await db.progress('u1', 'ferry', old.res, 4)).result, 'expired')
  assert.equal((await db.finish('u1', 'ferry', old.res, 'c-u1')).result, 'expired')
  assert.equal(db.ack('u1', 'ferry', old.res, 'title').result, 'none')
  assert.equal((await complete(db, 'u1', 'ferry', neu.res)).result, 'done')
  assert.equal(db.ack('u1', 'ferry', old.res, 'title').result, 'none')
  assert.equal(db.ack('u1', 'ferry', neu.res, 'title').result, 'ok')
})

test('名額（Astra 必修 2）：排隊等鎖期間跨過保留期限 → 拿到鎖後才判期限，完成被拒絕', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  const w = await db.hiddenTry('u1', 'ferry', '甲')
  await walk(db, 'u1', 'ferry', w.res)
  t += 48 * 3600e3 - 1000 // 還差 1 秒到期
  // 在鎖裡等了 2 秒才輪到判斷
  const r = await db.finish('u1', 'ferry', w.res, 'c-u1', { delay: async () => { t += 2000 } })
  assert.equal(r.result, 'expired')
})

test('名額（Astra 必修 3，v7 改）：沒登入不能擲；訪客、沒綁 Google 的電子郵件帳號 v7 起可以擲骰保留（完成時才要 Google）；未知任務拒絕', async () => {
  const db = createDb({ rand: () => 0 })
  assert.equal((await db.hiddenTry(null, 'ferry', '甲')).result, 'need_google')
  assert.equal(db.rolls.length, 0)
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲', { anonymous: true })).result, 'win')
  assert.equal((await db.hiddenTry('u2', 'ferry', '乙', { google: false })).result, 'win')
  assert.equal((await db.hiddenTry('u3', 'dragon', '丙')).result, 'bad')
  assert.equal(db.rolls.length, 2)
})

test('名額（Astra 必過項）：同一帳號跨天、換角色都不能佔第二個位置；保留逾期被釋出後，舊的完成與領獎請求一律拒絕', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  const w = await db.hiddenTry('u1', 'ferry', '甲')
  t += 86400e3
  // v5：換角色回 other_char（名額屬於另一個角色，這個角色不能接手）
  assert.equal((await db.hiddenTry('u1', 'ferry', '乙', { cid: 'c-other' })).result, 'other_char')
  assert.equal(db.slots.filter((s) => s.uid === 'u1').length, 1)
  t += 48 * 3600e3
  for (const u of ['a', 'b', 'c', 'd', 'e']) await db.hiddenTry(u, 'ferry', u)
  assert.equal(db.slots.some((s) => s.uid === 'u1'), false)
  assert.equal((await complete(db, 'u1', 'ferry', w.res)).result, 'expired')
  assert.equal(db.ack('u1', 'ferry', w.res, 'title').result, 'none')
  assert.equal(db.rewards.length, 0)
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

test('進度（Astra P1）：超出範圍（送 20）、負數、未知任務一律拒絕；送 20 之後也不能直接交件', async () => {
  const db = createDb({ rand: () => 0 })
  const w = await db.hiddenTry('u1', 'ferry', '甲')
  for (const k of [20, 5, -1, 1.5, null]) assert.equal((await db.progress('u1', 'ferry', w.res, k)).result, 'bad')
  assert.equal((await db.progress('u1', 'ghost', w.res, 0)).result, 'bad')
  assert.deepEqual(await db.finish('u1', 'ferry', w.res, 'c-u1'), { result: 'not_finished', step: -1 })
  assert.equal(db.slots.find((s) => s.res === w.res).status, 'held')
})

test('進度（Astra P1）：只收原步重送或前進一步；跳步、倒退回 bad_step 並附伺服器記的步驟；交件要恰好等於最終步驟', async () => {
  const db = createDb({ rand: () => 0 })
  const w = await db.hiddenTry('u1', 'eighth', '甲') // 第八盞燈最終步驟 2
  assert.deepEqual(await db.progress('u1', 'eighth', w.res, 2), { result: 'bad_step', step: -1 }) // 直接跳最終步驟
  assert.deepEqual(await db.progress('u1', 'eighth', w.res, 0), { result: 'ok', step: 0 })
  assert.deepEqual(await db.progress('u1', 'eighth', w.res, 0), { result: 'ok', step: 0 }) // 重送
  assert.deepEqual(await db.progress('u1', 'eighth', w.res, 2), { result: 'bad_step', step: 0 }) // 跳一步
  assert.deepEqual(await db.progress('u1', 'eighth', w.res, 1), { result: 'ok', step: 1 })
  assert.equal((await db.finish('u1', 'eighth', w.res, 'c-u1')).result, 'not_finished')
  assert.deepEqual(await db.progress('u1', 'eighth', w.res, 0), { result: 'bad_step', step: 1 }) // 倒退
  assert.deepEqual(await db.progress('u1', 'eighth', w.res, 2), { result: 'ok', step: 2 })
  assert.equal((await db.finish('u1', 'eighth', w.res, 'c-u1')).result, 'done')
  // 完成後再送進度：回 done，不改任何東西
  assert.equal((await db.progress('u1', 'eighth', w.res, 2)).result, 'done')
})

test('進度重送（前端）：斷線兩次後重送成功；從未知步驟開始時照伺服器回報的步驟一步一步補上，最後交件成功', async () => {
  const db = createDb({ rand: () => 0 })
  const w = await db.hiddenTry('u1', 'ferry', '甲')
  const sent = []
  let drop = 2
  const send = async (q, res, step) => {
    sent.push(step)
    if (drop-- > 0) return { result: 'error', error: 'timeout' }
    return db.progress('u1', q, res, step)
  }
  const S = createStepSender(send, { wait: async () => {} })
  // 本機已經走到第 3 步（例如離線時走的），伺服器還在 -1
  assert.deepEqual(await S.want('ferry', w.res, 3), { result: 'ok', step: 3 })
  assert.deepEqual(sent, [3, 3, 3, 0, 1, 2, 3])
  assert.equal(db.slots.find((s) => s.res === w.res).step, 3)
  // 走到最後一步：重送一步就到
  assert.deepEqual(await S.want('ferry', w.res, FINAL.ferry), { result: 'ok', step: 4 })
  assert.equal((await db.finish('u1', 'ferry', w.res, 'c-u1')).result, 'done')
})

test('進度重送（前端）：一直失敗就先停（behind 回 true，等定時器再叫）；保留過期就停；同時叫兩次只送到最大的目標', async () => {
  let t = Date.UTC(2026, 11, 21, 12, 0)
  const db = createDb({ rand: () => 0, now: () => t })
  const w = await db.hiddenTry('u1', 'ferry', '甲')
  let down = true
  const send = async (q, res, step) => (down ? { result: 'error' } : db.progress('u1', q, res, step))
  const S = createStepSender(send, { wait: async () => {}, tries: 3 })
  assert.equal((await S.want('ferry', w.res, 1)).result, 'error')
  assert.equal(S.behind('ferry'), true)
  down = false
  const [a, b] = await Promise.all([S.want('ferry', w.res, 1), S.want('ferry', w.res, 2)])
  assert.deepEqual([a.result, b.result, S.at('ferry'), S.behind('ferry')], ['ok', 'ok', 2, false])
  t += 49 * 3600e3
  assert.equal((await S.want('ferry', w.res, 3)).result, 'expired')
})
