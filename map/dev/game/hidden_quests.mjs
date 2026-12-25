// 12-21 隱藏與稀有任務引擎（〈最後一班渡船〉〈第八盞燈〉〈舊郵筒裡的第二封信〉；規格 dev/docs/hidden/spec.md）。
// 只管「行為條件」與任務步驟；機率與名額由伺服器（hidden_try）判定，這裡在條件達成時回傳 { roll: 任務 }，
// 遊戲問完伺服器再呼叫 rolled(任務, 結果)。不碰 DOM，可在 node 測試。存檔鍵 rc_hidden_<角色編號>。
//
// 時間（design.md 第零節，12-21 依 Astra 審查）：一律用「伺服器提供的台灣時間」（遊戲把伺服器時鐘差傳進 now()），改電腦時間沒有用：
//   夜晚用共用遊戲時鐘；一天以台灣時間早上 05:00 換日；郵筒要「雨夜」＝夜晚且天氣排程這一刻是小雨（weather.mjs，伺服器同一公式核對）；
//   投信後 23～25 小時內回來（用時間差判定）。潮汐沿用遊戲的 tideNow()（全服同一時間同一潮位），一輪 8 分鐘。
import { gameTimeAt } from './gametime.mjs'
export const VERSION = 1
export const TIDE_MS = 480000
const TW = 8 * 3600e3
// 台灣時間 05:00 換日（跟 SQL 的 ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date 一樣）
export const dayKey = (ms) => new Date(ms + TW - 5 * 3600e3).toISOString().slice(0, 10)
export const hourTW = (ms) => new Date(ms + TW).getUTCHours()
export const isNight = (ms) => gameTimeAt(ms).night
export const LETTER_MIN = 23 * 3600e3,
  LETTER_MAX = 25 * 3600e3
// 示範模式只在本機（localhost、127.0.0.1）與預覽站（preview.realmclimb.pages.dev）生效。
// 12-21 Astra 複驗 e74784f P1-1：?dev（開發參數）不再放行——正式網域加 ?dev&hiddendemo 也一律不進示範模式。
export const DEMO_HOSTS = new Set(['localhost', '127.0.0.1', 'preview.realmclimb.pages.dev'])
export function demoAllowed(host) {
  return DEMO_HOSTS.has(String(host || '').toLowerCase())
}

const IDS = ['ferry', 'eighth', 'letter']
// v8：伺服器回 busy（名額都有人保留中、還沒有人做完）時的說明
export const NEED_LOGIN = '（這裡好像有什麼……要先登入（訪客或 Google 帳號都可以）才能參加隱藏任務的限量名額。請重新整理後再試。）'
export const BUSY = '（這個隱藏任務的名額現在都有人保留著，還沒有人做完。保留的人 48 小時內沒做完，名額會放回來——改天再來試試。）'
// alive()：這個遊戲實例還有效（未銷毀、角色一致、分頁可寫入）；失效時任何寫入都安靜拒絕（P2-3）
export function createHidden(data, { ownsPermanent = null, key = 'rc_hidden', storage, onEvent, now = Date.now, mainDone = () => false, tide = () => 'mid', rain = () => false, writable = () => true, demo = false, enabled = () => true, alive = () => true } = {}) {
  const listeners = new Set(onEvent ? [onEvent] : [])
  const emit = (type, f = {}) => {
    for (const fn of [...listeners]) fn({ type, ...f })
  }
  const Q = data.quests
  const validPart = (quest, kind) => IDS.includes(quest) && ['title','cosmetic','item'].includes(kind) && !!Q[quest].reward[kind]
  const fresh = () => ({
    version: VERSION,
    ferry: { fed: [], rolled: '' },
    eighth: { rolled: '', armed: '' },
    letter: { posted: 0, rolled: '' },
    active: {},
    done: {},
    full: {},
    pending: [],
    ok: {}, // 伺服器確認完成（hidden_finish 回 done）才發獎；示範模式直接算
    res: {}, // 伺服器這次保留的編號（hidden_try 回 win／held 時給）；進度、完成、領獎都要帶
    granted: [], // 已經發到這個角色身上的獎勵（kind:id），重連補發不重發（P1-3）
    acks: [], // 已發、還沒得到伺服器確認的領獎記號 { quest, kind }；ACK 成功才拿掉（P1-3）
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
      for (const id of IDS) if (d.ok?.[id]) out.ok[id] = true
      for (const id of IDS) if (typeof d.res?.[id] === 'string') out.res[id] = d.res[id]
      if (Array.isArray(d.pending)) out.pending = d.pending.filter((p) => p && validPart(p.quest, p.kind) && p.id === Q[p.quest].reward[p.kind])
      if (Array.isArray(d.granted)) out.granted = d.granted.filter((g) => typeof g === 'string')
      if (Array.isArray(d.acks)) out.acks = d.acks.filter((a) => a && validPart(a.quest, a.kind))
      s = out
    }
  } catch (e) {
    error = String(e)
    try {
      const raw = storage?.getItem(key)
      // 失效實例（換角、分頁被接管、已銷毀）不寫壞檔備份
      if (raw && alive() && !storage.getItem(key + '_bad')) storage.setItem(key + '_bad', raw)
    } catch (e2) {}
  }
  const readOnly = !!error
  // 改動一律「先檢查寫入權 → 改 → 存 → 失敗就還原」
  function commit(change) {
    if (!alive()) return false // 實例已失效（換角、分頁被接管、已銷毀）：不寫、不提示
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
  // P1-4：伺服器沒有隱藏任務（沒建表、沒部署函式）或還沒確認可用：互動點、線索、資源消耗、擲骰一律停用（示範模式不受影響）
  const on = () => demo || !!enabled()
  // 第二輪 P1-1：這次開遊戲以來，伺服器確認過「目前角色」有領獎資格的任務（hidden_status 的權威清單、或 hidden_finish 回 done）。
  // 正常模式只發這些任務的待發獎勵；舊存檔留下的待發紀錄在伺服器確認前一律不發。示範模式不連伺服器，全部可發。
  const confirmed = new Map()
  let resync = false // 上一次同步有寫不進存檔的（要再同步一次）
  const mayGrant = (quest) => demo || confirmed.has(quest)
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
        for (const [kind, rid] of [['title', r.title], ['cosmetic', r.cosmetic], ['item', r.item]])
          if (rid && !s.pending.some((p) => p.kind === kind && p.id === rid)) s.pending.push({ kind, id: rid, quest: id })
        if (demo) s.ok[id] = true
      } else s.active[id]++
    })
    dialog = null
    if (!ok) return false
    for (const ev of st.events ?? []) emit('playEvent', { quest: id, id: ev, target: st.target })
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
  // 12-21 製作人：維持機率，但要讓玩家知道「方法對了，只是今天沒有」（不是線索錯了）
  //   lose：做到條件但今天沒中（委託路另用 failBounty）；again：今天已經試過（跟擲骰同一個日界，台灣時間 05:00 換日）
  const FAIL = { lose: (id, path) => (path === 'bounty' && Q[id].failBounty) || Q[id].fail, again: (id) => Q[id].again || '今天這裡已經沒有動靜了。明天再來吧。' }
  // 伺服器結果：win 擲中開始任務／lose 沒中／full 名額滿（附完成者名字）／rolled 今天擲過／owned 已拿過／auth 未登入／error 連不上
  //   v6：char_taken 角色登記在別的帳號／not_bound 角色沒登記（前端已先登記再重送，還是這樣就當連不上）
  function rolled(id, res = {}, path = 'explore') {
    const r = res.result
    if (r === 'not_night') {
      emit('say', { quest: id, lines: ['燈閃了三下。白天太亮了，什麼也看不清楚，晚上再來看看吧。'] })
      return false
    }
    // v6：登記後重送仍是 not_bound（伺服器不一致）當作連線錯誤
    if (r === 'error' || r === 'auth' || r === 'need_google' || r === 'bad' || r === 'not_bound') {
      // v8（審查 P3）：v7 起訪客也能擲骰，hidden_try 回 need_google 只剩「完全沒登入」（連訪客身分都沒有），不能再說「要先綁定 Google」
      emit('say', { quest: id, lines: [r === 'need_google' || r === 'auth' ? NEED_LOGIN : '（連不上伺服器，等一下再試試。）'] })
      return false
    }
    // v7：訪客（沒綁 Google）每天同一個網路的嘗試次數有上限
    if (r === 'guest_limit') {
      emit('say', { quest: id, lines: ['（這個網路今天的訪客嘗試次數用完了。綁定 Google 帳號就不受這個限制，或明天再來。）'] })
      return false
    }
    if (r === 'char_taken') {
      emit('say', { quest: id, lines: ['（這個角色登記在別的帳號下，不能參加隱藏任務的限量名額。）'] })
      return false
    }
    if (r === 'other_char') {
      emit('say', { quest: id, lines: ['（這個帳號的另一個角色已經拿到這個隱藏任務的名額了；一個帳號只能有一個角色參加。）'] })
      return false
    }
    if (r === 'not_ready') {
      emit('say', { quest: id, lines: ['第二格的鎖紋絲不動。也許要在投信後差不多一天的時候再來。'] })
      return false
    }
    // 伺服器說已經擲中、保留中：接著做（斷線、關遊戲回來）
    if (r === 'held') {
      if (res.res_id) commit(() => (s.res[id] = res.res_id))
      return resumeHeld(id, res.progress?.step ?? 0)
    }
    if (r === 'owned') {
      if (!s.done[id]) commit(() => (s.done[id] = now()))
      emit('say', { quest: id, lines: ['（你已經完成過這個隱藏任務了。）'] })
      return false
    }
    // v8（12-21 審查 P2）：沒有空位、但還有人保留中（還沒做完）＝名額還沒滿。只說明，不記「名額已滿」、不記今天擲過
    //   （保留的人 48 小時內沒做完，名額會放回；原本回 full 會讓這個角色永遠看到「已經有人做到了」、再也不擲）
    if (r === 'busy') {
      emit('say', { quest: id, lines: [Q[id].busy || BUSY] })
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
    if (r === 'lose' && res.again) {
      commit(() => (s[id].rolled = day))
      emit('say', { quest: id, lines: [FAIL.again(id)] })
      return false
    }
    if (r === 'rolled' || r === 'lose') {
      commit(() => {
        s[id].rolled = day
        // 沒中：渡船要再放一次食物，郵筒要再投一封空白信
        if (r === 'lose' && id === 'ferry' && path === 'explore') s.ferry.fed = s.ferry.fed.slice(0, 2)
        if (r === 'lose' && id === 'letter') s.letter.posted = 0
        if (id === 'letter') s.letter.posted = 0
      })
      // 沒中：先給一點很淡的「差一點」氣氛（遊戲端演出），再說明方法對了、只是今天沒有
      if (r === 'lose') emit('near', { quest: id, path })
      emit('say', { quest: id, lines: [r === 'lose' ? FAIL.lose(id, path) : FAIL.again(id)] })
      return false
    }
    if (r === 'win') {
      commit(() => {
        s[id].rolled = day
        if (res.res_id) s.res[id] = res.res_id
        if (id === 'letter') s.letter.posted = 0
      })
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
  // 伺服器保留中的名額：本機沒有進度就從伺服器記的步驟接著做
  function resumeHeld(id, step = 0, quiet = false) {
    if (s.done[id]) return false
    if (s.active[id] === undefined) {
      if (!commit(() => (s.active[id] = Math.max(0, Math.min(step, Q[id].steps.length - 1))))) return false
      emit('started', { quest: id, title: Q[id].title, resumed: true })
      emit('change')
    }
    return quiet || current(id)?.on === 'auto' ? true : show(id)
  }
  // 重連時伺服器說已完成（本機紀錄不見了）：補成已完成，伺服器還沒記號的獎勵放回待發清單
  function markDone(id, parts = {}) {
    const r = Q[id].reward
    return commit(() => {
      delete s.active[id]
      s.done[id] = s.done[id] || now()
      s.ok[id] = true
      // 依正式獎表重建，禁止用存檔的道具編號、缺少任務的舊紀錄或偽造記號發獎。
      s.pending = s.pending.filter(p => p.quest !== id)
      s.acks = s.acks.filter(a => a.quest !== id)
      for (const kind of ['title','cosmetic','item']) {
        const rid = r[kind]
        if (!rid) continue
        // 永久獎勵可修復回滾的角色存檔。消耗品已記號或已發過就不再給。
        const permanent = kind !== 'item' && ownsPermanent
        if (!permanent && parts[kind]) continue
        const owned = permanent ? ownsPermanent(kind, rid) : s.granted.includes(kind + ':' + rid)
        if (!owned) s.pending.push({kind, id: rid, quest: id})
        else if (!parts[kind]) s.acks.push({quest: id, kind})
      }
    })
  }
  // P1-2：前端恢復只信伺服器的已確認紀錄——本機說完成、伺服器沒有這個角色的完成紀錄：撤回完成與還沒發的獎勵
  function revoke(id) {
    if (!s.done[id]) return false
    commit(() => {
      delete s.done[id]
      delete s.ok[id]
      s.pending = s.pending.filter((p) => p.quest !== id)
      s.acks = s.acks.filter((a) => a.quest !== id)
    })
    emit('change')
    return true
  }
  // 重連：照伺服器的名額與發獎紀錄恢復（P1-1：一律核對領獎角色 cid；P1-2：只信伺服器確認的完成）
  // st＝hidden_status 的回傳；回傳這次做了什麼（測試、除錯用）
  function sync(st, cid) {
    const did = { resumed: [], done: [], expired: [], revoked: [], other: [], retry: [] }
    if (st?.result !== 'ok' || !cid) return did
    confirmed.clear()
    const slot = {}
    for (const sl of st.slots || []) slot[sl.quest] = sl
    const reward = {}
    for (const rw of st.rewards || []) if (rw.cid === cid) reward[rw.quest] = rw
    for (const id of IDS) {
      const sl = slot[id]
      // 這個帳號的名額屬於另一個角色：這個角色不能接著做、不能算完成、不能領獎
      if (sl && sl.cid !== cid) {
        if (s.active[id] !== undefined && commit(() => delete s.active[id])) did.expired.push(id)
        if (s.done[id] && !reward[id] && revoke(id)) did.revoked.push(id)
        did.other.push(id)
        continue
      }
      if (sl?.res_id && s.res[id] !== sl.res_id) commit(() => (s.res[id] = sl.res_id))
      if (sl?.status === 'held' && !sl.expired) {
        if (resumeHeld(id, sl.progress?.step ?? 0, true)) did.resumed.push(id)
      } else if (sl?.status === 'done' && sl.res_id && Number.isInteger(sl.slot) && sl.slot === reward[id]?.slot && st.google !== false) {
        // 第三輪 P1：清舊待發（markDone）寫進存檔成功才算確認；寫入失敗＝狀態已還原，不准發，排下一次同步
        if (markDone(id, reward[id].parts || {})) {
          confirmed.set(id, reward[id].parts || {})
          did.done.push(id)
        } else did.retry.push(id)
      } else {
        if (expire(id)) did.expired.push(id)
        if (s.done[id] && s.ok[id] && !demo && revoke(id)) did.revoked.push(id)
      }
    }
    resync = did.retry.length > 0
    emit('change')
    return did
  }
  // 伺服器確認完成（hidden_finish 回 done）才發獎
  function finished(id, ok, parts = {}) {
    if (ok) {
      // 第三輪 P1：存檔成功才算確認（失敗就等下一輪 confirmDone 再問伺服器）
      if (!markDone(id, parts)) return false
      confirmed.set(id, parts)
      emit('change')
      return true
    }
    // 保留已過期：這次不算完成，獎勵撤回
    commit(() => {
      delete s.done[id]
      delete s.ok[id]
      s.pending = s.pending.filter((p) => p.quest !== id)
    })
    emit('say', { quest: id, lines: ['（這個名額的保留已經超過 48 小時，被釋出了。）'] })
    emit('change')
    return false
  }
  // 重連時伺服器說沒有保留（過期或不存在）：本機進行中的取消
  function expire(id) {
    if (s.active[id] === undefined) return false
    commit(() => delete s.active[id])
    emit('say', { quest: id, lines: ['（' + Q[id].title + '：名額的保留已經超過 48 小時，被釋出了。）'] })
    emit('change')
    return true
  }
  function traceLines(id) {
    const names = s.full[id] || []
    const q = Q[id]
    // 名額滿了：照原設計念出完成者（刻名木板、小牌子），再說明「已經有人做到了」
    const note = q.full ? [q.full] : []
    if (id === 'letter') return [q.trace + (names[0] || '某人') + '取走。」', ...note]
    return [q.trace + (names.length ? names.join('、') : '……') + '。', ...note]
  }
  const canRoll = (id) => s[id].rolled !== today() && !s.done[id] && s.active[id] === undefined

  // ---------- 〈最後一班渡船〉 ----------
  // 空魚簍：放食物三次，每次隔一輪潮汐（8 分鐘）。food()＝背包有沒有食物；take()＝扣一份（存檔成功後才扣）
  function basket(food = () => false, take = () => false) {
    const id = 'ferry'
    if (!on()) return null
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
    if (!on()) return null
    if (!open(id) || s.done[id] || s.active[id] !== undefined) return null
    if (s.ferry.fed.length < 3 || tide() !== 'low') return null
    if (s.full[id]) return { lines: traceLines(id) }
    if (s[id].rolled === today()) return { lines: [FAIL.again(id)] }
    if (!canRoll(id)) return null
    return { roll: id, path: 'explore' }
  }
  // 委託路：同一張委託交件到第 N 次起，每次交件擲一次（每天最多一次）
  function bounty(card, count) {
    if (!on()) return null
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
    if (!on()) return null
    const id = 'eighth',
      t = now()
    if (!open(id)) return { lines: ['鐘樓下的潮燈亮著，燈罩擦得很乾淨。'] }
    if (s.done[id]) return { lines: ['鐘樓下的潮燈亮著。你知道繩梯在哪。'], climb: true }
    presses = presses.filter((p) => t - p < 5000)
    presses.push(t)
    if (presses.length < 3) return { lines: [], press: presses.length }
    presses = []
    if (!isNight(t)) return { lines: ['燈閃了三下。白天太亮了，什麼也看不清楚，晚上再來看看吧。'], flash: true }
    // reply：對岸回光（只有確定開始時才有；要擲的等伺服器結果再決定演出）
    if (s.eighth.armed === today()) {
      start(id)
      return { flash: true, reply: true, lines: [] }
    }
    if (s.full[id]) return { flash: true, lines: traceLines(id) }
    if (s[id].rolled === today()) return { flash: true, lines: [FAIL.again(id)] }
    if (!canRoll(id)) return { flash: true, lines: [] }
    return { flash: true, roll: id, path: 'explore' }
  }

  // ---------- 〈舊郵筒裡的第二封信〉 ----------
  // 雨夜（遊戲夜晚＋這一刻小雨）投空白信 → 伺服器記投信時間 → 投信後 23～25 小時內回來 → 擲
  // 回傳 { post: true }＝遊戲先問伺服器 hidden_letter_post，收下了再呼叫 posted(時間)；{ roll }＝問 hidden_try
  function mailbox(paper = () => false) {
    if (!on()) return null
    const id = 'letter',
      t = now()
    if (!open(id) || s.done[id]) return null
    if (s.full[id]) return { lines: traceLines(id) }
    const posted = s.letter.posted
    if (posted) {
      if (t - posted < LETTER_MIN) return { lines: ['信還在第二格裡。郵筒旁的小紙條寫著：「明天差不多這個時候再來。」'] }
      if (t - posted > LETTER_MAX) {
        commit(() => (s.letter.posted = 0))
        return { lines: ['第二格空了，信不知道去了哪裡。也許要再等一個雨夜。'] }
      }
      if (!canRoll(id)) return { lines: [FAIL.again(id)] }
      return { roll: id, path: 'explore' }
    }
    if (!paper()) return null
    if (!isNight(t) || !rain()) return { lines: [...lines(id, 'letter_box'), '投信口的第二道縫卡得死緊。也許要等一個下雨的夜晚。'] }
    return { post: true }
  }
  // 伺服器收下投信（或示範模式）：記時間；take()＝扣一張空白信紙（存檔成功後才扣）
  function posted(ms, take = () => true) {
    if (!commit(() => (s.letter.posted = ms))) return { lines: [] }
    if (!take()) {
      commit(() => (s.letter.posted = 0))
      return { lines: ['（信紙沒扣到，再試一次。）'] }
    }
    emit('change')
    return { lines: ['你把空白信紙投進郵筒。', '信沒有落進平常那一格——「喀」的一聲，落進了第二格。', '郵筒旁多了一張小紙條：「明天差不多這個時候再來。」'] }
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
    if (!on()) return []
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
    if (!on()) return null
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
    const quest = s.pending[i].quest
    return commit(() => {
      s.pending.splice(i, 1)
      if (!s.granted.includes(kind + ':' + id)) s.granted.push(kind + ':' + id)
      // 示範模式不連伺服器，不排記號
      if (quest && !demo && !confirmed.get(quest)?.[kind] && !s.acks.some((a) => a.quest === quest && a.kind === kind)) s.acks.push({ quest, kind })
    })
  }
  // 伺服器收下領獎記號（或回沒有這筆）：從待確認清單拿掉
  function acked(quest, kind) {
    if (!s.acks.some((a) => a.quest === quest && a.kind === kind)) return true
    return commit(() => (s.acks = s.acks.filter((a) => !(a.quest === quest && a.kind === kind))))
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
    acked,
    acks: () => s.acks.filter(a => mayGrant(a.quest)).map((a) => ({ ...a })),
    sync,
    revoke,
    enabled: on,
    traceLines,
    get dialog() {
      return dialog
    },
    pending: () => s.pending.filter((p) => s.ok[p.quest] && mayGrant(p.quest)).map((p) => ({ ...p })),
    // 尚未經伺服器確認、暫時不發的待發項目數（除錯、測試用）
    held: () => s.pending.filter((p) => !mayGrant(p.quest)).length,
    needsSync: () => resync,
    unconfirmed: () => Object.keys(s.done).filter((id) => !s.ok[id]),
    posted,
    res: (id) => s.res[id] || null,
    setRes: (id, r) => (r && s.res[id] !== r ? commit(() => (s.res[id] = r)) : true),
    resumeHeld,
    markDone,
    finished,
    expire,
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
