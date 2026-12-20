// 12-21 hidden_try() 的本機模型（只給 node 測試用，遊戲不載入）：跟 dev/docs/hidden/hidden_quota.sql 同一套流程，
// 用記憶體模擬兩張表的主鍵／唯一索引、交易回滾、每個任務一把排隊鎖。每一步之間 await 一次，讓並行請求真的交錯執行。
export const RULE = { ferry: [5, 0.2], eighth: [5, 0.1], letter: [1, 0.05] }
// 台北時間早上 05:00 換日（與 SQL 的 ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date 相同）
export function dayOf(ms) {
  return new Date(ms + 8 * 3600e3 - 5 * 3600e3).toISOString().slice(0, 10)
}
const tick = () => new Promise((r) => setImmediate(r))
const H48 = 48 * 3600e3

// v2：事先建好的名額位置（free／held／done）、同一天同一個結果、48 小時保留、發獎每個名額一筆、郵筒投信 23～25 小時
export function createDb({ lock = true, rand = Math.random, now = () => Date.now() } = {}) {
  const slots = []
  for (const [q, [cap]] of Object.entries(RULE)) for (let i = 1; i <= cap; i++) slots.push({ quest: q, slot: i, status: 'free', uid: null, name: null, until: 0 })
  const rolls = [] // { uid, quest, day, result, slot }
  const rewards = [] // { quest, slot, uid, parts }
  const letters = new Map() // uid → 投信時間
  const queues = new Map()
  async function withLock(key, fn) {
    if (!lock) return fn()
    const prev = queues.get(key) || Promise.resolve()
    let done
    const mine = new Promise((r) => (done = r))
    queues.set(key, prev.then(() => mine))
    await prev
    try {
      return await fn()
    } finally {
      done()
    }
  }
  const free = (s) => Object.assign(s, { status: 'free', uid: null, name: null, until: 0 })
  async function hiddenTry(uid, quest, name, { anonymous = false } = {}) {
    if (!uid || anonymous) return { result: 'need_google' }
    const rule = RULE[quest]
    if (!rule) return { result: 'bad' }
    const rate = rule[1],
      day = dayOf(now()),
      undo = []
    try {
      return await withLock('hidden:' + quest, async () => {
        await tick()
        const mine = slots.find((s) => s.quest === quest && s.uid === uid)
        if (mine) {
          if (mine.status === 'done') return { result: 'owned', slot: mine.slot }
          if (mine.until > now()) return { result: 'held', slot: mine.slot }
          free(mine)
        }
        await tick()
        const r = rolls.find((x) => x.uid === uid && x.quest === quest && x.day === day)
        if (r) return { result: r.result, again: true, slot: r.slot }
        if (quest === 'letter') {
          const t = letters.get(uid)
          if (!t || now() < t + 23 * 3600e3 || now() > t + 25 * 3600e3) return { result: 'not_ready' }
        }
        await tick()
        for (const s of slots) if (s.quest === quest && s.status === 'held' && s.until <= now()) free(s)
        const spot = slots.find((s) => s.quest === quest && s.status === 'free')
        if (!spot) return { result: 'full', names: slots.filter((s) => s.quest === quest && s.status === 'done').map((s) => s.name) }
        await tick()
        if (quest === 'letter') letters.delete(uid)
        if (rand() >= rate) {
          rolls.push({ uid, quest, day, result: 'lose' })
          return { result: 'lose' }
        }
        await tick()
        // 唯一限制：同一位置只能由空位改成保留；同一帳號同一任務只能一個位置
        if (spot.status !== 'free') throw Error('slot taken')
        if (slots.some((s) => s.quest === quest && s.uid === uid)) throw Error('duplicate key (quest, uid)')
        const old = { ...spot }
        Object.assign(spot, { status: 'held', uid, name, until: now() + H48 })
        undo.push(() => Object.assign(spot, old))
        const row = { uid, quest, day, result: 'win', slot: spot.slot }
        if (rolls.some((x) => x.uid === uid && x.quest === quest && x.day === day)) throw Error('duplicate key (uid, quest, day)')
        rolls.push(row)
        undo.push(() => rolls.splice(rolls.indexOf(row), 1))
        return { result: 'win', slot: spot.slot }
      })
    } catch (e) {
      for (const f of undo.reverse()) f()
      return { result: 'error', error: e.message }
    }
  }
  async function finish(uid, quest) {
    return withLock('hidden:' + quest, async () => {
      const s = slots.find((x) => x.quest === quest && x.uid === uid)
      if (!s || (s.status === 'held' && s.until <= now())) return { result: 'expired' }
      if (s.status === 'held') Object.assign(s, { status: 'done', until: 0 })
      let rw = rewards.find((x) => x.quest === quest && x.slot === s.slot)
      if (!rw) rewards.push((rw = { quest, slot: s.slot, uid, parts: {} }))
      return { result: 'done', slot: s.slot, parts: { ...rw.parts } }
    })
  }
  function ack(uid, quest, part) {
    const rw = rewards.find((x) => x.quest === quest && x.uid === uid && slots.some((s) => s.quest === quest && s.slot === x.slot && s.uid === uid && s.status === 'done'))
    if (!rw) return { result: 'none' }
    rw.parts[part] = true
    return { result: 'ok' }
  }
  function post(uid) {
    letters.set(uid, now())
    return { result: 'posted' }
  }
  return { hiddenTry, finish, ack, post, slots, rolls, rewards }
}

// hidden_weather_kind() 的 JS 鏡像：照 SQL 的寫法（bigint 取餘數、12 個亂數、逐項相減）重寫一次，
// 測試拿來跟 weather.mjs 的 segmentAt 比對，確認移植的順序與邊界跟遊戲一致。
const U32 = 4294967296n
const mul = (a, b) => (a * b) % U32
export function sqlWeatherKind(ms) {
  const idx = BigInt(Math.floor(ms / 3600000))
  let s = (((idx * 2654435761n + 32273n) % U32) + U32) % U32
  if (s === 0n) s = 1n
  const r = []
  for (let k = 0; k < 12; k++) {
    s = (mul(s ^ (s >> 15n), 739982445n) + 695872825n) % U32
    s = s ^ (s >> 13n)
    s = mul(s, 1540483477n)
    r.push(Number((s ^ (s >> 16n)) % U32) / 4294967296)
  }
  const w = r.slice(0, 4),
    sm = w[0] + w[1] + w[2] + w[3]
  const len = w.map((v) => 10 + (20 * v) / sm)
  for (let p = 0; p < 4; p++)
    for (let i = 0; i < 4; i++)
      if (len[i] > 20) {
        const extra = len[i] - 20
        len[i] = 20
        let j = 0
        for (let k = 1; k < 4; k++) if (len[k] < len[j]) j = k
        len[j] += extra
      }
  let t = Number(idx) * 3600000.0,
    kind = 'clear'
  for (let i = 0; i < 4; i++) {
    let u = r[4 + 2 * i] - 0.7
    kind = u < 0 ? 'clear' : (u -= 0.1) < 0 ? 'cloudy' : (u -= 0.1) < 0 ? 'mist' : (u -= 0.1) < 0 ? 'rain' : 'clear'
    const end = i === 3 ? (Number(idx) + 1) * 3600000.0 : t + len[i] * 60000
    if (ms < end) return kind
    t += len[i] * 60000
  }
  return kind
}
