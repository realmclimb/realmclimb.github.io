// 0.17（12-21）審查修正回歸測試（v8）：
// 一、名額「都有人保留中、還沒做完」不是名額滿：伺服器回 busy，前端不記名額已滿、不記今天擲過，保留過期放回後還能再試
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHidden, TIDE_MS, BUSY } from './hidden_quests.mjs'
import { createDb } from './hidden_quota_model.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
const Q = data.quests
function mem() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }
}
const at = (h, mi = 0, d = 21) => Date.UTC(2026, 11, d, h - 8, mi)
function setup(o = {}) {
  const w = { t: o.t ?? at(22), tide: 'low', rain: true }
  const ev = []
  const storage = mem()
  const h = createHidden(data, { key: 'rc_hidden_t', storage, now: () => w.t, tide: () => w.tide, rain: () => w.rain, mainDone: () => true, onEvent: (e) => ev.push(e) })
  const said = () => ev.filter((e) => e.type === 'say').flatMap((e) => e.lines)
  return { h, w, ev, said, storage }
}
const feedBasket = (h, w) => {
  for (let i = 0; i < 3; i++) {
    h.basket(() => true, () => true)
    w.t += TIDE_MS
  }
}

test('v8 busy（引擎）：名額都有人保留中 → 說明「還沒有人做完、會放回來」，不記名額已滿、不記今天擲過；隔天（保留過期）石台照常擲', () => {
  const { h, w, said, storage } = setup()
  feedBasket(h, w)
  assert.deepEqual(h.stone(), { roll: 'ferry', path: 'explore' })
  assert.equal(h.rolled('ferry', { result: 'busy' }), false)
  assert.equal(said().at(-1), BUSY)
  assert.doesNotMatch(said().join(''), /已經有人做到了|名額已滿/)
  const st = h.state()
  assert.equal(st.full.ferry, undefined, '不能記成名額已滿')
  assert.equal(st.ferry.rolled, '', '不記今天擲過（伺服器也沒寫擲骰紀錄）')
  assert.equal(JSON.parse(storage.getItem('rc_hidden_t')).full.ferry, undefined, '存檔裡也沒有')
  assert.equal(st.ferry.fed.length, 3, '魚簍不用重放（這次沒有真的擲）')
  // 同一天再站上石台：還是去問伺服器（不會被本機擋成「名額滿了」或「今天已經試過」）
  assert.deepEqual(h.stone(), { roll: 'ferry', path: 'explore' })
  // 三天後（保留過期、名額放回）也照常擲
  w.t += 3 * 86400e3
  assert.deepEqual(h.stone(), { roll: 'ferry', path: 'explore' })
})

test('v8 busy（引擎）：第八盞燈、郵筒、委託路收到 busy 也一樣不記名額滿；真正的 full（全部已完成）照舊記下並念名字', () => {
  {
    const { h, w } = setup()
    for (let i = 0; i < 3; i++) h.lamp()
    h.rolled('eighth', { result: 'busy' }, 'explore')
    assert.equal(h.state().full.eighth, undefined)
    w.t += 6000
    for (let i = 0; i < 2; i++) h.lamp()
    assert.deepEqual(h.lamp(), { flash: true, roll: 'eighth', path: 'explore' }, '同一晚再打三下還是會去問伺服器')
  }
  {
    const { h } = setup()
    h.posted(at(22) - 24 * 3600e3)
    assert.deepEqual(h.mailbox(() => true), { roll: 'letter', path: 'explore' })
    h.rolled('letter', { result: 'busy' })
    assert.equal(h.state().full.letter, undefined)
    assert.ok(h.state().letter.posted > 0, '投的信還在（伺服器沒有用掉）')
    assert.deepEqual(h.mailbox(() => true), { roll: 'letter', path: 'explore' })
  }
  {
    const { h } = setup()
    h.rolled('ferry', { result: 'busy' }, 'bounty')
    assert.deepEqual(h.bounty('b16', 4), { roll: 'ferry', path: 'bounty' }, '委託路下次交件照常擲')
  }
  // 對照：全部已完成才是 full，記下並念名字（原本的行為不變）
  const { h, w, said } = setup()
  feedBasket(h, w)
  h.rolled('ferry', { result: 'full', names: ['甲', '乙'] })
  assert.deepEqual(h.state().full.ferry, ['甲', '乙'])
  assert.match(said().join(''), /甲、乙/)
  assert.equal(h.stone().roll, undefined)
})

test('v8 busy（資料庫模型）：名額都保留中 → busy（不寫擲骰紀錄）；保留過期放回後同一人照常擲中；全部完成後才回 full＋名字', async () => {
  let t = at(21)
  let r = 0
  const db = createDb({ rand: () => r, now: () => t })
  const res = {}
  for (const u of ['a', 'b', 'c', 'd', 'e']) {
    const w = await db.hiddenTry(u, 'ferry', u)
    assert.equal(w.result, 'win')
    res[u] = w.res
  }
  assert.deepEqual(await db.hiddenTry('p', 'ferry', '甲'), { result: 'busy' })
  assert.equal(db.rolls.some((x) => x.uid === 'p'), false, 'busy 不寫擲骰紀錄（今天還能再試）')
  // 保留 48 小時過期 → 名額放回 → p 擲中
  t += 49 * 3600e3
  const w = await db.hiddenTry('p', 'ferry', '甲')
  assert.equal(w.result, 'win')
  // 全部做完 → full（附完成者名字）
  for (const [u, rr] of [['p', w.res], ...['b', 'c', 'd', 'e'].map((u) => [u, null])]) {
    let id = rr
    if (!id) {
      t += 86400e3
      const x = await db.hiddenTry(u, 'ferry', u) // 隔天重新擲（原本的保留已過期）
      if (x.result !== 'win') continue
      id = x.res
    }
    for (let s = 0; s <= 4; s++) await db.progress(u, 'ferry', id, s)
    assert.equal((await db.finish(u, 'ferry', id, 'c-' + u)).result, 'done')
  }
  const done = db.slots.filter((s) => s.quest === 'ferry' && s.status === 'done').length
  assert.equal(done, 5)
  const f = await db.hiddenTry('z', 'ferry', '丙')
  assert.equal(f.result, 'full')
  assert.equal(f.names.length, 5)
})

// 二、伺服器的天氣排程（hidden_weather_kind，郵筒雨夜由伺服器核對）跟遊戲的 weather.mjs 一致：
//   dev/test/hidden_sql/run.sh 實跑 SQL，把固定 2000 個時間點的結果雜湊寫進 expected.txt 第 53 行；這裡用 weather.mjs 算同一批時間點比對。
//   （原本只有 JS 鏡像對 weather.mjs 的測試，SQL 本身沒有自動比對）
test('v8 天氣：SQL 實跑的 2000 個時間點雜湊（expected.txt）＝ weather.mjs 算出來的', async () => {
  const { segmentAt } = await import('./weather.mjs')
  const { createHash } = await import('node:crypto')
  const line = readFileSync(new URL('../test/hidden_sql/expected.txt', import.meta.url), 'utf8').split('\n').find((l) => l.startsWith('53 天氣排程 2000 點雜湊|'))
  assert.ok(line, 'expected.txt 要有第 53 行')
  const kinds = []
  for (let i = 0; i < 2000; i++) kinds.push(segmentAt((1796083200 + i * 433) * 1000).seg.kind)
  assert.ok(kinds.includes('rain') && kinds.includes('clear'))
  assert.equal(createHash('md5').update(kinds.join(',')).digest('hex'), line.split('|')[1])
})

// 三、v7 起訪客也能擲骰：擲骰回 need_google 只剩「完全沒登入」，提示不能再說「要先綁定 Google 帳號」（跟訪客可以參加矛盾）
test('v8 沒登入：擲骰回 need_google → 提示「要先登入（訪客或 Google 都可以）」，不說要先綁定 Google', async () => {
  const { NEED_LOGIN } = await import('./hidden_quests.mjs')
  const { h, said } = setup()
  assert.equal(h.rolled('ferry', { result: 'need_google' }), false)
  assert.equal(said().at(-1), NEED_LOGIN)
  assert.doesNotMatch(said().join(''), /要先綁定 Google/)
  assert.equal(h.state().ferry.rolled, '', '不記今天擲過')
})
