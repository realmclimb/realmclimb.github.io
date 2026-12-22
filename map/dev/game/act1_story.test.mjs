// 12-22 劇情修補的守門測試：奧倫不在場、沼背獸獎勵、證據鏈、閒聊不倒退、目標文字、教學卡長度、結尾卡。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const text = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const read = (f) => JSON.parse(text(f))
const HTML = text('../../index.html')
const act1 = read('./quests_act1.json'), act2 = read('./quests_act2.json')

test('失蹤的奧倫不站在城裡，也沒有任務、支線、委託、閒聊指向他', () => {
  const npcs = HTML.slice(HTML.indexOf('const NPCS=['), HTML.indexOf('];', HTML.indexOf('const NPCS=[')))
  assert.ok(npcs.includes("'sid'") && !/['"]oren['"]/.test(npcs))
  assert.equal(read('./npc_talk.json').oren, undefined)
  for (const f of ['./quests_act1.json', './quests_act2.json', './side_quests.json', './bounty_board.json', './bounty_act2.json'])
    for (const [id, t] of Object.entries(read(f).targets ?? {})) assert.ok(id !== 'oren' && t.name !== '奧倫' && t.npc !== 'oren', f)
  // 任務裡只能「提到」他，不能要玩家去找他說話
  for (const q of [...Object.values(act1.quests), ...Object.values(act2.quests)]) for (const s of q.steps) assert.doesNotMatch(s.text, /奧倫/)
})
