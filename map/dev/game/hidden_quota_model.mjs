// 12-21 hidden_try() 的本機模型（只給 node 測試用，遊戲不載入）：跟 dev/docs/hidden/hidden_quota.sql 同一套流程，
// 用記憶體模擬兩張表的主鍵／唯一索引、交易回滾、每個任務一把排隊鎖。每一步之間 await 一次，讓並行請求真的交錯執行。
export const RULE = { ferry: [5, 0.2], eighth: [5, 0.1], letter: [1, 0.05] }
// 台北時間早上 05:00 換日（與 SQL 的 ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date 相同）
export function dayOf(ms) {
  return new Date(ms + 8 * 3600e3 - 5 * 3600e3).toISOString().slice(0, 10)
}
const tick = () => new Promise((r) => setImmediate(r))
const H48 = 48 * 3600e3

// v3：事先建好的名額位置（free／held／done）、每次保留一個保留編號 res、同一天同一個結果、48 小時保留、
//     完成核對保留編號＋角色＋最終步驟＋期限（等鎖之後才看時間）、發獎每個名額一筆、郵筒投信角色要相同、只收綁 Google 的帳號
export const FINAL = { ferry: 4, eighth: 2, letter: 4 }
let resSeq = 0
// v6：帳號↔角色綁定（chars：cid → uid）。autoBind＝舊測試用：第一次用到的角色自動綁到當時的帳號（模擬前端先呼叫 hidden_bind_char）；
//     設 false 時照 SQL 一樣嚴格：沒綁回 not_bound。
export function createDb({ lock = true, rand = Math.random, now = () => Date.now(), autoBind = true } = {}) {
  const chars = new Map()
  // hidden_bind_char：第一次登記綁定到這個帳號；同一角色不能再綁到別的帳號；一個帳號最多 20 個
  function bind(uid, cid) {
    if (!uid) return { result: 'need_login' }
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(String(cid || ''))) return { result: 'bad' }
    if (chars.has(cid)) return { result: chars.get(cid) === uid ? 'ok' : 'taken' }
    if ([...chars.values()].filter((u) => u === uid).length >= 20) return { result: 'limit' }
    chars.set(cid, uid)
    return { result: 'ok', new: true }
  }
  const bound = (uid, cid) => {
    if (autoBind && !chars.has(cid)) bind(uid, cid)
    return chars.get(cid) === uid
  }
  const slots = []
  for (const [q, [cap]] of Object.entries(RULE)) for (let i = 1; i <= cap; i++) slots.push({ quest: q, slot: i, status: 'free', uid: null, res: null, cid: null, name: null, until: 0, step: -1 })
  const rolls = []
  const rewards = []
  const letters = new Map() // uid → { cid, at }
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
  const free = (s) => Object.assign(s, { status: 'free', uid: null, res: null, cid: null, name: null, until: 0, step: -1 })
  // 帳號：null＝沒登入；{ anonymous }＝訪客；{ google:false }＝電子郵件帳號
  // v7：訪客（含沒綁 Google 的帳號）也能擲骰、保留、做任務；完成時要已綁 Google（finish 的 google）才發獎
  //     訪客同一網路（who.ip）、同一遊戲日、同一任務最多 3 次；Google 帳號不受限；拿不到位址不限制
  const isGuest = (who = {}) => !!(who.anonymous || who.google === false)
  const guestRolls = new Map() // 遊戲日|位址|任務 → 次數
  const GUEST_MAX = 3
  async function hiddenTry(uid0, quest, name, who = {}) {
    const uid = uid0 || null
    if (!uid) return { result: 'need_google' }
    const rule = RULE[quest]
    if (!rule) return { result: 'bad' }
    const cid = who.cid || 'c-' + uid
    if (!bound(uid, cid)) return { result: 'not_bound' }
    const undo = []
    try {
      return await withLock('hidden:' + quest, async () => {
        await tick()
        const t = now(), day = dayOf(t)   // 等鎖之後才取時間
        const mine = slots.find((s) => s.quest === quest && s.uid === uid)
        if (mine) {
          // v5：同帳號的名額屬於另一個角色
          if (mine.cid !== cid && (mine.status === 'done' || mine.until > t)) return { result: 'other_char', status: mine.status }
          if (mine.status === 'done') return { result: 'owned', slot: mine.slot }
          if (mine.until > t) return { result: 'held', slot: mine.slot, res: mine.res }
          free(mine)
        }
        await tick()
        const r = rolls.find((x) => x.uid === uid && x.quest === quest && x.day === day)
        if (r) return { result: r.result, again: true, slot: r.slot }
        if (quest === 'letter') {
          const L = letters.get(uid)
          if (!L || L.cid !== cid || t < L.at + 23 * 3600e3 || t > L.at + 25 * 3600e3) return { result: 'not_ready' }
        }
        await tick()
        for (const s of slots) if (s.quest === quest && s.status === 'held' && s.until <= t) free(s)
        const spot = slots.find((s) => s.quest === quest && s.status === 'free')
        // v8（審查 P2）：沒有空位但還有人保留中（還沒做完）＝名額還沒滿 → busy；全部已完成才是 full
        if (!spot && slots.some((s) => s.quest === quest && s.status === 'held')) return { result: 'busy' }
        if (!spot) return { result: 'full', names: slots.filter((s) => s.quest === quest && s.status === 'done').map((s) => s.name) }
        await tick()
        if (isGuest(who) && who.ip) {
          const k = day + '|' + who.ip + '|' + quest
          const n = guestRolls.get(k) || 0
          if (n >= GUEST_MAX) return { result: 'guest_limit' }
          guestRolls.set(k, n + 1)
        }
        if (quest === 'letter') letters.delete(uid)
        if (rand() >= rule[1]) {
          rolls.push({ uid, quest, day, result: 'lose' })
          return { result: 'lose' }
        }
        await tick()
        if (spot.status !== 'free') throw Error('slot taken')
        if (slots.some((s) => s.quest === quest && s.uid === uid)) throw Error('duplicate key (quest, uid)')
        const old = { ...spot }
        const res = 'res' + ++resSeq
        Object.assign(spot, { status: 'held', uid, res, cid, name, until: t + H48, step: -1 })
        undo.push(() => Object.assign(spot, old))
        if (rolls.some((x) => x.uid === uid && x.quest === quest && x.day === day)) throw Error('duplicate key (uid, quest, day)')
        const row = { uid, quest, day, result: 'win', slot: spot.slot }
        rolls.push(row)
        undo.push(() => rolls.splice(rolls.indexOf(row), 1))
        return { result: 'win', slot: spot.slot, res }
      })
    } catch (e) {
      for (const f of undo.reverse()) f()
      return { result: 'error', error: e.message }
    }
  }
  // v4：步驟只收「原步重送」或「前進一步」，範圍 0～最終步驟；跳步、倒退回 bad_step（附伺服器記的步驟）
  async function progress(uid, quest, res, step, cid = 'c-' + uid) {
    if (!(quest in FINAL) || !Number.isInteger(step) || step < 0 || step > FINAL[quest]) return { result: 'bad' }
    if (!bound(uid, cid)) return { result: 'not_bound' }
    return withLock('hidden:' + quest, async () => {
      const s = slots.find((x) => x.quest === quest && x.uid === uid && x.res === res)
      if (!s || s.cid !== cid) return { result: 'expired' }
      if (s.status === 'done') return { result: 'done' }
      if (s.status !== 'held' || s.until <= now()) return { result: 'expired' }
      if (step === s.step) return { result: 'ok', step }
      if (step !== s.step + 1) return { result: 'bad_step', step: s.step }
      s.step = step
      return { result: 'ok', step }
    })
  }
  // delay：模擬「在鎖裡等很久」（等鎖期間跨過期限）
  async function finish(uid, quest, res, cid, { delay = 0, google = true } = {}) {
    if (!bound(uid, cid)) return { result: 'not_bound' }
    return withLock('hidden:' + quest, async () => {
      if (delay) await delay()
      const t = now()
      const s = slots.find((x) => x.quest === quest && x.uid === uid && x.res === res)
      if (!s || s.cid !== cid) return { result: 'expired' }
      if (s.status === 'held') {
        if (s.until <= t) return { result: 'expired' }
        if (s.step !== FINAL[quest]) return { result: 'not_finished', step: s.step }
        // v7：訪客做完了，要已綁 Google 才完成；名額照樣保留到期限
        if (!google) return { result: 'need_google', held_until: s.until }
        Object.assign(s, { status: 'done', until: 0 })
      }
      let rw = rewards.find((x) => x.quest === quest && x.slot === s.slot)
      if (!rw) rewards.push((rw = { quest, slot: s.slot, uid, res, cid: s.cid, parts: {} }))
      if (rw.res !== res || rw.uid !== uid) return { result: 'expired' }
      return { result: 'done', slot: s.slot, parts: { ...rw.parts } }
    })
  }
  // v5：只認領獎角色本人
  function ack(uid, quest, res, part, cid = 'c-' + uid) {
    if (!bound(uid, cid)) return { result: 'not_bound' }
    const rw = rewards.find((x) => x.quest === quest && x.uid === uid && x.res === res && x.cid === cid && slots.some((s) => s.quest === quest && s.slot === x.slot && s.uid === uid && s.res === res && s.cid === cid && s.status === 'done'))
    if (!rw) return { result: 'none' }
    rw.parts[part] = true
    return { result: 'ok' }
  }
  function post(uid, cid) {
    if (!bound(uid, cid || 'c-' + uid)) return { result: 'not_bound' }
    letters.set(uid, { cid: cid || 'c-' + uid, at: now() })
    return { result: 'posted' }
  }
  // 重連（hidden_status）：自己的位置（含角色）＋權威持有清單
  function status(uid, { google = true } = {}) {
    return {
      result: 'ok',
      google, // v7：訪客也回自己的位置；google＝已綁 Google（可以完成、領獎）
      slots: slots.filter((s) => s.uid === uid).map((s) => ({ quest: s.quest, slot: s.slot, status: s.status, res_id: s.res, cid: s.cid, progress: { step: s.step }, expired: s.status === 'held' && s.until <= now(), parts: rewards.find((r) => r.quest === s.quest && r.slot === s.slot && r.res === s.res)?.parts || null })),
      rewards: rewards.filter((r) => r.uid === uid).map((r) => ({ quest: r.quest, slot: r.slot, cid: r.cid, parts: { ...r.parts } })),
    }
  }
  // v6 公開查詢：給一組角色，回這些角色持有的限定稱號（名額已完成＋發獎紀錄＋角色確實綁在領獎帳號），最多 50 個
  function titles(cids) {
    const out = {}
    for (const cid of (cids || []).slice(0, 50)) {
      const own = rewards.filter((r) => r.cid === cid && chars.get(cid) === r.uid && slots.some((s) => s.quest === r.quest && s.slot === r.slot && s.status === 'done' && s.res === r.res && s.uid === r.uid))
      if (own.length) out[cid] = { name: slots.find((s) => s.quest === own[0].quest && s.slot === own[0].slot)?.name ?? null, titles: [...new Set(own.map((r) => r.quest))].sort() }
    }
    return { result: 'ok', titles: out }
  }
  return { hiddenTry, progress, finish, ack, post, status, bind, titles, chars, slots, rolls, rewards, guestRolls }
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
