// 0.17（12-21）hidden_quota v6 回歸測試：
// 一、伺服器核對「角色屬於這個帳號」（hidden_bind_char；擲骰、投信、進度、完成、領獎記號都要求已綁定）
// 二、別的玩家的限定稱號以伺服器紀錄為準（createTitleVerifier：合併查詢、快取、名字核對、總開關關閉不查）
// 三、獎勵說明（斗笠、提燈、郵差包的能力值；〈千羽迴信〉的數值）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHidden } from './hidden_quests.mjs'
import { createRoller, createStepSender, createTitleVerifier, LIMITED_TITLES } from './hidden_server.mjs'
import { createDb, FINAL } from './hidden_quota_model.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
const mem = () => {
  const m = new Map()
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}
const T0 = Date.UTC(2026, 11, 21, 13, 10)

// ---------- 一、帳號↔角色綁定（模型照 SQL v6，嚴格模式） ----------
test('v6 綁定：沒登記的角色擲骰／投信／進度／完成／領獎記號一律 not_bound；登記後才可以', async () => {
  const db = createDb({ rand: () => 0, autoBind: false })
  assert.equal((await db.hiddenTry('u1', 'ferry', '甲', { cid: 'A' })).result, 'not_bound')
  assert.equal((await db.post('u1', 'A')).result, 'not_bound')
  assert.equal(db.rolls.length, 0, '沒綁定的擲骰不記錄、不佔今天的次數')
  assert.deepEqual(db.bind('u1', 'A'), { result: 'ok', new: true })
  assert.deepEqual(db.bind('u1', 'A'), { result: 'ok' }, '同帳號重複登記：ok（不算新的）')
  const w = await db.hiddenTry('u1', 'ferry', '甲', { cid: 'A' })
  assert.equal(w.result, 'win')
  // 另一個角色 Z 沒登記：拿 A 的保留編號送進度、完成、記號都不行
  assert.equal((await db.progress('u1', 'ferry', w.res, 0, 'Z')).result, 'not_bound')
  for (let k = 0; k <= FINAL.ferry; k++) assert.equal((await db.progress('u1', 'ferry', w.res, k, 'A')).result, 'ok')
  assert.equal((await db.finish('u1', 'ferry', w.res, 'Z')).result, 'not_bound')
  assert.equal((await db.finish('u1', 'ferry', w.res, 'A')).result, 'done')
  assert.equal(db.ack('u1', 'ferry', w.res, 'title', 'Z').result, 'not_bound')
  assert.equal(db.ack('u1', 'ferry', w.res, 'title', 'A').result, 'ok')
})

test('v6 綁定：角色綁在 u1 之後，u2 登記回 taken、拿這個角色擲骰回 not_bound；格式不對 bad；沒登入 need_login；一個帳號最多 20 個角色', async () => {
  const db = createDb({ rand: () => 0, autoBind: false })
  db.bind('u1', 'A')
  assert.equal(db.bind('u2', 'A').result, 'taken')
  assert.equal((await db.hiddenTry('u2', 'ferry', '冒名', { cid: 'A' })).result, 'not_bound')
  assert.equal(db.chars.get('A'), 'u1', '綁定不會被搶走')
  assert.equal(db.bind('u1', 'a b').result, 'bad')
  assert.equal(db.bind('u1', '').result, 'bad')
  assert.equal(db.bind('u1', 'x'.repeat(33)).result, 'bad')
  assert.equal(db.bind(null, 'B').result, 'need_login')
  for (let i = 0; i < 19; i++) assert.equal(db.bind('u3', 'c' + i).result, 'ok')
  assert.equal(db.bind('u3', 'c19').result, 'ok')
  assert.equal(db.bind('u3', 'c20').result, 'limit', '第 21 個')
  assert.equal(db.bind('u3', 'c0').result, 'ok', '已登記的照樣 ok')
})

test('v6 公開查詢 hidden_titles：只回「名額已完成＋發獎紀錄＋角色確實綁在領獎帳號」；最多 50 個；沒有的不出現', async () => {
  const db = createDb({ rand: () => 0, autoBind: false })
  db.bind('u1', 'A')
  const w = await db.hiddenTry('u1', 'ferry', '甲', { cid: 'A' })
  for (let k = 0; k <= FINAL.ferry; k++) await db.progress('u1', 'ferry', w.res, k, 'A')
  assert.deepEqual(db.titles(['A']).titles, {}, '還沒完成：沒有')
  await db.finish('u1', 'ferry', w.res, 'A')
  assert.deepEqual(db.titles(['A', 'nobody']).titles, { A: { name: '甲', titles: ['ferry'] } })
  // 綁定被改到別的帳號（模擬資料不一致）→ 不算
  db.chars.set('A', 'u9')
  assert.deepEqual(db.titles(['A']).titles, {})
  db.chars.set('A', 'u1')
  const many = Array.from({ length: 60 }, (_, i) => 'x' + i).concat(['A'])
  assert.deepEqual(db.titles(many).titles, {}, '超過 50 個只看前 50 個')
})

// ---------- 一、前端：not_bound → 先登記再重送一次 ----------
function fakeClient(handler) {
  const calls = []
  return { calls, client: async () => ({ rpc: async (fn, args) => (calls.push(fn), { data: handler(fn, args, calls), error: null }) }) }
}
test('v6 前端：擲骰回 not_bound → 呼叫 hidden_bind_char → 登記成功後重送一次（拿到 win）', async () => {
  let bound = false
  const F = fakeClient((fn) => {
    if (fn === 'hidden_bind_char') return (bound = true), { result: 'ok', new: true }
    return bound ? { result: 'win', slot: 1, res: 'r1' } : { result: 'not_bound' }
  })
  const R = createRoller({ client: F.client, cid: () => 'A', name: () => '甲' })
  assert.deepEqual(await R.roll('ferry'), { result: 'win', slot: 1, res: 'r1' })
  assert.deepEqual(F.calls, ['hidden_try', 'hidden_bind_char', 'hidden_try'])
  // 進度、完成、領獎記號、投信也一樣
  for (const [name, go] of [
    ['hidden_progress', () => R.progress('ferry', 'r1', 0)],
    ['hidden_finish', () => R.finish('ferry', 'r1')],
    ['hidden_reward_ack', () => R.ack('ferry', 'r1', 'title')],
    ['hidden_letter_post', () => R.letterPost()],
  ]) {
    bound = false
    F.calls.length = 0
    await go()
    assert.deepEqual(F.calls, [name, 'hidden_bind_char', name], name)
  }
})

test('v6 前端：角色已經綁在別的帳號 → char_taken（不重送）；登記失敗（連不上）→ error；只重送一次，不會無限重試', async () => {
  const taken = fakeClient((fn) => (fn === 'hidden_bind_char' ? { result: 'taken' } : { result: 'not_bound' }))
  const R = createRoller({ client: taken.client, cid: () => 'A' })
  assert.deepEqual(await R.roll('ferry'), { result: 'char_taken', why: 'taken' })
  assert.deepEqual(taken.calls, ['hidden_try', 'hidden_bind_char'])
  const err = fakeClient((fn) => (fn === 'hidden_bind_char' ? { result: 'need_login' } : { result: 'not_bound' }))
  assert.equal((await createRoller({ client: err.client, cid: () => 'A' }).roll('ferry')).result, 'error')
  // 伺服器不一致：登記說 ok 但還是 not_bound → 只重送一次，回 not_bound（引擎當作錯誤）
  const odd = fakeClient((fn) => (fn === 'hidden_bind_char' ? { result: 'ok' } : { result: 'not_bound' }))
  assert.equal((await createRoller({ client: odd.client, cid: () => 'A' }).roll('ferry')).result, 'not_bound')
  assert.deepEqual(odd.calls, ['hidden_try', 'hidden_bind_char', 'hidden_try'])
})

test('v6 前端：引擎收到 char_taken → 說明「登記在別的帳號」、不開始任務、不記今天擲過；not_bound 當連線錯誤', () => {
  const ev = []
  const st = mem()
  const h = createHidden(data, { key: 'rc_hidden_A', storage: st, now: () => T0, mainDone: () => true, onEvent: (e) => ev.push(e) })
  assert.equal(h.rolled('ferry', { result: 'char_taken' }), false)
  assert.ok(ev.some((e) => e.type === 'say' && /登記在別的帳號/.test(e.lines[0])))
  assert.equal(h.status('ferry'), 'open', '沒開始任務')
  assert.equal(h.step('ferry'), undefined)
  assert.equal(JSON.parse(st.getItem('rc_hidden_A') || '{"ferry":{"rolled":""}}').ferry.rolled, '', '不記今天擲過（換回正確帳號還能擲）')
  ev.length = 0
  assert.equal(h.rolled('ferry', { result: 'not_bound' }), false)
  assert.ok(ev.some((e) => e.type === 'say' && /連不上伺服器/.test(e.lines[0])))
  assert.equal(h.status('ferry'), 'open')
})

test('v6 前端：進度發送器收到 char_taken → 停下，之後不再送', async () => {
  let n = 0
  const S = createStepSender(async () => (n++, { result: 'char_taken' }), { wait: async () => {} })
  assert.equal((await S.want('ferry', 'r1', 2)).result, 'char_taken')
  assert.equal((await S.want('ferry', 'r1', 3)).result, 'char_taken')
  assert.equal(n, 1)
  assert.equal(S.behind('ferry'), false, '不再排定時重送')
})

// ---------- 二、別的玩家的限定稱號 ----------
function verifier(opts = {}) {
  const lookups = []
  const timers = []
  let t = 1000
  let answer = opts.answer || ((cids) => ({ result: 'ok', titles: Object.fromEntries(cids.filter((c) => opts.db?.[c]).map((c) => [c, opts.db[c]])) }))
  const V = createTitleVerifier({
    lookup: async (cids) => (lookups.push(cids), answer(cids)),
    live: opts.live || (() => true),
    now: () => t,
    timer: (f) => timers.push(f),
  })
  return {
    V,
    lookups,
    run: async () => {
      while (timers.length) await timers.shift()()
    },
    pass: (ms) => (t += ms),
    setAnswer: (f) => (answer = f),
  }
}
test('v6 稱號核對：一般稱號直接顯示（不查）；限定稱號先 pending，同一批合成一次查詢；名字要跟伺服器紀錄相同', async () => {
  const E = verifier({ db: { A: { name: '甲', titles: ['ferry'] }, B: { name: '乙', titles: ['letter', 'eighth'] } } })
  assert.equal(E.V.check('A', '甲', 'lamp1'), 'yes')
  assert.equal(E.V.check('A', '甲', 'lynx'), 'yes')
  assert.equal(E.V.check('A', '甲', null), 'yes', '沒有稱號：照舊')
  assert.equal(E.V.check('A', '甲', 'ferry'), 'pending')
  assert.equal(E.V.check('B', '乙', 'letter'), 'pending')
  assert.equal(E.V.check('C', '丙', 'eighth'), 'pending')
  assert.equal(E.V.check('A', '甲', 'ferry'), 'pending')
  let changed = 0
  E.V.onChange(() => changed++)
  await E.run()
  assert.equal(E.lookups.length, 1, '三個角色合成一次')
  assert.deepEqual(E.lookups[0].sort(), ['A', 'B', 'C'])
  assert.equal(changed, 1, '查完通知重畫')
  assert.equal(E.V.check('A', '甲', 'ferry'), 'yes')
  assert.equal(E.V.check('A', '甲', 'letter'), 'no', '沒拿過的限定稱號')
  assert.equal(E.V.check('B', '乙', 'eighth'), 'yes')
  assert.equal(E.V.check('C', '丙', 'eighth'), 'no', '伺服器沒有紀錄')
  assert.equal(E.V.check('A', '冒名', 'ferry'), 'no', '拿別人的角色編號、名字不同')
  assert.equal(E.V.check('', '甲', 'ferry'), 'no', '沒有角色編號')
  assert.equal(E.lookups.length, 1, '快取期間不再查')
  assert.deepEqual([...LIMITED_TITLES].sort(), ['eighth', 'ferry', 'letter'])
})

test('v6 稱號核對：快取（有：10 分鐘、沒有：2 分鐘、查詢失敗：30 秒，期間一律不顯示）；超過 50 個分批查', async () => {
  const E = verifier({ db: { A: { name: '甲', titles: ['ferry'] } } })
  E.V.check('A', '甲', 'ferry')
  E.V.check('C', '丙', 'ferry')
  await E.run()
  E.pass(119000)
  assert.equal(E.V.check('C', '丙', 'ferry'), 'no')
  E.pass(2000)
  // v9：過期後先沿用上次查到的結果、背景重查（有稱號的人不會每 10 分鐘閃一下）
  assert.equal(E.V.check('C', '丙', 'ferry'), 'no', '沒有的 2 分鐘後重查（重查期間照舊不顯示）')
  assert.equal(E.V.check('A', '甲', 'ferry'), 'yes')
  await E.run()
  assert.equal(E.lookups.length, 2, '2 分鐘後重查了一次')
  assert.deepEqual(E.lookups[1], ['C'])
  E.pass(600000)
  E.setAnswer(() => ({ result: 'error' }))
  assert.equal(E.V.check('A', '甲', 'ferry'), 'yes', '有的 10 分鐘後重查（重查期間照舊顯示）')
  await E.run()
  assert.equal(E.lookups.length, 3, '10 分鐘後重查了一次')
  assert.equal(E.V.check('A', '甲', 'ferry'), 'no', '查詢失敗：不顯示')
  E.pass(29000)
  assert.equal(E.V.check('A', '甲', 'ferry'), 'no')
  E.pass(2000)
  assert.equal(E.V.check('A', '甲', 'ferry'), 'pending', '失敗 30 秒後重查')
  E.setAnswer(() => {
    throw Error('boom')
  })
  await E.run()
  assert.equal(E.V.check('A', '甲', 'ferry'), 'no', '丟例外也當失敗')
  const F = verifier({})
  for (let i = 0; i < 120; i++) F.V.check('p' + i, '名', 'ferry')
  await F.run()
  assert.deepEqual(F.lookups.map((x) => x.length), [50, 50, 20])
})

test('v6 稱號核對：總開關關閉（或實例失效）→ 限定稱號一律不顯示，也不查伺服器', async () => {
  let on = false
  const E = verifier({ live: () => on, db: { A: { name: '甲', titles: ['ferry'] } } })
  assert.equal(E.V.check('A', '甲', 'ferry'), 'no')
  assert.equal(E.V.check('A', '甲', 'lamp1'), 'yes')
  await E.run()
  assert.equal(E.lookups.length, 0)
  on = true
  assert.equal(E.V.check('A', '甲', 'ferry'), 'pending')
  await E.run()
  assert.equal(E.V.check('A', '甲', 'ferry'), 'yes')
  on = false
  assert.equal(E.V.check('A', '甲', 'ferry'), 'no', '關掉後連快取也不用')
})

test('v6 稱號核對：roller.titles 送 hidden_titles（最多 50 個角色）', async () => {
  const sent = []
  const client = async () => ({ rpc: async (fn, args) => (sent.push([fn, args]), { data: { result: 'ok', titles: {} }, error: null }) })
  const R = createRoller({ client, cid: () => 'A' })
  await R.titles(Array.from({ length: 70 }, (_, i) => 'c' + i))
  assert.equal(sent[0][0], 'hidden_titles')
  assert.equal(sent[0][1].p_cids.length, 50)
})

// ---------- 三、獎勵說明 ----------
test('v6 獎勵說明：斗笠 力量+2 耐力+2；提燈 命中+2 耐力+2；郵差包 敏捷+3 耐力+2 力量+1', () => {
  assert.equal(data.quests.ferry.reward.stats, '力量 +2、耐力 +2')
  assert.equal(data.quests.eighth.reward.stats, '命中 +2、耐力 +2')
  assert.equal(data.quests.letter.reward.stats, '敏捷 +3、耐力 +2、力量 +1')
})
