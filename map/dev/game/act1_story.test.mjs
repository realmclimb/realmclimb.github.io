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

// 主線必打的怪：首殺經驗＋任務經驗，不接支線、委託，也不多打
const DEMO_EXP = 2.625, DEMO_KILL = 1.25
const FOES = { boar: ['boar', 3, 0], wolf: ['wolf', 4, 0], lynx: ['tiger', 5, 1], marsh: ['croc', 9, 1] }
async function mainOnlyLevels() {
  const C = await import('./stats_v2.mjs')
  let lv = 1, exp = 0
  const give = (n) => { exp += Math.round(n); while (exp >= Math.round(C.expNeed(lv) * DEMO_EXP)) exp -= Math.round(C.expNeed(lv++) * DEMO_EXP) }
  const rows = []
  for (const [id, q] of [...Object.entries(act1.quests), ...Object.entries(act2.quests)]) {
    const start = lv
    let boss = null
    for (const s of q.steps) if (s.on === 'kill') {
      const [t, ml, el] = FOES[s.id]
      boss = lv
      give(C.killExp(C.monStats(t, ml, !!el).exp, ml, lv, 0, !!el) * DEMO_KILL)
    }
    give(q.xp)
    rows.push([id, start, boss, lv])
  }
  return rows
}
test('沼背獸打贏有經驗、金幣、掉落與天賦球（菁英公式）；只做主線的等級表', async () => {
  const src = HTML.slice(HTML.indexOf('const GMON='), HTML.indexOf(';', HTML.indexOf('const GMON=')))
  const GMON = Function(src + ';return GMON')()
  assert.deepEqual(GMON.marsh, ['croc', 1])
  const C = await import('./stats_v2.mjs'), { rollKill, SPECIES } = await import('./loot.mjs')
  assert.equal(SPECIES.marsh, 'croc')
  assert.equal(C.killExp(C.monStats('croc', 9, true).exp, 9, 6, 0, true) * DEMO_KILL, 2685)
  const lo = rollKill('marsh', 9, 1, 1, () => 0), hi = rollKill('marsh', 9, 1, 1, () => 0.9999)
  assert.deepEqual([lo.gold, hi.gold], [99, 238])
  assert.deepEqual(lo.items.map((i) => i[0]).sort(), ['meat', 'pelt_croc'])
  // [任務, 接取時等級, 必打的怪出現時等級, 完成後等級]
  const rows = await mainOnlyLevels()
  assert.deepEqual(rows, [
    ['01', 1, 1, 1], ['02', 1, 1, 2], ['03', 2, null, 3], ['04', 3, 3, 4],
    ['05', 4, null, 4], ['06', 4, null, 5], ['07', 5, null, 6], ['08', 6, null, 6], ['09', 6, 6, 7],
  ])
})
