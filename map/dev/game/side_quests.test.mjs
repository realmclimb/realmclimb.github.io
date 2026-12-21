import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSideQuests } from './side_quests.mjs'

const data = JSON.parse(readFileSync(new URL('./side_quests.json', import.meta.url)))

function mem() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }
}
function setup(o = {}) {
  const store = o.store ?? mem()
  const ev = []
  const world = { lv: o.lv ?? 5, main: new Set(o.main ?? ['01', '02', '03']), writable: true }
  const make = () =>
    createSideQuests(data, {
      key: 'rc_side_t',
      storage: store,
      level: () => world.lv,
      mainDone: (id) => world.main.has(id),
      writable: () => world.writable,
      now: () => 1000,
      onEvent: (e) => ev.push(e),
    })
  return { q: make(), make, store, ev, world }
}
// 把目前對話一路確認到底（有選項就選 pick）
function finish(q, pick) {
  const d = q.view().dialog
  assert.ok(d, '應該有對話')
  return d.choices.length ? q.confirm(pick) : q.confirm()
}
const at = (id) => data.targets[id]

test('支線：等級或主線不夠時不能接，條件達到才出現「！」', () => {
  const { q, world } = setup({ lv: 1, main: [] })
  assert.equal(q.status('s01'), 'locked')
  assert.equal(q.talk('mira'), false)
  assert.match(q.quest('s01').lock, /主線 01/)
  world.main.add('01')
  assert.equal(q.status('s01'), 'locked')
  world.lv = 2
  assert.equal(q.status('s01'), 'available')
  const m = q.markers().find((x) => x.quest === 's01')
  assert.equal(m.icon, '！')
  assert.equal(m.target, 'mira')
  assert.equal(q.status('s02'), 'locked') // 02 要 Lv.4＋主線 02
})

test('支線 01：接取、調查、走進泥溝、轉折、抉擇、交件，只發一次獎勵', () => {
  const { q, ev, make } = setup()
  assert.ok(q.talk('mira'))
  assert.equal(q.view().dialog.accept, true)
  assert.ok(finish(q))
  assert.equal(q.status('s01'), 'active')
  assert.ok(ev.some((e) => e.type === 'accepted' && e.quest === 's01'))
  // 錯誤目標不推進
  assert.equal(q.interact('s01_spring'), false)
  assert.equal(q.talk('mira'), false)
  assert.ok(q.interact('s01_field'))
  assert.ok(finish(q))
  // 走進範圍外不算，範圍內推進並給一行提示
  const d = at('s01_ditch')
  assert.equal(q.enter(d.x + d.radius + 1, d.y), false)
  assert.ok(q.enter(d.x, d.y))
  assert.ok(ev.some((e) => e.type === 'note' && /蹄印/.test(e.text)))
  assert.ok(q.interact('s01_spring'))
  assert.ok(finish(q))
  assert.ok(ev.some((e) => e.type === 'playEvent' && e.id === 'springFound'))
  // 轉折後直接開抉擇，必須選
  const c = q.view().dialog
  assert.equal(c.required, true)
  assert.equal(c.choices.length, 2)
  assert.equal(q.cancel(), false)
  assert.equal(q.confirm(), false)
  assert.equal(q.confirm(5), false)
  assert.ok(q.confirm(0))
  assert.equal(q.flags().s01_ditch, 'keep')
  assert.ok(ev.some((e) => e.type === 'reply' && /碎石/.test(e.text)))
  // 交件：依抉擇換開頭
  assert.ok(q.talk('mira'))
  assert.match(q.view().dialog.lines[0], /挖出來/)
  assert.ok(finish(q))
  assert.equal(q.status('s01'), 'done')
  const done = ev.filter((e) => e.type === 'completed')
  assert.equal(done.length, 1)
  assert.deepEqual([done[0].xp, done[0].gold, done[0].items], [400, 60, [['qpot', 1]]])
  // 重載：已完成、不再發獎勵、蜜拉不再有支線對話
  const q2 = make()
  assert.equal(q2.status('s01'), 'done')
  assert.equal(q2.flags().s01_ditch, 'keep')
  assert.equal(q2.talk('mira'), false)
  assert.equal(ev.filter((e) => e.type === 'completed').length, 1)
  assert.equal(q2.quest('s01').choice.label, data.quests.s01.steps[4].choices[0].label)
})

test('支線 01：選封起來，存檔旗標為 seal，蜜拉說另一套話', () => {
  const { q } = setup()
  q.talk('mira'), finish(q)
  q.interact('s01_field'), finish(q)
  q.enter(at('s01_ditch').x, at('s01_ditch').y)
  q.interact('s01_spring'), finish(q)
  assert.ok(q.confirm(1))
  assert.equal(q.flags().s01_ditch, 'seal')
  q.talk('mira')
  assert.match(q.view().dialog.lines[0], /封起來/)
})

test('支線：接取對話可以先不接，之後再接', () => {
  const { q } = setup()
  assert.ok(q.talk('mira'))
  assert.ok(q.cancel())
  assert.equal(q.status('s01'), 'available')
  assert.ok(q.talk('mira'))
  assert.ok(finish(q))
  assert.equal(q.status('s01'), 'active')
})

test('支線：每一步重整都保留進度；停在抉擇時重整會直接重開抉擇', () => {
  const { q, make } = setup()
  q.talk('mira'), finish(q)
  assert.equal(make().quest('s01').step, 1)
  q.interact('s01_field'), finish(q)
  assert.equal(make().quest('s01').step, 2)
  q.enter(at('s01_ditch').x, at('s01_ditch').y)
  assert.equal(make().quest('s01').step, 3)
  q.interact('s01_spring'), finish(q)
  const r = make()
  assert.equal(r.quest('s01').step, 4)
  assert.equal(r.view().dialog.required, true)
  assert.ok(r.confirm(1))
  assert.equal(make().flags().s01_ditch, 'seal')
  assert.equal(make().quest('s01').step, 5)
})

test('支線 02：受傷版開場、看到羊群的轉折對話必須看完、兩條支線同時進行互不干擾', () => {
  const { q, world, ev } = setup()
  world.main.add('04')
  assert.ok(q.talk('gavin'))
  assert.match(q.view().dialog.lines[0], /瑟琳叫我再歇兩天/)
  finish(q)
  assert.ok(q.talk('mira'))
  finish(q)
  assert.equal(q.status('s01'), 'active')
  assert.equal(q.status('s02'), 'active')
  // 01 的目標不會推 02
  assert.ok(q.interact('s01_field'))
  finish(q)
  assert.equal(q.quest('s02').step, 1)
  assert.ok(q.interact('s02_flag'))
  finish(q)
  assert.ok(q.interact('s02_hoof'))
  finish(q)
  const L = at('s02_lookout')
  assert.ok(q.enter(L.x, L.y))
  const d = q.view().dialog
  assert.equal(d.required, true)
  assert.equal(q.cancel(), false)
  finish(q)
  assert.ok(ev.some((e) => e.type === 'playEvent' && e.id === 'herdSeen'))
  assert.ok(q.confirm(1))
  assert.equal(q.flags().s02_flag, 'yield')
  q.talk('gavin')
  assert.match(q.view().dialog.lines[0], /坡邊/)
  finish(q)
  assert.equal(q.status('s02'), 'done')
  assert.equal(q.quest('s01').step, 2)
})

test('支線：一般開場（主線 04 還沒完成）', () => {
  const { q } = setup()
  q.talk('gavin')
  assert.match(q.view().dialog.lines[0], /來得正好/)
})

test('支線：無法存檔（非使用中分頁）時不接取、不推進', () => {
  const { q, world, ev } = setup()
  world.writable = false
  assert.equal(q.talk('mira'), false)
  assert.ok(ev.some((e) => e.type === 'hint'))
  world.writable = true
  q.talk('mira')
  world.writable = false
  assert.equal(q.confirm(), false)
  assert.equal(q.status('s01'), 'available')
})

test('支線：寫入失敗時回到原狀，不發獎勵', () => {
  const store = mem()
  const { q, ev } = setup({ store })
  q.talk('mira')
  store.setItem = () => {
    throw Error('滿了')
  }
  assert.equal(q.confirm(), false)
  assert.equal(q.status('s01'), 'available')
  assert.ok(ev.some((e) => e.type === 'saveError'))
})

test('支線：壞檔另存一份 _bad 並改唯讀（不能接、不寫回）；抉擇值不符也算壞檔', () => {
  const store = mem()
  const bad = '{"version":1,"quests":{"s01":{"state":"done"}},"flags":{"s01_ditch":"eat"}}'
  store.setItem('rc_side_t', bad)
  const { q, ev } = setup({ store })
  assert.ok(q.view().error)
  assert.equal(q.view().readOnly, true)
  assert.equal(q.talk('mira'), false)
  assert.ok(ev.some((e) => e.type === 'hint' && /讀取失敗/.test(e.text)))
  assert.equal(store.getItem('rc_side_t'), bad)
  assert.ok(store.getItem('rc_side_t_bad'))
  store.setItem('rc_side_t', '{"version":1,"quests":{"s01":{"state":"active","step":9,"count":0}},"flags":{}}')
  assert.ok(setup({ store }).q.view().error)
  // 已完成卻沒有抉擇旗標
  store.setItem('rc_side_t', '{"version":1,"quests":{"s01":{"state":"done"}},"flags":{}}')
  assert.ok(setup({ store }).q.view().error)
})

test('支線：標記清單（可接、進行中 NPC、地圖點），抉擇步驟不畫標記', () => {
  const { q } = setup()
  q.talk('mira'), finish(q)
  let m = q.markers().find((x) => x.quest === 's01')
  assert.equal(m.npc, false)
  assert.equal(m.target, 's01_field')
  assert.equal(m.on, 'interact')
  q.interact('s01_field'), finish(q)
  q.enter(at('s01_ditch').x, at('s01_ditch').y)
  q.interact('s01_spring'), finish(q)
  assert.equal(q.markers().find((x) => x.quest === 's01'), undefined)
  q.confirm(0)
  m = q.markers().find((x) => x.quest === 's01')
  assert.equal(m.icon, '？')
  assert.equal(m.npc, true)
})

test('支線：背包放不下道具獎勵時不交件，騰出空間後再交', () => {
  const store = mem()
  let space = 0
  const ev = []
  const q = createSideQuests(data, { key: 'k', storage: store, level: () => 5, mainDone: () => true, room: () => space, onEvent: (e) => ev.push(e) })
  q.talk('mira'), finish(q)
  q.interact('s01_field'), finish(q)
  q.enter(at('s01_ditch').x, at('s01_ditch').y)
  q.interact('s01_spring'), finish(q)
  q.confirm(0)
  q.talk('mira')
  assert.equal(finish(q), false)
  assert.ok(ev.some((e) => e.type === 'hint' && /背包/.test(e.text)))
  assert.equal(q.status('s01'), 'active')
  q.cancel()
  space = 5
  q.talk('mira')
  assert.ok(finish(q))
  assert.equal(q.status('s01'), 'done')
})

test('雲端存檔：支線、委託、入帳帳本鍵按角色分開（mp/progress.mjs）', async () => {
  const { accepts } = await import('../../mp/progress.mjs')
  assert.equal(accepts('rc_side_abc', 'abc'), true)
  assert.equal(accepts('rc_side_abc', 'xyz'), false)
  assert.equal(accepts('rc_bounty_abc', 'xyz'), false)
  assert.equal(accepts('rc_bounty_abc', 'abc'), true)
  // 12-21 P1 二：入帳收據的獨立帳本也按角色分開
  assert.equal(accepts('rc_ledger_abc', 'xyz'), false)
  assert.equal(accepts('rc_ledger_abc', 'abc'), true)
  assert.equal(accepts('rc_side_abc_bad', 'abc'), false) // 壞檔備份不上傳
})

// 12-21 Astra 複審 P2 自查：支線推進也要先檢查寫入權、存檔失敗整步還原，重讀一致
test('支線：存檔失敗時這一步整個還原（含抉擇旗標），重讀一致；修好後重試只完成一次', () => {
  const base = mem()
  let fail = false
  const st = { getItem: (k) => base.getItem(k), setItem: (k, v) => { if (fail) throw Error('Quota'); base.setItem(k, v) } }
  const ev = []
  const make = () => createSideQuests(data, { key: 'k', storage: st, level: () => 5, mainDone: () => true, onEvent: (e) => ev.push(e) })
  const q = make()
  q.talk('mira'), finish(q)
  q.interact('s01_field'), finish(q)
  fail = true
  // 走進範圍的步驟：失敗不推進
  assert.equal(q.enter(at('s01_ditch').x, at('s01_ditch').y), false)
  assert.equal(q.quest('s01').step, 2)
  assert.equal(make().quest('s01').step, 2)
  assert.ok(ev.some((e) => e.type === 'hint' && /存檔失敗/.test(e.text)))
  fail = false
  q.enter(at('s01_ditch').x, at('s01_ditch').y)
  q.interact('s01_spring'), finish(q)
  fail = true
  assert.equal(q.confirm(1), false)
  assert.equal(q.flags().s01_ditch, undefined)
  assert.equal(make().flags().s01_ditch, undefined)
  fail = false
  const r = make()
  assert.ok(r.confirm(1))
  r.talk('mira')
  fail = true
  assert.equal(finish(r), false)
  assert.equal(r.status('s01'), 'active')
  assert.equal(ev.filter((e) => e.type === 'completed').length, 0)
  fail = false
  r.talk('mira')
  assert.ok(finish(r))
  assert.equal(ev.filter((e) => e.type === 'completed').length, 1)
  assert.equal(make().status('s01'), 'done')
})
