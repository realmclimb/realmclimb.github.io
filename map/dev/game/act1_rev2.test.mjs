// 12-22 第一幕前十分鐘重做（rev 2）：任務 01 七步、02 六步。逐步驗舊存檔換算、退回舊版、不重複發獎、不倒退、不卡關。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createQuestEngine, linkActs } from './quest.mjs'
import { castOf, soloOf, storyHour, towardHour, wayOf, WAY, SOLO, DUSK } from './act1_cast.mjs'
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const act1 = read('./quests_act1.json')
const data = linkActs(act1, read('./quests_act2.json'))
const K = 'k1'
// v0.18 的任務 01、02 步驟（遷移測試用的舊版資料，只留引擎要看的欄位）
const OLD = {
  ...act1,
  moved: undefined,
  rev: undefined,
  targets: { ...act1.targets, post: { name: '巡守哨的蓋文', x: 260, y: 330, radius: 5 } },
  quests: {
    ...act1.quests,
    '01': { ...act1.quests['01'], steps: [
      { on: 'talk', target: 'elaine', text: 'a', lines: ['a'] },
      { on: 'talk', target: 'lumi', text: 'b', lines: ['b'], flag: 'letter', choices: [{ label: 'x', value: 'file' }, { label: 'y', value: 'keep' }] },
      { on: 'talk', target: 'gavin', text: 'c', lines: ['c'] },
      { on: 'interact', target: 'S5', text: 'd', lines: ['d'] },
      { on: 'talk', target: 'elaine', text: 'e', lines: ['e'] },
    ] },
    '02': { ...act1.quests['02'], steps: [
      { on: 'talk', target: 'lumi', text: 'a', lines: ['a'] },
      { on: 'interact', target: 'S5', text: 'b', lines: ['b'] },
      { on: 'enter', target: 'tracks', text: 'c' },
      { on: 'interact', target: 'nest', text: 'd', lines: ['d'] },
      { on: 'interact', target: 'post', text: 'e', lines: ['e'] },
    ] },
  },
}
function store(init) {
  const m = new Map(init ? [[K, JSON.stringify(init)]] : [])
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), raw: () => JSON.parse(m.get(K)) }
}
function rig(st, d = data) {
  const events = []
  let bottles = 0
  const inv = { gain: (_, items) => { bottles += items[0][1]; return items } }
  const load = () => createQuestEngine(d, { key: K, storage: st, inventory: () => inv, earlyPotions: true, onEvent: (e) => events.push(e) })
  return { load, events, get bottles() { return bottles }, n: (t, q) => events.filter((e) => e.type === t && (!q || e.quest === q)).length }
}
function play(q, d = data) {
  const v = q.view(), s = d.quests[v.quest].steps[v.step], t = d.targets[s.target], id = s.id ?? s.target
  if (s.on === 'choice') return assert.ok(q.confirm(0))
  assert.ok(s.on === 'enter' ? q.enter(t.x, t.y) : q[s.on](id), v.quest + '.' + v.step)
  if (q.view().dialog) assert.ok(q.confirm(q.view().dialog.choices.length ? 0 : undefined))
}
const oldSave = (quest, step, flags = {}) => ({ version: 1, quest, step, count: 0, flags, completed: quest === '02' ? ['01'] : [] })

test('01 七步、02 六步：撿信、野豬、第一招、灰狼；掘獸不出場', () => {
  const kinds = (id) => act1.quests[id].steps.map((s) => s.on + ' ' + s.target)
  assert.deepEqual(kinds('01'), ['interact letter', 'kill boarRoad', 'interact S5', 'learn S5', 'talk gavin', 'talk elaine', 'talk lumi'])
  assert.deepEqual(kinds('02'), ['talk lumi', 'interact S5', 'kill wolfTrail', 'enter tracks', 'interact nest', 'talk gavin'])
  // 只有郵袋落點的「窩」，沒有任何掘獸擊殺或現場人物
  assert.deepEqual(Object.values(act1.quests).flatMap((q) => q.steps).filter((s) => s.on === 'kill').map((s) => s.id), ['boar', 'wolf', 'lynx'])
  assert.deepEqual(SOLO.map((s) => s.sp), ['boar', 'wolf'])
  // 換算表涵蓋每一步，而且新舊對照不倒退
  for (const id of ['01', '02']) {
    const { from, legacy } = act1.moved[id]
    assert.equal(from.length, 5)
    assert.equal(legacy.length, act1.quests[id].steps.length)
    for (const t of [from, legacy]) for (let i = 1; i < t.length; i++) assert.ok(t[i] >= t[i - 1])
  }
})

// 舊版每一步 → 換算後的步數、是否已接取
for (const [quest, step, to, flags] of [
  ['01', 0, 0, {}], ['01', 1, 2, {}], ['01', 2, 2, { letter: 'keep' }], ['01', 3, 2, { letter: 'file' }], ['01', 4, 6, { letter: 'keep' }],
  ['02', 0, 0, { letter: 'keep' }], ['02', 1, 1, { letter: 'keep' }], ['02', 2, 3, { letter: 'keep' }], ['02', 3, 4, { letter: 'file' }], ['02', 4, 5, {}],
])
  test(`舊存檔 ${quest} 第 ${step} 步：接到新版第 ${to} 步，每步重登走到第一幕結束，不重領、不重問`, () => {
    const st = store(oldSave(quest, step, { ...flags, futureFlag: 7 })), r = rig(st)
    let q = r.load()
    assert.equal(q.view().error, null)
    assert.equal(q.view().quest, quest)
    assert.equal(q.view().step, to)
    assert.equal(r.events.length, 0, '讀檔不發任何事件')
    let last = -1, guard = 0
    while (q.view().quest && q.view().quest < '05') {
      const v = q.view(), at = v.completed.length * 100 + v.step
      assert.ok(at >= last, '不倒退')
      last = at
      assert.ok(++guard < 60, '卡住')
      play(q)
      q = r.load()
      assert.equal(q.view().error, null)
    }
    const accepted = step > 0
    for (const id of ['01', '02', '03', '04']) {
      const was = id < quest
      assert.equal(r.n('giveXP', id), was ? 0 : 1, id + ' 經驗只發一次')
      assert.equal(r.n('accepted', id), was || (id === quest && accepted) ? 0 : 1, id + ' 不重複接取')
    }
    assert.equal(q.view().flags.futureFlag, 7)
    if (flags.letter) assert.equal(q.view().flags.letter, flags.letter, '選過的信件保管不重問')
    // 補給：01、02 各一瓶、04 兩瓶，已接取的不補發
    const early = quest === '01' ? (accepted ? 1 : 2) : accepted ? 0 : 1
    assert.equal(r.bottles, early + 2)
  })

test('新版每一步存檔都能退回舊版讀取，退回後再升級照樣走得完', () => {
  const st = store(), r = rig(st)
  let q = r.load(), seen = 0
  while (q.view().quest < '03') {
    play(q)
    if (q.view().quest >= '03') break
    seen++
    const snap = st.raw(), at = q.view()
    // 退版：舊引擎讀得到，任務、完成清單、旗標都在
    const oldSt = store(snap), o = rig(oldSt, OLD), old = o.load()
    assert.equal(old.view().error, null, at.quest + '.' + at.step)
    assert.equal(old.view().quest, at.quest)
    assert.deepEqual(old.view().completed, at.completed)
    assert.deepEqual(old.view().flags, at.flags)
    // 舊版沒動過就升回來：位置一步不差
    assert.equal(rig(store(snap)).load().view().step, at.step)
    // 舊版推進一步再升回來：不出錯、不卡關
    play(old, OLD)
    const back = rig(oldSt)
    let n = back.load()
    assert.equal(n.view().error, null)
    for (let i = 0; n.view().quest < '03'; i++) {
      assert.ok(i < 20)
      play(n)
      n = back.load()
      assert.equal(n.view().error, null)
    }
    assert.deepEqual(n.view().completed, ['01', '02'])
  }
  assert.equal(seen, 12)
  assert.equal(st.raw().rev, undefined, '離開 01、02 後存檔格式和舊版完全一樣')
})

test('對不上的位置欄位、壞掉的步數都不採用', () => {
  const make = (o) => rig(store({ ...oldSave('01', 1), ...o })).load().view()
  assert.equal(make({ rev: 2, pos: '01.4' }).step, 4)
  assert.equal(make({ rev: 2, pos: '01.6' }).step, 2)
  assert.equal(make({ rev: 2, pos: '02.1' }).step, 2)
  assert.equal(make({ rev: 9, pos: '01.4' }).step, 2)
  assert.ok(make({ step: 9 }).error)
})

test('沒選過信件保管才問；選過的改說另一段', () => {
  const at5 = (flags) => {
    const q = rig(store({ ...oldSave('01', 1, flags), rev: 2, pos: '01.5' })).load()
    assert.ok(q.talk('elaine'))
    return q
  }
  const ask = at5({})
  assert.equal(ask.view().dialog.choices.length, 2)
  assert.equal(ask.confirm(), false)
  assert.ok(ask.confirm(1))
  assert.equal(ask.view().flags.letter, 'keep')
  const told = at5({ letter: 'file' })
  assert.deepEqual(told.view().dialog.choices, [])
  assert.ok(told.confirm())
  assert.equal(told.view().flags.letter, 'file')
  assert.equal(told.view().step, 6)
})

test('現場安排：露米在郵筒旁，04 兩人到場、傷後在照護廊，其餘回崗位', () => {
  const at = (quest, step) => castOf({ quest, step })
  for (let s = 0; s < 7; s++) assert.deepEqual(at('01', s), { lumi: null, gavin: null })
  for (let s = 0; s < 6; s++) assert.equal(at('02', s).lumi.key, 'mailbox')
  assert.deepEqual([0, 3, 4, 5].map((s) => at('02', s).gavin?.key), [undefined, undefined, 'mailbox', 'mailbox'])
  // 兩人站開 2.8 m 以上（互動距離 2.6 m），蓋文也不擋郵筒
  const a = at('02', 5)
  for (const [x, y] of a.gavin.spots.slice(0, 1)) for (const [u, w] of a.lumi.spots.slice(0, 1)) assert.ok(Math.hypot(x - u, y - w) > 2.8)
  for (const [x, y] of a.gavin.spots) assert.ok(Math.hypot(x - 420, y - 250) > 4)
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((s) => at('04', s).gavin.key), ['cape', 'cape', 'cape', 'fallen', 'fallen', 'ward', 'ward'])
  assert.equal(at('04', 3).gavin.pose, 'down')
  assert.deepEqual(at(null, 0), { lumi: null, gavin: null })
  // 露米離郵筒 2.6 m 以上（玩家站在郵筒前時不搶互動鍵的保險）
  for (const [x, y] of at('02', 0).lumi.spots) assert.ok(Math.hypot(x - 420, y - 250) > 4)
  assert.equal(soloOf({ quest: '01', step: 1 }), 'q-boar')
  assert.equal(soloOf({ quest: '02', step: 2 }), 'q-wolf')
  assert.equal(soloOf({ quest: '01', step: 2 }), null)
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  for (const s of SOLO) {
    assert.ok(html.includes(`['${s.sp}',${s.x},${s.y},1,2,undefined,'${s.id}']`), '出生表與 SOLO 一致')
    const t = act1.targets[s.sp === 'boar' ? 'boarRoad' : 'wolfTrail']
    assert.deepEqual([t.x, t.y], [s.x, s.y])
  }
})

test('04 黃昏：城北一帶固定，走遠照共用時刻，轉場不跳格', () => {
  assert.equal(storyHour({ quest: '04', step: 0 }, 585, 352), null)
  assert.equal(storyHour({ quest: '04', step: 1 }, 585, 352), DUSK)
  assert.equal(storyHour({ quest: '04', step: 6 }, 515, 216), DUSK)
  assert.equal(storyHour({ quest: '04', step: 3 }, 290, 120), null)
  assert.equal(storyHour({ quest: '05', step: 0 }, 585, 352), null)
  for (const h of [0, 6, 12, 23]) {
    let x = h, n = 0
    while (Math.abs(x - DUSK) > 1e-6 && n < 400) { x = towardHour(x, DUSK, 1 / 30); n++ }
    assert.ok(n / 30 <= 10.1, h + ' 點走到黃昏 ' + n / 30 + ' 秒')
  }
})

// 實際導航距離（公尺）：dev/test/story/act1_run.py 在真的地圖上避開房子、欄杆、河走出來的長度，12-22 量。
// 每列＝[任務, 第幾步, 起點座標, 走了幾公尺, 走到第幾公尺時出現路上那句話]。目標點或站位改了，起訖對不上就要重量。
const NAV = [
  ['01', 2, 'boarRoad', 14], ['01', 4, 'S5', 83], ['01', 5, 'gavin', 87], ['01', 6, 'elaine', 16],
  ['02', 0, 'lumi', 162, 75], ['02', 3, 'wolfTrail', 33], ['02', 4, 'tracks', 137, 39], ['02', 5, 'nest', 184, 86],
  ['03', 0, 'mailbox', 138, 51], ['03', 1, 'kyle', 50], ['03', 2, 'maud', 128, 46], ['03', 3, 'TP1', 162, 118], ['03', 4, 'mud', 15],
  ['04', 0, 'ST1', 121], ['04', 1, 'bort', 80], ['04', 5, 'lynxArea', 27], ['04', 6, 'north', 134, 49],
]
test('用走的（3.05 公尺／秒）：第一幕任何一段路，連續走 40 秒以內一定有新的事', () => {
  const at = (t) => (t === 'mailbox' ? { x: 420, y: 250 } : act1.targets[t])
  for (const [q, i, from, dist, way] of NAV) {
    const s = act1.quests[q].steps[i], w = WAY.find((w) => w.quest === q && w.step === i), a = at(from)
    const c = castOf({ quest: q, step: i })[s.target], b = c ? { x: c.spots[0][0], y: c.spots[0][1] } : at(s.target)
    const straight = Math.hypot(a.x - b.x, a.y - b.y)
    assert.ok(dist > straight * 0.9 - 8 && dist < straight * 1.75 + 12, `${q}.${i} 量到 ${dist}、直線 ${Math.round(straight)}，地點改過要重量`)
    assert.equal(!!w, way != null, q + '.' + i)
    const gap = Math.max(way ?? dist, dist - (way ?? 0)) / 3.05
    if (q === '02' && i === 5) assert.ok(gap <= 35, '帶郵袋回程')
    assert.ok(gap <= 40, `${q}.${i} 連續 ${gap.toFixed(1)} 秒沒有新的事`)
  }
  assert.equal(WAY.length, NAV.filter((n) => n[4]).length)
  // 句子短到走過去來得及看完
  for (const w of WAY) assert.ok([...w.text].length <= 45, w.text)
  assert.equal(wayOf({ quest: '02', step: 1 }, 500, 250), null)
})
