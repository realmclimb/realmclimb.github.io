// 0.17 v9（12-21，claude-verify）：別人畫面上的限定外觀比照限定稱號以伺服器紀錄為準（公開查詢 hidden_cosmetics），
// 稱號與外觀共用的核對（createPublicCheck）：通過才顯示、偽造存檔不顯示、查詢失敗安全退回、節流、總開關關閉不打伺服器。
// mp.js 的接線（遠端名牌、外觀碼、廣播帶角色編號）在 mp/peer_verify.test.mjs。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRoller, createTitleVerifier, createCosmeticVerifier, LIMITED_COSMETICS, LIMITED_COSMETIC_MASK } from './hidden_server.mjs'
import { pieces } from './cosmetics.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
const SQL = readFileSync(new URL('../docs/hidden/hidden_quota.sql', import.meta.url), 'utf8')

// 假時鐘＋假定時器：timer 記下到期時間；tick(ms) 把時間往前推、依序跑到期的定時器（查詢一律立刻回來，除非用 hold 拿住）
function harness(make, { rows = {}, field = 'cosmetics', live = () => true, extra = {} } = {}) {
  const lookups = []
  const timers = []
  let t = 1000
  let answer = (cids) => ({ result: 'ok', [field]: Object.fromEntries(cids.filter((c) => rows[c]).map((c) => [c, rows[c]])) })
  let gate = null
  const V = make({
    lookup: async (cids) => {
      lookups.push([...cids])
      if (gate) await gate
      return answer(cids)
    },
    live,
    now: () => t,
    timer: (f, ms) => timers.push({ f, at: t + ms, ms }),
    ...extra,
  })
  const settle = async () => {
    for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r))
  }
  return {
    V,
    lookups,
    timers,
    now: () => t,
    async tick(ms = 0) {
      t += ms
      for (;;) {
        timers.sort((a, b) => a.at - b.at)
        if (!timers.length || timers[0].at > t) break
        timers.shift().f() // 不等查詢回來（hold 拿住時查詢會一直在路上）
        await settle()
      }
    },
    async run() {
      while (timers.length) {
        timers.sort((a, b) => a.at - b.at)
        if (timers[0].at > t) t = timers[0].at
        timers.shift().f()
        await settle()
      }
    },
    setAnswer: (f) => (answer = f),
    hold() {
      let open
      gate = new Promise((r) => (open = r))
      return () => ((gate = null), open())
    },
    settle,
  }
}
const cos = (o) => harness(createCosmeticVerifier, { field: 'cosmetics', ...o })
const ttl = (o) => harness(createTitleVerifier, { field: 'titles', ...o })

test('v9 外觀位元跟 cosmetics.mjs 一致（斗笠 1、郵差包 2、提燈 4），任務 → 外觀跟 hidden_quests.json、SQL 一致', () => {
  assert.deepEqual({ ...LIMITED_COSMETICS }, Object.fromEntries(pieces.map((p) => [p.id, p.bit])))
  assert.deepEqual({ ...LIMITED_COSMETICS }, { ferry_hat: 1, mail_bag: 2, tide_lamp: 4 })
  assert.equal(LIMITED_COSMETIC_MASK, 7)
  const fn = SQL.slice(SQL.indexOf('create or replace function public.hidden_cosmetics'), SQL.indexOf('$$;', SQL.indexOf('create or replace function public.hidden_cosmetics')))
  for (const [q, v] of Object.entries(data.quests)) assert.ok(fn.includes(`('${q}', '${v.reward.cosmetic}')`), q + ' → ' + v.reward.cosmetic)
  assert.match(SQL, /grant execute on function public\.hidden_cosmetics\(text\[\]\) to anon, authenticated;/)
  assert.match(SQL, /revoke all on function [^;]*public\.hidden_cosmetics\(text\[\]\)[^;]* from public, anon, authenticated;/)
})

test('v9 通過才顯示：伺服器紀錄有這個角色、這件外觀、名字相同才保留那個位元；查詢中先畫成沒戴', async () => {
  const E = cos({ rows: { A: { name: '甲', cosmetics: ['ferry_hat', 'tide_lamp'] } } })
  assert.equal(E.V.mask('A', '甲', 7), 0, '還沒查：限定外觀一律先拿掉')
  assert.equal(E.V.check('A', '甲', 'ferry_hat'), 'pending')
  assert.equal(E.V.mask('A', '甲', 0), 0, '沒戴：不用查')
  await E.run()
  assert.equal(E.lookups.length, 1)
  assert.equal(E.V.mask('A', '甲', 7), 5, '斗笠＋提燈通過，郵差包沒有紀錄')
  assert.equal(E.V.mask('A', '甲', 1), 1)
  assert.equal(E.V.mask('A', '甲', 4), 4)
  assert.equal(E.V.mask('A', '甲', 2), 0)
  assert.equal(E.V.check('A', '甲', 'ferry_hat'), 'yes')
  assert.equal(E.V.check('A', '甲', 'mail_bag'), 'no')
  assert.equal(E.V.check('A', '甲', 'cloak_wolf'), 'yes', '不是限定外觀：不查')
  assert.equal(E.lookups.length, 1, '快取期間不再查')
})

test('v9 偽造存檔不顯示：伺服器沒有紀錄、拿別人的角色編號（名字不同）、編號格式不對、外觀碼亂填一律畫成沒戴', async () => {
  const E = cos({ rows: { A: { name: '甲', cosmetics: ['mail_bag'] }, W: { name: '戊', cosmetics: ['crown', 'ferry_hat'] } } })
  E.V.mask('A', '甲', 2)
  E.V.mask('B', '乙', 7)
  E.V.mask('W', '戊', 7)
  await E.run()
  assert.equal(E.V.mask('B', '乙', 7), 0, '改存檔戴上三件，伺服器沒有紀錄')
  assert.equal(E.V.mask('A', '冒名', 2), 0, '拿別人的角色編號、名字不同')
  assert.equal(E.V.mask('A', '甲', 7), 2, '只保留伺服器發過的那一件')
  assert.equal(E.V.mask('W', '戊', 7), 1, '伺服器回不認得的 id 不算')
  for (const bad of ['', null, undefined, 'a b', 'x'.repeat(33), 42]) assert.equal(E.V.mask(bad, '甲', 7), 0, String(bad))
  for (const code of [8, -1, 1.5, '7', null]) assert.equal(E.V.mask('A', '甲', code), 0, String(code))
  await E.run()
  assert.deepEqual(E.lookups.flat().sort(), ['A', 'B', 'W'], '格式不對的編號不送伺服器')
  // 名字只比前 16 字（多人名牌只送 16 字）
  const L = ttl({ rows: { L: { name: '一二三四五六七八九十甲乙丙丁戊己庚辛', titles: ['ferry'] } } })
  L.V.check('L', '一二三四五六七八九十甲乙丙丁戊己', 'ferry')
  await L.run()
  assert.equal(L.V.check('L', '一二三四五六七八九十甲乙丙丁戊己', 'ferry'), 'yes')
  assert.equal(L.V.check('L', '一二三四五六七八九十甲乙丙丁戊', 'ferry'), 'no')
})

test('v9 查詢失敗安全退回：伺服器錯誤、丟例外、格式不對都當作沒有（30 秒後重查），重畫回呼丟錯也不影響其他人', async () => {
  const E = cos({ rows: { A: { name: '甲', cosmetics: ['ferry_hat'] } } })
  let seen = 0
  E.V.onChange(() => {
    throw Error('畫面壞了')
  })
  E.V.onChange(() => seen++)
  E.setAnswer(() => ({ result: 'error' }))
  E.V.mask('A', '甲', 1)
  await E.run()
  assert.equal(seen, 1, '前一個回呼丟錯，後一個照樣通知')
  assert.equal(E.V.mask('A', '甲', 1), 0)
  assert.equal(E.V.check('A', '甲', 'ferry_hat'), 'no')
  await E.tick(29000)
  E.V.mask('A', '甲', 1)
  await E.tick(0)
  assert.equal(E.lookups.length, 1, '失敗 30 秒內不重查')
  E.setAnswer(() => {
    throw Error('boom')
  })
  await E.tick(2000)
  assert.equal(E.V.mask('A', '甲', 1), 0, '過期重查中：失敗的結果不沿用，照樣不畫')
  await E.run()
  assert.equal(E.lookups.length, 2)
  assert.equal(E.V.mask('A', '甲', 1), 0, '丟例外也當失敗')
  for (const bad of [{ result: 'ok' }, { result: 'ok', cosmetics: 'x' }, { result: 'ok', cosmetics: { A: 'x' } }, { result: 'ok', cosmetics: { A: { name: '甲', cosmetics: 'ferry_hat' } } }, null, 'ok']) {
    E.setAnswer(() => bad)
    await E.tick(40000)
    E.V.mask('A', '甲', 1)
    await E.run()
    assert.equal(E.V.mask('A', '甲', 1), 0, JSON.stringify(bad))
  }
  // 成功過、之後重查失敗：不再沿用
  E.setAnswer((cids) => ({ result: 'ok', cosmetics: { A: { name: '甲', cosmetics: ['ferry_hat'] } } }))
  await E.tick(40000)
  E.V.mask('A', '甲', 1)
  await E.run()
  assert.equal(E.V.mask('A', '甲', 1), 1)
  E.setAnswer(() => ({ result: 'error' }))
  await E.tick(600001)
  assert.equal(E.V.mask('A', '甲', 1), 1, '過期重查中先沿用上次查到的')
  await E.run()
  assert.equal(E.V.mask('A', '甲', 1), 0, '重查失敗就不顯示')
})

test('v9 節流：30 人每秒 10 次廣播、持續 60 秒 → 只查 1 次；查詢中不重複排隊、同一時間只有一個查詢、兩次查詢至少隔 2 秒', async () => {
  const rows = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['p' + i, { name: 'n' + i, cosmetics: i % 2 ? ['ferry_hat'] : [] }]))
  const E = cos({ rows })
  for (let round = 0; round < 600; round++) {
    for (let i = 0; i < 30; i++) E.V.mask('p' + i, 'n' + i, 1)
    await E.tick(100)
  }
  assert.equal(E.lookups.length, 1, '60 秒內只查一次（沒有的 2 分鐘後才重查）')
  assert.equal(E.lookups[0].length, 30)
  assert.equal(E.V.mask('p1', 'n1', 1), 1)
  assert.equal(E.V.mask('p2', 'n2', 1), 0)
  // 查詢在路上（伺服器慢）：同一批角色不重複排隊，也不另開第二個查詢
  const F = cos({ rows })
  const open = F.hold()
  F.V.mask('p1', 'n1', 1)
  await F.tick(300)
  assert.equal(F.lookups.length, 1)
  for (let k = 0; k < 50; k++) {
    F.V.mask('p1', 'n1', 1)
    F.V.mask('p3', 'n3', 1)
    await F.tick(100)
  }
  assert.equal(F.lookups.length, 1, '第一個查詢還沒回來：不另開查詢')
  open()
  await F.settle()
  await F.run()
  assert.deepEqual(F.lookups, [['p1'], ['p3']], 'p1 查詢中不重複排隊；p3 等前一個回來才查')
  // 120 個角色：一次最多 50 個，下一批至少隔 2 秒
  const G = cos({})
  for (let i = 0; i < 120; i++) G.V.mask('q' + i, 'x', 1)
  assert.equal(G.timers.length, 1, '同一批只排一個定時器')
  await G.tick(300)
  assert.equal(G.lookups.length, 1)
  assert.equal(G.timers[0].ms, 2000, '下一批隔 2 秒')
  await G.tick(1999)
  assert.equal(G.lookups.length, 1)
  await G.tick(1)
  await G.tick(2000)
  assert.deepEqual(G.lookups.map((x) => x.length), [50, 50, 20])
  // 有人一直換角色編號：排隊最多 200 個，多的這一輪不排（之後再被看到時才排）
  const H = cos({})
  for (let i = 0; i < 1000; i++) H.V.mask('z' + i, 'x', 1)
  await H.run()
  assert.equal(H.lookups.flat().length, 200)
  assert.equal(H.lookups.length, 4)
  // 快取有上限（2000 個角色）
  const C = cos({ extra: { cap: 100 } })
  for (let r = 0; r < 5; r++) {
    for (let i = 0; i < 150; i++) C.V.mask('c' + r + '_' + i, 'x', 1)
    await C.run()
  }
  assert.equal(C.lookups.flat().length, 750)
  C.V.mask('c4_149', 'x', 1)
  await C.run()
  assert.equal(C.lookups.flat().length, 750, '最近查過的還在快取')
  C.V.mask('c0_0', 'x', 1)
  await C.run()
  assert.equal(C.lookups.flat().length, 751, '最舊的已經被丟掉（快取不會一直長大）')
})

test('v9 節流（稱號）：查詢中不重複排隊、兩次查詢至少隔 2 秒；有稱號的人過期後先沿用、背景重查（不會每 10 分鐘閃一下）', async () => {
  const E = ttl({ rows: { A: { name: '甲', titles: ['letter'] } } })
  const open = E.hold()
  E.V.check('A', '甲', 'letter')
  await E.tick(300)
  for (let k = 0; k < 30; k++) {
    assert.equal(E.V.check('A', '甲', 'letter'), 'pending')
    await E.tick(100)
  }
  assert.equal(E.lookups.length, 1)
  open()
  await E.settle()
  assert.equal(E.V.check('A', '甲', 'letter'), 'yes')
  await E.tick(600000)
  assert.equal(E.V.check('A', '甲', 'letter'), 'yes', '過期：先沿用')
  await E.run()
  assert.equal(E.lookups.length, 2, '背景重查一次')
  assert.equal(E.V.check('A', '甲', 'letter'), 'yes')
})

test('v9 總開關關閉（或實例失效）：外觀、稱號一律不顯示，完全不打伺服器（連排程都不排）；已排好的查詢在關閉後也不送', async () => {
  let on = false
  const E = cos({ live: () => on, rows: { A: { name: '甲', cosmetics: ['ferry_hat'] } } })
  const T = ttl({ live: () => on, rows: { A: { name: '甲', titles: ['ferry'] } } })
  for (let k = 0; k < 100; k++) {
    assert.equal(E.V.mask('A', '甲', 7), 0)
    assert.equal(E.V.check('A', '甲', 'ferry_hat'), 'no')
    assert.equal(T.V.check('A', '甲', 'ferry'), 'no')
    await E.tick(1000)
    await T.tick(1000)
  }
  assert.equal(E.timers.length + T.timers.length, 0, '沒有排任何查詢')
  assert.equal(E.lookups.length + T.lookups.length, 0)
  assert.equal(E.V.live(), false)
  assert.equal(T.V.live(), false)
  on = true
  assert.equal(E.V.live(), true)
  assert.equal(E.V.mask('A', '甲', 7), 0)
  on = false
  await E.run()
  assert.equal(E.lookups.length, 0, '排好之後才關：到時間也不送')
  on = true
  E.V.mask('A', '甲', 7)
  await E.run()
  assert.equal(E.V.mask('A', '甲', 7), 1)
  on = false
  assert.equal(E.V.mask('A', '甲', 7), 0, '關掉後連快取也不用')
  // live() 丟錯＝關閉
  const X = cos({ live: () => {
    throw Error('x')
  } })
  assert.equal(X.V.mask('A', '甲', 7), 0)
  assert.equal(X.V.live(), false)
  await X.run()
  assert.equal(X.lookups.length, 0)
})

test('v9 roller.cosmetics 送 hidden_cosmetics（最多 50 個角色）；示範模式不連伺服器', async () => {
  const sent = []
  const client = async () => ({ rpc: async (fn, args) => (sent.push([fn, args]), { data: { result: 'ok', cosmetics: {} }, error: null }) })
  const R = createRoller({ client, cid: () => 'A' })
  await R.cosmetics(Array.from({ length: 70 }, (_, i) => 'c' + i))
  assert.equal(sent[0][0], 'hidden_cosmetics')
  assert.equal(sent[0][1].p_cids.length, 50)
  const D = createRoller({ demo: true, client: async () => assert.fail('示範模式不連伺服器') })
  assert.deepEqual(await D.cosmetics(['A']), { result: 'ok', cosmetics: {} })
  const S = createRoller({ client, valid: () => false })
  assert.equal((await S.cosmetics(['A'])).result, 'stale', '實例失效（含總開關關閉）不送')
  assert.equal(sent.length, 1)
})
