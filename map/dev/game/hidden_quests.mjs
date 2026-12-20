// 12-21 隱藏與稀有任務引擎（〈最後一班渡船〉〈第八盞燈〉〈舊郵筒裡的第二封信〉；規格 dev/docs/hidden/spec.md）。
// 只管「行為條件」與任務步驟；機率與名額由伺服器（hidden_try）判定，這裡在條件達成時回傳 { roll: 任務 }，
// 遊戲問完伺服器再呼叫 rolled(任務, 結果)。不碰 DOM，可在 node 測試。存檔鍵 rc_hidden_<角色編號>。
//
// 時間：遊戲沒有晝夜，看「玩家電腦時間」：夜晚 19:00～05:00、深夜 22:00～02:00；一天以早上 05:00 換日。
// 潮汐沿用遊戲的 tideNow()（全服同一時間同一潮位），一輪 8 分鐘。
export const VERSION = 1
export const TIDE_MS = 480000
const pad = (n) => String(n).padStart(2, '0')
// 早上 05:00 換日（本機時間）
export function dayKey(ms) {
  const d = new Date(ms - 5 * 3600e3)
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
export const isNight = (ms) => {
  const h = new Date(ms).getHours()
  return h >= 19 || h < 5
}
export const isDeep = (ms) => {
  const h = new Date(ms).getHours()
  return h >= 22 || h < 2
}
// 一天中的第幾分鐘（本機時間）
const minuteOf = (ms) => {
  const d = new Date(ms)
  return d.getHours() * 60 + d.getMinutes()
}
// 兩個時刻在一天中相差幾分鐘（跨午夜取短的那邊）
export function clockGap(a, b) {
  const g = Math.abs(minuteOf(a) - minuteOf(b))
  return Math.min(g, 1440 - g)
}
// 示範模式只在本機、預覽站（*.realmclimb.pages.dev，不含正式站 realmclimb.pages.dev）或開發模式生效
export function demoAllowed(host, dev = false) {
  if (dev) return true
  host = String(host || '').toLowerCase()
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return true
  return host.endsWith('.realmclimb.pages.dev')
}

const IDS = ['ferry', 'eighth', 'letter']
export function createHidden(data, { key = 'rc_hidden', storage, onEvent, now = Date.now, mainDone = () => false, tide = () => 'mid', writable = () => true, demo = false } = {}) {
  const listeners = new Set(onEvent ? [onEvent] : [])
  const emit = (type, f = {}) => {
    for (const fn of [...listeners]) fn({ type, ...f })
  }
  const Q = data.quests
  const fresh = () => ({
    version: VERSION,
    ferry: { fed: [], rolled: '' },
    eighth: { rolled: '', armed: '' },
    letter: { posted: 0, rolled: '' },
    active: {},
    done: {},
    full: {},
    pending: [],
  })
  let s = fresh(),
    error = null
  try {
    if (storage === undefined) storage = globalThis.localStorage
    const raw = storage?.getItem(key)
    if (raw) {
      const d = JSON.parse(raw)
      if (!d || d.version !== VERSION) throw Error('隱藏任務紀錄格式不符')
      const out = fresh()
      const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0)
      out.ferry.fed = Array.isArray(d.ferry?.fed) ? d.ferry.fed.filter((t) => num(t)).slice(-3) : []
      for (const id of IDS) {
        if (typeof d[id]?.rolled === 'string') out[id].rolled = d[id].rolled
        if (d.done?.[id]) out.done[id] = num(d.done[id]) || 1
        const st = d.active?.[id]
        if (Number.isInteger(st) && st >= 0 && st < Q[id].steps.length && !out.done[id]) out.active[id] = st
        if (Array.isArray(d.full?.[id])) out.full[id] = d.full[id].filter((x) => typeof x === 'string').slice(0, 5)
      }
      if (typeof d.eighth?.armed === 'string') out.eighth.armed = d.eighth.armed
      out.letter.posted = num(d.letter?.posted)
      if (Array.isArray(d.pending)) out.pending = d.pending.filter((p) => p && ['title', 'cosmetic', 'item'].includes(p.kind) && typeof p.id === 'string')
      s = out
    }
  } catch (e) {
    error = String(e)
    try {
      const raw = storage?.getItem(key)
      if (raw && !storage.getItem(key + '_bad')) storage.setItem(key + '_bad', raw)
    } catch (e2) {}
  }
  const readOnly = !!error
  // 改動一律「先檢查寫入權 → 改 → 存 → 失敗就還原」
  function commit(change) {
    if (readOnly) {
      emit('hint', { text: '隱藏任務紀錄讀取失敗，為了保護存檔暫停。請重新整理，或回報問題。' })
      return false
    }
    if (!writable()) {
      emit('hint', { text: '這個分頁目前無法存檔，請回到使用中的分頁。' })
      return false
    }
    const before = JSON.stringify(s)
    change()
    try {
      storage?.setItem(key, JSON.stringify(s))
      return true
    } catch (e) {
      s = JSON.parse(before)
      emit('hint', { text: '隱藏任務存檔失敗，這次的動作已還原。' })
      return false
    }
  }
  const open = (id) => demo || !Q[id].unlock?.main || mainDone(Q[id].unlock.main)
  const today = () => dayKey(now())
  const lines = (id, who) => Q[id].clues?.[who] ?? null

  // ---------- 任務步驟 ----------
  let dialog = null
  function current(id) {
    const st = s.active[id]
    return st === undefined ? null : Q[id].steps[st]
  }
  function show(id) {
    const st = current(id)
    dialog = { quest: id, step: s.active[id], speaker: st.speaker ?? data.targets[st.target]?.name ?? Q[id].title, title: Q[id].title, lines: [...st.lines], last: s.active[id] === Q[id].steps.length - 1 }
    for (const ev of st.show ?? []) emit('playEvent', { quest: id, id: ev })
    emit('dialog', { dialog })
    return true
  }
  function start(id) {
    if (s.done[id] || s.active[id] !== undefined) return false
    if (!commit(() => (s.active[id] = 0))) return false
    emit('started', { quest: id, title: Q[id].title })
    emit('change')
    // 有開場白的（第八盞燈：繩梯垂下來）先說一段，第一步要自己走過去
    if (Q[id].intro) {
      emit('say', { quest: id, speaker: Q[id].title, lines: [...Q[id].intro] })
      return true
    }
    return show(id)
  }
  // 對話看完：推進一步；最後一步完成時把獎勵放進待發清單（遊戲發完再 settle）
  function confirm() {
    if (!dialog) return false
    const id = dialog.quest,
      st = current(id)
    if (!st || s.active[id] !== dialog.step) {
      dialog = null
      return false
    }
    const last = s.active[id] === Q[id].steps.length - 1
    const ok = commit(() => {
      if (last) {
        delete s.active[id]
        s.done[id] = now()
        const r = Q[id].reward
        if (r.title) s.pending.push({ kind: 'title', id: r.title })
        if (r.cosmetic) s.pending.push({ kind: 'cosmetic', id: r.cosmetic })
        if (r.item) s.pending.push({ kind: 'item', id: r.item })
      } else s.active[id]++
    })
    dialog = null
    if (!ok) return false
    for (const ev of st.events ?? []) emit('playEvent', { quest: id, id: ev })
    if (last) emit('completed', { quest: id, title: Q[id].title, reward: { ...Q[id].reward } })
    emit('change')
    return true
  }
  function cancel() {
    dialog = null
    return true
  }
  // 自動步驟（過河、登上鐘樓之後）：遊戲做完轉場再呼叫
  function pulse() {
    if (dialog) return false
    for (const id of IDS) if (current(id)?.on === 'auto') return show(id)
    return false
  }

  // ---------- 名額回報 ----------
  const FAIL = { lose: (id) => Q[id].fail }
  // 伺服器結果：win 擲中開始任務／lose 沒中／full 名額滿（附完成者名字）／rolled 今天擲過／owned 已拿過／auth 未登入／error 連不上
  function rolled(id, res = {}, path = 'explore') {
    const r = res.result
    if (r === 'error' || r === 'auth' || r === 'bad') {
      emit('say', { quest: id, lines: [r === 'auth' ? '（要用 Google 登入才能參加隱藏任務的名額。）' : '（連不上伺服器，等一下再試試。）'] })
      return false
    }
    if (r === 'full') {
      commit(() => (s.full[id] = (res.names || []).slice(0, 5)))
      emit('say', { quest: id, lines: traceLines(id) })
      return false
    }
    if (r === 'owned') {
      emit('say', { quest: id, lines: ['（你已經拿過這個名額了。）'] })
      return false
    }
    const day = today()
    if (r === 'rolled' || r === 'lose') {
      commit(() => {
        s[id].rolled = day
        // 沒中：渡船要再放一次食物，郵筒要再投一封空白信
        if (r === 'lose' && id === 'ferry' && path === 'explore') s.ferry.fed = s.ferry.fed.slice(0, 2)
        if (r === 'lose' && id === 'letter') s.letter.posted = 0
      })
      emit('say', { quest: id, lines: [r === 'lose' ? FAIL.lose(id) : '今天這裡已經沒有動靜了。明天再來吧。'] })
      return false
    }
    if (r === 'win') {
      commit(() => (s[id].rolled = day))
      // 第八盞燈的委託路：擲中後當晚到鐘樓下打三下燈號才開始
      if (id === 'eighth' && path === 'bounty') {
        commit(() => (s.eighth.armed = day))
        emit('say', { quest: id, speaker: '博特', lines: [Q.eighth.armed] })
        return true
      }
      if (id === 'ferry' && path === 'bounty') emit('say', { quest: id, speaker: '蜜拉', lines: ['老人家說，今天魚簍是滿的……可是沒人放過東西。'] })
      return start(id)
    }
    return false
  }
  function traceLines(id) {
    const names = s.full[id] || []
    const q = Q[id]
    if (id === 'letter') return [q.trace + (names[0] || '某人') + '取走。」']
    return [q.trace + (names.length ? names.join('、') : '……') + '。']
  }
  const canRoll = (id) => s[id].rolled !== today() && !s.done[id] && s.active[id] === undefined

  // ---------- 〈最後一班渡船〉 ----------
  // 空魚簍：放食物三次，每次隔一輪潮汐（8 分鐘）。food()＝背包有沒有食物；take()＝扣一份（存檔成功後才扣）
  function basket(food = () => false, take = () => false) {
    const id = 'ferry'
    if (!open(id)) return { lines: ['一個沒人用的空魚簍，竹條都褪成灰白色了。'] }
    if (s.done[id]) return { lines: ['空魚簍靜靜掛在木樁上。'] }
    const fed = s.ferry.fed
    if (fed.length >= 3) return { lines: ['魚簍裡的東西還在。', '退潮的時候，去舊碼頭底下的石台看看。'] }
    const last = fed[fed.length - 1] || 0
    if (last && now() - last < TIDE_MS) return { lines: ['上一份還在魚簍裡。等潮水轉一輪再來放吧。'] }
    if (!food()) return { lines: ['空魚簍。好像該放點吃的進去（獸肉就行）。'] }
    if (!commit(() => fed.push(now()))) return { lines: [] }
    if (!take()) {
      commit(() => fed.pop())
      return { lines: ['（背包裡的食物沒扣到，再試一次。）'] }
    }
    emit('change')
    return { lines: ['你把一塊獸肉放進空魚簍。（' + fed.length + ' / 3）'], fed: fed.length }
  }
  // 石台：退潮時站上去（遊戲在走進範圍時呼叫）
  function stone() {
    const id = 'ferry'
    if (!open(id) || s.done[id] || s.active[id] !== undefined) return null
    if (s.ferry.fed.length < 3 || tide() !== 'low') return null
    if (s.full[id]) return { lines: traceLines(id) }
    if (!canRoll(id)) return null
    return { roll: id, path: 'explore' }
  }
  // 委託路：同一張委託交件到第 N 次起，每次交件擲一次（每天最多一次）
  function bounty(card, count) {
    for (const id of ['ferry', 'eighth']) {
      const c = Q[id].card
      if (!c || c.id !== card || count < c.from || !open(id) || !canRoll(id)) continue
      if (s.full[id]) return null
      return { roll: id, path: 'bounty' }
    }
    return null
  }

  // ---------- 〈第八盞燈〉 ----------
  // 鐘樓下的潮燈：夜晚 5 秒內互動三次 → 燈一定閃三下回應 → 擲（委託路擲中過的當晚直接開始）
  let presses = []
  function lamp() {
    const id = 'eighth',
      t = now()
    if (!open(id)) return { lines: ['鐘樓下的潮燈亮著，燈罩擦得很乾淨。'] }
    if (s.done[id]) return { lines: ['鐘樓下的潮燈亮著。你知道繩梯在哪。'], climb: true }
    presses = presses.filter((p) => t - p < 5000)
    presses.push(t)
    if (presses.length < 3) return { lines: [], press: presses.length }
    presses = []
    if (!isNight(t)) return { lines: ['燈閃了三下，可是天太亮了，看不清楚有沒有回應。'], flash: true }
    if (s.eighth.armed === today()) {
      start(id)
      return { flash: true, lines: [] }
    }
    if (s.full[id]) return { flash: true, lines: traceLines(id) }
    if (!canRoll(id)) return { flash: true, lines: [Q[id].fail] }
    return { flash: true, roll: id, path: 'explore' }
  }

  // ---------- 〈舊郵筒裡的第二封信〉 ----------
  // paper()＝背包有沒有空白信紙；take()＝扣一張
  function mailbox(paper = () => false, take = () => false) {
    const id = 'letter',
      t = now()
    if (!open(id) || s.done[id]) return null
    if (s.full[id]) return { lines: traceLines(id) }
    const posted = s.letter.posted
    if (posted) {
      if (dayKey(t) === dayKey(posted)) return { lines: ['信還在第二格裡。明天同一個時候再來看看。'] }
      if (clockGap(t, posted) > 60) return { lines: ['第二格的鎖紋絲不動。也許要在投信的那個時候來。'] }
      if (!canRoll(id)) return { lines: ['今天這裡已經沒有動靜了。明天再來吧。'] }
      return { roll: id, path: 'explore' }
    }
    if (!paper()) return null
    if (!isDeep(t)) return { lines: [...lines(id, 'letter_box'), '投信口的第二道縫卡得死緊。也許要等很深的夜裡。'] }
    if (!commit(() => (s.letter.posted = t))) return { lines: [] }
    if (!take()) {
      commit(() => (s.letter.posted = 0))
      return { lines: ['（信紙沒扣到，再試一次。）'] }
    }
    emit('change')
    return { lines: ['你把空白信紙投進郵筒。', '信沒有落進平常那一格——「喀」的一聲，落進了第二格。'] }
  }

  // ---------- 一般互動：任務步驟、線索 ----------
  function interact(target) {
    for (const id of IDS) {
      const st = current(id)
      if (st && st.on !== 'auto' && st.target === target && !dialog) return show(id)
    }
    return false
  }
  // 地圖上要登記的互動點（任務步驟、線索、觸發物件）
  function points() {
    const out = []
    const add = (target, kind, quest) => out.push({ ...data.targets[target], target, kind, quest })
    for (const id of IDS) {
      const st = current(id)
      if (st && st.on !== 'auto') add(st.target, 'step', id)
    }
    if (open('ferry') && !s.done.ferry) {
      add('ferry_basket', 'basket', 'ferry')
      add('ferry_post', 'clue', 'ferry')
      add('ferry_old', 'clue', 'ferry')
    }
    if (open('eighth')) {
      add('eighth_lamp', 'lamp', 'eighth')
      add('eighth_mark', 'clue', 'eighth')
    }
    if (open('letter') && !s.done.letter) add('letter_box', 'mailbox', 'letter')
    // 同一個點只登記一次（任務步驟優先）
    const seen = new Set()
    return out.filter((p) => !seen.has(p.target) && seen.add(p.target))
  }
  function clue(target) {
    for (const id of IDS) {
      const l = lines(id, target)
      if (l && open(id)) return { quest: id, lines: [...l] }
    }
    return null
  }
  // 獎勵待發清單：遊戲每發成功一項就 settle 掉
  function settle(kind, id) {
    const i = s.pending.findIndex((p) => p.kind === kind && p.id === id)
    if (i < 0) return false
    return commit(() => s.pending.splice(i, 1))
  }
  return {
    data,
    open,
    basket,
    stone,
    bounty,
    lamp,
    mailbox,
    interact,
    points,
    clue,
    rolled,
    start,
    confirm,
    cancel,
    pulse,
    settle,
    traceLines,
    get dialog() {
      return dialog
    },
    pending: () => s.pending.map((p) => ({ ...p })),
    state: () => JSON.parse(JSON.stringify(s)),
    status(id) {
      return s.done[id] ? 'done' : s.active[id] !== undefined ? 'active' : open(id) ? 'open' : 'locked'
    },
    step: (id) => s.active[id],
    readOnly,
    error,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
