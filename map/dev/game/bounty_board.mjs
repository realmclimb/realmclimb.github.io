// 12-21 艾柏城委託板引擎（規格見 dev/docs/side/spec.md 第 6 節；卡片資料 bounty_board.json）。
// 板上固定 5 張、最多同時接 3 張、交件後原位補新卡；補卡用存檔裡的種子，重整後補到的卡一樣。
// 狩獵卡「保證交付素材」：每擊倒一隻目標野獸就算交付一份委託素材（不看掉落、不佔背包）；保底素材卡交件時另給一份實體素材。
// 不碰 DOM，可在 node 測試。存檔鍵 rc_bounty_<角色編號>。
//
// 事件：change、accepted {card,title}、abandoned {card}、progress {card,title,n,need,item}、ready {card,title}、
//       reward {card,title,xp,gold,items}（遊戲發獎勵；讀檔不會重送）、hint {text}、saveError {error}
export const VERSION = 1
// 12-21 製作人決定：每個角色每天最多交 5 張委託，台灣時間早上 05:00 重置（不看玩家電腦時區）。
// 做法：到上限就不能接新的、已經接的仍可交——接卡時「今天已交＋手上已接」不能超過 5，所以接到的一定交得掉，不會白跑。
export const DAILY_MAX = 5
// 台灣時間（UTC+8）早上 05:00 換日 → UTC 時間加 3 小時取日期
export const bountyDay = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10)
// 防回撥最多採用「比現在晚 2 天以內」的上次交件時間（12-21 審查 P2：避免電腦時間曾經跳到未來的玩家被鎖住）
export const SKEW_MAX = 2 * 86400e3

// 小型固定亂數（mulberry32）
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createBountyBoard(
  data,
  {
    key = 'rc_bounty',
    storage,
    onEvent,
    level = () => 1,
    mainDone = () => false,
    count = () => 0, // 背包裡某道具有幾個（交貨卡）
    // 入帳：一次寫入背包（扣交貨＋發金幣與保底素材），回傳 { ok, already }；收據 id 讓重開補領不會重複發
    pay = () => ({ ok: false }),
    // 經驗入帳：同一張收據編號，回傳 { ok, already }（經驗和收據同一次存檔，見 combat.js growExpOnce）
    payXp = () => ({ ok: true }),
    room = () => Infinity, // 背包還放得下幾個（保底素材交件前檢查）
    writable = () => true,
    seed = null,
    now = () => Date.now(), // 伺服器校正過的時間更好；沒有就用本機時間（日期一律換算成台灣時間）
  } = {},
) {
  const listeners = new Set(onEvent ? [onEvent] : [])
  const emit = (type, fields = {}) => {
    for (const fn of [...listeners]) fn({ type, ...fields })
  }
  const C = data.cards,
    SLOTS = data.slots ?? 5,
    MAX = data.maxActive ?? 3,
    DAILY = data.dailyMax ?? DAILY_MAX
  const fresh = () => ({
    version: VERSION,
    seed: Number.isInteger(seed) ? seed >>> 0 : (Math.random() * 2 ** 32) >>> 0,
    draws: 0,
    board: [],
    active: {},
    done: {},
    total: 0,
    daily: { day: '', n: 0, last: 0 }, // 今天（台灣時間 05:00 換日）已交幾張；last＝上次交件的時間（防本機時間往回撥）
  })
  let s = fresh(),
    error = null
  try {
    if (storage === undefined) storage = globalThis.localStorage
    const raw = storage?.getItem(key)
    if (raw) {
      const d = JSON.parse(raw)
      if (!d || d.version !== VERSION || !Array.isArray(d.board) || !d.active || typeof d.active !== 'object' || Array.isArray(d.active)) throw Error('委託紀錄格式不符')
      const out = fresh()
      out.seed = Number.isInteger(d.seed) ? d.seed >>> 0 : out.seed
      out.draws = Number.isInteger(d.draws) && d.draws >= 0 ? d.draws : 0
      out.total = Number.isInteger(d.total) && d.total >= 0 ? d.total : 0
      if (d.daily && typeof d.daily.day === 'string' && Number.isInteger(d.daily.n) && d.daily.n >= 0) out.daily = { day: d.daily.day, n: d.daily.n, last: Number.isFinite(d.daily.last) && d.daily.last > 0 ? d.daily.last : 0 }
      // 已經拿掉的卡、重複的卡直接丟掉，空位之後補
      for (const id of d.board.slice(0, SLOTS)) if (C[id] && !out.board.includes(id)) out.board.push(id)
      for (const [id, a] of Object.entries(d.active)) {
        if (!C[id] || !(out.board.includes(id) || C[id].pin) || !a || typeof a !== 'object') continue
        const need = C[id].goal.n
        // 採集、送貨、測繪存固定點位 ID（去重、只認這張卡的點），進度＝點數
        const ids = new Set((C[id].goal.points ?? []).map((p) => p.id))
        const got = Array.isArray(a.got) ? [...new Set(a.got.filter((i) => ids.has(i)))] : []
        const n = Math.max(0, Math.min(need, Number.isInteger(a.n) ? a.n : 0))
        out.active[id] = { n: C[id].goal.points ? Math.min(need, got.length) : n, got }
        if (Object.keys(out.active).length >= MAX) break
      }
      if (d.done && typeof d.done === 'object') for (const [id, k] of Object.entries(d.done)) if (C[id] && Number.isInteger(k) && k > 0) out.done[id] = k
      // 交件到一半（委託已結算、背包還沒確認入帳）：留著，等背包載好再補
      const p = d.payout
      if (p && typeof p.id === 'string' && C[p.card] && Array.isArray(p.items) && Array.isArray(p.remove)) out.payout = { id: p.id, card: p.card, xp: +p.xp || 0, gold: +p.gold || 0, items: p.items, remove: p.remove }
      s = out
    }
  } catch (e) {
    error = String(e)
    try {
      const raw = storage?.getItem(key)
      if (raw && !storage.getItem(key + '_bad')) storage.setItem(key + '_bad', raw)
    } catch (e2) {}
  }
  // 讀檔失敗：唯讀（不接、不交件、不寫回），避免蓋掉原紀錄或重領獎勵；原資料另存 <鍵>_bad
  const readOnly = !!error
  function save() {
    if (readOnly) return false
    try {
      storage?.setItem(key, JSON.stringify(s))
      return true
    } catch (e) {
      emit('saveError', { error: String(e) })
      emit('hint', { text: '委託進度存檔失敗（儲存空間不足？），這次的變動已還原。' })
      return false
    }
  }
  const reqOk = (id) => {
    const r = C[id].req || {}
    return !r.main || mainDone(r.main)
  }
  const fits = (id) => reqOk(id) && C[id].lv <= level() + 1
  const unlocked = () => {
    const r = data.board?.req || {}
    return !r.main || mainDone(r.main)
  }
  // 抽一張不在板上、不在 exclude 的卡：先抽符合等級的，沒有就拿解鎖了的最低等級卡
  function draw(exclude = []) {
    const free = Object.keys(C).filter((id) => !C[id].pin && !s.board.includes(id) && !exclude.includes(id) && reqOk(id))
    // 先抽等級剛好的（玩家等級 −2 到 +1），再放寬到不超過 +1，最後才拿最低等級的
    let pool = free.filter((id) => fits(id) && C[id].lv >= level() - 2)
    if (!pool.length) pool = free.filter(fits)
    if (!pool.length) {
      const low = Math.min(...free.map((id) => C[id].lv))
      pool = free.filter((id) => C[id].lv === low)
    }
    if (!pool.length) return null
    pool.sort()
    const r = rng(s.seed ^ Math.imul(s.draws + 1, 0x9e3779b9))
    s.draws++
    return pool[Math.floor(r() * pool.length)]
  }
  function fill(exclude) {
    let changed = false
    while (s.board.length < SLOTS) {
      const id = draw(exclude)
      if (!id) break
      s.board.push(id)
      changed = true
    }
    return changed
  }
  // 板上沒人接、已經太低等（低於玩家 3 級以上）或還沒解鎖的卡換掉
  function tidy() {
    if (!unlocked() || readOnly || !writable()) return false
    const before = JSON.stringify(s)
    let changed = fill()
    for (let i = 0; i < s.board.length; i++) {
      const id = s.board[i]
      if (s.active[id]) continue
      if (reqOk(id) && C[id].lv >= level() - 2) continue
      const next = draw([id])
      if (next && (C[next].lv > C[id].lv || !reqOk(id))) {
        s.board[i] = next
        changed = true
      }
    }
    if (changed && !save()) {
      s = JSON.parse(before)
      return false
    }
    return changed
  }

  const need = (id) => C[id].goal.n
  function progress(id) {
    const a = s.active[id]
    if (!a) return 0
    if (C[id].goal.kind === 'turnin') return Math.min(need(id), count(C[id].goal.id))
    return a.n
  }
  const isReady = (id) => !!s.active[id] && progress(id) >= need(id)
  function canWrite() {
    if (readOnly) {
      emit('hint', { text: '委託紀錄讀取失敗，為了保護存檔暫停委託板。請重新整理，或回報問題。' })
      return false
    }
    if (writable()) return true
    emit('hint', { text: '目前無法存檔，請回到使用中的分頁再處理委託。' })
    return false
  }

  // 固定卡（pin：第二幕兩張隱藏任務相關委託）解鎖後一直在板上，不靠隨機抽卡、不佔 5 張的位置
  const pinned = () => Object.keys(C).filter((id) => C[id].pin && reqOk(id))
  const onBoard = (id) => s.board.includes(id) || (!!C[id]?.pin && reqOk(id))
  // 今天已交幾張（換日後歸零）；「還能接」＝今天已交＋手上已接 < 每日上限
  // 防回撥（今晚先做的版本）：本機時間比上次交件還早，就當作還在上次交件那一刻——不會因為把日期往回撥再改回來而重新歸零。
  // 之後接上伺服器校時（見 spec 待辦）。
  // 12-21 審查 P2：上次交件時間比現在晚超過 2 天（玩家電腦時間曾經跳到未來、交了件之後改回正確時間）就不採用，
  // 不然每日上限會一直停在那個未來的日子，直到真實時間追上（錯成明年＝鎖一年）。往回撥 2 天以內照樣擋得住。
  const clock = () => {
    const t = now(),
      last = s.daily.last || 0
    return last > t && last - t <= SKEW_MAX ? last : t
  }
  const todayDone = () => (s.daily.day === bountyDay(clock()) ? s.daily.n : 0)
  const canAcceptToday = () => todayDone() + Object.keys(s.active).length < DAILY
  function dailyHint() {
    const left = DAILY - todayDone()
    return left <= 0 ? '今天的委託都交完了，明天早上 5 點再來。' : '今天還能交 ' + left + ' 張，手上已接的交完就到上限了；明天早上 5 點重置。'
  }
  function accept(id) {
    if (!unlocked() || !onBoard(id) || s.active[id] || !C[id] || !reqOk(id)) return false
    if (Object.keys(s.active).length >= MAX) {
      emit('hint', { text: '最多同時接 ' + MAX + ' 張委託，先完成或放棄一張。' })
      return false
    }
    if (!canAcceptToday()) {
      emit('hint', { text: dailyHint() })
      return false
    }
    if (!canWrite()) return false
    s.active[id] = { n: 0, got: [] }
    if (!save()) {
      delete s.active[id]
      return false
    }
    emit('accepted', { card: id, title: C[id].title })
    emit('change')
    return true
  }
  function abandon(id) {
    if (!s.active[id] || !canWrite()) return false
    const keep = s.active[id]
    delete s.active[id]
    if (!save()) {
      s.active[id] = keep
      return false
    }
    emit('abandoned', { card: id, title: C[id].title })
    emit('change')
    return true
  }
  // 進度 +k（採集點 pid 一起記）：先確認可寫入，存檔失敗時數量和採集點一起還原
  let warned = 0
  function bump(id, k = 1, pid = null) {
    if (readOnly) return false
    if (!writable()) {
      // 擊殺、採集是連續發生的，提示 10 秒最多一次
      if (Date.now() - warned > 10000) {
        warned = Date.now()
        emit('hint', { text: '這個分頁目前無法存檔，委託進度沒有記下。請回到使用中的分頁。' })
      }
      return false
    }
    const a = s.active[id]
    const before = { n: a.n, got: [...a.got] }
    a.n = Math.min(need(id), a.n + k)
    if (pid !== null && !a.got.includes(pid)) a.got.push(pid)
    if (a.n === before.n) {
      a.got = before.got
      return false
    }
    if (!save()) {
      a.n = before.n
      a.got = before.got
      emit('change')
      return false
    }
    const g = C[id].goal
    emit('progress', { card: id, title: C[id].title, n: a.n, need: g.n, item: g.item })
    if (a.n >= g.n) emit('ready', { card: id, title: C[id].title })
    emit('change')
    return true
  }
  // 擊倒（遊戲只把本機有參戰資格的擊殺傳進來）：area＝死在哪一區
  function kill(sp, area) {
    let hit = false
    for (const id of Object.keys(s.active)) {
      const g = C[id].goal
      if (g.kind !== 'kill' || g.sp !== sp || (g.area && g.area !== area)) continue
      if (s.active[id].n >= g.n) continue
      hit = bump(id) || hit
    }
    return hit
  }
  // 採集點、送貨點、測繪點（點位 ID）：每一點只算一次
  function reach(id, pid) {
    const a = s.active[id],
      g = C[id]?.goal
    if (readOnly || !a || !g?.points || !g.points.some((p) => p.id === pid) || a.got.includes(pid) || a.n >= g.n) return false
    return bump(id, 1, pid)
  }
  // 交件＝一筆交易（Astra 複審 #318）：
  //   1. 先檢查（可寫入、背包空間、交貨數量）
  //   2. 委託結算＋「待入帳」紀錄一起存檔（存不進去就什麼都不改）
  //   3. 背包一次寫入：扣交貨、發金幣與保底素材、記收據（pay）
  //   4. 背包寫入失敗：委託還原成交件前；若連還原都存不進去，待入帳紀錄留著，重開時補領（收據保證只入帳一次）
  //   5. 背包寫入成功後發經驗（經驗也有同一張收據）；經驗沒入帳就留著待入帳，重開補發
  //   6. 背包、經驗都入帳了才清掉待入帳（reward 事件只給畫面提示）
  function claim(id) {
    if (s.payout && !resume()) return false
    if (!isReady(id) || !canWrite()) return false
    const card = C[id],
      g = card.goal
    for (const [item, k] of card.bonus || []) {
      if (room(item) < k) {
        emit('hint', { text: '背包放不下這張委託的獎勵，先騰出空間再交件。' })
        return false
      }
    }
    if (g.kind === 'turnin' && count(g.id) < g.n) {
      emit('hint', { text: g.item + '不夠，還差 ' + Math.max(0, g.n - count(g.id)) + ' 個。' })
      return false
    }
    const before = JSON.stringify(s)
    const slot = s.board.indexOf(id)
    delete s.active[id]
    // 每張卡的交件次數（隱藏任務委託路「第 3／5 次」看這個）照原本算，不受每日上限影響
    s.done[id] = (s.done[id] || 0) + 1
    s.total++
    const t = clock()
    const day = bountyDay(t)
    s.daily = { day, n: (s.daily.day === day ? s.daily.n : 0) + 1, last: t }
    // 原位補新卡（不補剛交的這張，也不會跟板上重複）；固定卡留在板上，不用補
    if (slot >= 0) {
      const next = draw([id])
      if (next) s.board[slot] = next
      else s.board.splice(slot, 1)
    }
    s.payout = { id: 'bty:' + s.seed.toString(36) + ':' + s.total + ':' + id, card: id, xp: card.xp || 0, gold: card.gold || 0, items: (card.bonus || []).map((x) => [...x]), remove: g.kind === 'turnin' ? [[g.id, g.n]] : [] }
    if (!save()) {
      s = JSON.parse(before)
      emit('change')
      return false
    }
    const r = pay(s.payout)
    if (!r?.ok) {
      s = JSON.parse(before)
      save()
      emit('hint', { text: '交件失敗：背包存檔失敗，材料和委託都已還原，請再試一次。' })
      emit('change')
      return false
    }
    return finish(r)
  }
  function finish(r) {
    const p = s.payout
    const x = payXp(p)
    if (!x?.ok) {
      // 背包入帳了、經驗還沒：待入帳留著，之後補發經驗（收據保證只發一次）
      emit('reward', { card: p.card, title: C[p.card].title, xp: 0, gold: r.already ? 0 : p.gold, items: r.already ? [] : p.items.map((y) => [...y]), paid: true, xpPending: true })
      emit('hint', { text: '經驗還沒存進去，稍後會自動補上。' })
      emit('change')
      return true
    }
    s.payout = null
    save()
    emit('reward', { card: p.card, title: C[p.card].title, xp: x.already ? 0 : p.xp, gold: r.already ? 0 : p.gold, items: r.already ? [] : p.items.map((y) => [...y]), paid: true, again: !!(r.already || x.already) })
    emit('change')
    return true
  }
  // 重開補領：背包收據、經驗收據缺哪個補哪個，各只補一次；唯讀分頁不補
  function resume() {
    if (!s.payout) return true
    if (readOnly || !writable()) return false
    const r = pay(s.payout)
    if (!r?.ok) return false
    return finish(r) && !s.payout
  }
  function points() {
    const out = []
    for (const id of Object.keys(s.active)) {
      const g = C[id].goal
      if (!g.points) continue
      for (const p of g.points) {
        if (s.active[id].got.includes(p.id)) continue
        out.push({ card: id, id: p.id, kind: g.kind, x: p.x, y: p.y, name: p.name || g.item, item: g.item, verb: g.verb || '', r: g.kind === 'survey' ? 4 : 2.4 })
      }
    }
    return out
  }
  function cardView(id) {
    const c = C[id],
      a = s.active[id]
    return {
      id,
      ...c,
      typeName: data.types?.[c.type]?.name ?? c.type,
      color: data.types?.[c.type]?.color,
      state: !a ? 'open' : isReady(id) ? 'ready' : 'active',
      n: progress(id),
      need: need(id),
      done: s.done[id] || 0,
      locked: !reqOk(id),
    }
  }
  function view() {
    return {
      unlocked: unlocked(),
      board: [...s.board, ...pinned().filter((id) => !s.board.includes(id))].map(cardView),
      active: Object.keys(s.active).map(cardView),
      count: Object.keys(s.active).length,
      max: MAX,
      readOnly,
      total: s.total,
      error,
      // 每日上限：done 今天已交、left 還能交、accept 還能不能接新的、note 給畫面顯示的說明
      daily: { max: DAILY, done: todayDone(), left: Math.max(0, DAILY - todayDone()), accept: canAcceptToday(), note: canAcceptToday() ? '' : dailyHint() },
    }
  }
  // 解鎖後第一次看板子才補卡（讀檔時已解鎖也補）
  if (unlocked() && s.board.length < SLOTS && fill()) save()
  const point = (id, pid) => C[id]?.goal.points?.find((p) => p.id === pid) ?? null
  return {
    data,
    view,
    accept,
    abandon,
    claim,
    kill,
    reach,
    points,
    tidy,
    unlocked,
    ready: isReady,
    point,
    resume,
    pendingPayout: () => (s.payout ? { ...s.payout } : null),
    card: (id) => (C[id] ? cardView(id) : null),
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
