// 12-21 Astra 複審 #318 P1：委託交件與「真的背包」（createInventory）的整合測試。
// 扣交貨、發金幣與保底素材合成一次背包寫入；失敗就把委託與背包一起還原；重開補領只入帳一次。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInventory } from './inventory.mjs'
import { createBountyBoard } from './bounty_board.mjs'

const data = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))
const INV = 'rc_inv_t',
  BTY = 'rc_bounty_t'

// 共用的 localStorage，可以分別讓背包、委託的寫入失敗
function disk() {
  const m = new Map()
  const fail = { [INV]: 0, [BTY]: 0 } // 0＝正常；Infinity＝一直失敗；n＝接下來 n 次失敗
  const after = { [INV]: null } // 背包寫入成功後要做的事（模擬寫到一半）
  return {
    m,
    fail,
    after,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      if (fail[k] > 0) {
        fail[k]--
        throw Error('QuotaExceededError')
      }
      m.set(k, String(v))
      if (after[k]) {
        const f = after[k]
        after[k] = null
        f()
      }
    },
  }
}
function session(store) {
  const inv = createInventory({ store, key: INV, rand: () => 0.5 })
  const ev = []
  const board = createBountyBoard(data, {
    key: BTY,
    storage: store,
    seed: 7,
    level: () => 1,
    mainDone: () => true,
    count: (id) => inv.count(id),
    room: (id) => inv.room(id),
    pay: (p) => inv.trade({ remove: p.remove, gold: p.gold, items: p.items, receipt: p.id }),
    onEvent: (e) => ev.push(e),
  })
  const xp = () => ev.filter((e) => e.type === 'reward').reduce((a, e) => a + e.xp, 0)
  return { inv, board, ev, xp }
}
// 準備：背包 3 塊獸肉、委託板放上「廚房缺獸肉」並接下
function prepare() {
  const store = disk()
  const a = session(store)
  a.inv.gain(0, [['meat', 3]])
  const d = JSON.parse(store.getItem(BTY))
  d.board = ['b11', 'b01', 'b07', 'b08', 'b12']
  store.setItem(BTY, JSON.stringify(d))
  const b = session(store)
  assert.ok(b.board.accept('b11'))
  assert.equal(b.board.card('b11').state, 'ready')
  return { store, ...b }
}
const saved = (store) => JSON.parse(store.getItem(INV))

test('交件整合：背包寫入全部失敗 → 委託、獸肉、金幣都不變，不發經驗；重開也一樣', () => {
  const { store, inv, board, xp } = prepare()
  store.fail[INV] = Infinity
  assert.equal(board.claim('b11'), false)
  assert.equal(inv.count('meat'), 3)
  assert.equal(inv.P.gold, 0)
  assert.equal(xp(), 0)
  assert.equal(board.card('b11').state, 'ready')
  store.fail[INV] = 0
  const r = session(store)
  assert.equal(r.inv.count('meat'), 3)
  assert.equal(r.inv.P.gold, 0)
  assert.equal(r.board.card('b11').state, 'ready')
  assert.equal(r.board.view().total, 0)
  assert.equal(r.board.pendingPayout(), null)
})

test('交件整合：這一次的背包寫入（扣料＋發獎）失敗 → 全部還原；修好後重試只成功一次', () => {
  const { store, inv, board, xp } = prepare()
  store.fail[INV] = 1
  assert.equal(board.claim('b11'), false)
  assert.equal(inv.count('meat'), 3)
  assert.equal(inv.P.gold, 0)
  assert.equal(saved(store).inv.meat, 3)
  assert.equal(xp(), 0)
  assert.ok(board.claim('b11'))
  assert.equal(board.claim('b11'), false)
  assert.equal(inv.count('meat'), 0)
  assert.equal(inv.P.gold, 20)
  assert.equal(saved(store).gold, 20)
  assert.equal(saved(store).inv.meat, undefined)
  assert.equal(xp(), 45)
  const r = session(store)
  assert.equal(r.inv.P.gold, 20)
  assert.equal(r.board.view().total, 1)
  assert.equal(r.board.pendingPayout(), null)
})

test('交件整合：扣料與發獎都入帳了、委託最後一筆存檔失敗 → 重開補領不會重複發', () => {
  const { store, board, xp } = prepare()
  // 背包寫入成功的下一刻，委託存檔開始失敗（模擬寫到一半斷掉）
  store.after[INV] = () => (store.fail[BTY] = Infinity)
  assert.ok(board.claim('b11'))
  assert.equal(xp(), 45)
  assert.equal(saved(store).gold, 20)
  store.fail[BTY] = 0
  const r = session(store)
  assert.ok(r.board.pendingPayout())
  assert.ok(r.board.resume())
  assert.equal(r.xp(), 0) // 收據已入帳：不重發經驗
  assert.equal(r.inv.P.gold, 20)
  assert.equal(r.inv.count('meat'), 0)
  assert.equal(r.board.pendingPayout(), null)
  assert.equal(session(store).inv.P.gold, 20)
})

test('交件整合：背包寫入失敗、委託還原也存不進去 → 重開補領一次（扣料、發獎各一次）', () => {
  const { store, board, xp } = prepare()
  // 委託結算存好之後，背包與委託的寫入都失敗
  let n = 0
  const set = store.setItem
  store.setItem = (k, v) => {
    if (k === BTY && n++ === 0) return set(k, v)
    if (k === INV || k === BTY) throw Error('QuotaExceededError')
    return set(k, v)
  }
  assert.equal(board.claim('b11'), false)
  assert.equal(xp(), 0)
  store.setItem = set
  const r = session(store)
  assert.equal(r.inv.count('meat'), 3)
  assert.ok(r.board.pendingPayout())
  assert.ok(r.board.resume())
  assert.equal(r.xp(), 45)
  assert.equal(r.inv.count('meat'), 0)
  assert.equal(r.inv.P.gold, 20)
  const again = session(store)
  assert.equal(again.board.pendingPayout(), null)
  assert.equal(again.inv.P.gold, 20)
})

test('交件整合：保底素材卡交件，獠牙和金幣一次入帳', () => {
  const store = disk()
  const a = session(store)
  const d = JSON.parse(store.getItem(BTY))
  d.board = ['b04', 'b01', 'b07', 'b08', 'b11']
  store.setItem(BTY, JSON.stringify(d))
  const b = session(store)
  b.board.accept('b04')
  for (let i = 0; i < 4; i++) b.board.kill('boar', '梅朵原')
  assert.ok(b.board.claim('b04'))
  assert.equal(b.inv.count('tusk'), 1)
  assert.equal(b.inv.P.gold, 40)
})
