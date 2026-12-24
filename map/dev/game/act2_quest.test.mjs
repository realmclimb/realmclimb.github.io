// 12-21 第二幕〈七燈舊渡〉主線 05～09：任務表接線、34 步逐步推進、四個抉擇、讀檔重建、04 舊檔遷移與失敗還原。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createQuestEngine, linkActs } from './quest.mjs'
import { questRecap } from './quest_ui.mjs'
const act1 = JSON.parse(readFileSync(new URL('./quests_act1.json', import.meta.url)))
const act2 = JSON.parse(readFileSync(new URL('./quests_act2.json', import.meta.url)))
const data = linkActs(act1, act2)
const K1 = 'rc_quest_act1_t',
  K2 = 'rc_quest_act2_t'
const OLD_END = { version: 1, completed: ['01', '02', '03', '04'], quest: null, step: 0, count: 0, flags: { reply: 'partial', letter: 'file', mapNote: 'route', rubbing: 'read', obsBroken: true, injured: true, futureFlag: 7 } }
function store(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), get: (k) => (m.has(k) ? JSON.parse(m.get(k)) : undefined) }
}
const engine = (st, events = [], opts = {}) => createQuestEngine(data, { key: K1, nextKey: K2, storage: st, onEvent: (e) => events.push(e), ...opts })
// 依當前步驟送出正確事件。picks：四個抉擇各自選第幾個選項。
function step(q, picks) {
  const v = q.view(),
    s = data.quests[v.quest].steps[v.step],
    t = data.targets[s.target],
    id = s.id ?? s.target
  if (s.on === 'choice') {
    assert.ok(v.dialog?.required, v.quest + '.' + v.step + ' 抉擇要自動開啟且不能取消')
    assert.equal(q.cancel(), false)
    return assert.ok(q.confirm(picks[s.flag] ?? 0))
  }
  if (s.on === 'enter') assert.ok(q.enter(t.x, t.y), v.quest + '.' + v.step)
  else if (s.on === 'kill') assert.ok(q.kill(id))
  else assert.ok(q[s.on](id), v.quest + '.' + v.step + ' ' + s.on + ' ' + id)
  if (q.view().dialog) assert.ok(q.confirm(0))
}
test('任務表：04 接 05，05～09 共 34 步，四個抉擇互不混用', () => {
  assert.equal(act1.quests['04'].next, null, '第一幕檔案本身不改')
  assert.equal(data.quests['04'].next, '05')
  assert.deepEqual(data.links, [['04', '05']])
  const ids = ['05', '06', '07', '08', '09']
  assert.equal(ids.reduce((n, id) => n + data.quests[id].steps.length, 0), 34)
  assert.deepEqual(ids.map((id) => data.quests[id].xp), [2200, 3000, 4100, 5500, 7300])
  const flags = ids.flatMap((id) => data.quests[id].steps.filter((s) => s.choices).map((s) => [s.flag, s.choices.map((c) => c.value), !!s.atomic]))
  assert.deepEqual(flags, [
    ['a2Chart', ['full', 'withhold'], true],
    ['a2Wick', ['confront', 'quiet'], true],
    ['a2Record', ['publish', 'seal'], true],
    ['a2Priority', ['bort', 'lamp'], true],
  ])
  for (const id of ids) for (const s of data.quests[id].steps) assert.ok(data.targets[s.target], s.target)
  // 斷鏈或缺目標的第二幕資料不接上
  assert.throws(() => linkActs(act1, { ...act2, quests: { ...act2.quests, '07': undefined } }))
  assert.throws(() => linkActs(act1, { ...act2, targets: {} }))
})
for (const reply of ['clear', 'partial'])
  for (let mask = 0; mask < 16; mask++) {
    const picks = { a2Chart: mask & 1, a2Wick: (mask >> 1) & 1, a2Record: (mask >> 2) & 1, a2Priority: (mask >> 3) & 1 }
    test(`04 舊檔（${reply}）接 05，抉擇組合 ${mask} 走完 34 步，每步重登都能接上`, () => {
      const st = store({ [K1]: { ...OLD_END, flags: { ...OLD_END.flags, reply } } }),
        events = []
      let q = engine(st, events)
      assert.equal(q.view().quest, '05')
      assert.equal(q.view().migrated, true)
      const seen = new Set()
      while (q.view().quest) {
        seen.add(q.view().quest + '.' + q.view().step)
        step(q, picks)
        q = engine(st, events) // 每一步都重登，從已存狀態重建
        assert.equal(q.view().error, null)
      }
      assert.equal(seen.size, 34)
      const v = q.view()
      assert.deepEqual(v.completed, ['01', '02', '03', '04', '05', '06', '07', '08', '09'])
      assert.equal(v.flags.reply, reply)
      assert.equal(v.flags.futureFlag, 7, '未知旗標逐字保留')
      assert.equal(v.flags.a2Chart, ['full', 'withhold'][picks.a2Chart])
      assert.equal(v.flags.a2Wick, ['confront', 'quiet'][picks.a2Wick])
      assert.equal(v.flags.a2Record, ['publish', 'seal'][picks.a2Record])
      assert.equal(v.flags.a2Priority, ['bort', 'lamp'][picks.a2Priority])
      for (const f of ['a2Warning', 'a2Service', 'a2WickProof', 'a2Rope', 'a2North', 'a2Mismatch', 'a2Original', 'a2West', 'a2East', 'a2Defeated', 'a2Reply', 'lamp2', 'lamp3', 'lamp4', 'lamp5'])
        assert.equal(v.flags[f], true, f)
      assert.equal(v.flags.lamp6, undefined, '第六盞留給主線 21')
      assert.equal(v.flags.lamp7, picks.a2Priority === 1 ? true : undefined)
      const xp = events.filter((e) => e.type === 'giveXP')
      assert.deepEqual(xp.map((e) => [e.quest, e.amount]), [['05', 2200], ['06', 3000], ['07', 4100], ['08', 5500], ['09', 7300]])
      assert.equal(events.filter((e) => e.type === 'accepted').length, 5)
      assert.equal(events.filter((e) => e.type === 'playEvent' && e.id === 'act2Complete').length, 1)
      // 原鍵一路保持第一幕終態：舊版客戶端（未接第二幕）讀得到、不會被重置
      assert.deepEqual(st.get(K1), { ...OLD_END, flags: { ...OLD_END.flags, reply } })
      const old = createQuestEngine(act1, { key: K1, storage: st })
      assert.equal(old.view().error, null)
      assert.equal(old.view().quest, null)
    })
  }
test('遷移只在讀檔時換算：不發經驗、不接取、不寫入，05 第一步等玩家走上坡頂', () => {
  const st = store({ [K1]: OLD_END }),
    events = []
  const q = engine(st, events)
  assert.equal(q.view().quest, '05')
  assert.equal(q.view().step, 0)
  assert.deepEqual(events.filter((e) => e.type !== 'setMarker' && e.type !== 'change'), [])
  assert.equal(st.m.has(K2), false, '還沒推進就不寫第二幕鍵')
  q.sync()
  assert.equal(st.m.has(K2), false)
  assert.ok(q.enter(440, 545))
  assert.equal(st.get(K2).quest, '05')
  assert.equal(st.get(K2).step, 1)
  assert.deepEqual(st.get(K1), OLD_END)
  assert.deepEqual(events.filter((e) => e.type === 'accepted').map((e) => e.quest), ['05'])
})
test('未通關 04 的存檔照舊：讀寫原鍵，不碰第二幕鍵', () => {
  const mid = { version: 1, quest: '04', step: 4, count: 0, completed: ['01', '02', '03'], flags: { reply: 'clear', obsBroken: true } }
  const st = store({ [K1]: mid })
  const q = engine(st)
  assert.equal(q.view().quest, '04')
  assert.equal(q.view().migrated, false)
  assert.ok(q.kill('lynx'))
  assert.equal(st.get(K1).step, 5)
  assert.equal(st.m.has(K2), false)
})
test('在新版完成 04：第二幕鍵存 05，原鍵補成舊版認得的第一幕終態', () => {
  const st = store({ [K1]: { version: 1, quest: '04', step: 6, count: 0, completed: ['01', '02', '03'], flags: { reply: 'clear' } } }),
    events = []
  const q = engine(st, events)
  assert.ok(q.talk('selene'))
  assert.ok(q.confirm(0))
  assert.equal(q.view().quest, '05')
  assert.equal(st.get(K2).quest, '05')
  assert.deepEqual(st.get(K1), { version: 1, quest: null, step: 0, count: 0, completed: ['01', '02', '03', '04'], flags: { reply: 'clear' } })
  assert.equal(events.filter((e) => e.type === 'giveXP' && e.quest === '04').length, 1)
  assert.equal(events.filter((e) => e.type === 'playEvent' && e.id === 'act1Complete').length, 1)
  const again = engine(st, events)
  assert.equal(again.view().quest, '05')
  assert.equal(events.filter((e) => e.type === 'giveXP' && e.quest === '04').length, 1, '重登不重發 04')
})
test('第二幕紀錄損壞：拒收、不自動重置，原鍵與壞紀錄都不被覆寫', () => {
  for (const bad of [
    { version: 1, quest: '07', step: 0, count: 0, completed: ['01', '02', '03', '04', '06'], flags: {} },
    { version: 1, quest: '06', step: 99, count: 0, completed: ['01', '02', '03', '04', '05'], flags: {} },
    { version: 1, quest: '06', step: 0, count: 0, completed: ['01', '02', '03', '04', '05'], flags: [] },
    { version: 1, quest: '02', step: 0, count: 0, completed: ['01'], flags: {} },
    '{壞掉的 JSON',
  ]) {
    const st = store({ [K1]: OLD_END, [K2]: bad }),
      raw2 = st.m.get(K2)
    const q = engine(st)
    assert.ok(q.view().error, JSON.stringify(bad))
    q.talk('elaine')
    q.confirm(0)
    q.enter(440, 545)
    assert.equal(st.m.get(K2), raw2)
    assert.deepEqual(st.get(K1), OLD_END)
  }
})
test('遷移後第一次寫入失敗：原鍵保留，重整後重新遷移到 05.0', () => {
  const st = store({ [K1]: OLD_END })
  const broken = { ...st, setItem() { throw Error('已滿') } }
  const q = engine(broken)
  q.enter(440, 545)
  assert.equal(st.m.has(K2), false)
  assert.deepEqual(st.get(K1), OLD_END)
  const again = engine(st)
  assert.equal(again.view().quest, '05')
  assert.equal(again.view().step, 0)
})
test('抉擇寫入失敗：整份復原、重開原選項；唯讀分頁不能選', () => {
  const st = store({ [K2]: { version: 1, quest: '05', step: 5, count: 0, completed: ['01', '02', '03', '04'], flags: { reply: 'clear', a2Warning: true } } })
  let fail = true
  const flaky = { getItem: st.getItem, setItem: (k, v) => { if (fail) throw Error('已滿'); st.setItem(k, v) } }
  const events = []
  const q = engine(flaky, events)
  assert.ok(q.view().dialog?.required)
  assert.equal(q.confirm(1), false)
  assert.equal(q.view().quest, '05')
  assert.equal(q.view().step, 5)
  assert.equal(q.view().flags.a2Chart, undefined)
  assert.ok(q.view().dialog?.required, '重開原選項')
  assert.equal(events.filter((e) => e.type === 'giveXP').length, 0)
  globalThis.RCMP = { writable: false }
  fail = false
  try {
    assert.equal(q.confirm(1), false)
    assert.equal(q.view().flags.a2Chart, undefined)
  } finally {
    delete globalThis.RCMP
  }
  assert.ok(q.confirm(1))
  assert.equal(st.get(K2).flags.a2Chart, 'withhold')
  assert.equal(st.get(K2).quest, '06')
})
test('第二幕資料沒載入：不傳第二幕鍵，第一幕終態照常讀取', () => {
  const st = store({ [K1]: OLD_END, [K2]: { version: 1, quest: '06', step: 0, count: 0, completed: ['01', '02', '03', '04', '05'], flags: {} } })
  const q = createQuestEngine(act1, { key: K1, storage: st })
  assert.equal(q.view().error, null)
  assert.equal(q.view().quest, null)
  // 第二幕任務表少了 05 時也不轉換
  const half = linkActs(act1, { ...act2, start: '06', quests: Object.fromEntries(Object.entries(act2.quests).filter(([id]) => id !== '05')) })
  const p = createQuestEngine(half, { key: K1, nextKey: K2, storage: store({ [K1]: OLD_END }) })
  assert.notEqual(p.view().quest, '05')
})
test('回顧：第二幕每個任務都有可回看的一句，抉擇照存檔顯示', () => {
  const flags = { a2Chart: 'withhold', a2Wick: 'quiet', a2Record: 'publish', a2Priority: 'lamp' }
  for (const id of ['05', '06', '07', '08', '09']) {
    const rows = questRecap(id, data.quests[id], flags)
    assert.ok(rows.some(([label]) => label === data.quests[id].recap[0]), id)
  }
  assert.equal(questRecap('05', data.quests['05'], flags)[0][1], '只說燈的位置，圖留在自己身上')
  assert.equal(questRecap('09', data.quests['09'], {})[0][1], '存檔未記錄這次選擇。')
})
test('補述句：08 卡斯帕、09 露米燈號依先前抉擇放在最後一句', () => {
  const st = store({ [K2]: { version: 1, quest: '08', step: 4, count: 0, completed: ['01', '02', '03', '04', '05', '06', '07'], flags: { reply: 'partial', a2Chart: 'withhold' } } })
  const q = engine(st)
  assert.ok(q.talk('edmund'))
  assert.match(q.view().dialog.lines.at(-1), /沒寫哪裡有暗礁/)
  const r = engine(store({ [K2]: { version: 1, quest: '09', step: 0, count: 0, completed: ['01', '02', '03', '04', '05', '06', '07', '08'], flags: { reply: 'partial' } } }))
  assert.ok(r.talk('lumi'))
  assert.match(r.view().dialog.lines.at(-1), /長、？、長/)
})
// Astra 審 #321 P1：交件寫入失敗不能先發經驗、補給、結尾曲；重讀後再交只發一次。01～09 每一個會發經驗的交件都測。
const ORDER = ['01', '02', '03', '04', '05', '06', '07', '08', '09']
const LAST_FLAGS = { letter: 'file', mapNote: 'route', reply: 'clear', obsBroken: true, injured: true, a2Chart: 'withhold', a2Wick: 'quiet', a2Record: 'seal', a2Priority: 'lamp', a2West: true, a2East: true, a2Defeated: true, a2Reply: true }
// 01、02 重排後存檔的 step 寫舊版步數，真正位置在 pos（見 act1_rev2.test.mjs）
const savedAt = (id, at, completed) => {
  const mv = data.moved[id]
  return { version: 1, quest: id, step: mv ? mv.legacy[at] : at, count: 0, completed, flags: { ...LAST_FLAGS }, ...(mv ? { rev: 2, pos: id + '.' + at } : {}) }
}
for (const id of ORDER)
  test(`主線 ${id} 交件：寫入失敗不發獎勵、整步還原；重讀後再交只發一次`, () => {
    const i = ORDER.indexOf(id),
      last = data.quests[id].steps.length - 1
    const rec = savedAt(id, last, ORDER.slice(0, i))
    const init = i >= 4 ? { [K1]: { version: 1, quest: null, step: 0, count: 0, completed: ORDER.slice(0, 4), flags: { reply: 'clear' } }, [K2]: rec } : { [K1]: rec }
    const st = store(init),
      snap = new Map(st.m)
    let fail = true
    const flaky = { getItem: st.getItem, setItem: (k, v) => { if (fail) throw Error('已滿'); st.setItem(k, v) } }
    const events = [],
      reward = () => events.filter((e) => e.type === 'giveXP' || e.type === 'completed' || (e.type === 'playEvent' && /Complete$/.test(e.id)))
    let q = engine(flaky, events)
    assert.equal(q.view().error, null)
    const v0 = q.view()
    // 第一次交件：寫入失敗
    try { step(q, {}) } catch {}
    assert.equal(reward().length, 0, '寫入失敗不能發經驗或結尾曲')
    assert.equal(q.view().quest, v0.quest)
    assert.equal(q.view().step, v0.step)
    assert.deepEqual(q.view().completed, v0.completed)
    assert.deepEqual(new Map(st.m), snap, '存檔原樣')
    assert.ok(events.some((e) => e.type === 'hint' && /存檔失敗/.test(e.text)))
    // 重讀（空間恢復）後再交：只發一次
    fail = false
    q = engine(flaky, events)
    assert.equal(q.view().quest, id)
    if (q.view().dialog) q.cancel()
    step(q, {})
    assert.deepEqual(events.filter((e) => e.type === 'giveXP').map((e) => [e.quest, e.amount]), [[id, data.quests[id].xp]])
    // 再重讀一次：已完成，不能再領
    q = engine(flaky, events)
    assert.notEqual(q.view().quest, id)
    assert.equal(events.filter((e) => e.type === 'giveXP').length, 1)
  })
test('交件寫入失敗後在同一個畫面重試：成功那次只發一次', () => {
  const st = store({ [K2]: { version: 1, quest: '09', step: 9, count: 0, completed: ORDER.slice(0, 8), flags: { ...LAST_FLAGS } } })
  let fail = true
  const flaky = { getItem: st.getItem, setItem: (k, v) => { if (fail) throw Error('已滿'); st.setItem(k, v) } }
  const events = []
  const q = engine(flaky, events)
  for (let k = 0; k < 3; k++) { assert.ok(q.talk('elaine')); assert.equal(q.confirm(0), false) }
  assert.equal(events.filter((e) => e.type === 'giveXP').length, 0)
  fail = false
  assert.ok(q.talk('elaine'))
  assert.ok(q.confirm(0))
  assert.deepEqual(events.filter((e) => e.type === 'giveXP').map((e) => e.amount), [7300])
  assert.equal(events.filter((e) => e.type === 'playEvent' && e.id === 'act2Complete').length, 1)
  assert.equal(st.get(K2).quest, null)
})
// Astra 複審 #321：唯讀分頁不能交件（01～09），回到可寫分頁後只發一次
for (const id of ORDER)
  test(`主線 ${id} 交件：唯讀分頁擋下、不發獎勵，回到可寫分頁後只發一次`, () => {
    const i = ORDER.indexOf(id),
      last = data.quests[id].steps.length - 1
    const rec = savedAt(id, last, ORDER.slice(0, i))
    const st = store(i >= 4 ? { [K1]: { version: 1, quest: null, step: 0, count: 0, completed: ORDER.slice(0, 4), flags: { reply: 'clear' } }, [K2]: rec } : { [K1]: rec }),
      snap = new Map(st.m),
      events = []
    const q = engine(st, events)
    globalThis.RCMP = { writable: false }
    try {
      try { step(q, {}) } catch {}
      assert.equal(events.filter((e) => e.type === 'giveXP' || e.type === 'completed').length, 0)
      assert.equal(q.view().quest, id)
      assert.equal(q.view().step, last)
      assert.deepEqual(new Map(st.m), snap)
      assert.ok(events.some((e) => e.type === 'hint' && /請回到使用中的分頁/.test(e.text)))
    } finally {
      delete globalThis.RCMP
    }
    if (q.view().dialog) assert.ok(q.confirm(0))
    else step(q, {})
    assert.deepEqual(events.filter((e) => e.type === 'giveXP').map((e) => [e.quest, e.amount]), [[id, data.quests[id].xp]])
    assert.notEqual(q.view().quest, id)
  })

test('寫檔失敗：09 東岸打燈、04 守燈或救人都留在原步驟，不演倒柱、不放夜鉤猞；重開進度一樣；能寫之後再做一次才演', () => {
  const run = (saved, key, go, ids) => {
    const st = store({ [K1]: OLD_END, ...saved }), events = [], put = st.setItem; let full = true
    st.setItem = (k, x) => { if (full) throw Error('QuotaExceededError'); put(k, x) }
    const q = engine(st, events), at = [q.view().quest, q.view().step], before = JSON.stringify(q.view().flags)
    go(q); assert.deepEqual([q.view().quest, q.view().step], at); assert.equal(JSON.stringify(q.view().flags), before)
    assert.equal(events.filter((e) => e.type === 'playEvent').length, 0, '演出不能先送'); assert.ok(events.some((e) => e.type === 'hint' && /存檔失敗/.test(e.text)))
    assert.deepEqual([engine(st).view().quest, engine(st).view().step], at)
    // 分頁只能看：一樣不演
    full = false; globalThis.RCMP = { writable: false }; try { go(q); assert.equal(events.filter((e) => e.type === 'playEvent').length, 0); assert.equal(q.view().step, at[1]) } finally { delete globalThis.RCMP }
    go(q); assert.equal(q.view().step, at[1] + 1); assert.deepEqual(events.filter((e) => e.type === 'playEvent').map((e) => e.id), ids); assert.equal(engine(st).view().step, at[1] + 1)
  }
  const done = ['01', '02', '03', '04', '05', '06', '07', '08']
  run({ [K2]: { version: 1, quest: '09', step: 2, count: 0, flags: { reply: 'clear', a2West: true }, completed: done } }, K2, (q) => { assert.equal(q.view().dialog, null); q.interact('a2EastSignal') }, ['a2EastLit', 'a2Storm'])
  for (const i of [0, 1]) run({ [K1]: { version: 1, quest: '04', step: 3, count: 0, flags: { obsBroken: true }, completed: ['01', '02', '03'] } }, K1, (q) => { assert.ok(q.view().dialog?.required, '對話留著可以再選'); q.confirm(i) }, ['lynxFight'])
})
test('atomic 用在沒有台詞的步驟：失敗不會炸、不開空白對話，原地可以再做', () => {
  for (const [id, q] of Object.entries(data.quests)) for (const [n, s] of q.steps.entries()) if (s.atomic && !s.lines) assert.deepEqual([id, n, s.on], ['09', 2, 'interact'])
  const st = store({ [K1]: OLD_END, [K2]: { version: 1, quest: '09', step: 2, count: 0, flags: {}, completed: ['01', '02', '03', '04', '05', '06', '07', '08'] } }); st.setItem = () => { throw Error('滿') }
  const q = engine(st); for (let i = 0; i < 3; i++) { assert.equal(q.interact('a2EastSignal'), false); assert.equal(q.view().dialog, null) }
})
