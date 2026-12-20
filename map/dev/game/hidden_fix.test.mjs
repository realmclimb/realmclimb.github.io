// 12-21 Astra 審 claude-hidden eb4c1fc（暫不通過）的修正回歸測試：
// P1-1 換角拿錯獎勵、P1-2 只信伺服器的已確認紀錄、P1-3 ACK 失敗要補送、P1-4 伺服器沒有隱藏任務時安靜停用、
// P2-1 保留過期後停止重送、P2-2 換保留編號後舊發送器停止。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHidden } from './hidden_quests.mjs'
import { createStepSender, missingBackend, sendAcks } from './hidden_server.mjs'
import { createDb, FINAL } from './hidden_quota_model.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
const mem = () => {
  const m = new Map()
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}
const T0 = Date.UTC(2026, 11, 21, 13, 10) // 台北 21:10
function engine(cid, opts = {}) {
  const storage = opts.storage || mem()
  return createHidden(data, { key: 'rc_hidden_' + cid, storage, now: () => T0, mainDone: () => true, ...opts })
}
async function complete(db, uid, quest, cid) {
  const w = await db.hiddenTry(uid, quest, '名' + cid, { cid })
  for (let k = 0; k <= FINAL[quest]; k++) await db.progress(uid, quest, w.res, k, cid)
  return { w, f: await db.finish(uid, quest, w.res, cid) }
}

// ---------- P1-1 ----------
test('P1-1：B 角色完成渡船；同帳號 A 角色重連 → 不會被標完成、不會拿到獎勵、不會送 ACK；A 去擲骰回 other_char', async () => {
  const db = createDb({ rand: () => 0 })
  const { f } = await complete(db, 'u1', 'ferry', 'B')
  assert.equal(f.result, 'done')
  const st = db.status('u1')
  const A = engine('A')
  const did = A.sync(st, 'A')
  assert.deepEqual(did.other, ['ferry'])
  assert.notEqual(A.status('ferry'), 'done')
  assert.deepEqual([A.pending(), A.acks()], [[], []])
  // 伺服器端也擋：A 的角色編號送進度、領獎記號都不算
  const w = db.slots.find((s) => s.quest === 'ferry' && s.uid === 'u1')
  assert.equal(db.ack('u1', 'ferry', w.res, 'title', 'A').result, 'none')
  assert.equal((await db.progress('u1', 'ferry', w.res, 0, 'A')).result, 'expired')
  assert.equal((await db.hiddenTry('u1', 'ferry', 'A', { cid: 'A' })).result, 'other_char')
  // B 自己重連：照伺服器恢復完成、獎勵進待發
  const B = engine('B')
  B.sync(st, 'B')
  assert.equal(B.status('ferry'), 'done')
  assert.deepEqual(B.pending().map((p) => p.kind).sort(), ['cosmetic', 'title'])
})

test('P1-1：B 角色保留中（還沒做完），A 角色重連 → A 不會接著做 B 的進度；本機殘留的進行中也取消', async () => {
  const db = createDb({ rand: () => 0 })
  const w = await db.hiddenTry('u1', 'eighth', '乙', { cid: 'B' })
  await db.progress('u1', 'eighth', w.res, 0, 'B')
  const storage = mem()
  const A = engine('A', { storage })
  A.resumeHeld('eighth', 0, true) // 模擬 A 本機殘留的進行中
  assert.equal(A.status('eighth'), 'active')
  A.sync(db.status('u1'), 'A')
  assert.notEqual(A.status('eighth'), 'active')
  assert.equal(A.res('eighth'), null)
})

// ---------- P1-2 ----------
test('P1-2：本機說已完成（已確認）、伺服器沒有這個角色的完成紀錄 → 撤回完成與還沒發的獎勵（前端恢復只信伺服器）', async () => {
  const db = createDb({ rand: () => 0 })
  const C = engine('C')
  C.markDone('letter', {}) // 本機自己標的完成（例如竄改或舊資料）
  assert.equal(C.status('letter'), 'done')
  assert.equal(C.pending().length, 3)
  const did = C.sync(db.status('u9'), 'C')
  assert.deepEqual(did.revoked, ['letter'])
  assert.notEqual(C.status('letter'), 'done')
  assert.deepEqual(C.pending(), [])
})

test('P1-2：伺服器的權威持有清單有這個角色的完成 → 照它恢復，已記號的獎勵不再發', async () => {
  const db = createDb({ rand: () => 0 })
  const { w } = await complete(db, 'u1', 'ferry', 'C')
  db.ack('u1', 'ferry', w.res, 'title', 'C')
  const C = engine('C')
  C.sync(db.status('u1'), 'C')
  assert.equal(C.status('ferry'), 'done')
  assert.deepEqual(C.pending().map((p) => p.kind), ['cosmetic'])
})

// ---------- P1-3 ----------
test('P1-3：發到身上後領獎記號排進待確認清單；ACK 失敗留著下一輪補送，成功才拿掉；重連不重發已發過的獎勵', async () => {
  const db = createDb({ rand: () => 0 })
  const { w } = await complete(db, 'u1', 'ferry', 'C')
  const C = engine('C')
  C.sync(db.status('u1'), 'C')
  assert.ok(C.settle('title', 'ferry'))
  assert.ok(C.settle('cosmetic', 'ferry_hat'))
  assert.deepEqual(C.acks().map((a) => a.kind).sort(), ['cosmetic', 'title'])
  // 第一輪 ACK 全部失敗（斷線）
  let down = true
  const roller = { ack: async (q, res, part) => (down ? { result: 'error' } : db.ack('u1', q, res, part, 'C')) }
  assert.equal(await sendAcks(C, roller), 0)
  assert.equal(C.acks().length, 2, '失敗的記號還在')
  // 這時重連：伺服器還沒記號，但本機已經發過 → 不放回待發（不重發），記號照樣補送
  C.sync(db.status('u1'), 'C')
  assert.deepEqual(C.pending(), [])
  assert.equal(C.acks().length, 2)
  down = false
  assert.equal(await sendAcks(C, roller), 2)
  assert.deepEqual(C.acks(), [])
  assert.deepEqual(db.rewards[0].parts, { title: true, cosmetic: true })
  assert.equal(w.result, 'win')
})

// ---------- P1-4 ----------
test('P1-4：伺服器沒有隱藏任務（沒建表、沒部署函式）→ 互動點、線索、魚簍、潮燈、石台、委託路、郵筒全部停用，不扣背包', () => {
  const H = engine('D', { enabled: () => false })
  let took = 0
  assert.deepEqual(H.points(), [])
  assert.equal(H.basket(() => true, () => (took++, true)), null)
  assert.equal(took, 0, '不扣獸肉')
  assert.equal(H.lamp(), null)
  assert.equal(H.stone(), null)
  assert.equal(H.bounty('b16', 9), null)
  assert.equal(H.clue('ferry_old'), null)
  assert.equal(H.mailbox(() => true), null)
  assert.equal(H.enabled(), false)
  // 啟用後照常
  const E = engine('E', { enabled: () => true })
  assert.ok(E.points().length > 0)
  assert.ok(E.clue('ferry_old'))
  // 示範模式不受影響
  assert.equal(engine('F', { enabled: () => false, demo: true }).enabled(), true)
})

test('P1-4：判斷「伺服器沒有隱藏任務」：PGRST202／PGRST205／42P01／42883 或找不到函式、表；斷線逾時不算', () => {
  assert.ok(missingBackend({ result: 'error', code: 'PGRST202', error: 'Could not find the function public.hidden_status without parameters in the schema cache' }))
  assert.ok(missingBackend({ result: 'error', code: 'PGRST205', error: 'Could not find the table' }))
  assert.ok(missingBackend({ result: 'error', code: '42P01', error: 'relation "public.hidden_slots" does not exist' }))
  assert.ok(missingBackend({ result: 'error', code: '42883', error: 'function does not exist' }))
  assert.equal(missingBackend({ result: 'error', error: 'timeout' }), false)
  assert.equal(missingBackend({ result: 'ok' }), false)
  assert.equal(missingBackend(null), false)
})

// ---------- P2-1 ----------
test('P2-1：伺服器回保留過期 → 發送器記下終止、不再排程；之後三輪五秒定時器都不再送', async () => {
  const sent = []
  const S = createStepSender(async (q, res, step) => (sent.push(step), { result: 'expired' }), { wait: async () => {} })
  assert.equal((await S.want('eighth', 'r1', 1)).result, 'expired')
  assert.equal(S.ended('eighth'), 'expired')
  for (let tick = 0; tick < 3; tick++) if (S.behind('eighth')) await S.want('eighth', 'r1', 1)
  assert.equal((await S.want('eighth', 'r1', 2)).result, 'expired')
  assert.deepEqual(sent, [1], '只送了一次')
})

// ---------- P2-2 ----------
test('P2-2：換了保留編號，舊發送器那一輪回來後立刻停，不再用舊編號送', async () => {
  const sent = []
  let release
  const gate = new Promise((r) => (release = r))
  const send = async (q, res, step) => {
    sent.push(res + ':' + step)
    if (res === 'old') {
      await gate
      return { result: 'bad_step', step: -1 } // 舊的一輪本來還要接著補送 0、1、2
    }
    return { result: 'ok', step }
  }
  const S = createStepSender(send, { wait: async () => {} })
  const a = S.want('ferry', 'old', 2)
  await new Promise((r) => setImmediate(r))
  const b = S.want('ferry', 'new', 0) // 重新擲中，新的保留編號
  release()
  assert.equal((await a).result, 'stale')
  assert.equal((await b).result, 'ok')
  assert.deepEqual(sent.filter((x) => x.startsWith('old')), ['old:2'], '舊編號只送了那一次')
})
