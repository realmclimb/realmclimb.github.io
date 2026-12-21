import test from 'node:test'
import assert from 'node:assert/strict'
import { progressOf, mergeProgress } from './progress.mjs'

const base = { rc_cid: 'a', rc_inv_a: '100', rc_grow: 'Lv2' }
const skills = { ...base, rc_grow: '重斬', rc_hotbar_a: '重斬' }
const steel = { ...base, rc_inv_a: '80+青鋼劍' }

test('舊存檔只讀取目前角色與設定，組隊不落盤', () => {
  const ls = { ...skills, rc_hotbar_b: '舊', rc_seen_b: '舊', rc_party: '隊', rc_party_a: '隊',
    rc_qual: 'high', rc_tut: 'risk', mp_common: '舊' }
  assert.deepEqual(progressOf({ v: 1, ls }), { ...skills, rc_qual: 'high', rc_tut: 'risk' })
  assert.throws(() => progressOf({ cid: 'b', ls }))
  assert.throws(() => progressOf({ ls: [] }))
})

test('學技能和買劍不受寫入順序影響', () => {
  const expected = { ...skills, rc_inv_a: steel.rc_inv_a }
  assert.deepEqual(mergeProgress(base, skills, steel), expected)
  assert.deepEqual(mergeProgress(base, steel, skills), expected)
})

test('拒絕缺少基準、跨角色、同時花錢或拆開任務與獎勵', () => {
  assert.equal(mergeProgress(null, skills, steel), null)
  assert.equal(mergeProgress(base, skills, { ...steel, rc_cid: 'b' }), null)
  assert.equal(mergeProgress(base, { ...base, rc_inv_a: '95' }, steel), null)
  assert.equal(mergeProgress(base, { ...base, rc_quest_act1_a: '02' }, steel), null)
  assert.equal(mergeProgress(base, { ...base, rc_hotbar_a: '重斬' }, { ...base, rc_grow: '閃避' }), null)
})

test('保留單邊刪除，拒絕超出存檔上限的合併', () => {
  assert.deepEqual(mergeProgress(base, {rc_cid:'a',rc_grow:'Lv2'}, {...base,rc_qual:'low'}),
    {rc_cid:'a',rc_grow:'Lv2',rc_qual:'low'})
  assert.equal(mergeProgress(base, skills, {...steel,rc_inv_a:'1'.repeat(16001)}), null)
  const large = 'x'.repeat(14000)
  assert.equal(mergeProgress(base, {...skills,rc_grow:large,rc_hotbar_a:large}, {...steel,rc_inv_a:large}), null)
})

test('只保留本角色礦脈，採礦與學技能同時存檔仍保留礦石及長回時間', () => {
  const mined = { ...base, rc_inv_a: '鐵礦石', rc_mine_a: '{"L2":12345}' }
  assert.deepEqual(progressOf({ ls: { ...mined, rc_mine_b: '舊角色' } }), mined)
  for (const [a, b] of [[skills, mined], [mined, skills]])
    assert.deepEqual(mergeProgress(base, a, b), { ...skills, rc_inv_a: mined.rc_inv_a, rc_mine_a: mined.rc_mine_a })
  assert.equal(mergeProgress(base, mined, steel), null)
})

test('換角同步只帶本角色的外觀背包、稱號、支線、委託與帳本', () => {
  const snapshot = cid => Object.fromEntries(['inv', 'title', 'side', 'bounty', 'ledger'].map(k => ['rc_' + k + '_' + cid, cid]))
  const ls = { ...snapshot('a'), ...snapshot('b') }
  for (const cid of ['a', 'b']) assert.deepEqual(progressOf({ cid, ls }), { rc_cid: cid, ...snapshot(cid) })
})
