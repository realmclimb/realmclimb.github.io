// 12-21 Astra 審 claude-hidden eb4c1fc（暫不通過）的修正回歸測試：
// P1-1 換角拿錯獎勵、P1-2 只信伺服器的已確認紀錄、P1-3 ACK 失敗要補送、P1-4 伺服器沒有隱藏任務時安靜停用、
// P2-1 保留過期後停止重送、P2-2 換保留編號後舊發送器停止。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHidden } from './hidden_quests.mjs'
import { createStepSender, missingBackend, sendAcks, createRoller } from './hidden_server.mjs'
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
  assert.equal(C.held(), 3) // 第二輪起：伺服器確認前不發，先壓著
  const did = C.sync(db.status('u9'), 'C')
  assert.deepEqual(did.revoked, ['letter'])
  assert.notEqual(C.status('letter'), 'done')
  assert.deepEqual([C.pending(), C.held()], [[], 0])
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

// ========== Astra 第二輪（b97984c）==========
import { basketForBounty, watchBoard, createStatusPoller, grantReward, sceneKey, watchQuest, statusAccess, createLifeGuard, syncOnce } from './hidden_server.mjs'
import { createBountyBoard } from './bounty_board.mjs'

// eb4c1fc 留下的舊存檔：A 角色本機標了郵筒完成（已確認）、3 件待發（其實名額是同帳號 B 角色的）
function oldSave() {
  const storage = mem()
  const H0 = engine('A', { storage })
  H0.markDone('letter', {})
  assert.equal(H0.pending().length, 0, '新版：舊待發在伺服器確認前就已經看不到')
  return storage
}

test('第二輪 P1-1：舊存檔留下的待發獎勵，在伺服器確認「目前角色」的領獎資格前一律不發；伺服器說獎勵屬於 B → A 撤回，一件都沒發', async () => {
  const storage = oldSave()
  const A = engine('A', { storage })
  assert.equal(A.status('letter'), 'done')
  assert.deepEqual(A.pending(), [], '伺服器還沒回應：不發')
  assert.equal(A.held(), 3)
  // 缺表（停用）或訪客（need_google）時也一樣：沒有伺服器確認，不發
  assert.deepEqual(engine('A', { storage, enabled: () => false }).pending(), [])
  const db = createDb({ rand: () => 0 })
  const { f } = await complete(db, 'u1', 'ferry', 'B') // 用渡船代表「同帳號 B 角色完成」；郵筒換成 B 的紀錄
  assert.equal(f.result, 'done')
  const st = db.status('u1')
  st.slots = st.slots.map((x) => ({ ...x, quest: 'letter' }))
  st.rewards = st.rewards.map((x) => ({ ...x, quest: 'letter' }))
  A.sync(st, 'A')
  assert.notEqual(A.status('letter'), 'done')
  assert.deepEqual([A.pending(), A.held(), A.acks()], [[], 0, []])
})

test('第二輪 P1-1：伺服器確認目前角色、而且已經全部領過 → 舊待發清掉，不再發稱號和外觀；只確認一部分 → 只發剩下的', () => {
  const st = (parts) => ({ result: 'ok', slots: [{ quest: 'letter', slot: 1, status: 'done', res_id: 'r1', cid: 'A', progress: { step: 4 }, parts }], rewards: [{ quest: 'letter', slot: 1, cid: 'A', parts }] })
  const A = engine('A', { storage: oldSave() })
  A.sync(st({ title: true, cosmetic: true, item: true }), 'A')
  assert.equal(A.status('letter'), 'done')
  assert.deepEqual([A.pending(), A.held()], [[], 0])
  const B = engine('A', { storage: oldSave() })
  B.sync(st({ title: true }), 'A')
  assert.deepEqual(B.pending().map((p) => p.kind).sort(), ['cosmetic', 'item'])
})

test('第二輪 P1-2：隱藏任務停用（缺表）後才接 b16 → 委託板事件觸發重算，魚簍互動點出現；放棄後消失、再接又出現、交件後移除', () => {
  const bdata = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))
  const act2 = JSON.parse(readFileSync(new URL('./bounty_act2.json', import.meta.url)))
  const board = createBountyBoard({ ...bdata, cards: { ...bdata.cards, ...act2.cards } }, { key: 'k', storage: mem(), seed: 3, level: () => 7, mainDone: () => true, pay: () => ({ ok: true }), payXp: () => ({ ok: true }) })
  const H = engine('A', { enabled: () => false })
  let shown = basketForBounty(board, H.points()),
    calls = 0
  watchBoard(board, () => (calls++, (shown = basketForBounty(board, H.points()))))
  assert.equal(shown, false, '還沒接：沒有魚簍')
  assert.ok(board.accept('b16'))
  assert.equal(shown, true, '登入後（停用中）接件：魚簍互動點出現')
  assert.ok(board.abandon('b16'))
  assert.equal(shown, false, '放棄：消失')
  assert.ok(board.accept('b16'))
  assert.equal(shown, true, '再接：又出現')
  assert.ok(board.reach('b16', 'basket1'))
  assert.ok(board.claim('b16'))
  assert.equal(shown, false, '交件後移除')
  assert.ok(calls >= 5)
  // 隱藏任務啟用時魚簍由隱藏任務自己的互動點負責，不重複登記
  assert.equal(basketForBounty(board, engine('B', { enabled: () => true }).points()), false)
})

test('第二輪 P2：暫時連不上 5、15、30、60 秒退避；確定缺表每 5 分鐘再問；建表後不用重整就恢復（之後不再輪詢）', async () => {
  const seq = ['error', 'error', 'error', 'error', 'error', 'off', 'off', 'on']
  const states = []
  let pending = null
  const P = createStatusPoller({ check: async () => seq.shift(), timer: (f) => (pending = f), clear: () => {}, onState: (s) => states.push(s) })
  await P.run()
  while (pending) {
    const f = pending
    pending = null
    await f()
  }
  assert.deepEqual(P.delays, [5, 15, 30, 60, 60, 300, 300])
  assert.deepEqual(states, ['off', 'on'])
  assert.equal(P.state, 'on')
})

// ========== 預覽整合 claude-int ecc03ac 的交叉測試 ==========
const ownedApi = (owned) => ({ has: (id) => owned.has(id), grant: (id) => (owned.has(id) ? false : (owned.add(id), true)) })
function bountyBoard() {
  const bdata = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))
  const act2 = JSON.parse(readFileSync(new URL('./bounty_act2.json', import.meta.url)))
  return createBountyBoard({ ...bdata, cards: { ...bdata.cards, ...act2.cards } }, { key: 'k', storage: mem(), seed: 3, level: () => 7, mainDone: () => true, pay: () => ({ ok: true }), payXp: () => ({ ok: true }) })
}

test('預覽整合 P1-A：目前角色已持有的稱號／外觀（grant 回 false、has 回 true）視為已發，直接排領獎記號；三輪補發後待發 0、記號 2', () => {
  const H = engine('C')
  H.sync({ result: 'ok', slots: [{ quest: 'ferry', slot: 1, status: 'done', res_id: 'r1', cid: 'C', parts: {} }], rewards: [{ quest: 'ferry', slot: 1, cid: 'C', parts: {} }] }, 'C')
  assert.equal(H.pending().length, 2)
  const owned = new Set(['ferry', 'ferry_hat']) // 已經在 #316 那邊正式持有
  const titles = ownedApi(owned),
    cosmetics = ownedApi(owned)
  for (let round = 0; round < 3; round++) for (const p of H.pending()) if (grantReward(p, { titles, cosmetics })) H.settle(p.kind, p.id)
  assert.deepEqual([H.pending().length, H.acks().length], [0, 2])
})

test('預覽整合 P1-A：沒有 #316 介面（或介面丟錯）時當作未持有，保持待發、不報錯；沒持有就正常發', () => {
  for (const kind of ['title', 'cosmetic']) {
    assert.equal(grantReward({ kind, id: 'x' }, {}), false)
    assert.equal(grantReward({ kind, id: 'x' }, { titles: { has: () => { throw Error('x') } }, cosmetics: { has: () => { throw Error('x') } } }), false)
  }
  const owned = new Set()
  assert.equal(grantReward({ kind: 'title', id: 'eighth' }, { titles: ownedApi(owned) }), true)
  assert.equal(grantReward({ kind: 'cosmetic', id: 'tide_lamp' }, { cosmetics: ownedApi(owned) }), true)
  assert.ok(owned.has('eighth') && owned.has('tide_lamp'))
  // grant 回 false、has 也回 false（真的發不出去）：保持待發
  assert.equal(grantReward({ kind: 'title', id: 'letter' }, { titles: { has: () => false, grant: () => false } }), false)
})

test('預覽整合 P1-B：渡船完成後 b16 的魚簍照樣登記（隱藏任務完成、停用都不影響委託）', () => {
  const board = bountyBoard()
  assert.ok(board.accept('b16'))
  const H = engine('A', { enabled: () => true })
  H.markDone('ferry', { title: true, cosmetic: true })
  const pts = H.points()
  assert.ok(!pts.some((p) => p.target === 'ferry_basket'), '隱藏任務自己不再登記魚簍')
  assert.equal(basketForBounty(board, pts), true, '委託仍要登記魚簍')
  assert.equal(basketForBounty(board, engine('D', { enabled: () => false }).points()), true)
  assert.ok(board.reach('b16', 'basket1') && board.claim('b16'))
  assert.equal(basketForBounty(board, H.points()), false, '交件後移除')
})

test('預覽整合 P1-B：同一次登入主線條件剛完成 → 場景指紋改變、主線完成事件觸發重新登記', () => {
  const board = bountyBoard()
  let main = false
  const H = createHidden(data, { key: 'k', storage: mem(), now: () => T0, mainDone: () => main, enabled: () => true })
  const before = sceneKey(H, board)
  assert.equal(H.points().length, 0)
  main = true // 第二幕主線 07／09 剛完成
  assert.ok(H.points().length >= 3)
  assert.notEqual(sceneKey(H, board), before, '定時比對會發現要重新登記')
  const subs = new Set()
  const quest = { subscribe: (f) => (subs.add(f), () => subs.delete(f)) }
  let calls = 0
  const off = watchQuest(quest, () => calls++)
  for (const f of subs) f({ type: 'completed', id: '07' })
  assert.equal(calls, 1)
  off()
  assert.equal(subs.size, 0)
  assert.doesNotThrow(() => watchQuest(null, () => {})()) // 沒有主線引擎也不報錯
})

// ========== Astra 第三輪（9645342）==========
// v4 實際會產生的舊存檔：郵筒完成、三件待發（稱號、外觀、天賦球）；伺服器回三件都已領
const allTaken = { result: 'ok', slots: [{ quest: 'letter', slot: 1, status: 'done', res_id: 'r1', cid: 'B', parts: { title: true, cosmetic: true, item: true } }], rewards: [{ quest: 'letter', slot: 1, cid: 'B', parts: { title: true, cosmetic: true, item: true } }] }
function flakyStore() {
  const m = new Map()
  const st = { m, fail: 0, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem(k, v) { if (st.fail > 0) { st.fail--; throw Error('QuotaExceededError') } m.set(k, String(v)) } }
  return st
}
// 發獎（真的 grantReward）：#316 正式介面的行為（只查目前角色正式存檔；已持有時 grant 回 false、has 回 true）
function realApis(store, cid) {
  const saved = (key, field, id) => (JSON.parse(store.getItem(key + cid) || 'null')?.[field] || []).includes(id)
  const add = (key, field, id) => {
    const d = JSON.parse(store.getItem(key + cid) || '{}')
    d[field] = [...(d[field] || []), id]
    store.setItem(key + cid, JSON.stringify(d))
  }
  const titles = { has: (id) => saved('rc_title_', 'own', id), grant: (id) => (saved('rc_title_', 'own', id) ? false : (add('rc_title_', 'own', id), true)) }
  const cosmetics = { has: (id) => saved('rc_inv_', 'ownedCosmetics', id), grant: (id) => (saved('rc_inv_', 'ownedCosmetics', id) ? false : (add('rc_inv_', 'ownedCosmetics', id), true)) }
  const items = {}
  const inv = { count: (id) => items[id] || 0, gain: (g, list) => list.map(([id, n]) => ((items[id] = (items[id] || 0) + n), [id, n])) }
  return { titles, cosmetics, inv, items }
}
function payAll(H, apis) {
  let given = 0
  for (let round = 0; round < 3; round++) for (const p of H.pending()) if (grantReward(p, apis)) (given++, H.settle(p.kind, p.id))
  return given
}

test('第三輪 P1：伺服器回三件都已領，但清舊待發時第一次存檔失敗 → 不算確認、一件都不發、排下一次同步；下一次同步成功後清掉，仍然 0 發 0 記號', () => {
  const store = flakyStore()
  const H0 = createHidden(data, { key: 'rc_hidden_B', storage: store, now: () => T0, mainDone: () => true })
  H0.markDone('letter', {})
  H0.setRes('letter', 'r1') // 舊存檔已經記著這次的保留編號（同步時第一筆寫入就是清舊待發）
  const H = createHidden(data, { key: 'rc_hidden_B', storage: store, now: () => T0, mainDone: () => true })
  const apis = realApis(store, 'B')
  store.fail = 1 // rc_hidden_B 第一次寫入失敗，之後正常
  const did = H.sync(allTaken, 'B')
  assert.deepEqual(did.retry, ['letter'])
  assert.equal(H.needsSync(), true)
  assert.deepEqual([H.pending(), H.held()], [[], 3])
  assert.equal(payAll(H, apis), 0)
  H.sync(allTaken, 'B')
  assert.equal(H.needsSync(), false)
  assert.deepEqual([H.pending(), H.held(), H.acks()], [[], 0, []])
  assert.equal(payAll(H, apis), 0)
  assert.deepEqual([apis.titles.has('letter'), apis.cosmetics.has('mail_bag'), apis.items.orb_thousand_cranes || 0], [false, false, 0])
})

test('第三輪 P1：hidden_finish 回 done、但記「已確認」時存檔失敗 → 不算確認、不發；下一輪成功才發', () => {
  const store = flakyStore()
  const H = createHidden(data, { key: 'rc_hidden_C', storage: store, now: () => T0, mainDone: () => true })
  H.resumeHeld('eighth', 2, true)
  // 走完最後一步
  H.pulse()
  for (let k = 0; k < 5 && H.dialog; k++) H.confirm()
  if (H.status('eighth') !== 'done') { H.interact('eighth_eaves'); H.confirm() }
  assert.equal(H.status('eighth'), 'done')
  store.fail = 1
  assert.equal(H.finished('eighth', true), false)
  assert.deepEqual(H.pending(), [])
  assert.equal(H.finished('eighth', true), true)
  assert.equal(H.pending().length, 2)
})

test('第三輪 P2：訪客（need_google）可以看線索但不同步獎勵：三輪定時器 0 次 ACK、記號保留；重新取得資格後補送', async () => {
  assert.deepEqual(statusAccess({ result: 'need_google' }), { avail: 'on', clues: true, rewards: false })
  assert.deepEqual(statusAccess({ result: 'ok' }), { avail: 'on', clues: true, rewards: true, guest: false })
  assert.deepEqual(statusAccess({ result: 'error', code: 'PGRST202' }), { avail: 'off', clues: false, rewards: false })
  assert.equal(statusAccess({ result: 'error', error: 'timeout' }), null)
  const db = createDb({ rand: () => 0 })
  const { w } = await complete(db, 'u1', 'ferry', 'C')
  const H = engine('C')
  H.sync(db.status('u1'), 'C')
  H.settle('title', 'ferry')
  H.settle('cosmetic', 'ferry_hat')
  let sent = 0
  const roller = { ack: async (q, res, part) => (sent++, db.ack('u1', q, res, part, 'C')) }
  let access = statusAccess({ result: 'need_google' })
  for (let tick = 0; tick < 3; tick++) await sendAcks(H, roller, () => access.rewards)
  assert.deepEqual([sent, H.acks().length], [0, 2])
  access = statusAccess({ result: 'ok' }) // 綁定 Google、重新登入
  assert.equal(await sendAcks(H, roller, () => access.rewards), 2)
  assert.deepEqual([sent, H.acks().length], [2, 0])
  assert.equal(w.result, 'win')
})

test('預覽整合 P1-A（照 #316 d8a4593 的正式介面行為）：正式存檔已持有 → 視為已發、排記號；換角讀另一個角色的存檔 → 不算持有、照常發', () => {
  const store = flakyStore()
  store.setItem('rc_title_C', JSON.stringify({ own: ['ferry'] }))
  store.setItem('rc_inv_C', JSON.stringify({ ownedCosmetics: ['ferry_hat'] }))
  const st = { result: 'ok', slots: [{ quest: 'ferry', slot: 1, status: 'done', res_id: 'r1', cid: 'C', parts: {} }], rewards: [{ quest: 'ferry', slot: 1, cid: 'C', parts: {} }] }
  const H = createHidden(data, { key: 'rc_hidden_C', storage: store, now: () => T0, mainDone: () => true })
  H.sync(st, 'C')
  const apis = realApis(store, 'C')
  assert.equal(apis.titles.grant('ferry'), false) // 已持有時 grant 回 false
  assert.equal(payAll(H, apis), 2)
  assert.deepEqual([H.pending().length, H.acks().length], [0, 2])
  // 另一個角色 D：正式存檔沒有 → 照常發到 D 身上
  const D = createHidden(data, { key: 'rc_hidden_D', storage: store, now: () => T0, mainDone: () => true })
  D.sync({ ...st, slots: st.slots.map((x) => ({ ...x, cid: 'D' })), rewards: st.rewards.map((x) => ({ ...x, cid: 'D' })) }, 'D')
  const apisD = realApis(store, 'D')
  assert.equal(payAll(D, apisD), 2)
  assert.deepEqual([apisD.titles.has('ferry'), apisD.cosmetics.has('ferry_hat')], [true, true])
})

// ========== Astra 第四輪（換角時序、輪詢）==========
async function drive(P, pendingRef) {
  while (pendingRef.f) {
    const f = pendingRef.f
    pendingRef.f = null
    await f()
  }
}

test('第四輪 P2-1：訪客（off）→ 恢復資格後同步存檔失敗（error）→ 離開 off、回到 5／15 秒退避，不用等 5 分鐘', async () => {
  const seq = ['off', 'error', 'error', 'on']
  const ref = { f: null }
  const P = createStatusPoller({ check: async () => seq.shift(), timer: (f) => (ref.f = f), clear: () => {} })
  await P.run()
  await drive(P, ref)
  assert.deepEqual(P.delays, [300, 5, 15])
  assert.equal(P.state, 'on')
})

test('第四輪 P2：實例有效＝還沒銷毀＋角色一致＋分頁可寫入（三項各自獨立）', () => {
  let cur = 'A',
    w = true
  const g = createLifeGuard({ cid: 'A', currentCid: () => cur, writable: () => w })
  assert.equal(g.valid(), true)
  w = false
  assert.equal(g.valid(), false, '分頁被接管（唯讀）')
  w = true
  cur = 'B'
  assert.equal(g.valid(), false, '換角（RCMP.writable 不核對角色，要獨立檢查）')
  cur = 'A'
  g.destroy()
  assert.equal(g.valid(), false, '已銷毀')
})

test('第四輪 P2：A 查詢途中銷毀 → B 初始化 → A 的伺服器回應晚到 → A 不同步、不發獎、不送記號，B 的正式存檔不受影響', async () => {
  const db = createDb({ rand: () => 0 })
  await complete(db, 'u1', 'ferry', 'A')
  const store = flakyStore()
  let cur = 'A'
  const gA = createLifeGuard({ cid: 'A', currentCid: () => cur })
  const A = createHidden(data, { key: 'rc_hidden_A', storage: store, now: () => T0, mainDone: () => true })
  let release
  const late = new Promise((r) => (release = r))
  const rollerA = { status: async () => (await late, db.status('u1')) }
  const pending = syncOnce({ roller: rollerA, H: A, cid: 'A', guard: gA })
  // A 銷毀、換成 B（B 初始化自己的正式背包與稱號）
  gA.destroy()
  cur = 'B'
  const B = createHidden(data, { key: 'rc_hidden_B', storage: store, now: () => T0, mainDone: () => true })
  const apisB = realApis(store, 'B')
  release()
  assert.equal(await pending, 'stale')
  assert.notEqual(A.status('ferry'), 'done')
  assert.deepEqual([A.pending(), A.acks()], [[], []])
  // 就算 A 的引擎裡有東西，失效的實例也不准發（遊戲的 flush 先檢查 valid）
  if (gA.valid()) payAll(A, apisB)
  assert.deepEqual([apisB.titles.has('ferry'), apisB.cosmetics.has('ferry_hat')], [false, false])
  assert.equal(B.status('ferry'), 'open')
})

test('第四輪 P2：兩個分頁，新頁接管後舊頁唯讀 → 舊頁三輪定時器 0 次 ACK、記號保留；送到一半被接管也立刻停', async () => {
  const db = createDb({ rand: () => 0 })
  const { w } = await complete(db, 'u1', 'ferry', 'C')
  const H = engine('C')
  H.sync(db.status('u1'), 'C')
  H.settle('title', 'ferry')
  H.settle('cosmetic', 'ferry_hat')
  let writable = false
  const g = createLifeGuard({ cid: 'C', writable: () => writable })
  let sent = 0
  const roller = { ack: async (q, res, part) => (sent++, db.ack('u1', q, res, part, 'C')) }
  for (let tick = 0; tick < 3; tick++) await sendAcks(H, roller, () => g.valid())
  assert.deepEqual([sent, H.acks().length], [0, 2])
  // 可以寫入的分頁：送第一筆的途中被接管 → 第二筆不送
  writable = true
  const slow = { ack: async (q, res, part) => { sent++; writable = false; return db.ack('u1', q, res, part, 'C') } }
  await sendAcks(H, slow, () => g.valid())
  assert.equal(sent, 1)
  assert.equal(H.acks().length, 2, '回來時已失效：不清記號（留給有效的分頁）')
  assert.equal(w.result, 'win')
})

test('最終複驗 P2：郵筒投信送出前就要檢查實例有效（唯讀分頁、已銷毀、換角不得呼叫 hidden_letter_post）', async () => {
  // mountHidden 需要整個場景，這裡改查原始碼：r.post 分支裡，letterPost() 之前必須先有 valid() 檢查
  const { readFile } = await import('node:fs/promises')
  const src = await readFile(new URL('./hidden_game.mjs', import.meta.url), 'utf8')
  const i = src.indexOf('if (r.post) {')
  const j = src.indexOf('roller.letterPost()', i)
  assert.ok(i > 0 && j > i, '找不到投信分支')
  assert.match(src.slice(i, j), /if \(!valid\(\)\) return/, '投信送出前沒有檢查實例有效')
})

// ========== Astra 掃描 d71c073（正式開放前）：模組層 ==========
test('掃描 P2-1：進度第一次失敗、等待重送期間實例失效 → 不送第二次（發送器自己就擋，不靠 rpc）', async () => {
  let ok = true,
    sent = 0
  let release
  const gap = new Promise((r) => (release = r))
  const S = createStepSender(async () => (sent++, { result: 'error' }), { wait: () => gap, valid: () => ok })
  const p = S.want('ferry', 'r1', 1)
  await new Promise((r) => setImmediate(r))
  assert.equal(sent, 1)
  ok = false // 等 1.5 秒的期間被銷毀／接管
  release()
  assert.equal((await p).result, 'stale')
  assert.equal(sent, 1)
  assert.equal(S.ended('ferry'), '', '不記成終止（留給有效的實例接手）')
})

test('掃描 P2-2：等 Supabase client 回來前實例失效 → 投信等請求都不送出；送出前就失效也不送', async () => {
  let ok = true,
    open
  const calls = []
  const client = { rpc: async (fn) => (calls.push(fn), { data: { result: 'posted' }, error: null }) }
  const R = createRoller({ client: () => new Promise((r) => (open = () => r(client))), cid: () => 'A', valid: () => ok })
  const p = R.letterPost()
  await new Promise((r) => setImmediate(r))
  ok = false // 換角
  open()
  assert.deepEqual(await p, { result: 'stale' })
  assert.deepEqual(calls, [])
  assert.deepEqual(await R.roll('ferry'), { result: 'stale' })
  assert.deepEqual(await R.traces('ferry'), [])
  ok = true
  const R2 = createRoller({ client: async () => client, cid: () => 'A', valid: () => ok })
  assert.equal((await R2.letterPost()).result, 'posted', '對照：有效時照常送')
})

test('掃描 P2-3：引擎的 alive 失效 → 確認任務、投信記錄、魚簍、擲骰結果都不寫，也不跳提示', () => {
  let ok = true
  const storage = mem()
  const ev = []
  const H = createHidden(data, { key: 'k', storage, now: () => T0, mainDone: () => true, alive: () => ok, onEvent: (e) => ev.push(e.type) })
  assert.ok(H.resumeHeld('letter', 1, true))
  const saved = storage.getItem('k')
  ok = false
  H.interact('crane1')
  assert.equal(H.confirm(), false)
  assert.equal(H.posted(T0, () => true).lines.length, 0)
  let took = 0
  H.basket(() => true, () => (took++, true))
  assert.equal(H.rolled('ferry', { result: 'win', res_id: 'r' }), false)
  assert.equal(storage.getItem('k'), saved, '存檔完全沒變')
  assert.equal(took, 0)
  assert.equal(ev.filter((t) => t === 'hint').length, 0, '失效實例不跳提示')
})

test('掃描 P2-4：rc_cid 讀不到（被移除、讀取失敗）＝無效', () => {
  assert.equal(createLifeGuard({ cid: 'A', currentCid: () => null }).valid(), false)
  assert.equal(createLifeGuard({ cid: 'A', currentCid: () => undefined }).valid(), false)
  assert.equal(createLifeGuard({ cid: 'A', currentCid: () => 'A' }).valid(), true)
})

test('P3：損壞存檔的備份 → 失效實例不寫 <鍵>_bad；有效實例照常備份', () => {
  const s1 = mem()
  s1.setItem('rc_hidden_A', '{壞掉')
  createHidden(data, { key: 'rc_hidden_A', storage: s1, now: () => T0, alive: () => false })
  assert.equal(s1.getItem('rc_hidden_A_bad'), null)
  const s2 = mem()
  s2.setItem('rc_hidden_A', '{壞掉')
  const H = createHidden(data, { key: 'rc_hidden_A', storage: s2, now: () => T0 })
  assert.equal(s2.getItem('rc_hidden_A_bad'), '{壞掉')
  assert.equal(H.readOnly, true)
})
