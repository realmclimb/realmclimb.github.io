import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHidden, demoAllowed, dayKey, isNight, TIDE_MS } from './hidden_quests.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
function mem() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }
}
// 台灣時間（UTC+8）的某一刻；跟這台電腦的時區無關
const at = (h, mi = 0, d = 21) => Date.UTC(2026, 11, d, h - 8, mi)
function setup(o = {}) {
  const store = o.store ?? mem()
  const w = { t: o.t ?? at(20), tide: 'mid', rain: false, main: new Set(o.main ?? ['01', '02', '03', '04', '05', '06', '07', '08', '09']), writable: true }
  const ev = []
  const make = () => createHidden(data, { key: 'rc_hidden_t', storage: store, now: () => w.t, tide: () => w.tide, rain: () => w.rain, mainDone: (id) => w.main.has(id), writable: () => w.writable, demo: !!o.demo, onEvent: (e) => ev.push(e) })
  return { h: make(), make, w, ev, store }
}
function readAll(h) {
  for (let i = 0; i < 20 && h.dialog; i++) h.confirm()
}

test('示範模式：只在本機（localhost、127.0.0.1）與預覽站（preview.realmclimb.pages.dev）；正式站一律不開，?dev 也不放行（複驗 e74784f P1-1）', () => {
  for (const host of ['localhost', '127.0.0.1', 'preview.realmclimb.pages.dev', 'LOCALHOST']) assert.equal(demoAllowed(host), true, host)
  for (const host of ['realmclimb.pages.dev', 'alan81887412.github.io', 'realmclimb.github.io', 'claude-hidden.realmclimb.pages.dev', 'abc123.realmclimb.pages.dev', 'evil-realmclimb.pages.dev', 'realmclimb.pages.dev.evil.com', 'preview.realmclimb.pages.dev.evil.com', '']) assert.equal(demoAllowed(host), false, host)
  assert.equal(demoAllowed('realmclimb.pages.dev', true), false, '第二個參數（舊的開發模式）一律忽略')
  assert.equal(demoAllowed('realmclimb.github.io', true), false)
})

test('時間：兩小時一輪，夜晚跨過偶數整點；換日仍為台灣時間 05:00', () => {
  assert.equal(isNight(at(11,45)), true)
  assert.equal(isNight(at(12,14)), true)
  assert.equal(isNight(at(12,15)), false)
  assert.equal(isNight(at(11,44)), false)
  assert.equal(dayKey(at(4, 59, 22)), dayKey(at(23, 0, 21)))
  assert.notEqual(dayKey(at(5, 0, 22)), dayKey(at(23, 0, 21)))
  assert.equal(dayKey(at(5, 0, 22)), '2026-12-22')
})

test('渡船：沒開放（主線 07 前）只是一般魚簍；開放後放三次食物要隔一輪潮汐', () => {
  const { h, w } = setup({ main: ['01'] })
  assert.match(h.basket(() => true, () => true).lines[0], /沒人用/)
  w.main.add('07')
  let food = 3
  const take = () => food-- > 0
  assert.match(h.basket(() => false, take).lines[0], /放點吃的/)
  assert.equal(h.basket(() => true, take).fed, 1)
  assert.match(h.basket(() => true, take).lines[0], /等潮水轉一輪/)
  w.t += TIDE_MS
  assert.equal(h.basket(() => true, take).fed, 2)
  w.t += TIDE_MS
  assert.equal(h.basket(() => true, take).fed, 3)
  assert.equal(food, 0)
  assert.match(h.basket(() => true, take).lines[1], /石台/)
})

test('渡船：放滿三次、低潮站上石台才擲；沒中隔天要再放一次；擲中開始任務並走完、獎勵進待發清單', () => {
  const { h, w, ev, make } = setup()
  for (let i = 0; i < 3; i++) {
    h.basket(() => true, () => true)
    w.t += TIDE_MS
  }
  assert.equal(h.stone(), null) // 不是低潮
  w.tide = 'low'
  assert.deepEqual(h.stone(), { roll: 'ferry', path: 'explore' })
  h.rolled('ferry', { result: 'lose' })
  assert.ok(ev.some((e) => e.type === 'say' && /末班渡工今天沒來/.test(e.lines[0])))
  assert.equal(h.stone(), null) // 今天擲過、也少了一份食物
  w.t = at(20, 0, 22)
  assert.equal(h.stone(), null)
  h.basket(() => true, () => true)
  const r = h.stone()
  assert.deepEqual(r, { roll: 'ferry', path: 'explore' })
  h.rolled('ferry', { result: 'win', slot: 2 })
  assert.equal(h.status('ferry'), 'active')
  // 同一天再擲：伺服器回原結果（這裡模擬「保留中」→ 接著做，不重開）
  assert.equal(h.dialog.speaker, '末班渡工')
  readAll(h)
  // 解纜繩、點船頭燈、上船
  for (const t of ['ferry_rope', 'ferry_lamp', 'ferry_man']) {
    assert.ok(h.interact(t), t)
    readAll(h)
  }
  assert.ok(ev.some((e) => e.type === 'playEvent' && e.id === 'cross'))
  // 過河之後自動開對話
  assert.ok(h.pulse())
  readAll(h)
  assert.equal(h.status('ferry'), 'done')
  // 伺服器確認完成之前不發獎
  assert.deepEqual(h.pending(), [])
  assert.deepEqual(h.unconfirmed(), ['ferry'])
  assert.ok(h.finished('ferry', true))
  assert.deepEqual(h.pending().map((p) => p.kind + ':' + p.id), ['title:ferry', 'cosmetic:ferry_hat'])
  assert.equal(ev.filter((e) => e.type === 'completed').length, 1)
  // 重整：已完成、待發清單還在；發完一項就少一項
  const h2 = make()
  assert.equal(h2.status('ferry'), 'done')
  assert.ok(h2.settle('title', 'ferry'))
  // 第二輪起：重整後要等伺服器再確認一次「目前角色」的領獎資格才發
  const h3 = make()
  assert.deepEqual([h3.pending(), h3.held()], [[], 1])
  h3.sync({ result: 'ok', slots: [{ quest: 'ferry', slot: 1, status: 'done', res_id: 'r', cid: 'c1', parts: { title: true } }], rewards: [{ quest: 'ferry', slot: 1, cid: 'c1', parts: { title: true } }] }, 'c1')
  assert.deepEqual(h3.pending().map((p) => p.id), ['ferry_hat'])
})

test('渡船委託路：〈克雷渡的空魚簍〉交到第 3 次起每次交件擲一次（每天一次）', () => {
  const { h, ev } = setup()
  assert.equal(h.bounty('b16', 2), null)
  assert.deepEqual(h.bounty('b16', 3), { roll: 'ferry', path: 'bounty' })
  h.rolled('ferry', { result: 'lose' }, 'bounty')
  assert.equal(h.bounty('b16', 4), null)
  const { h: g } = setup()
  g.rolled('ferry', { result: 'win' }, 'bounty')
  assert.equal(g.status('ferry'), 'active')
})

test('第八盞燈：白天打三下看不清；夜晚 5 秒內三下一定閃三下並擲；太慢不算', () => {
  const { h, w } = setup({ t: at(13) })
  h.lamp(), h.lamp()
  assert.equal(h.lamp().flash, true)
  w.t = at(22)
  h.lamp()
  w.t += 6000
  h.lamp()
  assert.equal(h.lamp().roll, undefined) // 第一下已經超過 5 秒
  const r = h.lamp()
  assert.equal(r.flash, true)
  assert.equal(r.roll, 'eighth')
  h.rolled('eighth', { result: 'lose' })
  h.lamp(), h.lamp()
  const again = h.lamp()
  assert.equal(again.flash, true)
  assert.equal(again.roll, undefined)
})

test('第八盞燈委託路：〈潮燈的燈油〉第 5 次交件擲中 → 當晚打三下燈號直接開始（不再擲）', () => {
  const { h, w } = setup({ t: at(15) })
  assert.equal(h.bounty('b17', 4), null)
  assert.deepEqual(h.bounty('b17', 5), { roll: 'eighth', path: 'bounty' })
  h.rolled('eighth', { result: 'win' }, 'bounty')
  assert.equal(h.status('eighth'), 'open')
  w.t = at(22)
  h.lamp(), h.lamp()
  const r = h.lamp()
  assert.equal(r.roll, undefined)
  assert.equal(h.status('eighth'), 'active')
  readAll(h)
  assert.ok(h.interact('eighth_ladder'))
  readAll(h)
  assert.ok(h.pulse())
  readAll(h)
  assert.ok(h.interact('eighth_eaves'))
  readAll(h)
  assert.equal(h.status('eighth'), 'done')
})

test('郵筒：要雨夜（遊戲夜晚＋這一刻小雨）才投得進第二格；投信後 23～25 小時內回來才擲；太早、太晚都不擲', () => {
  const { h, w } = setup({ t: at(20) })
  let paper = 3
  const take = () => paper-- > 0
  assert.equal(h.mailbox(() => false), null)
  assert.match(h.mailbox(() => true).lines.at(-1), /下雨的夜晚/) // 夜晚但沒下雨
  w.rain = true
  w.t = at(13)
  assert.match(h.mailbox(() => true).lines.at(-1), /下雨的夜晚/) // 下雨但白天
  w.t = at(22, 10)
  assert.deepEqual(h.mailbox(() => true), { post: true })
  assert.match(h.posted(w.t, take).lines[1], /第二格/)
  assert.equal(paper, 2)
  w.t += 22 * 3600e3
  assert.match(h.mailbox().lines[0], /明天/)
  w.t += 1.5 * 3600e3
  assert.deepEqual(h.mailbox(), { roll: 'letter', path: 'explore' })
  h.rolled('letter', { result: 'lose' })
  assert.equal(h.state().letter.posted, 0)
  // 投信後超過 25 小時才回來：信不見了，要再等雨夜
  w.t = at(22, 10, 25)
  h.posted(w.t, take)
  w.t += 26 * 3600e3
  assert.match(h.mailbox().lines[0], /再等一個雨夜/)
  assert.equal(h.state().letter.posted, 0)
})

test('郵筒：擲中後三處紙鶴、回郵筒完成；伺服器確認後才發稱號、外觀、天賦球；保留過期就撤回；名額滿了顯示完成者', () => {
  const { h, ev } = setup({ t: at(23) })
  h.rolled('letter', { result: 'win', slot: 1 })
  assert.ok(ev.some((e) => e.type === 'playEvent' && e.id === 'rain'))
  readAll(h)
  for (const t of ['crane1', 'crane2', 'crane3', 'letter_box']) {
    assert.ok(h.interact(t), t)
    readAll(h)
  }
  assert.equal(h.status('letter'), 'done')
  assert.deepEqual(h.pending(), [])
  h.finished('letter', true)
  assert.deepEqual(h.pending().map((p) => p.kind), ['title', 'cosmetic', 'item'])
  const { h: x } = setup({ t: at(23) })
  x.rolled('letter', { result: 'win', slot: 1 })
  readAll(x)
  for (const t of ['crane1', 'crane2', 'crane3', 'letter_box']) x.interact(t), readAll(x)
  x.finished('letter', false)
  assert.equal(x.status('letter'), 'open')
  assert.deepEqual(x.pending(), [])
  const { h: g, ev: ev2 } = setup({ t: at(23) })
  g.rolled('letter', { result: 'full', names: ['回信者甲'] })
  assert.match(ev2.find((e) => e.type === 'say').lines[0], /回信者甲/)
  assert.match(g.mailbox(() => true).lines[0], /回信者甲/)
})

test('伺服器回應：訪客要綁 Google、同一天回原結果、保留中接著做（從伺服器記的步驟）、重連時保留過期就取消', () => {
  const { h, ev } = setup({ t: at(21) })
  h.rolled('ferry', { result: 'need_google' })
  assert.match(ev.at(-1).lines[0], /Google/)
  h.rolled('ferry', { result: 'lose', again: true })
  assert.match(ev.filter((e) => e.type === 'say').at(-1).lines[0], /明天/)
  const { h: g } = setup({ t: at(21) })
  g.rolled('ferry', { result: 'held', progress: { step: 2 } })
  assert.equal(g.step('ferry'), 2)
  readAll(g)
  assert.ok(g.expire('eighth') === false)
  assert.ok(g.expire('ferry'))
  assert.equal(g.status('ferry'), 'open')
})

test('示範模式：不看主線進度（拍片用），其餘條件照常', () => {
  const { h } = setup({ main: [], demo: true })
  assert.equal(h.status('ferry'), 'open')
  assert.equal(h.status('letter'), 'open')
})

test('存檔失敗與唯讀：放魚簍寫不進去就不扣食物；壞檔唯讀不覆蓋', () => {
  const store = mem()
  const { h } = setup({ store })
  let took = 0
  store.setItem = () => {
    throw Error('quota')
  }
  h.basket(() => true, () => took++)
  assert.equal(took, 0)
  const bad = mem()
  bad.setItem('rc_hidden_t', '{bad')
  const r = setup({ store: bad }).h
  assert.equal(r.readOnly, true)
  r.basket(() => true, () => true)
  assert.equal(bad.getItem('rc_hidden_t'), '{bad')
})

test('雲端存檔：隱藏任務鍵按角色分開', async () => {
  const { accepts } = await import('../../mp/progress.mjs')
  assert.equal(accepts('rc_hidden_abc', 'abc'), true)
  assert.equal(accepts('rc_hidden_abc', 'xyz'), false)
})

test('伺服器保留編號：擲中與保留中都記下來，重整後還在', () => {
  const { h, make } = setup({ t: at(21) })
  h.rolled('ferry', { result: 'win', slot: 1, res_id: 'r-1' })
  assert.equal(h.res('ferry'), 'r-1')
  assert.equal(make().res('ferry'), 'r-1')
  const { h: g } = setup({ t: at(21) })
  g.rolled('eighth', { result: 'held', res_id: 'r-9', progress: { step: 1 } })
  assert.equal(g.res('eighth'), 'r-9')
})

test('v10 打燈後跨到黎明，伺服器拒絕不耗次數，下一個遊戲夜晚可重試', () => {
  const {h,w} = setup({t:at(12,14)})
  const signal = () => { h.lamp(); h.lamp(); return h.lamp() }
  assert.equal(signal().roll,'eighth')
  w.t = at(12,15)
  h.rolled('eighth',{result:'not_night'})
  assert.equal(signal().roll,undefined)
  w.t = at(13,45)
  assert.equal(signal().roll,'eighth')
})
