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
  // 獎勵依現有經濟：重複擊倒的灰狼約 55、野豬約 23 經驗，150 約等於四隻（兩狼兩豬）；
  // 四隻的金幣加素材約 50 金，兩瓶速效藥水買價 40 金。首領戰前剛好多兩瓶，不足以少打一場野獸。
  xp: 150,
  items: [['qpot', 2]],
}
const KINDS = ['parry', 'dodge']
export const KIND_NAME = { parry: '精準格擋', dodge: '完美閃避' }
const RECEIPT = 'practice:guard' // 入帳收據：重開補領、壞檔重做都不會領第二次

export function createPractice({ key = 'rc_practice', storage, onEvent, writable = () => true, pay = () => ({ ok: true }), payXp = () => ({ ok: true }) } = {}) {
  const emit = (type, fields = {}) => onEvent?.({ type, ...fields })
  let s = { version: VERSION, on: false, told: false, parry: 0, dodge: 0, pending: false, done: false },
    readOnly = false,
    asked = '' // 發不出獎勵的原因只提示一次
  const count = (v) => (Number.isInteger(v) ? Math.max(0, Math.min(PRACTICE.need, v)) : 0)
  try {
    if (storage === undefined) storage = globalThis.localStorage
    const raw = storage?.getItem(key)
    if (raw)
      try {
        const j = JSON.parse(raw)
        if (j?.version > VERSION) readOnly = true // 比這一版新：不猜內容，也不覆寫
        else if (j?.version !== VERSION) throw Error('格式不符')
        else s = { ...s, on: !!j.on, told: !!j.told, parry: count(j.parry), dodge: count(j.dodge), pending: !!j.pending, done: !!j.done }
      } catch (e) {
        // 壞檔另存一份再重來；收據還在，不會重領
        if (!storage.getItem(key + '_bad')) storage.setItem(key + '_bad', raw)
      }
  } catch (e) {}
  const full = () => KINDS.every((k) => s[k] >= PRACTICE.need)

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
  // 出現時的公告一輩子一次；回傳 true＝這次要公告
  function announce() {
    return s.on && !s.told && !s.done && commit({ ...s, told: true })
  }
  // 同一次攻擊只算一次：記住每隻野獸最後算過的攻擊編號（不存檔）
  const last = new WeakMap()
  function hit(kind, mob, atk) {
    if (!KINDS.includes(kind) || !mob || s.done || last.get(mob) === atk || s[kind] >= PRACTICE.need) return false
    const next = { ...s, on: true, [kind]: s[kind] + 1 }
    if (KINDS.every((k) => next[k] >= PRACTICE.need)) next.done = next.pending = true
    if (!commit(next)) return false
    last.set(mob, atk)
    emit('progress', { kind, n: s[kind], need: PRACTICE.need })
    if (s.pending) resume(true)
    return true
  }
  // 發獎勵：藥水先進背包、再加經驗，各有收據。任何一步沒成就留著 pending，之後再補
  function resume(first = false) {
    if (!s.pending) return true
    if (readOnly || !writable()) return false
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
    announce,
    resume,
    view: () => ({ title: PRACTICE.title, state: s.done ? 'done' : s.on ? 'active' : 'hidden', pending: s.pending, parry: s.parry, dodge: s.dodge, need: PRACTICE.need, full: full(), xp: PRACTICE.xp, items: PRACTICE.items.map((x) => [...x]) }),
  }
}
