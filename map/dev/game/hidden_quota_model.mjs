// 12-21 hidden_try() 的本機模型（只給 node 測試用，遊戲不載入）：跟 dev/docs/hidden/hidden_quota.sql 同一套流程，
// 用記憶體模擬兩張表的主鍵／唯一索引、交易回滾、每個任務一把排隊鎖。每一步之間 await 一次，讓並行請求真的交錯執行。
export const RULE = { ferry: [5, 0.2], eighth: [5, 0.1], letter: [1, 0.05] }
// 台北時間早上 05:00 換日（與 SQL 的 ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date 相同）
export function dayOf(ms) {
  return new Date(ms + 8 * 3600e3 - 5 * 3600e3).toISOString().slice(0, 10)
}
const tick = () => new Promise((r) => setImmediate(r))

export function createDb({ lock = true, rand = Math.random, now = () => Date.now() } = {}) {
  const slots = [] // { quest, slot, uid, name }
  const rolls = [] // { uid, quest, day, won }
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
  // 唯一限制：違反就丟錯（交易回滾）
  function insertSlot(row, tx) {
    if (slots.some((r) => r.quest === row.quest && r.slot === row.slot)) throw Error('duplicate key (quest, slot)')
    if (slots.some((r) => r.quest === row.quest && r.uid === row.uid)) throw Error('duplicate key (quest, uid)')
    slots.push(row)
    tx.push(() => slots.splice(slots.indexOf(row), 1))
  }
  function insertRoll(row, tx) {
    if (rolls.some((r) => r.uid === row.uid && r.quest === row.quest && r.day === row.day)) return false // on conflict do nothing
    rolls.push(row)
    tx.push(() => rolls.splice(rolls.indexOf(row), 1))
    return true
  }
  async function hiddenTry(uid, quest, name, { anonymous = false } = {}) {
    if (!uid || anonymous) return { result: 'auth' }
    const rule = RULE[quest]
    if (!rule) return { result: 'bad' }
    const [cap, rate] = rule
    const day = dayOf(now())
    const tx = []
    try {
      return await withLock('hidden:' + quest, async () => {
        await tick()
        if (slots.some((r) => r.quest === quest && r.uid === uid)) return { result: 'owned' }
        await tick()
        const taken = slots.filter((r) => r.quest === quest).length
        if (taken >= cap) return { result: 'full', names: slots.filter((r) => r.quest === quest).sort((a, b) => a.slot - b.slot).map((r) => r.name) }
        await tick()
        if (!insertRoll({ uid, quest, day, won: false }, tx)) return { result: 'rolled' }
        await tick()
        if (rand() >= rate) return { result: 'lose' }
        await tick()
        insertSlot({ quest, slot: taken + 1, uid, name }, tx)
        rolls.find((r) => r.uid === uid && r.quest === quest && r.day === day).won = true
        return { result: 'win', slot: taken + 1 }
      })
    } catch (e) {
      // 交易回滾：這次寫入的都撤掉
      for (const undo of tx.reverse()) undo()
      return { result: 'error', error: e.message }
    }
  }
  return { hiddenTry, slots, rolls }
}
