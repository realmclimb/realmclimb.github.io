import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createQuestEngine } from './quest.mjs'
import { createInventory } from './inventory.mjs'

const data = JSON.parse(readFileSync(new URL('./quests_act1.json', import.meta.url)))
const pending = { version: 1, quest: '04', step: 0, count: 0, flags: { mapNote: 'route' }, completed: ['01', '02', '03'] }

function fixture(state, stock = 0) {
  const items = new Map([['quest', JSON.stringify(state)], ['bag', JSON.stringify({ inv: { qpot: stock } })]])
  const storage = { getItem: k => items.get(k), setItem: (k, v) => items.set(k, v) }
  return () => {
    const inv = createInventory({ store: storage, key: 'bag', inCombat: () => true })
    const events = []
    const q = createQuestEngine(data, { storage, key: 'quest', inventory: () => inv, onEvent: e => events.push(e) })
    return { inv, q, events }
  }
}

test('只在確認接下 04 時加兩瓶，保留原庫存，消耗後重載不再送', () => {
  const load = fixture(pending, 3)
  const { q, inv, events } = load()
  assert.ok(q.talk('bort'))
  assert.ok(q.cancel())
  assert.equal(inv.count('qpot'), 3)
  assert.ok(q.talk('bort'))
  assert.ok(q.confirm())
  assert.equal(q.confirm(), false)
  q.sync()
  assert.equal(q.talk('bort'), false)
  assert.equal(inv.count('qpot'), 5)
  assert.deepEqual(events.filter(e => e.type === 'accepted').map(e => e.qpot), [2])
  const second = load()
  assert.equal(second.inv.count('qpot'), 5)
  assert.ok(second.inv.quick(0.5))
  const third = load()
  third.q.sync()
  assert.equal(third.inv.count('qpot'), 4)
  assert.equal(third.q.view().step, 1)
})

test('舊檔已接取或通關，不論庫存都不補發', () => {
  for (const state of [{ ...pending, step: 1 }, { ...pending, quest: null, completed: [...pending.completed, '04'] }]) {
    for (const n of [0, 1]) {
      const { q, inv } = fixture(state, n)()
      assert.equal(q.view().error, null)
      q.sync()
      q.tide('low')
      assert.equal(q.talk('bort'), false)
      assert.equal(inv.count('qpot'), n)
    }
  }
})

test('其他任務接取不發藥，達堆疊上限只回報實收數量', () => {
  const first = fixture({ ...pending, quest: '01', completed: [] })()
  assert.ok(first.q.interact('letter') && first.q.confirm())
  assert.equal(first.inv.count('qpot'), 0)
  for (const n of [0, 9998, 9999]) {
    const { q, inv, events } = fixture(pending, n)()
    assert.ok(q.talk('bort') && q.confirm())
    const got = Math.min(2, 9999 - n)
    assert.equal(inv.count('qpot'), n + got)
    assert.equal(events.find(e => e.type === 'accepted').qpot, got)
  }
})

test('背包尚未就緒或任務存檔失敗，重試成功才入袋', () => {
  let bag, writable = false
  const storage = {
    getItem: () => JSON.stringify(pending),
    setItem() { if (!writable) throw Error('已滿') },
  }
  const q = createQuestEngine(data, { storage, inventory: () => bag })
  const accept = () => q.talk('bort') && q.confirm()
  assert.equal(accept(), false)
  assert.equal(q.view().step, 0)
  bag = createInventory({ store: null })
  assert.equal(accept(), false)
  assert.equal(q.view().step, 0)
  assert.equal(bag.count('qpot'), 0)
  writable = true
  assert.ok(accept())
  assert.equal(bag.count('qpot'), 2)
})
