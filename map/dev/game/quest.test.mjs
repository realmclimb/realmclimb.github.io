import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { questRecap } from './quest_ui.mjs'
import { createQuestEngine } from './quest.mjs'
const data = JSON.parse(readFileSync(new URL('./quests_act1.json', import.meta.url)))
for (const option of [0, 1])
  test('從路上的信到照護廊，選項 ' + option, () => {
    const events = [],
      store = new Map()
    const load = () =>
      createQuestEngine(data, {
        storage: { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) },
        onEvent: (e) => events.push(e),
      })
    let q = load()
    const talk = (id) => {
      assert.ok(q.talk(id), id)
      assert.ok(q.confirm(option))
    }
    const use = (id) => {
      assert.ok(q.interact(id), id)
      if (q.view().dialog) assert.ok(q.confirm(option))
    }
    assert.equal(q.kill('lynx'), false)
    assert.ok(q.interact('letter'))
    assert.ok(q.cancel())
    assert.equal(q.view().step, 0)
    use('letter')
    assert.ok(!q.kill('wolf'))
    assert.ok(q.kill('boar'))
    use('S5')
    assert.ok(q.learn('S5'))
    talk('gavin')
    talk('elaine')
    talk('lumi')
    talk('lumi')
    use('S5')
    assert.ok(q.kill('wolf'))
    assert.ok(!q.enter(0, 0))
    assert.ok(q.enter(382, 214))
    use('nest')
    talk('gavin')
    talk('kyle')
    talk('maud')
    use('TP1')
    assert.ok(q.enter(610, 365))
    q.tide('high')
    assert.ok(q.interact('ST1'))
    assert.ok(q.cancel())
    assert.equal(q.view().flags.rubbing, undefined)
    q.tide('low')
    assert.ok(q.interact('ST1'))
    assert.match(q.view().dialog.lines[1], /退潮時從這裡走/)
    q.tide('mid') // 已讀到碑文，不因翻頁時漲潮而退回
    assert.ok(q.confirm(option))
    assert.equal(q.view().flags.rubbing, undefined)
    talk('bort')
    use('L2')
    use('L2')
    use('L2')
    q = load()
    assert.equal(q.view().count, 2)
    assert.ok(q.interact('L2'))
    q = load()
    q.sync()
    assert.ok(q.view().dialog.required)
    assert.ok(!q.cancel())
    assert.ok(!q.confirm())
    assert.ok(q.confirm(option))
    assert.ok(!q.kill('wolf'))
    assert.ok(q.kill('lynx'))
    assert.ok(!q.kill('lynx'))
    q = load()
    q.sync()
    assert.equal(q.view().marker.target, 'north')
    assert.match(q.view().objective, /北門.*藥草屋.*瑟琳/)
    assert.ok(!q.talk('selene'))
    assert.ok(!q.enter(575, 331))
    assert.ok(q.enter(575, 320))
    q = load()
    assert.equal(q.view().marker.target, 'selene')
    assert.ok(q.talk('selene'))
    assert.match(q.view().dialog.lines[0], option ? /及時把他拖出來/ : /燈盤/)
    assert.match(q.view().dialog.lines[1], /露米已經把蓋文扶回來/)
    assert.ok(q.confirm())
    q = load()
    q.sync()
    assert.ok(!q.talk('selene'))
    assert.deepEqual(q.view().completed, ['01', '02', '03', '04'])
    assert.equal(q.view().marker, null)
    assert.equal(q.view().flags.reply, option ? 'partial' : 'clear')
    const { flags } = q.view()
    const recap = id => questRecap(id, data.quests[id], flags).map(([, text]) => text)
    for (const id of ['01', '03', '04']) {
      const step = data.quests[id].steps.find(s => s.choices)
      assert.equal(recap(id)[0], step.choices[option].label)
    }
    assert.match(recap('01')[1], /爐房值夜班/)
    assert.match(recap('02')[1], /朝北連亮三次/)
    assert.match(recap('03')[1], /漲潮時別回頭/)
    assert.match(recap('04')[1], option ? /主爐……零件/ : /主爐要換零件/)
    assert.deepEqual(
      events.filter((e) => e.type === 'giveXP').map((e) => e.amount),
      [100, 400, 900, 1300],
    )
    assert.deepEqual(
      events.filter((e) => e.type === 'playEvent' && e.quest === '04').map((e) => e.id),
      [
        'signalNorth',
        'signalFlash',
        'signalFlash',
        'signalFlash',
        'firstLightReply',
        'lynxImpact',
        'gavinInjured',
        'lynxFight',
        'lumiTakesGavin',
        'act1Complete',
      ],
    )
  })
test('自訂資料可以用物品推進，儲存空間不足仍能玩（12-21：交件要寫入成功才發經驗）', () => {
  const events = []
  const q = createQuestEngine(
    {
      start: 'a',
      targets: { x: {} },
      quests: { a: { steps: [{ on: 'item', target: 'x', id: 'map' }, { on: 'item', target: 'x', id: 'letter' }], next: null, xp: 1 } },
    },
    {
      storage: {
        getItem() {},
        setItem() {
          throw Error('已滿')
        },
      },
      onEvent: (e) => events.push(e),
    },
  )
  assert.ok(!q.item('other'))
  // 中間步驟照舊能推進（只存在記憶體）
  assert.ok(q.item('map'))
  assert.ok(q.view().error)
  assert.equal(q.view().step, 1)
  // 交件寫不進去：整步還原、不發經驗，並提示存檔失敗
  assert.equal(q.item('letter'), false)
  assert.equal(q.view().quest, 'a')
  assert.equal(q.view().step, 1)
  assert.equal(events.filter((e) => e.type === 'giveXP' || e.type === 'completed').length, 0)
  assert.ok(events.some((e) => e.type === 'hint' && /存檔失敗/.test(e.text)))
})

test('損壞或缺章的進度不能跳過任務', () => {
  for (const raw of [
    '{',
    JSON.stringify({ version: 1, quest: null, step: 0, count: 0, flags: {}, completed: ['01'] }),
  ]) {
    const q = createQuestEngine(data, { storage: { getItem: () => raw } })
    assert.ok(q.view().error)
    assert.equal(q.view().marker.id, 'letter')
  }
})

test('試玩版空巢無戰鬥或傷害評價，戰鬥目標只有野豬、灰狼、夜鉤猞', () => {
  const steps = Object.values(data.quests).flatMap((q) => q.steps)
  assert.deepEqual(
    steps.filter((s) => s.on === 'kill').map((s) => s.id),
    ['boar', 'wolf', 'lynx'],
  )
  const nest = data.quests['02'].steps.find((s) => s.target === 'nest')
  assert.equal(nest.on, 'interact')
  assert.deepEqual(nest.events, ['mailbagRecovered'])
  assert.ok(!nest.choices && !nest.flag)
  for (const step of steps) {
    const point = data.targets[step.target]
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y))
  }
})

test('回顧不推測缺漏或無法辨認的選擇', () => {
  for (const flags of [{}, { reply: 'unknown' }]) {
    assert.deepEqual(questRecap('04', data.quests['04'], flags), [['你的選擇', '存檔未記錄這次選擇。']])
  }
})

function atStone() {
  const events = []
  let raw = JSON.stringify({ version: 1, quest: '03', step: 4, count: 0, completed: ['01', '02'], flags: {} })
  const load = (now = 250) => createQuestEngine(data, {
    storage: { getItem: () => raw, setItem: (_, text) => { raw = text } },
    onEvent: e => events.push(e),
    nextLowAt: () => 480,
    now: () => now,
  })
  return { load, of: type => events.filter(e => e.type === type) }
}

for (const [tide, option] of [['mid', 0], ['high', 1]]) {
  test(tide + ' 拓印後立即完成 03，低潮時只解讀一次，不打斷博特', () => {
    const { load, of } = atStone()
    let q = load()
    q.tide(tide)
    assert.equal(q.view().waitTide, null)
    assert.ok(q.view().canRub && q.interact('ST1'))
    assert.match(q.view().dialog.lines[0], /拓印/)
    assert.doesNotMatch(q.view().dialog.lines.join(''), /退潮時從這裡走/)
    assert.ok(!q.confirm(3) && q.confirm(option))
    assert.equal(q.view().marker.target, 'bort')
    assert.equal(q.view().flags.rubbing, 'pending')
    const recap = () => questRecap('03', data.quests['03'], q.view().flags)[1][1]
    assert.match(recap(), /低潮時會自動解讀/)
    assert.doesNotMatch(recap(), /漲潮時別回頭/)
    assert.equal(q.view().flags.mapNote, option ? 'route' : 'warning')
    assert.deepEqual(of('giveXP').map(e => e.amount), [900])
    q = load()
    q.tide('mid')
    assert.ok(q.talk('bort'))
    const dialog = q.view().dialog
    assert.match(dialog.lines[0], option ? /泥脊/ : /警戒線/)
    assert.equal(of('rubbingRead').length, 0)
    q.tide('low')
    assert.equal(q.view().dialog, dialog)
    assert.match(recap(), /漲潮時別回頭/)
    assert.equal(q.view().flags.rubbing, 'read')
    assert.ok(q.confirm())
    q = load()
    q.tide('low')
    q.tide('high')
    q.tide('low')
    assert.equal(of('rubbingRead').length, 1)
    assert.match(of('rubbingRead')[0].lines[1], /退潮時從這裡走/)
    assert.equal(of('giveXP').length, 1)
    assert.equal(of('completed').length, 1)
    assert.equal(q.view().marker.target, 'L2')
  })
}

test('讀檔已錯過整個低潮，補解讀且不重發任務', () => {
  const { load, of } = atStone()
  let q = load()
  q.tide('high')
  q.interact('ST1')
  q.confirm(0)
  q = load(730)
  q.tide('high')
  assert.equal(q.view().flags.rubbing, 'read')
  assert.equal(q.view().flags.rubbingDue, undefined)
  assert.equal(of('rubbingRead').length, 1)
  assert.equal(of('giveXP').length, 1)
})

test('拓印選項開著時轉低潮，確認後解讀，不再等一輪', () => {
  const { load, of } = atStone()
  const q = load()
  q.tide('high')
  q.interact('ST1')
  q.tide('low')
  assert.equal(of('rubbingRead').length, 0)
  assert.ok(q.confirm(1))
  assert.equal(of('rubbingRead').length, 1)
  assert.equal(q.view().flags.rubbing, 'read')
})

test('第一幕已完成仍能補讀，舊存檔不憑空取得拓印', () => {
  for (const flags of [{}, { rubbing: 'pending' }]) {
    const events = []
    const saved = JSON.stringify({ version: 1, quest: null, step: 0, count: 0, flags, completed: ['01', '02', '03', '04'] })
    const q = createQuestEngine(data, {
      storage: { getItem: () => saved, setItem() {} },
      onEvent: e => events.push(e),
    })
    q.tide('low')
    q.sync()
    assert.equal(q.view().quest, null)
    assert.equal(q.view().flags.rubbing, flags.rubbing ? 'read' : undefined)
    assert.equal(events.filter(e => e.type === 'rubbingRead').length, flags.rubbing ? 1 : 0)
    assert.ok(!events.some(e => e.type === 'giveXP'))
  }
})
