import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, arrivals, cleanCode, failText, nameless, short, showCode, when, withTimes } from './friends_ui.mjs'

const c = (id, online, unread = 0, changed = '2026-12-01', status = 'friend') => ({ id, handle: id, online, unread, changed, status })
test('線上在前，再看未讀，再看最近；邀請中的不混進來', () => {
  const list = [c('a', false, 3), c('b', true), c('c', true, 1), c('d', null), c('e', true, 0, '2026-12-05'), c('x', true, 0, '', 'incoming')]
  assert.deepEqual(arrange(list).map((q) => q.id), ['c', 'e', 'b', 'a', 'd'])
})
test('120 字照字數算，表情符號不會被切成半個', () => {
  assert.equal([...short('🐺'.repeat(130))].length, 120)
  assert.equal(short('嗨'), '嗨')
})
test('好友碼可以帶空格或小寫貼上', () => {
  assert.equal(cleanCode(' k7m2 qx94-tb3h '), 'K7M2QX94TB3H'); assert.equal(showCode('K7M2QX94TB3H'), 'K7M2 QX94 TB3H'); assert.equal(showCode(null), '')
})
test('沒有名字寫「—」加代號前四碼，不猜名字', () => { assert.equal(nameless('3f2a99aa'), '—（3F2A）'); assert.equal(nameless(null), '—（）') })
test('時間：今天、昨天、更早；隔十分鐘以上才插', () => {
  const now = new Date(2026, 11, 26, 21, 0).getTime(), at = (d, h, m) => new Date(2026, 11, d, h, m)
  assert.equal(when(at(26, 20, 41), now), '今天 20:41'); assert.equal(when(at(25, 22, 10), now), '昨天 22:10'); assert.equal(when(at(3, 9, 5), now), '12/3 09:05'); assert.equal(when('x', now), '—')
  const m = (seq, d) => ({ seq, body: 'b' + seq, mine: seq % 2, sent: d.toISOString() })
  assert.deepEqual(withTimes([m(1, at(26, 20, 0)), m(2, at(26, 20, 5)), m(3, at(26, 20, 30))], now).map((q) => q.k), ['t1', 'm1', 'm2', 't3', 'm3'])
})
test('新私訊：第一次讀名單不逐則提示，之後只看變多的', () => {
  assert.deepEqual(arrivals(null, [c('a', true, 5)]), [])
  assert.deepEqual(arrivals([c('a', true, 1), c('b', true, 2)], [c('a', true, 2), c('b', true, 0), c('n', true, 1)]).map((q) => q.id), ['a', 'n'])
})
test('失敗原因各有說明', () => {
  assert.match(failText({ reason: 'limit' }, 'send'), /太快/); assert.match(failText({ reason: 'capacity' }), /滿/); assert.match(failText({ reason: 'unavailable' }, 'add'), /好友碼/); assert.ok(failText(undefined))
})
