// 12-21 Astra 複審：支線完成的金幣與速效藥水改成「待入帳＋背包一次寫入」，跟委託交件同一套標準（真的 createInventory）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInventory } from './inventory.mjs'
import { createSideQuests } from './side_quests.mjs'

const data = JSON.parse(readFileSync(new URL('./side_quests.json', import.meta.url)))
const INV = 'rc_inv_t',
  SIDE = 'rc_side_t'
function disk() {
  const m = new Map()
  const fail = { [INV]: 0, [SIDE]: 0 }
  return {
    m,
    fail,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      if (fail[k] > 0) {
        fail[k]--
        throw Error('QuotaExceededError')
      }
      m.set(k, String(v))
    },
  }
}
function session(store) {
  const inv = createInventory({ store, key: INV, rand: () => 0.5 })
  const ev = []
  const q = createSideQuests(data, {
    key: SIDE,
    storage: store,
    level: () => 5,
    mainDone: () => true,
    room: (id) => inv.room(id),
    pay: (p) => inv.trade({ gold: p.gold, items: p.items, receipt: p.id }),
    onEvent: (e) => ev.push(e),
  })
  const xp = () => ev.filter((e) => e.type === 'completed').reduce((a, e) => a + e.xp, 0)
  return { inv, q, ev, xp }
}
const at = (id) => data.targets[id]
const finish = (q, i) => (q.view().dialog.choices.length ? q.confirm(i) : q.confirm())
// 支線 01 走到交件對話
function toTurnIn(store) {
  const s = session(store)
  const { q } = s
  q.talk('mira'), finish(q)
  q.interact('s01_field'), finish(q)
  q.enter(at('s01_ditch').x, at('s01_ditch').y)
  q.interact('s01_spring'), finish(q)
  q.confirm(0)
  assert.ok(q.talk('mira'))
  return s
}

test('支線入帳：背包寫入失敗 → 不算完成、不發經驗、金幣藥水不變；修好後交件只入帳一次', () => {
  const store = disk()
  const { q, inv, xp } = toTurnIn(store)
  store.fail[INV] = 1
  assert.equal(finish(q), false)
  assert.equal(q.status('s01'), 'active')
  assert.equal(xp(), 0)
  assert.equal(inv.P.gold, 0)
  assert.equal(inv.count('qpot'), 0)
  assert.equal(session(store).q.status('s01'), 'active')
  q.talk('mira')
  assert.ok(finish(q))
  assert.equal(xp(), 400)
  assert.equal(inv.P.gold, 60)
  assert.equal(inv.count('qpot'), 1)
  const r = session(store)
  assert.equal(r.q.status('s01'), 'done')
  assert.equal(r.inv.P.gold, 60)
  assert.equal(r.q.pendingPayout(), null)
})

test('支線入帳：背包寫入失敗、支線還原也存不進去 → 重開補領一次', () => {
  const store = disk()
  const { q, xp } = toTurnIn(store)
  // 完成＋待入帳存好之後，背包與支線的寫入都失敗
  let n = 0
  const set = store.setItem
  store.setItem = (k, v) => {
    if (k === SIDE && n++ === 0) return set.call(store, k, v)
    if (k === INV || k === SIDE) throw Error('QuotaExceededError')
    return set.call(store, k, v)
  }
  assert.equal(finish(q), false)
  assert.equal(xp(), 0)
  store.setItem = set
  const r = session(store)
  assert.ok(r.q.pendingPayout())
  assert.ok(r.q.resume())
  assert.equal(r.xp(), 400)
  assert.equal(r.inv.P.gold, 60)
  assert.equal(r.inv.count('qpot'), 1)
  const again = session(store)
  assert.equal(again.q.pendingPayout(), null)
  assert.equal(again.q.resume(), true)
  assert.equal(again.inv.P.gold, 60)
})

test('支線入帳：入帳成功但清除待入帳時存檔失敗 → 重開補領不重發（收據）', () => {
  const store = disk()
  const { q, xp } = toTurnIn(store)
  let invOk = false
  const set = store.setItem
  store.setItem = (k, v) => {
    if (k === INV) {
      invOk = true
      return set.call(store, k, v)
    }
    if (k === SIDE && invOk) throw Error('QuotaExceededError')
    return set.call(store, k, v)
  }
  assert.ok(finish(q))
  assert.equal(xp(), 400)
  store.setItem = set
  const r = session(store)
  assert.ok(r.q.pendingPayout())
  assert.ok(r.q.resume())
  assert.equal(r.xp(), 0)
  assert.equal(r.inv.P.gold, 60)
  assert.equal(r.inv.count('qpot'), 1)
})
