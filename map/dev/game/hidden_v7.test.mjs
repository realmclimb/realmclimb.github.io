// 0.17（12-21）v7 回歸測試：
// 一、讓玩家知道「不是做一次就會觸發」：線索先講明、沒中有明確回饋（方法對了只是今天沒有）、今天已試過、名額滿了
// 二、訪客也能搶：訪客可以擲骰、保留、做任務；完成時要已綁 Google 才發獎（名額保留 48 小時）；訪客同一網路每天嘗試次數上限
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHidden, TIDE_MS } from './hidden_quests.mjs'
import { createDb, FINAL } from './hidden_quota_model.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
const Q = data.quests
function mem() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }
}
const at = (h, mi = 0, d = 21) => Date.UTC(2026, 11, d, h - 8, mi)
function setup(o = {}) {
  const w = { t: o.t ?? at(22), tide: 'mid', rain: false }
  const ev = []
  const h = createHidden(data, { key: 'rc_hidden_t', storage: mem(), now: () => w.t, tide: () => w.tide, rain: () => w.rain, mainDone: () => true, onEvent: (e) => ev.push(e) })
  const said = () => ev.filter((e) => e.type === 'say').flatMap((e) => e.lines)
  return { h, w, ev, said }
}
const feedBasket = (h, w) => {
  for (let i = 0; i < 3; i++) {
    h.basket(() => true, () => true)
    w.t += TIDE_MS
  }
}

// ---------- 一、線索與回饋 ----------
test('v7 線索：三條任務的線索都先講明「不是每次都會發生」（老船工、博特、伊蓮各一句，刻字也補一句）', () => {
  assert.ok(Q.ferry.clues.ferry_old.some((l) => /不是每天都來/.test(l)))
  assert.ok(Q.eighth.clues.bort.some((l) => /守了十幾個晚上.*回光一次/.test(l)))
  assert.ok(Q.letter.clues.elaine.some((l) => /不是每次都打得開.*多試幾個雨夜/.test(l)))
  assert.ok(Q.ferry.clues.ferry_post.some((l) => /等不到/.test(l)))
  assert.ok(Q.eighth.clues.eighth_mark.some((l) => /不是每晚都應/.test(l)))
  // 引擎給的線索也帶到新句子
  const { h } = setup()
  assert.ok(h.clue('ferry_old').lines.some((l) => /不是每天都來/.test(l)))
})

test('v7 沒中：做到條件但今天沒中 → 明確回饋「方法對了，只是今天沒有」，並給一點很淡的「差一點」演出（只有探索路）', () => {
  for (const [id, re] of [
    ['ferry', /石台上只有風聲。末班渡工今天沒來/],
    ['eighth', /打完三下燈號，海上一片漆黑。今晚對岸沒有回應——也許換一個晚上/],
    ['letter', /第二格還是卡得死緊。也許下一個雨夜再來/],
  ]) {
    const { h, ev, said } = setup()
    assert.equal(h.rolled(id, { result: 'lose' }), false)
    assert.ok(said().some((l) => re.test(l)), id)
    assert.deepEqual(ev.filter((e) => e.type === 'near').map((e) => [e.quest, e.path]), [[id, 'explore']], id + '：差一點的演出')
    assert.notEqual(h.status(id), 'active', id + '：不會被誤導成中了')
  }
  // 委託路（交件時擲）：回饋講委託的情境
  for (const [id, re] of [
    ['ferry', /乾餅放進魚簍.*末班渡工今天沒來/],
    ['eighth', /博特收下燈油.*今晚對岸大概不會回光/],
  ]) {
    const { h, ev, said } = setup()
    h.rolled(id, { result: 'lose' }, 'bounty')
    assert.ok(said().some((l) => re.test(l)), id + ' 委託路')
    assert.deepEqual(ev.filter((e) => e.type === 'near').map((e) => e.path), ['bounty'])
  }
})

test('v7 今天已經試過：伺服器回同一天的結果（again／rolled）或本機記得今天擲過 → 「今晚已經試過了，等明天的夜裡再來」（渡船說退潮）', () => {
  for (const id of ['ferry', 'eighth', 'letter']) {
    for (const res of [{ result: 'lose', again: true }, { result: 'rolled' }]) {
      const { h, ev, said } = setup()
      h.rolled(id, res)
      assert.deepEqual(said(), [Q[id].again], id + ' ' + res.result)
      assert.equal(ev.some((e) => e.type === 'near'), false, '重叫不再演「差一點」')
    }
  }
  assert.equal(Q.eighth.again, '今晚已經試過了，等明天的夜裡再來。')
  assert.equal(Q.letter.again, '今晚已經試過了，等明天的夜裡再來。')
  assert.equal(Q.ferry.again, '今天已經試過了，等明天的退潮再來。')
  // 本機記得今天擲過：第八盞燈再打三下燈號、渡船再放滿三次站上石台
  const E = setup()
  E.h.rolled('eighth', { result: 'lose' })
  E.h.lamp(), E.h.lamp()
  const r = E.h.lamp()
  assert.equal(r.roll, undefined)
  assert.deepEqual(r.lines, [Q.eighth.again])
  assert.equal(r.reply, undefined, '沒有對岸回光')
  const F = setup({ t: at(14) })
  F.w.tide = 'low'
  F.h.rolled('ferry', { result: 'lose' })
  feedBasket(F.h, F.w)
  assert.deepEqual(F.h.stone(), { lines: [Q.ferry.again] })
  // 跟擲骰同一個日界：台灣時間 05:00 換日後可以再試
  E.w.t = at(5, 1, 22)
  E.w.t = at(22, 0, 22)
  E.h.lamp(), E.h.lamp()
  assert.equal(E.h.lamp().roll, 'eighth')
})

test('v7 名額滿了：照原設計念出完成者（刻名木板、小牌子），再說「已經有人做到了」', () => {
  for (const id of ['ferry', 'eighth', 'letter']) {
    const { h, said } = setup()
    h.rolled(id, { result: 'full', names: ['甲', '乙'] })
    const lines = said()
    assert.ok(lines[0].startsWith(Q[id].trace), id + '：原本的痕跡')
    assert.ok(lines[0].includes('甲'), id)
    assert.equal(lines[1], Q[id].full, id + '：已經有人做到了')
    assert.match(Q[id].full, /已經有人/)
  }
  // 本機已知名額滿：石台、潮燈、郵筒一樣
  const { h, w } = setup({ t: at(14) })
  h.rolled('ferry', { result: 'full', names: ['甲'] })
  feedBasket(h, w)
  w.tide = 'low'
  assert.equal(h.stone().lines.at(-1), Q.ferry.full)
})

test('v7 潮燈：對岸回光只在確定開始時（委託路擲中過的當晚）；要擲的先不回光，等伺服器結果', () => {
  const { h } = setup()
  h.lamp(), h.lamp()
  const r = h.lamp()
  assert.equal(r.roll, 'eighth')
  assert.equal(r.reply, undefined)
  const B = setup({ t: at(15) })
  B.h.rolled('eighth', { result: 'win' }, 'bounty')
  B.w.t = at(22)
  B.h.lamp(), B.h.lamp()
  assert.equal(B.h.lamp().reply, true)
})

test('v7 訪客嘗試次數用完（guest_limit）→ 說明「這個網路今天的訪客次數用完，綁定 Google 就不受限」，不記今天擲過', () => {
  const { h, said, ev } = setup()
  assert.equal(h.rolled('eighth', { result: 'guest_limit' }), false)
  assert.ok(said().some((l) => /訪客嘗試次數用完.*綁定 Google/.test(l)))
  assert.equal(ev.some((e) => e.type === 'near'), false)
  h.lamp(), h.lamp()
  assert.equal(h.lamp().roll, 'eighth', '換回 Google 帳號（或明天）還能擲')
})

// ---------- 二、訪客也能搶（模型照 SQL v7） ----------
test('v7 訪客：可以擲骰、保留、送進度；完成時沒綁 Google 回 need_google（附保留期限），名額照樣保留、沒有發獎紀錄；綁定後再叫一次才完成', async () => {
  let t = at(21)
  const db = createDb({ rand: () => 0, now: () => t })
  const w = await db.hiddenTry('g1', 'ferry', '客', { anonymous: true, cid: 'G' })
  assert.equal(w.result, 'win')
  for (let k = 0; k <= FINAL.ferry; k++) assert.equal((await db.progress('g1', 'ferry', w.res, k, 'G')).result, 'ok')
  const f = await db.finish('g1', 'ferry', w.res, 'G', { google: false })
  assert.equal(f.result, 'need_google')
  assert.equal(f.held_until, at(21) + 48 * 3600e3)
  assert.equal(db.slots.find((s) => s.res === w.res).status, 'held')
  assert.equal(db.rewards.length, 0)
  assert.equal(db.ack('g1', 'ferry', w.res, 'title', 'G').result, 'none', '沒完成不能送記號')
  // 綁定 Google（帳號不變）後再交件
  t += 3600e3
  assert.equal((await db.finish('g1', 'ferry', w.res, 'G')).result, 'done')
  assert.equal(db.rewards.length, 1)
})

test('v7 訪客：48 小時內沒綁定 → 交件回 expired；下一次有人擲骰時名額放回', async () => {
  let t = at(21)
  const db = createDb({ rand: () => 0, now: () => t })
  const v = await db.hiddenTry('g2', 'ferry', '客', { anonymous: true, cid: 'H' })
  for (let k = 0; k <= FINAL.ferry; k++) await db.progress('g2', 'ferry', v.res, k, 'H')
  assert.equal((await db.finish('g2', 'ferry', v.res, 'H', { google: false })).result, 'need_google')
  t += 48 * 3600e3 + 1000
  assert.equal((await db.finish('g2', 'ferry', v.res, 'H')).result, 'expired', '期限過了才綁也不算')
  await db.hiddenTry('u9', 'ferry', '別人', { cid: 'Z' })
  assert.equal(db.slots.some((s) => s.uid === 'g2'), false, '名額放回')
})

test('v7 訪客次數：同一網路、同一遊戲日、同一任務最多 3 次（同一天重叫不算）；別的任務、別的網路、Google 帳號、拿不到位址都不受限', async () => {
  const db = createDb({ rand: () => 0.99, now: () => at(21) }) // 一律沒中，不佔名額
  const ip = '203.0.113.7'
  for (const g of ['g1', 'g2', 'g3']) assert.equal((await db.hiddenTry(g, 'eighth', g, { anonymous: true, cid: g, ip })).result, 'lose')
  assert.equal((await db.hiddenTry('g1', 'eighth', 'g1', { anonymous: true, cid: 'g1', ip })).again, true, '同一天重叫回原結果')
  assert.equal((await db.hiddenTry('g4', 'eighth', 'g4', { anonymous: true, cid: 'g4', ip })).result, 'guest_limit')
  assert.equal((await db.hiddenTry('g5', 'eighth', 'g5', { google: false, cid: 'g5', ip })).result, 'guest_limit', '沒綁 Google 的電子郵件帳號也算訪客')
  assert.equal((await db.hiddenTry('g4', 'ferry', 'g4', { anonymous: true, cid: 'g4', ip })).result, 'lose', '別的任務')
  assert.equal((await db.hiddenTry('g4', 'eighth', 'g4', { anonymous: true, cid: 'g4', ip: '198.51.100.9' })).result, 'lose', '別的網路')
  assert.equal((await db.hiddenTry('u1', 'eighth', 'u1', { cid: 'u1', ip })).result, 'lose', 'Google 帳號')
  assert.equal((await db.hiddenTry('g6', 'eighth', 'g6', { anonymous: true, cid: 'g6' })).result, 'lose', '拿不到位址')
  assert.equal(db.guestRolls.get(db.rolls[0].day + '|' + ip + '|eighth'), 3)
  // 隔天（台灣時間 05:00 換日）重新算
  const db2 = createDb({ rand: () => 0.99, now: () => at(5, 1, 22) })
  for (const g of ['g1', 'g2', 'g3']) await db2.hiddenTry(g, 'eighth', g, { anonymous: true, cid: g, ip })
  assert.equal((await db2.hiddenTry('g4', 'eighth', 'g4', { anonymous: true, cid: 'g4', ip })).result, 'guest_limit')
})

test('v7 重連：訪客也回 ok（含自己的保留），google 旗標分得出能不能領獎', async () => {
  const db = createDb({ rand: () => 0, now: () => at(21) })
  await db.hiddenTry('g1', 'ferry', '客', { anonymous: true, cid: 'G' })
  const st = db.status('g1', { google: false })
  assert.equal(st.result, 'ok')
  assert.equal(st.google, false)
  assert.equal(st.slots.length, 1)
  assert.equal(db.status('u1').google, true)
})
