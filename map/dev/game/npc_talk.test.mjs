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
    assert.equal(new Set(lines).size, 5)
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
