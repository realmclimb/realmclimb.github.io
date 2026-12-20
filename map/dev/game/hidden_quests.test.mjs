import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHidden, demoAllowed, dayKey, isNight, isDeep, clockGap, TIDE_MS } from './hidden_quests.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
function mem() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }
}
const at = (h, mi = 0, d = 21) => new Date(2026, 11, d, h, mi).getTime()
function setup(o = {}) {
  const store = o.store ?? mem()
  const w = { t: o.t ?? at(20), tide: 'mid', main: new Set(o.main ?? ['01', '02', '03', '04', '05', '06', '07', '08', '09']), writable: true }
  const ev = []
  const make = () => createHidden(data, { key: 'rc_hidden_t', storage: store, now: () => w.t, tide: () => w.tide, mainDone: (id) => w.main.has(id), writable: () => w.writable, demo: !!o.demo, onEvent: (e) => ev.push(e) })
  return { h: make(), make, w, ev, store }
}
function readAll(h) {
  for (let i = 0; i < 20 && h.dialog; i++) h.confirm()
}

test('示範模式：只在本機、預覽站、開發模式；正式站一律不開', () => {
  for (const host of ['localhost', '127.0.0.1', 'preview.realmclimb.pages.dev', 'claude-hidden.realmclimb.pages.dev', 'abc123.realmclimb.pages.dev']) assert.equal(demoAllowed(host), true, host)
  for (const host of ['realmclimb.pages.dev', 'alan81887412.github.io', 'realmclimb.github.io', 'evil-realmclimb.pages.dev', 'realmclimb.pages.dev.evil.com', '']) assert.equal(demoAllowed(host), false, host)
  assert.equal(demoAllowed('realmclimb.pages.dev', true), true)
})

test('時間：夜晚 19–05、深夜 22–02、05:00 換日、同一時段相差幾分鐘', () => {
  assert.equal(isNight(at(19)), true)
  assert.equal(isNight(at(4, 59)), true)
  assert.equal(isNight(at(5)), false)
  assert.equal(isDeep(at(22)), true)
  assert.equal(isDeep(at(1, 59)), true)
  assert.equal(isDeep(at(2)), false)
  assert.equal(dayKey(at(4, 59, 22)), dayKey(at(23, 0, 21)))
  assert.notEqual(dayKey(at(5, 0, 22)), dayKey(at(23, 0, 21)))
  assert.equal(clockGap(at(23, 30), at(0, 10, 22)), 40)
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
  assert.ok(ev.some((e) => e.type === 'say' && /濕腳印/.test(e.lines[0])))
  assert.equal(h.stone(), null) // 今天擲過、也少了一份食物
  w.t = at(20, 0, 22)
  assert.equal(h.stone(), null)
  h.basket(() => true, () => true)
  const r = h.stone()
  assert.deepEqual(r, { roll: 'ferry', path: 'explore' })
  h.rolled('ferry', { result: 'win', slot: 2 })
  assert.equal(h.status('ferry'), 'active')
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
  assert.deepEqual(h.pending().map((p) => p.kind + ':' + p.id), ['title:ferry', 'cosmetic:ferry_hat'])
  assert.equal(ev.filter((e) => e.type === 'completed').length, 1)
  // 重整：已完成、待發清單還在；發完一項就少一項
  const h2 = make()
  assert.equal(h2.status('ferry'), 'done')
  assert.ok(h2.settle('title', 'ferry'))
  assert.deepEqual(make().pending().map((p) => p.id), ['ferry_hat'])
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
  const { h, w } = setup({ t: at(14) })
  h.lamp(), h.lamp()
  assert.equal(h.lamp().flash, true)
  w.t = at(21)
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
  w.t = at(21)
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

test('郵筒：深夜投空白信 → 隔天同一小時前後一小時內才擲；當天、時間不對都不擲；沒中要再投一封', () => {
  const { h, w } = setup({ t: at(20) })
  let paper = 2
  const take = () => paper-- > 0
  assert.match(h.mailbox(() => true, take).lines.at(-1), /很深的夜裡/)
  w.t = at(23, 10)
  assert.match(h.mailbox(() => true, take).lines[1], /第二格/)
  assert.equal(paper, 1)
  w.t = at(23, 50)
  assert.match(h.mailbox().lines[0], /明天/)
  w.t = at(20, 0, 22)
  assert.match(h.mailbox().lines[0], /紋絲不動/)
  w.t = at(22, 30, 22)
  assert.deepEqual(h.mailbox(), { roll: 'letter', path: 'explore' })
  h.rolled('letter', { result: 'lose' })
  assert.equal(h.mailbox(() => false), null)
})

test('郵筒：擲中後三處紙鶴、回郵筒完成；獎勵含稱號、外觀、天賦球；名額滿了顯示完成者', () => {
  const { h, ev } = setup({ t: at(23) })
  h.rolled('letter', { result: 'win', slot: 1 })
  assert.ok(ev.some((e) => e.type === 'playEvent' && e.id === 'rain'))
  readAll(h)
  for (const t of ['crane1', 'crane2', 'crane3', 'letter_box']) {
    assert.ok(h.interact(t), t)
    readAll(h)
  }
  assert.equal(h.status('letter'), 'done')
  assert.deepEqual(h.pending().map((p) => p.kind), ['title', 'cosmetic', 'item'])
  const { h: g, ev: ev2 } = setup({ t: at(23) })
  g.rolled('letter', { result: 'full', names: ['回信者甲'] })
  assert.match(ev2.find((e) => e.type === 'say').lines[0], /回信者甲/)
  assert.match(g.mailbox(() => true).lines[0], /回信者甲/)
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
