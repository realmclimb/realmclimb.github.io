import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBountyBoard } from './bounty_board.mjs'

const data = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))

function mem() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }
}
function setup(o = {}) {
  const store = o.store ?? mem()
  const ev = []
  const world = { lv: o.lv ?? 1, main: new Set(o.main ?? ['01']), bag: { meat: 0 }, writable: true }
  const make = () =>
    createBountyBoard(data, {
      key: 'rc_bounty_t',
      storage: store,
      seed: o.seed ?? 7,
      level: () => world.lv,
      mainDone: (id) => world.main.has(id),
      count: (id) => world.bag[id] || 0,
      take: (id, n) => {
        if ((world.bag[id] || 0) < n) return false
        world.bag[id] -= n
        return true
      },
      writable: () => world.writable,
      onEvent: (e) => ev.push(e),
    })
  return { b: make(), make, store, ev, world }
}
// 把某張卡放上板（測試用：重抽到它出現為止不實際；直接改存檔）
function force(store, board, active = {}) {
  const d = JSON.parse(store.getItem('rc_bounty_t'))
  d.board = board
  d.active = active
  store.setItem('rc_bounty_t', JSON.stringify(d))
}

test('委託板：主線 01 完成前不開放、不補卡', () => {
  const { b, world, store } = setup({ main: [] })
  assert.equal(b.view().unlocked, false)
  assert.equal(b.view().board.length, 0)
  assert.equal(store.getItem('rc_bounty_t'), null)
  world.main.add('01')
  b.tidy()
  assert.equal(b.view().board.length, 5)
})

test('委託板：初始 5 張不重複，只出等級與解鎖符合的卡', () => {
  const { b } = setup({ lv: 1 })
  const ids = b.view().board.map((c) => c.id)
  assert.equal(ids.length, 5)
  assert.equal(new Set(ids).size, 5)
  for (const id of ids) {
    assert.ok(data.cards[id].lv <= 2, id)
    assert.equal(data.cards[id].req.main, '01', id)
  }
})

test('委託板：同一個種子補卡結果一樣（可重現），重整後板面不變', () => {
  const a = setup({ seed: 42 }).b.view().board.map((c) => c.id)
  const { b, make } = setup({ seed: 42 })
  assert.deepEqual(b.view().board.map((c) => c.id), a)
  assert.deepEqual(make().view().board.map((c) => c.id), a)
})

test('委託板：最多同時接 3 張，第 4 張提示', () => {
  const { b, ev } = setup()
  const ids = b.view().board.map((c) => c.id)
  for (const id of ids.slice(0, 3)) assert.ok(b.accept(id))
  assert.equal(b.accept(ids[3]), false)
  assert.ok(ev.some((e) => e.type === 'hint' && /3 張/.test(e.text)))
  assert.equal(b.view().count, 3)
  // 已接的卡仍留在板上
  assert.equal(b.view().board.length, 5)
  assert.equal(b.view().board.filter((c) => c.state !== 'open').length, 3)
})

test('委託板：狩獵卡只算對的物種、對的區域，滿了就可交件；交件補新卡、不補剛交的', () => {
  const { b, store, make, ev } = setup()
  force(store, ['b01', 'b07', 'b08', 'b11', 'b12'])
  const r = make()
  assert.ok(r.accept('b01'))
  assert.equal(r.kill('wolf', '梅朵原'), false)
  assert.equal(r.kill('boar', '薩洛坡'), false)
  assert.ok(r.kill('boar', '梅朵原'))
  assert.ok(r.kill('boar', '梅朵原'))
  assert.equal(r.card('b01').n, 2)
  assert.equal(r.claim('b01'), false)
  assert.ok(r.kill('boar', '梅朵原'))
  assert.equal(r.card('b01').state, 'ready')
  assert.equal(r.kill('boar', '梅朵原'), false) // 滿了不再加
  assert.ok(ev.some((e) => e.type === 'ready' && e.card === 'b01'))
  assert.ok(r.claim('b01'))
  const rw = ev.filter((e) => e.type === 'reward')
  assert.equal(rw.length, 1)
  assert.deepEqual([rw[0].xp, rw[0].gold], [35, 15])
  const board = r.view().board.map((c) => c.id)
  assert.equal(board.length, 5)
  assert.ok(!board.includes('b01'))
  assert.equal(board[0] !== 'b01', true)
  assert.deepEqual(board.slice(1), ['b07', 'b08', 'b11', 'b12'])
  // 重載：不重發獎勵、完成次數保留
  const again = make()
  assert.equal(again.claim('b01'), false)
  assert.equal(ev.filter((e) => e.type === 'reward').length, 1)
  assert.deepEqual(again.view().board.map((c) => c.id), board)
  assert.equal(again.view().total, 1)
})

test('委託板：保底素材卡交件時保證給實體素材', () => {
  const { store, make, ev, world } = setup({ lv: 2 })
  force(store, ['b04', 'b07', 'b08', 'b11', 'b12'])
  const r = make()
  r.accept('b04')
  for (let i = 0; i < 4; i++) r.kill('boar', i % 2 ? '梅朵原' : '薩洛坡') // 沒寫區域：哪裡都算
  assert.ok(r.claim('b04'))
  const rw = ev.find((e) => e.type === 'reward')
  assert.deepEqual(rw.items, [['tusk', 1]])
  assert.equal(world.bag.tusk, undefined) // 引擎不直接動背包，由遊戲依事件發
})

test('委託板：採集點每點只算一次，進度與採過的點重整後保留', () => {
  const { store, make } = setup()
  force(store, ['b07', 'b01', 'b08', 'b11', 'b12'])
  const r = make()
  r.accept('b07')
  assert.equal(r.points().filter((p) => p.card === 'b07').length, 5)
  assert.ok(r.reach('b07', 'mint1'))
  assert.equal(r.reach('b07', 'mint1'), false)
  assert.ok(r.reach('b07', 'mint4'))
  assert.equal(r.reach('b07', 'flower1'), false) // 別張卡的點不算
  assert.equal(r.reach('b07', 'nope'), false)
  const again = make()
  assert.equal(again.card('b07').n, 2)
  assert.deepEqual(again.points().filter((p) => p.card === 'b07').map((p) => p.id), ['mint2', 'mint3', 'mint5'])
  for (const i of ['mint2', 'mint3', 'mint5']) again.reach('b07', i)
  assert.equal(again.card('b07').state, 'ready')
  assert.equal(again.points().filter((p) => p.card === 'b07').length, 0)
})

test('委託板：交貨卡看背包數量，交件才扣；不夠時提示還差幾個', () => {
  const { store, make, world, ev } = setup()
  force(store, ['b11', 'b01', 'b07', 'b08', 'b12'])
  const r = make()
  r.accept('b11')
  world.bag.meat = 2
  assert.equal(r.card('b11').n, 2)
  assert.equal(r.claim('b11'), false)
  world.bag.meat = 5
  assert.equal(r.card('b11').state, 'ready')
  assert.ok(r.claim('b11'))
  assert.equal(world.bag.meat, 2)
  assert.equal(ev.filter((e) => e.type === 'reward').length, 1)
})

test('委託板：放棄後進度歸零、卡留在板上可再接', () => {
  const { store, make } = setup()
  force(store, ['b01', 'b07', 'b08', 'b11', 'b12'])
  const r = make()
  r.accept('b01')
  r.kill('boar', '梅朵原')
  assert.ok(r.abandon('b01'))
  assert.equal(r.card('b01').state, 'open')
  assert.ok(r.view().board.some((c) => c.id === 'b01'))
  r.accept('b01')
  assert.equal(r.card('b01').n, 0)
})

test('委託板：沒參戰的擊殺不會傳進來（只吃 rc:kill），也不會推到沒接的卡', () => {
  const { store, make } = setup()
  force(store, ['b01', 'b07', 'b08', 'b11', 'b12'])
  const r = make()
  assert.equal(r.kill('boar', '梅朵原'), false)
  assert.equal(r.card('b01').n, 0)
})

test('委託板：等級提高後，沒人接的過低卡會換成較高等的卡；已接的不換', () => {
  const { store, make, world } = setup()
  force(store, ['b01', 'b07', 'b08', 'b11', 'b12'])
  world.main = new Set(['01', '02', '03'])
  const r = make()
  r.accept('b07')
  world.lv = 6
  assert.ok(r.tidy())
  const ids = r.view().board.map((c) => c.id)
  assert.ok(ids.includes('b07'))
  for (const id of ids) if (id !== 'b07') assert.ok(data.cards[id].lv >= 2, id)
  assert.equal(new Set(ids).size, 5)
})

test('委託板：無法存檔時不接、不交件', () => {
  const { b, world, ev } = setup()
  const id = b.view().board[0].id
  world.writable = false
  assert.equal(b.accept(id), false)
  assert.ok(ev.some((e) => e.type === 'hint'))
})

test('委託板：壞檔另存一份並改唯讀（不接、不交件、不寫回）；存檔裡多於 3 張進行中只留 3 張', () => {
  const store = mem()
  store.setItem('rc_bounty_t', '{oops')
  const { b } = setup({ store })
  assert.ok(b.view().error)
  assert.equal(b.view().readOnly, true)
  assert.equal(b.accept(b.view().board[0].id), false)
  assert.equal(store.getItem('rc_bounty_t'), '{oops')
  assert.ok(store.getItem('rc_bounty_t_bad'))
  store.setItem('rc_bounty_t', JSON.stringify({ version: 1, seed: 3, board: ['b01', 'b07', 'b08', 'b11', 'b12'], active: { b01: { n: 1 }, b07: { n: 0 }, b08: { n: 0 }, b11: { n: 0 } }, done: {}, total: 0 }))
  const r = setup({ store }).b
  assert.equal(r.view().count, 3)
  // 舊格式的採集進度（數字索引）不認：只認點位 ID
  store.setItem('rc_bounty_t', JSON.stringify({ version: 1, seed: 3, board: ['b07', 'b01', 'b08', 'b11', 'b12'], active: { b07: { n: 4, got: [0, 1, 'mint3', 'mint3', 'zzz'] } }, done: {}, total: 0 }))
  assert.equal(setup({ store }).b.card('b07').n, 1)
})

test('委託板：保底素材背包放不下時不交件', () => {
  const store = mem()
  setup({ store, lv: 2 })
  force(store, ['b04', 'b07', 'b08', 'b11', 'b12'])
  const ev = []
  const r = createBountyBoard(data, { key: 'rc_bounty_t', storage: store, seed: 7, level: () => 2, mainDone: () => true, room: () => 0, onEvent: (e) => ev.push(e) })
  r.accept('b04')
  for (let i = 0; i < 4; i++) r.kill('boar', '梅朵原')
  assert.equal(r.claim('b04'), false)
  assert.ok(ev.some((e) => e.type === 'hint' && /背包/.test(e.text)))
  assert.equal(r.card('b04').state, 'ready')
})

test('委託資料：15 張卡、每張 3–10 分鐘、類型齊全、座標與數量對得上', () => {
  const cards = Object.entries(data.cards)
  assert.equal(cards.length, 15)
  for (const [id, c] of cards) {
    assert.ok(c.min >= 3 && c.min <= 10, id)
    assert.ok(data.types[c.type], id)
    assert.ok(c.xp > 0 && c.gold > 0 && c.quote && c.who && c.text, id)
    if (c.goal.points) {
      assert.ok(c.goal.points.length >= c.goal.n, id)
      for (const p of c.goal.points) assert.ok(p.id && Number.isFinite(p.x) && Number.isFinite(p.y), id)
    }
    if (c.goal.kind === 'kill') assert.ok(['boar', 'wolf', 'deer'].includes(c.goal.sp), id)
  }
  const kinds = new Set(cards.map(([, c]) => c.type))
  for (const t of ['hunt', 'mat', 'gather', 'turnin', 'deliver', 'survey']) assert.ok(kinds.has(t), t)
  // 第一幕以狩獵、採集為主
  const main = cards.filter(([, c]) => ['hunt', 'mat', 'gather'].includes(c.type)).length
  assert.ok(main >= 10)
})

test('委託資料：所有點位 ID 不重複', () => {
  const ids = Object.values(data.cards).flatMap((c) => (c.goal.points || []).map((p) => p.id))
  assert.equal(new Set(ids).size, ids.length)
})

// 12-21 Astra 複審 P1：交貨卡扣料、結算、存檔是一筆交易
function failing(store) {
  let fail = false
  return {
    getItem: (k) => store.getItem(k),
    setItem: (k, v) => {
      if (fail && k === 'rc_bounty_t') throw Error('QuotaExceededError')
      store.setItem(k, v)
    },
    set fail(v) {
      fail = v
    },
  }
}
function boardWith(storage, world, ev) {
  return createBountyBoard(data, {
    key: 'rc_bounty_t',
    storage,
    seed: 7,
    level: () => world.lv,
    mainDone: (id) => world.main.has(id),
    count: (id) => world.bag[id] || 0,
    take: (id, n) => {
      if ((world.bag[id] || 0) < n) return false
      world.bag[id] -= n
      // 模擬背包存檔
      storage.setItem('rc_inv_t', JSON.stringify(world.bag))
      return true
    },
    writable: () => world.writable,
    onEvent: (e) => ev.push(e),
  })
}

test('委託板 P1：交獸肉時委託存檔失敗 → 肉不扣、不發獎勵、卡仍可交；重整後仍有 3 塊；修好後重試只發一次獎勵', () => {
  const base = mem()
  const ev = []
  const world = { lv: 1, main: new Set(['01']), bag: { meat: 3 }, writable: true }
  setup({ store: base })
  force(base, ['b11', 'b01', 'b07', 'b08', 'b12'])
  const st = failing(base)
  base.setItem('rc_inv_t', JSON.stringify(world.bag))
  const r = boardWith(st, world, ev)
  assert.ok(r.accept('b11'))
  st.fail = true
  assert.equal(r.claim('b11'), false)
  assert.equal(world.bag.meat, 3)
  assert.equal(ev.filter((e) => e.type === 'reward').length, 0)
  assert.equal(r.card('b11').state, 'ready')
  assert.ok(ev.some((e) => e.type === 'hint' && /存檔失敗/.test(e.text)))
  // 重新整理：背包與委託都還是交件前
  const world2 = { ...world, bag: JSON.parse(base.getItem('rc_inv_t')) }
  assert.equal(world2.bag.meat, 3)
  const again = boardWith(st, world2, ev)
  assert.equal(again.card('b11').state, 'ready')
  // 修好後重試：成功一次，再交不會重發
  st.fail = false
  assert.ok(again.claim('b11'))
  assert.equal(again.claim('b11'), false)
  assert.equal(world2.bag.meat, 0)
  assert.equal(ev.filter((e) => e.type === 'reward').length, 1)
  assert.equal(boardWith(st, world2, []).view().total, 1)
})

test('委託板 P1：結算存好了但背包扣不下去 → 委託還原、不發獎勵', () => {
  const store = mem()
  const ev = []
  const world = { lv: 1, main: new Set(['01']), bag: { meat: 3 }, writable: true }
  setup({ store })
  force(store, ['b11', 'b01', 'b07', 'b08', 'b12'])
  const r = createBountyBoard(data, { key: 'rc_bounty_t', storage: store, seed: 7, level: () => 1, mainDone: () => true, count: () => 3, take: () => false, onEvent: (e) => ev.push(e) })
  r.accept('b11')
  assert.equal(r.claim('b11'), false)
  assert.equal(r.card('b11').state, 'ready')
  assert.equal(ev.filter((e) => e.type === 'reward').length, 0)
  assert.equal(JSON.parse(store.getItem('rc_bounty_t')).active.b11 !== undefined, true)
})

// 12-21 Astra 複審 P2：擊殺與採集先檢查寫入權，存檔失敗時數量與採集點一起還原
test('委託板 P2：舊分頁失去寫入權時擊殺、採集都不算，畫面與重讀一致並提示', () => {
  const base = mem()
  const ev = []
  const world = { lv: 2, main: new Set(['01']), bag: {}, writable: true }
  setup({ store: base, lv: 2 })
  force(base, ['b04', 'b07', 'b08', 'b11', 'b12'])
  const r = boardWith(base, world, ev)
  r.accept('b04')
  r.accept('b07')
  world.writable = false
  assert.equal(r.kill('boar', '梅朵原'), false)
  assert.equal(r.reach('b07', 'mint1'), false)
  assert.equal(r.card('b04').n, 0)
  assert.equal(r.card('b07').n, 0)
  assert.ok(ev.some((e) => e.type === 'hint' && /無法存檔/.test(e.text)))
  const again = boardWith(base, { ...world, writable: true }, [])
  assert.equal(again.card('b04').n, 0)
  assert.equal(again.points().filter((p) => p.card === 'b07').length, 5)
})

test('委託板 P2：儲存空間不足時擊殺、採集的數量與採集點一起還原，重讀一致', () => {
  const base = mem()
  const ev = []
  const world = { lv: 2, main: new Set(['01']), bag: {}, writable: true }
  setup({ store: base, lv: 2 })
  force(base, ['b04', 'b07', 'b08', 'b11', 'b12'])
  const st = failing(base)
  const r = boardWith(st, world, ev)
  r.accept('b04')
  r.accept('b07')
  assert.ok(r.kill('boar', '梅朵原'))
  st.fail = true
  assert.equal(r.kill('boar', '梅朵原'), false)
  assert.equal(r.reach('b07', 'mint2'), false)
  assert.equal(r.card('b04').n, 1)
  assert.equal(r.card('b07').n, 0)
  assert.equal(r.points().filter((p) => p.card === 'b07' && p.id === 'mint2').length, 1)
  assert.ok(ev.some((e) => e.type === 'saveError'))
  const again = boardWith(base, world, [])
  assert.equal(again.card('b04').n, 1)
  assert.equal(again.card('b07').n, 0)
  st.fail = false
  assert.ok(r.reach('b07', 'mint2'))
  assert.equal(boardWith(base, world, []).card('b07').n, 1)
})
