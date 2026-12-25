import { pieces } from './cosmetics.mjs'

// 12-21 隱藏任務的伺服器接口（v5，對應 dev/docs/hidden/hidden_quota.sql）：擲骰、佔位、投信、完成、發獎記號都在 Supabase 的函式裡，
// 帳號由伺服器用 auth.uid() 認；前端只送任務、角色編號、角色名。
// 示範模式（?hiddendemo，只在預覽站、本機、開發模式）：一律擲中、名額不寫進資料庫、完成者痕跡用示範名字。
export const DEMO_NAMES = { ferry: ['（示範）阿岳', '（示範）小滿', '（示範）霧砂', '（示範）河童', '（示範）燈芯'], eighth: ['（示範）七七', '（示範）潮音', '（示範）晚星', '（示範）阿栗', '（示範）一燈'], letter: ['（示範）回信的人'] }

// valid()＝這個遊戲實例還有效（未銷毀、角色一致、分頁可寫入）：送出前、等 Supabase client 回來後都檢查，失效回 { result: 'stale' }（P2-2）
export function createRoller({ demo = false, client = null, name = () => '', cid = () => '', now = () => Date.now(), timeout = 8000, valid = () => true } = {}) {
  const wait = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('timeout')), timeout))])
  async function rpc(fn, args = {}) {
    if (!valid()) return { result: 'stale' }
    try {
      const c = await wait(client())
      if (!valid()) return { result: 'stale' }
      const { data, error } = await wait(c.rpc(fn, args))
      if (error) return { result: 'error', error: error.message, code: error.code }
      return data && typeof data.result === 'string' ? data : data && fn === 'hidden_clock' ? data : { result: 'error' }
    } catch (e) {
      return { result: 'error', error: String(e && e.message) }
    }
  }
  // v6：角色要先綁在這個帳號（hidden_bind_char）。擲骰、投信、進度、完成、領獎記號回 not_bound 時先登記再重送一次；
  //     角色已經綁在別的帳號 → char_taken（這個角色不能參加限量名額）
  const BOUND = new Set(['hidden_try', 'hidden_letter_post', 'hidden_progress', 'hidden_finish', 'hidden_reward_ack'])
  const bind = () => (demo ? Promise.resolve({ result: 'ok' }) : rpc('hidden_bind_char', { p_cid: String(cid() || '') }))
  async function call(fn, args) {
    const r = await rpc(fn, args)
    if (r?.result !== 'not_bound' || !BOUND.has(fn)) return r
    const b = await bind()
    if (b?.result === 'ok') return rpc(fn, args)
    if (b?.result === 'taken' || b?.result === 'limit') return { result: 'char_taken', why: b.result }
    return b?.result === 'stale' ? b : { result: 'error', error: 'bind ' + (b?.result || '') }
  }
  return {
    demo,
    bind,
    // v6 公開查詢：這些角色持有的限定稱號（給別的玩家畫面核對；訪客也能查）
    titles: (cids) => (demo ? Promise.resolve({ result: 'ok', titles: {} }) : rpc('hidden_titles', { p_cids: [...cids].slice(0, 50) })),
    // v9 公開查詢：這些角色伺服器發過的限定外觀（給別的玩家畫面核對；訪客也能查）
    cosmetics: (cids) => (demo ? Promise.resolve({ result: 'ok', cosmetics: {} }) : rpc('hidden_cosmetics', { p_cids: [...cids].slice(0, 50) })),
    // 伺服器時鐘：回傳「伺服器時間 − 本機時間」毫秒；取不到回 null（之後再試）
    async offset() {
      if (demo) return 0
      const t0 = Date.now()
      const d = await rpc('hidden_clock')
      if (!Number.isFinite(d?.now)) return null
      return d.now - (t0 + Date.now()) / 2
    },
    roll: (quest, path = 'explore') => (demo ? Promise.resolve({ result: 'win', slot: 1, demo: true }) : call('hidden_try', { p_quest: quest, p_cid: String(cid() || ''), p_name: String(name() || '').slice(0, 24), p_path: path })),
    letterPost: () => (demo ? Promise.resolve({ result: 'posted', posted_at: now() }) : call('hidden_letter_post', { p_cid: String(cid() || '') })),
    // 進度、完成、領獎都帶這次保留的編號（res）；完成另核對角色編號
    // v5：進度、完成、領獎記號都核對領獎角色（p_cid）
    finish: (quest, res) => (demo ? Promise.resolve({ result: 'done', slot: 1, parts: {} }) : call('hidden_finish', { p_quest: quest, p_res: res, p_cid: String(cid() || '') })),
    ack: (quest, res, part) => (demo ? Promise.resolve({ result: 'ok' }) : call('hidden_reward_ack', { p_quest: quest, p_res: res, p_part: part, p_cid: String(cid() || '') })),
    progress: (quest, res, step) => (demo ? Promise.resolve({ result: 'ok' }) : call('hidden_progress', { p_quest: quest, p_res: res, p_step: step, p_cid: String(cid() || '') })),
    status: () => (demo ? Promise.resolve(null) : rpc('hidden_status')),
    // 名額滿了之後的痕跡（只讀已完成位置的任務、序號、角色名）
    async traces(quest) {
      if (demo) return DEMO_NAMES[quest] || []
      if (!valid()) return []
      try {
        const c = await wait(client())
        if (!valid()) return []
        const { data, error } = await wait(c.from('hidden_slots').select('slot,char_name').eq('quest', quest).eq('status', 'done').order('slot'))
        return error || !Array.isArray(data) ? [] : data.map((r) => r.char_name)
      } catch (e) {
        return []
      }
    },
    // 示範：名額滿了的樣子（拍「痕跡」用）
    demoFull: async (quest) => ({ result: 'full', names: DEMO_NAMES[quest] || [] }),
  }
}

// 進度依序送（對應 SQL v4 的 hidden_progress：只收「原步重送」或「前進一步」）。
// want(任務, 保留編號, 步驟)：從伺服器確認過的步驟一步一步送到目標；斷線、逾時就等一下重送（最多 tries 次，之後由呼叫端定時再叫）；
// 伺服器回 bad_step 時照它記的步驟接著送；回 expired／done／bad／need_google 就停。保留編號換了就從頭（未知）開始。
// valid()：實例有效才送；每次送出前、伺服器回來後、等待重送之後都檢查，失效回 { result: 'stale' }、不記終止（P2-1）
export function createStepSender(send, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 4, gap = 1500, valid = () => true } = {}) {
  const st = {}
  // 終止結果：保留過期、已完成、參數不對、帳號不符——記在這個發送器上，之後不再送、不再排程（P2-1）
  // v6：角色登記在別的帳號（char_taken）也停
  const END = new Set(['expired', 'done', 'bad', 'need_google', 'char_taken'])
  async function pump(q, s) {
    let fail = 0
    for (let guard = 0; guard < 50; guard++) {
      // 保留編號換了（或任務重來）：這個發送器已經失效，舊的這一輪停下來（P2-2）
      if (st[q] !== s || !valid()) return { result: 'stale' }
      if (s.end) return { result: s.end }
      if (s.at !== null && s.at >= s.want) return { result: 'ok', step: s.at }
      const res = s.res
      const next = s.at === null ? s.want : s.at + 1
      const r = (await send(q, res, next)) || { result: 'error' }
      if (st[q] !== s || !valid() || r.result === 'stale') return { result: 'stale' }
      if (r.result === 'ok') s.at = Number.isInteger(r.step) ? r.step : next
      else if (r.result === 'bad_step' && Number.isInteger(r.step) && r.step !== s.at) s.at = r.step
      else if (r.result === 'error' || r.result === 'bad_step') {
        if (++fail >= tries) return { result: 'error' }
        await wait(gap * fail)
        if (st[q] !== s || !valid()) return { result: 'stale' }
      } else {
        if (END.has(r.result)) s.end = r.result
        return r
      }
    }
    return { result: 'error' }
  }
  function want(q, res, step) {
    if (!res || !Number.isInteger(step)) return Promise.resolve({ result: 'bad' })
    let s = st[q]
    if (!s || s.res !== res) s = st[q] = { res, at: null, want: -1, run: null, end: '' }
    if (s.end) return Promise.resolve({ result: s.end })
    s.want = Math.max(s.want, step)
    if (!s.run) s.run = pump(q, s).finally(() => (s.run = null))
    // 目前這一輪可能在看到新目標之前就結束了：結束後還沒到就再跑一輪
    return s.run.then((r) => (r.result === 'ok' && s.at !== null && s.at < step && st[q] === s ? want(q, res, step) : r))
  }
  return {
    want,
    // 還沒送到的（定時重叫 want 用）
    behind: (q) => !!st[q] && !st[q].run && !st[q].end && (st[q].at === null || st[q].at < st[q].want),
    ended: (q) => st[q]?.end || '',
    // 任務結束（過期、完成、取消）：丟掉這個任務的發送器
    drop: (q) => delete st[q],
    target: (q) => st[q]?.want,
    at: (q) => st[q]?.at ?? null,
  }
}

// P1-4：資料庫還沒建表／函式還沒部署（PostgREST 找不到函式 PGRST202、找不到表 PGRST205、Postgres 42P01／42883）
export function missingBackend(r) {
  if (!r || r.result !== 'error') return false
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(String(r.code || ''))) return true
  return /could not find the (function|table)|does not exist|schema cache/i.test(String(r.error || ''))
}

// P1-3：領獎記號（ACK）依引擎的待確認清單送；伺服器回 ok 才從清單拿掉，失敗下一輪再送。
// 回 none＝伺服器沒有這筆（不是這個角色的、或已被釋出）：不再重送。
// 第三輪 P2：canSync()＝目前帳號可以同步獎勵（伺服器回 ok）；訪客（need_google）保留記號不送，重新取得資格後再補送
// 換角／分頁接管（P2-2）：每筆送出前、每次伺服器回來後都重新檢查 canSync（實例有效＋可同步獎勵），失效就停，記號留給有效的實例
export async function sendAcks(H, roller, canSync = () => true) {
  let sent = 0
  if (!canSync()) return 0
  for (const a of H.acks()) {
    if (!canSync()) break
    const res = H.res(a.quest)
    if (!res) continue
    const r = await roller.ack(a.quest, res, a.kind)
    if (!canSync()) break
    if (r?.result === 'ok' || r?.result === 'none') {
      H.acked(a.quest, a.kind)
      if (r.result === 'ok') sent++
    }
  }
  return sent
}

// 第二輪 P1-2：委託〈克雷渡的空魚簍〉（b16）的魚簍交件點由隱藏任務登記（委託板略過有 hook 的點）。
// 隱藏任務停用時，魚簍互動點只為這張委託存在：b16 進行中才登記。
// 預覽整合 P1-B：魚簍的登記獨立於隱藏任務的狀態（完成、停用都不影響委託）——b16 進行中、而隱藏任務自己沒登記魚簍時就登記
export const basketForBounty = (board, pts = []) => board.card('b16')?.state === 'active' && !pts.some((p) => p.target === 'ferry_basket')
// 場景互動點的指紋：主線條件剛完成、委託狀態變了等任何原因讓它改變時，就要重新登記（定時比對，補上沒收到事件的情況）
export function sceneKey(H, board) {
  const pts = H.points()
  return pts.map((p) => p.target).sort().join(',') + (basketForBounty(board, pts) ? '|b16' : '')
}
// 主線任務完成（或任務標記變動）時通知隱藏任務重新登記場景互動點
export function watchQuest(quest, refresh) {
  const off = quest?.subscribe?.((e) => {
    if (e.type === 'completed' || e.type === 'setMarker') refresh(e)
  })
  return typeof off === 'function' ? off : () => {}
}

// 預覽整合 P1-A：發稱號、外觀、天賦球。先查「目前角色正式持有」（#316 的 __titles.has／__cosmetics.has）：
// 已持有＝已發（直接走領獎記號）；grant() 回 false 但 has() 回 true 也算已發；介面不存在＝當作未持有，保持待發、不報錯。
export function grantReward(p, { titles = null, cosmetics = null, inv = null } = {}) {
  const has = (api) => {
    try {
      return typeof api?.has === 'function' && api.has(p.id) === true
    } catch (e) {
      return false
    }
  }
  const call = (api, name) => {
    try {
      return typeof api?.[name] === 'function' ? api[name](p.id) : null
    } catch (e) {
      return false
    }
  }
  if (p.kind === 'title') {
    if (has(titles)) return true
    return call(titles, 'grant') === true || has(titles)
  }
  if (p.kind === 'cosmetic') {
    if (has(cosmetics)) return true
    let r = call(cosmetics, 'grant')
    if (r === null) r = call(inv, 'grantCosmetic')
    if (r === null) return false // 外觀系統還沒有：留在待發
    return r !== false || has(cosmetics)
  }
  if (p.kind === 'item') {
    try {
      if (!inv) return false
      // 道具與收據同一筆存檔。剛入包就消耗、尚未送出記號時重連，也只發一次。
      // 舊檔若已經有道具，只補收據。收據由每角色的背包及帳本保存。
      if (p.quest && inv.trade) {
        const receipt = 'hidden/' + p.quest + '/' + p.id
        return inv.trade({ receipt, items: inv.count(p.id) ? [] : [[p.id, 1]] })?.ok === true
      }
      return inv.count(p.id) > 0 || inv.gain(0, [[p.id, 1]]).length > 0
    } catch (e) {
      return false
    }
  }
  return false
}
// 委託板接件、放棄、可交件、交件都要重算互動點（停用時才接 b16 也能馬上出現魚簍）
export const BOARD_EVENTS = ['accepted', 'abandoned', 'ready', 'reward']
export function watchBoard(board, refresh) {
  return board.subscribe((e) => {
    if (BOARD_EVENTS.includes(e.type)) refresh(e)
  })
}

// 第二輪 P2：伺服器狀態輪詢。暫時連不上：5、15、30、60 秒退避（之後每 60 秒）；確定缺表（off）：每 5 分鐘再問一次；
// 已確認可用（on）：不再輪詢。建表後不用重整，下一輪問到就恢復。
export const RETRY_S = [5, 15, 30, 60]
export const OFF_S = 300
export function createStatusPoller({ check, timer = (f, ms) => setTimeout(f, ms), clear = (h) => clearTimeout(h), onState = () => {} } = {}) {
  let state = 'unknown',
    fails = 0,
    handle = null,
    stopped = false
  const delays = []
  function schedule() {
    if (stopped || state === 'on') return
    const s = state === 'off' ? OFF_S : RETRY_S[Math.min(fails, RETRY_S.length) - 1] ?? RETRY_S[0]
    delays.push(s)
    handle = timer(run, s * 1000)
  }
  async function run() {
    handle = null
    if (stopped) return
    const r = await check() // 回 'on'／'off'／'error'／'stale'（實例已失效）
    if (r === 'stale') return (stopped = true)
    if (r === 'on' || r === 'off') {
      fails = 0
      if (r !== state) onState((state = r))
    } else {
      // P2-1：暫時性錯誤就離開 off，回到 5／15／30／60 秒退避（例如訪客恢復資格後存檔失敗要盡快重試）
      fails++
      if (state === 'off') state = 'unknown'
    }
    schedule()
  }
  return {
    run,
    get state() {
      return state
    },
    delays,
    stop() {
      stopped = true
      if (handle) clear(handle)
    },
  }
}

// 第三輪 P2：「可以看線索」（功能啟用）和「可以同步獎勵」（帳號有資格）分開判斷。
// 回 null＝暫時連不上（維持原狀、之後再問）
export function statusAccess(st) {
  if (missingBackend(st)) return { avail: 'off', clues: false, rewards: false }
  if (st?.result === 'need_google') return { avail: 'on', clues: true, rewards: false }
  // v7：訪客也回 ok；guest＝伺服器說這個帳號還沒綁 Google（可以擲骰、保留、做任務，完成時要綁定才發獎）
  if (st?.result === 'ok') return { avail: 'on', clues: true, rewards: true, guest: st.google === false }
  return null
}

// 換角時序（P2）：實例有效＝一、還沒 destroy()；二、初始化時的角色編號＝目前的 rc_cid；三、這個分頁可以寫入（RCMP.writable !== false）。
// RCMP.writable 不核對角色，所以角色檢查獨立保留。狀態同步、完成確認、實際發獎、每筆 ACK 前，以及每個非同步請求回來後都要檢查。
export function createLifeGuard({ cid, currentCid = () => cid, writable = () => true } = {}) {
  let dead = false
  return {
    valid: () => !dead && !!cid && currentCid() === cid && writable() !== false,
    destroy() {
      dead = true
    },
    get destroyed() {
      return dead
    },
  }
}
// 一次狀態同步：送出前、回來後都檢查實例；失效回 'stale'（不動引擎、不發獎）
export async function syncOnce({ roller, H, cid, guard, onAccess = () => {} }) {
  if (!guard.valid()) return 'stale'
  const st = await roller.status()
  if (!guard.valid()) return 'stale'
  const acc = statusAccess(st)
  if (!acc) return 'error'
  onAccess(acc)
  if (!acc.rewards) return 'off'
  H.sync(st, cid)
  return H.needsSync() ? 'error' : 'on'
}

// v6：別的玩家畫面上的限定稱號（稀有、全服唯一）以伺服器的獎勵紀錄為準，不能只信對方廣播。
// check(角色編號, 對方名字, 稱號 id) → 'yes'（可以顯示）／'no'（不顯示）／'pending'（查詢中，先不顯示）。
//   一般稱號一律 'yes'；總開關關閉（live() 為假）時限定稱號一律 'no'，不查伺服器。
//   同房玩家多時合併查詢：batchMs 內要查的角色合成一次（每次最多 50 個）；結果快取（有：10 分鐘、沒有：2 分鐘、查詢失敗：30 秒）。
//   伺服器回的角色名要跟對方廣播的名字相同才算（避免拿別人的角色編號掛稱號）。查詢完成時呼叫 onChange 的回呼，畫面重畫。
// v9（12-21 0.17，claude-verify）：稱號與外觀共用 createPublicCheck——
//   節流：同一時間只有一個查詢在路上、兩次查詢至少隔 gap（2 秒），一次最多 50 個角色，多的下一輪再查；查詢中的角色不重複排隊，
//         排隊上限 200 個（同房上百人或有人一直換角色編號也不會連續打伺服器）；快取最多 cap（2000）個角色，超過先丟過期的、再丟最舊的。
//   過期後先沿用上次「查到的」結果、背景重查（有稱號的人不會每 10 分鐘閃一下）；上次查詢失敗的不沿用（重查期間 'pending'）。
//   角色編號格式跟伺服器一樣（英數、底線、減號，1～32 字），格式不對直接 'no'、不查。名字比對前 16 字（多人名牌只送 16 字）。
export const LIMITED_TITLES = new Set(['ferry', 'eighth', 'letter'])
const CID_RE = /^[A-Za-z0-9_-]{1,32}$/
const sameName = (a, b) => typeof a === 'string' && typeof b === 'string' && a.slice(0, 16) === b.slice(0, 16)
export function createPublicCheck({ lookup, field, allowed = () => true, live = () => true, now = () => Date.now(), timer = (f, ms) => setTimeout(f, ms), batchMs = 300, gap = 2000, ttlYes = 600000, ttlNo = 120000, ttlErr = 30000, max = 50, cap = 2000 } = {}) {
  const cache = new Map() // cid → { until, ok, name, list }
  const queue = new Set()
  const inflight = new Set()
  const subs = new Set()
  let pending = null
  let running = false
  let last = -Infinity
  const on = () => {
    try {
      return !!live()
    } catch (e) {
      return false
    }
  }
  function schedule() {
    if (pending || running || !queue.size) return
    pending = timer(flush, Math.max(batchMs, last + gap - now()))
  }
  function prune() {
    if (cache.size <= cap) return
    const t = now()
    for (const [k, e] of cache) if (e.until <= t) cache.delete(k)
    for (const k of cache.keys()) {
      if (cache.size <= cap * 0.75) break
      cache.delete(k)
    }
  }
  async function flush() {
    pending = null
    // 總開關關閉、實例失效：排隊的全部丟掉，不送
    if (!on()) return queue.clear()
    const part = [...queue].slice(0, max)
    if (!part.length) return
    running = true
    for (const c of part) {
      queue.delete(c)
      inflight.add(c)
    }
    last = now()
    let r = null
    try {
      r = await lookup(part)
    } catch (e) {}
    const t = now()
    const box = r?.result === 'ok' && r[field] && typeof r[field] === 'object' ? r[field] : null
    for (const cid of part) {
      inflight.delete(cid)
      cache.delete(cid) // 重新放到最後（最舊的先丟）
      const got = box ? box[cid] : undefined
      if (!box) cache.set(cid, { until: t + ttlErr, ok: false, name: null, list: [] })
      else if (got && typeof got === 'object') cache.set(cid, { until: t + ttlYes, ok: true, name: typeof got.name === 'string' ? got.name : null, list: Array.isArray(got[field]) ? got[field].filter(allowed) : [] })
      else cache.set(cid, { until: t + ttlNo, ok: true, name: null, list: [] })
    }
    prune()
    running = false
    for (const f of subs) {
      try {
        f()
      } catch (e) {}
    }
    schedule()
  }
  // 回 false＝不能顯示（關閉、編號不對、伺服器沒有、查詢失敗）；undefined＝查詢中；{ name, list }＝伺服器紀錄
  function get(cid) {
    if (!on() || typeof cid !== 'string' || !CID_RE.test(cid)) return false
    const e = cache.get(cid)
    if (e && e.until > now()) return e.ok ? e : false
    if (!inflight.has(cid) && queue.size < max * 4) {
      queue.add(cid)
      schedule()
    }
    return e?.ok ? e : undefined
  }
  return {
    get,
    live: on,
    onChange(f) {
      subs.add(f)
      return () => subs.delete(f)
    },
  }
}
export function createTitleVerifier(opts = {}) {
  const P = createPublicCheck({ ...opts, field: 'titles', allowed: (id) => LIMITED_TITLES.has(id) })
  function check(cid, name, id) {
    if (!LIMITED_TITLES.has(id)) return 'yes'
    const e = P.get(cid)
    if (e === undefined) return 'pending'
    return e && e.list.includes(id) && sameName(e.name, name) ? 'yes' : 'no'
  }
  return {
    isLimited: (id) => LIMITED_TITLES.has(id),
    check,
    // 總開關打開、實例有效（多人廣播才需要帶角色編號）
    live: P.live,
    onChange: P.onChange,
  }
}

// v9：別的玩家畫面上的限定外觀（舊渡工斗笠、潮燈提燈、褪色郵差包）比照限定稱號，以伺服器的發獎紀錄為準（公開查詢 hidden_cosmetics）。
//   presence 的外觀碼（cosmetics.mjs 的位元：斗笠 1、郵差包 2、提燈 4）裡的限定外觀，要伺服器紀錄這個角色有、而且名字相同才保留；
//   查詢中、查不到、查詢失敗、總開關關閉一律當作沒戴（mask 把那個位元拿掉）。
export const LIMITED_COSMETICS = Object.freeze(Object.fromEntries(pieces.map((p) => [p.id, p.bit])))
export const LIMITED_COSMETIC_MASK = pieces.reduce((m, p) => m | p.bit, 0)
export function createCosmeticVerifier(opts = {}) {
  const P = createPublicCheck({ ...opts, field: 'cosmetics', allowed: (id) => Object.hasOwn(LIMITED_COSMETICS, id) })
  function check(cid, name, id) {
    if (!Object.hasOwn(LIMITED_COSMETICS, id)) return 'yes'
    const e = P.get(cid)
    if (e === undefined) return 'pending'
    return e && e.list.includes(id) && sameName(e.name, name) ? 'yes' : 'no'
  }
  // 對方廣播的外觀碼 → 可以畫的外觀碼（沒通過核對的限定外觀拿掉）
  function mask(cid, name, code) {
    const c = Number.isInteger(code) && code >= 0 && code <= 7 ? code : 0
    if (!(c & LIMITED_COSMETIC_MASK)) return c
    const e = P.get(cid)
    let ok = 0
    if (e && sameName(e.name, name)) for (const id of e.list) ok |= LIMITED_COSMETICS[id]
    return c & (~LIMITED_COSMETIC_MASK | ok)
  }
  return {
    isLimited: (id) => Object.hasOwn(LIMITED_COSMETICS, id),
    check,
    mask,
    live: P.live,
    onChange: P.onChange,
  }
}
