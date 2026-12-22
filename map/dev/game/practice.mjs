// 12-22 製作人：「前三個任務不用補格檔與翻滾教學，可以考慮列入新手任務，比如完美格檔與完美躲避次數各要 3 次，
// 完成與否不影響故事進度，完成後給一點經驗／藥水獎勵」→ 防身練習。
// 跟主線、支線、隱藏任務都分開：自己的存檔鍵 rc_practice_<角色編號>（mp/progress.mjs 按角色篩選），不當任何任務的前置條件。
// 不碰 DOM，可在 node 測試。畫面在 side_ui.mjs 的「支線」分頁，接線在 side_game.mjs。
//
// 事件：change（重畫）、progress {kind,n,need}、completed {xp,items,again}、hint {text}
export const VERSION = 1
export const PRACTICE = {
  title: '防身練習',
  need: 3,
  // 12-22 審查：經驗只給 40（一狼一豬約 39），第一、二幕只做主線的每一個升級點都不會提早（practice.test.mjs 逐任務驗算）。
  // 主要獎勵是兩瓶速效藥水，買價 40 金，約等於打三隻野獸的收入。
  xp: 40,
  items: [['qpot', 2]],
}
const KINDS = ['parry', 'dodge']
export const KIND_NAME = { parry: '精準格擋', dodge: '完美閃避' }
const RECEIPT = 'practice:guard' // 入帳收據：重開補領、壞檔重做都不會領第二次

export function createPractice({ key = 'rc_practice', storage, onEvent, writable = () => true, ready = () => true, pay = () => ({ ok: true }), payXp = () => ({ ok: true }) } = {}) {
  const emit = (type, fields = {}) => onEvent?.({ type, ...fields })
  let s = { version: VERSION, on: false, told: false, open: false, parry: 0, dodge: 0, pending: false, done: false },
    readOnly = false,
    asked = '' // 發不出獎勵的原因只提示一次
  // 超出範圍的次數當成沒練過，不截成 3 次（不然亂掉的存檔會直接算完成）
  const count = (v) => (Number.isInteger(v) && v >= 0 && v <= PRACTICE.need ? v : 0)
  const filled = (o) => KINDS.every((k) => o[k] >= PRACTICE.need)
  try {
    if (storage === undefined) storage = globalThis.localStorage
    const raw = storage?.getItem(key)
    if (raw)
      try {
        const j = JSON.parse(raw)
        if (j?.version > VERSION) readOnly = true // 比這一版新：不猜內容，也不覆寫
        else if (j?.version !== VERSION) throw Error('格式不符')
        else {
          s = { ...s, on: j.on === true, told: j.told === true, open: j.open === true, parry: count(j.parry), dodge: count(j.dodge) }
          // 完成、待領一律由次數決定：次數不足就不算完成也不發；次數滿了但沒記完成＝還沒發，補成待領（收據擋重領）
          if (filled(s)) {
            s.done = true
            s.pending = j.done !== true || j.pending === true
          }
          if (s.parry || s.dodge) s.on = true
        }
      } catch (e) {
        // 壞檔另存一份再重來；收據還在，不會重領
        if (!storage.getItem(key + '_bad')) storage.setItem(key + '_bad', raw)
      }
  } catch (e) {}

  function commit(next) {
    if (readOnly || !writable()) return false
    try {
      storage?.setItem(key, JSON.stringify(next))
    } catch (e) {
      return false
    }
    s = next
    emit('change')
    return true
  }
  function unlock() {
    return s.on || commit({ ...s, on: true })
  }
  // 前三個任務只默默計次。ready() 為真（03 完成）或玩家自己打開過練習，才出提示、發獎勵
  const loud = () => s.open || !!ready()
  // 03 完成後的提示一輩子一次；自己打開過就不必再提。回傳 true＝這次要提示
  function announce() {
    return s.on && !s.told && !s.open && !s.done && !!ready() && commit({ ...s, told: true })
  }
  function open() {
    if (!s.on || s.open) return
    if (commit({ ...s, open: true })) resume()
  }
  // 同一次攻擊只算一次：記住每隻野獸已經處理過的所有攻擊編號（不存檔；練完就不再記）
  const seen = new WeakMap()
  function hit(kind, mob, atk) {
    if (!KINDS.includes(kind) || !mob || s.done) return false
    let used = seen.get(mob)
    if (!used) seen.set(mob, (used = new Set()))
    if (used.has(atk)) return false
    if (s[kind] >= PRACTICE.need) {
      used.add(atk) // 這項已滿：這一擊也用掉了，之後重送不能改算另一項
      return false
    }
    const next = { ...s, on: true, [kind]: s[kind] + 1 }
    if (filled(next)) next.done = next.pending = true
    if (!commit(next)) return false
    used.add(atk)
    if (loud()) emit('progress', { kind, n: s[kind], need: PRACTICE.need })
    if (s.pending) resume(true)
    return true
  }
  // 發獎勵：藥水先進背包、再加經驗，各有收據。任何一步沒成就留著 pending，之後再補
  function resume(first = false) {
    if (!s.pending) return true
    if (!s.done || !filled(s) || !loud() || readOnly || !writable()) return false
    const r = pay({ id: RECEIPT, items: PRACTICE.items.map((x) => [...x]) })
    const x = r?.ok ? payXp({ id: RECEIPT, xp: PRACTICE.xp }) : null
    if (!x?.ok) {
      const why = r?.why === 'room' ? '背包放不下防身練習的藥水，先幫你留著，騰出位子會自動收進背包。' : r?.ok ? '防身練習的經驗還沒存進去，稍後會自動補上。' : '防身練習的獎勵還沒收進背包，稍後會自動補上。'
      if (why !== asked) emit('hint', { text: (asked = why) })
      return false
    }
    commit({ ...s, pending: false })
    asked = ''
    if (!r.already || !x.already) emit('completed', { xp: x.already ? 0 : PRACTICE.xp, items: r.already ? [] : PRACTICE.items.map((y) => [...y]), again: !first })
    return true
  }
  return {
    hit,
    unlock,
    open,
    announce,
    resume,
    view: () => ({ title: PRACTICE.title, state: s.done ? 'done' : s.on ? 'active' : 'hidden', pending: s.pending, parry: s.parry, dodge: s.dodge, need: PRACTICE.need, xp: PRACTICE.xp, items: PRACTICE.items.map((x) => [...x]) }),
  }
}
