// 12-22 製作人：格擋與翻滾不塞進前三個任務，改成不擋故事的新手練習（防身練習）。引擎測試，不碰 DOM。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPractice, PRACTICE } from './practice.mjs'
import * as C from '../../../js/core.js'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const KEY = 'rc_practice_t'
const mem = (init = {}) => {
  const m = new Map(Object.entries(init))
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
function make(o = {}) {
  const ev = [],
    paid = { inv: [], xp: [] },
    st = o.storage ?? mem()
  // 收據照背包／成長帳本的規則：同一張只入帳一次
  const box = o.box ?? { inv: new Set(), xp: new Set() }
  const p = createPractice({
    key: KEY,
    storage: st,
    onEvent: (e) => ev.push(e),
    pay: (r) => (box.inv.has(r.id) ? { ok: true, already: true } : (box.inv.add(r.id), paid.inv.push(r), { ok: true })),
    payXp: (r) => (box.xp.has(r.id) ? { ok: true, already: true } : (box.xp.add(r.id), paid.xp.push(r), { ok: true })),
    ...o.opts,
  })
  return { p, ev, paid, st, box }
}
const wolf = {},
  boss = {}
const types = (ev) => ev.map((e) => e.type)

test('精準格擋 3 次、完美閃避 3 次：各算各的，超過 3 次不再加；兩項都滿才完成並只發一次獎勵', () => {
  const { p, ev, paid } = make()
  for (let i = 1; i <= 5; i++) p.hit('parry', wolf, i)
  assert.deepEqual([p.view().parry, p.view().dodge, p.view().state], [3, 0, 'active'])
  assert.deepEqual(ev.filter((e) => e.type === 'progress').map((e) => [e.kind, e.n, e.need]), [['parry', 1, 3], ['parry', 2, 3], ['parry', 3, 3]])
  p.hit('dodge', wolf, 6)
  p.hit('dodge', boss, 1) // 首領也算
  assert.equal(paid.inv.length, 0)
  p.hit('dodge', boss, 2)
  assert.equal(p.view().state, 'done')
  assert.equal(p.view().pending, false)
  assert.deepEqual(paid.inv.map((r) => r.items), [PRACTICE.items])
  assert.deepEqual(paid.xp.map((r) => r.xp), [PRACTICE.xp])
  assert.equal(types(ev).filter((t) => t === 'completed').length, 1)
  p.hit('dodge', boss, 3)
  p.hit('parry', boss, 4)
  assert.equal(paid.inv.length + paid.xp.length, 2)
})

test('同一次攻擊只算一次；同一隻的下一次攻擊、同時出手的另一隻各自算', () => {
  const { p } = make()
  assert.equal(p.hit('dodge', wolf, 7), true)
  assert.equal(p.hit('dodge', wolf, 7), false)
  assert.equal(p.hit('parry', wolf, 7), false) // 同一擊不能閃避、格擋各算一次
  assert.equal(p.hit('dodge', boss, 7), true)
  assert.equal(p.hit('dodge', wolf, 8), true)
  assert.deepEqual([p.view().dodge, p.view().parry], [3, 0])
  assert.equal(p.hit('other', wolf, 9), false)
})

test('打起來才出現：沒打過不顯示；第一次交戰、第一次成功、或老存檔都會出現；公告只出一次', () => {
  const a = make()
  assert.equal(a.p.view().state, 'hidden')
  a.p.unlock()
  assert.equal(a.p.view().state, 'active')
  assert.equal(a.p.announce(), true)
  assert.equal(a.p.announce(), false)
  const again = make({ storage: a.st })
  assert.equal(again.p.view().state, 'active')
  assert.equal(again.p.announce(), false)
  const b = make()
  b.p.hit('parry', wolf, 1)
  assert.deepEqual([b.p.view().state, b.p.view().parry], ['active', 1])
})

test('進度跟著存檔：重開接續；雲端篩選按角色分開', async () => {
  const a = make()
  a.p.hit('parry', wolf, 1)
  a.p.hit('dodge', wolf, 2)
  a.p.hit('dodge', wolf, 3)
  const b = make({ storage: a.st })
  assert.deepEqual([b.p.view().parry, b.p.view().dodge], [1, 2])
  const { accepts } = await import('../../mp/progress.mjs')
  assert.equal(accepts('rc_practice_abc', 'abc'), true)
  assert.equal(accepts('rc_practice_abc', 'xyz'), false)
})

test('背包放不下：算完成、獎勵留著不消失，只提示一次；騰出空間後補發一次，重開也補得到', () => {
  let full = true
  const box = { inv: new Set(), xp: new Set() }
  const got = []
  const opts = { pay: (r) => (full ? { ok: false, why: 'room' } : box.inv.has(r.id) ? { ok: true, already: true } : (box.inv.add(r.id), got.push(r), { ok: true })) }
  const a = make({ opts, box })
  for (let i = 0; i < 3; i++) a.p.hit('parry', wolf, i), a.p.hit('dodge', boss, i)
  assert.deepEqual([a.p.view().state, a.p.view().pending], ['done', true])
  assert.equal(a.paid.xp.length, 0) // 經驗跟藥水一起發
  a.p.resume()
  a.p.resume()
  assert.equal(a.ev.filter((e) => e.type === 'hint' && /背包/.test(e.text)).length, 1)
  assert.equal(a.ev.some((e) => e.type === 'completed'), false)
  const b = make({ storage: a.st, opts, box })
  assert.equal(b.p.view().pending, true)
  full = false
  assert.equal(b.p.resume(), true)
  assert.equal(b.p.resume(), true)
  assert.deepEqual([got.length, b.paid.xp.length, b.p.view().pending], [1, 1, false])
  assert.equal(b.ev.filter((e) => e.type === 'completed').length, 1)
})

test('藥水入帳了、經驗沒存進去：下次只補經驗，不重發藥水', () => {
  let bad = true
  const box = { inv: new Set(), xp: new Set() }, xp = []
  const opts = { payXp: (r) => (bad ? { ok: false } : box.xp.has(r.id) ? { ok: true, already: true } : (box.xp.add(r.id), xp.push(r), { ok: true })) }
  const a = make({ opts, box })
  for (let i = 0; i < 3; i++) a.p.hit('parry', wolf, i), a.p.hit('dodge', boss, i)
  assert.equal(a.p.view().pending, true)
  bad = false
  assert.equal(a.p.resume(), true)
  assert.deepEqual([a.paid.inv.length, xp.length, a.p.view().pending], [1, 1, false])
})

test('存檔失敗：這一次不算、不發獎勵；不能寫入的分頁不計數、不補發', () => {
  let fail = false, can = true
  const base = mem()
  const st = { getItem: base.getItem, setItem: (k, v) => { if (fail) throw Error('Quota'); base.setItem(k, v) } }
  const a = make({ storage: st, opts: { writable: () => can } })
  a.p.hit('parry', wolf, 1)
  fail = true
  assert.equal(a.p.hit('parry', wolf, 2), false)
  assert.equal(a.p.view().parry, 1)
  fail = false
  assert.equal(a.p.hit('parry', wolf, 2), true) // 沒存進去的那次不會被當成「算過了」
  can = false
  assert.equal(a.p.hit('parry', wolf, 3), false)
  assert.equal(a.p.view().parry, 2)
})

test('壞檔另存一份再從頭來；比這一版新的存檔不覆寫；壞檔重做也不會重領', () => {
  const st = mem({ [KEY]: '{oops' })
  const box = { inv: new Set(['practice:guard']), xp: new Set(['practice:guard']) }
  const a = make({ storage: st, box })
  assert.equal(st.getItem(KEY + '_bad'), '{oops')
  for (let i = 0; i < 3; i++) a.p.hit('parry', wolf, i), a.p.hit('dodge', boss, i)
  assert.deepEqual([a.paid.inv.length, a.paid.xp.length, a.p.view().state], [0, 0, 'done'])
  const next = JSON.stringify({ version: 9, parry: 2 })
  const b = make({ storage: mem({ [KEY]: next }) })
  b.p.hit('parry', wolf, 1)
  assert.equal(b.st.getItem(KEY), next)
})

test('獎勵只是一點：兩瓶速效藥水加 40 經驗；只做主線的人不論何時領，第一、二幕每一步的等級都不變', () => {
  assert.deepEqual([PRACTICE.xp, PRACTICE.items], [40, [['qpot', 2]]])
  const FOES = { boar: ['boar', 3, 0], wolf: ['wolf', 4, 0], lynx: ['tiger', 5, 1], marsh: ['croc', 9, 1] }
  const quests = [1, 2].flatMap((a) => Object.entries(JSON.parse(read('./quests_act' + a + '.json')).quests))
  // at＝在第幾個事件之後領獎；回傳每個事件後的等級
  const run = (at) => {
    let lv = 1, exp = 0, n = 0
    const out = [], need = () => Math.round(C.expNeed(lv) * 2.625)
    const add = (v) => { exp += Math.round(v); while (exp >= need()) exp -= need(), lv++ }
    const step = (v) => { add(v); if (n++ === at) add(PRACTICE.xp); out.push(lv) }
    for (const [, q] of quests) {
      for (const st of q.steps) if (st.on === 'kill') {
        const [g, ml, el] = FOES[st.id ?? st.target]
        step(C.killExp(C.monStats(g, ml, !!el).exp, ml, lv, 0, !!el) * 1.25)
      }
      step(q.xp)
    }
    return out
  }
  const base = run(-1)
  assert.equal(base.length, 13)
  for (let at = 0; at < base.length; at++) assert.deepEqual(run(at), base, '第 ' + at + ' 個事件後領')
})

test('B5：同一次攻擊隔一陣子又送來也不多算（1、1、2、1 只算兩次）；這項滿了之後重送也不能改算另一項', () => {
  const { p } = make()
  for (const a of [1, 1, 2, 1]) p.hit('dodge', wolf, a)
  assert.equal(p.view().dodge, 2)
  p.hit('dodge', wolf, 3)
  p.hit('dodge', wolf, 4) // 已滿，不加
  p.hit('parry', wolf, 4)
  p.hit('parry', wolf, 1)
  assert.deepEqual([p.view().dodge, p.view().parry], [3, 0])
})

test('B6：矛盾的存檔載入時改正，不會憑空發獎勵', () => {
  const load = (o) => make({ storage: mem({ [KEY]: JSON.stringify({ version: 1, on: true, ...o }) }) })
  for (const o of [
    { parry: 1, dodge: 0, pending: true, done: true },
    { parry: 3, dodge: 2, pending: true, done: false },
    { parry: 99, dodge: 99, pending: true, done: true },
    { parry: -1, dodge: '3', pending: true, done: true },
  ]) {
    const a = load(o)
    a.p.resume()
    assert.deepEqual([a.p.view().state, a.p.view().pending, a.paid.inv.length, a.paid.xp.length], ['active', false, 0, 0], JSON.stringify(o))
  }
  // 次數滿了但沒記完成：補成待領，發一次
  const b = load({ parry: 3, dodge: 3, pending: false, done: false })
  assert.deepEqual([b.p.view().state, b.p.view().pending], ['done', true])
  b.p.resume()
  b.p.resume()
  assert.deepEqual([b.paid.inv.length, b.paid.xp.length], [1, 1])
  // 正常領過的不會再變成待領
  assert.equal(load({ parry: 3, dodge: 3, pending: false, done: true }).p.view().pending, false)
})

test('B3：前三個任務只默默計次，不出提示、不發獎勵；03 完成後才提一次並補發；自己打開練習就照常提示', () => {
  let after03 = false
  const a = make({ opts: { ready: () => after03 } })
  a.p.unlock()
  for (let i = 0; i < 3; i++) a.p.hit('parry', wolf, i)
  assert.equal(a.p.view().parry, 3)
  assert.equal(a.p.announce(), false)
  assert.deepEqual(types(a.ev).filter((t) => t !== 'change'), [])
  const b = make({ storage: a.st, opts: { ready: () => after03 } })
  after03 = true
  assert.deepEqual([b.p.announce(), b.p.announce()], [true, false])
  // 03 之前就練完：先留著，03 後才發
  after03 = false
  const c = make({ opts: { ready: () => after03 } })
  for (let i = 0; i < 3; i++) c.p.hit('parry', wolf, i), c.p.hit('dodge', boss, i)
  c.p.resume()
  assert.deepEqual([c.p.view().pending, c.paid.inv.length], [true, 0])
  assert.deepEqual(types(c.ev).filter((t) => t !== 'change'), [])
  after03 = true
  c.p.resume()
  assert.equal(c.paid.inv.length, 1)
  // 03 之前自己打開：之後每次成功都有提示
  after03 = false
  const d = make({ opts: { ready: () => after03 } })
  d.p.unlock()
  d.p.open()
  d.p.hit('parry', wolf, 1)
  assert.equal(types(d.ev).filter((t) => t === 'progress').length, 1)
  assert.match(read('./side_game.mjs'), /ready: \(\) => mainDone\('03'\)/)
})

test('掛鉤：完美閃避與精準格擋都送出事件，帶出手的野獸與第幾次攻擊；主線資料與新手教學不含這個練習', () => {
  const src = read('../combat/combat.js')
  assert.match(src.slice(src.indexOf('function perfectDodge(m){'), src.indexOf('function parry(m,bp){')), /practiceHit\('dodge',m\)/)
  assert.match(src.slice(src.indexOf('function parry(m,bp){'), src.indexOf('const deathPose=')), /practiceHit\('parry',m\)/)
  // 每個進入預備動作的地方都要換一個攻擊編號
  for (const l of src.split('\n').filter((l) => /c\.st='wind'/.test(l))) assert.match(l, /c\.atkN=/)
  assert.ok(!read('./quests_act1.json').includes('防身練習'))
  assert.ok(!JSON.parse(read('./quests_act1.json')).guardDrill, '前三個任務不塞格擋練習')
})
