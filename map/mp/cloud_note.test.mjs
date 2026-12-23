import test from 'node:test'
import assert from 'node:assert/strict'
import { cloudNote, ONLY_HERE } from './cloud_note.mjs'

const ALL = ['gone', 'used', 'down', 'unknown', 'other', 'back', 'full', 'apart']
test('每種原因都說得出為什麼、怎麼接回，文字沒有英文代號', () => {
  for (const why of ALL) for (const google of [true, false]) {
    const n = cloudNote(why, google)
    assert.equal(n.title, ONLY_HERE); assert.ok(n.why && n.how, why)
    assert.doesNotMatch([n.title, n.why, n.how, n.label].join('').replaceAll('Google', ''), /[a-z]/i, why)
    assert.equal(!!n.do, !!n.label)
  }
  assert.equal(cloudNote('', true), undefined)
})
test('訪客不叫他重新登入；失效後沒有接回的辦法就老實說，並提醒別清網站資料', () => {
  for (const why of ALL) assert.doesNotMatch(cloudNote(why, false).how + cloudNote(why, false).label, /重新登入|Google 帳號登入/, why)
  assert.match(cloudNote('gone', false).how, /不要清除/); assert.equal(cloudNote('gone', false).do, '')
  assert.equal(cloudNote('gone', true).do, 'title'); assert.match(cloudNote('gone', true).how, /原本的 Google 帳號/)
})
test('連不上的只要等：按鈕是立即重試，不叫人重新整理', () => {
  for (const why of ['down', 'unknown', 'other']) assert.equal(cloudNote(why, true).do, 'retry')
})
