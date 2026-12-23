import { test } from 'node:test'
import assert from 'node:assert/strict'
import people from './npc_talk.json' with { type: 'json' }
import { pick, greeting } from './npc_talk.mjs'

const ids =
  'elaine lumi gavin kyle maud bort brock mira sid odette edmund caspar selene fishv ropev vegv'.split(
    ' ',
  )
test('16 位角色在各階段輪替，不提前透露撞台後的台詞', () => {
  assert.deepEqual(Object.keys(people).sort(), ids.slice().sort())
  for (const id of ids) {
    const { lines } = people[id]
    assert.equal(new Set(lines).size, 7)
    assert.equal(!!greeting(id), ['fishv', 'ropev', 'vegv'].includes(id))
    const completed = []
    const heard = new Set()
    let last
    for (const quest of ['01', '02', '03', '04', null]) {
      for (let n = 0; n < 5; n++) {
        const line = pick(id, { completed, quest })
        assert.ok(lines.includes(line))
        assert.notEqual(last, line)
        if (quest) assert.notEqual(line, lines[4])
        last = line
        heard.add(line)
      }
      completed.push(quest)
    }
    assert.equal(heard.size, 5)
  }
})
test('任務優先，對話期間與未知角色不插話', () => {
  assert.equal(pick('elaine', { marker: { on: 'talk', id: 'elaine' } }), null)
  assert.equal(pick('sid', { dialog: {} }), null)
  assert.equal(pick('constructor'), null)
})
test('做完五到九條主線後不退回最早的閒聊，也不提前說結局', () => {
  const all = ['01', '02', '03', '04', '05', '06', '07', '08', '09']
  for (const id of ids)
    for (let n = 5; n <= 9; n++) {
      const v = { completed: all.slice(0, n), quest: all[n] ?? null }
      const heard = [0, 1, 2, 3].map(() => pick(id, v))
      const now = people[id].lines[n === 9 ? 6 : 5]
      assert.ok(heard.includes(now), id + ' ' + n)
      if (n < 9) assert.ok(!heard.includes(people[id].lines[6]))
      for (const old of [2, 3]) assert.ok(!heard.includes(people[id].lines[old]))
    }
  // 剛進那一段時先說當下的事
  pick('maud', { completed: all.slice(0, 1), quest: '02' })
  assert.equal(pick('maud', { completed: all.slice(0, 5), quest: '06' }), people.maud.lines[5])
})
test('第二幕結束後的博特：先救他話多熱絡、之後接回日常；先穩燈只有三句帶刺的；沒做過選擇的照舊', () => {
  const completed = ['01', '02', '03', '04', '05', '06', '07', '08', '09'], hear = (p, n) => Array.from({ length: n }, () => pick('bort', { completed, quest: null, flags: p ? { a2Priority: p } : {} }))
  const { bort, lamp } = people.bort.after
  const warm = hear('bort', 5), cold = hear('lamp', 6)
  assert.deepEqual(warm, [...bort, people.bort.lines[6], people.bort.lines[0]])
  assert.deepEqual(cold, [...lamp, ...lamp])
  assert.ok(!bort.some((l) => lamp.includes(l) || people.bort.lines.includes(l)) && !lamp.some((l) => people.bort.lines.includes(l)))
  assert.ok(hear(null, 3).every((l) => people.bort.lines.includes(l)))
  // 09 還沒交回去之前不提前說
  assert.ok(people.bort.lines.includes(pick('bort', { completed: completed.slice(0, 8), quest: '09', flags: { a2Priority: 'bort' } })))
})
