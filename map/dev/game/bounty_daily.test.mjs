// 12-21 製作人決定：委託板每個角色每天最多交 5 張，台灣時間早上 05:00 重置（不看玩家電腦時區）。
// 到上限就不能接新的、已經接的仍可交（接卡時「今天已交＋手上已接」不能超過 5，所以接到的一定交得掉）。
// 隱藏任務「委託路線第 3／5 次交件才開始擲」看的每張卡交件次數照原本算，不受上限影響。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBountyBoard, bountyDay, DAILY_MAX } from './bounty_board.mjs'

const bdata = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))
const act2 = JSON.parse(readFileSync(new URL('./bounty_act2.json', import.meta.url)))
const data = { ...bdata, cards: { ...bdata.cards, ...act2.cards } }
const mem = () => {
  const m = new Map()
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}
// 台北時間 → 毫秒
const tw = (d, h, mi = 0) => Date.UTC(2026, 11, d, h - 8, mi)

function make(store, clock, cid = 'A', hints = []) {
  return createBountyBoard(data, {
    key: 'rc_bounty_' + cid,
    storage: store,
    seed: 11,
    level: () => 7,
    mainDone: () => true,
    count: () => 99,
    room: () => 99,
    pay: () => ({ ok: true }),
    payXp: () => ({ ok: true }),
    now: () => clock.t,
    onEvent: (e) => e.type === 'hint' && hints.push(e.text),
  })
}
// 把一張已接的卡做完
function finish(b, id) {
  const g = b.data.cards[id].goal
  if (g.points) for (const p of g.points.slice(0, g.n)) b.reach(id, p.id)
  else if (g.kind === 'kill') for (let i = 0; i < g.n; i++) b.kill(g.sp, g.area)
  assert.equal(b.card(id).state, 'ready', id + ' 做完了')
}
// 接一張板上的卡（不挑固定卡），回傳卡號
function acceptAny(b, skip = []) {
  for (const c of b.view().board) if (c.state === 'open' && !c.pin && !skip.includes(c.id) && b.accept(c.id)) return c.id
  return null
}
function doOne(b) {
  const id = acceptAny(b)
  assert.ok(id, '接得到卡')
  finish(b, id)
  assert.ok(b.claim(id))
  return id
}

test('換日用台灣時間早上 05:00（不看電腦時區）', () => {
  assert.equal(bountyDay(tw(21, 4, 59)), '2026-12-20')
  assert.equal(bountyDay(tw(21, 5, 0)), '2026-12-21')
  assert.equal(bountyDay(tw(21, 23, 59)), '2026-12-21')
  assert.equal(DAILY_MAX, 5)
})

test('一天交滿 5 張 → 不能接新的，板上顯示「今天的委託都交完了，明天早上 5 點再來」', () => {
  const clock = { t: tw(21, 9) }
  const hints = []
  const b = make(mem(), clock, 'A', hints)
  for (let i = 0; i < 5; i++) doOne(b)
  const v = b.view()
  assert.deepEqual([v.daily.done, v.daily.left, v.daily.accept], [5, 0, false])
  assert.equal(v.daily.note, '今天的委託都交完了，明天早上 5 點再來。')
  assert.equal(acceptAny(b), null)
  assert.equal(hints.at(-1), '今天的委託都交完了，明天早上 5 點再來。')
})

test('已經接的仍可交：今天交了 3 張、手上 2 張 → 不能再接第 3 張，但手上 2 張都交得掉（剛好 5 張）', () => {
  const clock = { t: tw(21, 9) }
  const hints = []
  const b = make(mem(), clock, 'A', hints)
  for (let i = 0; i < 3; i++) doOne(b)
  const a1 = acceptAny(b)
  const a2 = acceptAny(b, [a1])
  assert.ok(a1 && a2)
  assert.equal(acceptAny(b, [a1, a2]), null)
  assert.match(hints.at(-1), /今天還能交 2 張/)
  assert.equal(b.view().daily.accept, false)
  finish(b, a1)
  finish(b, a2)
  assert.ok(b.claim(a1))
  assert.ok(b.claim(a2))
  assert.equal(b.view().daily.done, 5)
})

test('跨 05:00：04:59 還是上限、05:00 一到就可以再接；重開後今天的次數還在', () => {
  const store = mem()
  const clock = { t: tw(21, 22) }
  let b = make(store, clock)
  for (let i = 0; i < 5; i++) doOne(b)
  clock.t = tw(22, 4, 59)
  b = make(store, clock) // 重開
  assert.equal(b.view().daily.done, 5)
  assert.equal(acceptAny(b), null)
  clock.t = tw(22, 5, 0)
  assert.equal(b.view().daily.done, 0)
  assert.ok(acceptAny(b))
})

test('換角：每個角色各算各的（存檔鍵 rc_bounty_<角色>）', () => {
  const store = mem()
  const clock = { t: tw(21, 9) }
  const A = make(store, clock, 'A')
  for (let i = 0; i < 5; i++) doOne(A)
  assert.equal(acceptAny(A), null)
  const B = make(store, clock, 'B')
  assert.equal(B.view().daily.done, 0)
  assert.ok(acceptAny(B))
})

test('隱藏任務委託路的交件次數照原本算：b16 跨天累計到第 3 次，不因每日上限歸零', () => {
  const store = mem()
  const clock = { t: tw(21, 9) }
  let b = make(store, clock)
  const b16 = () => {
    assert.ok(b.accept('b16'))
    finish(b, 'b16')
    assert.ok(b.claim('b16'))
  }
  b16()
  b16()
  for (let i = 0; i < 3; i++) doOne(b) // 今天交滿 5 張（b16 也算在 5 張裡）
  assert.equal(b.accept('b16'), false)
  clock.t = tw(22, 5, 0)
  b = make(store, clock)
  b16()
  assert.equal(b.card('b16').done, 3, '第 3 次交件（隱藏任務委託路從這次開始擲）')
})

test('防回撥：交滿 5 張後把本機日期往回撥一天、再改回今天 → 額度都不會重新歸零；隔天 05:00 照常重置', () => {
  const store = mem()
  const clock = { t: tw(21, 9) }
  let b = make(store, clock)
  for (let i = 0; i < 5; i++) doOne(b)
  clock.t = tw(20, 9) // 往回撥一天
  assert.equal(b.view().daily.done, 5)
  assert.equal(acceptAny(b), null)
  b = make(store, clock) // 回撥狀態下重開
  assert.equal(b.view().daily.done, 5)
  clock.t = tw(21, 10) // 改回正確日期
  b = make(store, clock)
  assert.equal(b.view().daily.done, 5)
  assert.equal(acceptAny(b), null)
  clock.t = tw(22, 5, 0)
  assert.equal(b.view().daily.done, 0)
  assert.ok(acceptAny(b))
})

// 12-21 審查 P2：防回撥不能把「電腦時間曾經跳到未來」的玩家鎖住
test('防回撥的上限：電腦時間曾錯成明年、交滿 5 張，改回正確時間後照常可接（不會鎖到明年）；往回撥 2 天以內仍擋得住', () => {
  const store = mem()
  const clock = { t: Date.UTC(2027, 11, 21, 12) } // 錯成 2027-12-21
  let b = make(store, clock)
  for (let i = 0; i < 5; i++) doOne(b)
  assert.equal(b.view().daily.done, 5)
  clock.t = tw(22, 20) // 改回正確的 2026-12-22
  b = make(store, clock)
  assert.equal(b.view().daily.done, 0)
  assert.ok(acceptAny(b), '改回正確時間就能接')
  // 對照：交滿後往回撥 47 小時（2 天以內）→ 仍然是 5
  const s2 = mem()
  const c2 = { t: tw(21, 21) }
  let b2 = make(s2, c2, 'B')
  for (let i = 0; i < 5; i++) doOne(b2)
  c2.t = tw(19, 22)
  b2 = make(s2, c2, 'B')
  assert.equal(b2.view().daily.done, 5)
  assert.equal(acceptAny(b2), null)
})
