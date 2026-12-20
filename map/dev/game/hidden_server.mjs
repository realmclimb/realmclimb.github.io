// 12-21 隱藏任務的伺服器接口（v4，對應 dev/docs/hidden/hidden_quota.sql）：擲骰、佔位、投信、完成、發獎記號都在 Supabase 的函式裡，
// 帳號由伺服器用 auth.uid() 認；前端只送任務、角色編號、角色名。
// 示範模式（?hiddendemo，只在預覽站、本機、開發模式）：一律擲中、名額不寫進資料庫、完成者痕跡用示範名字。
export const DEMO_NAMES = { ferry: ['（示範）阿岳', '（示範）小滿', '（示範）霧砂', '（示範）河童', '（示範）燈芯'], eighth: ['（示範）七七', '（示範）潮音', '（示範）晚星', '（示範）阿栗', '（示範）一燈'], letter: ['（示範）回信的人'] }

export function createRoller({ demo = false, client = null, name = () => '', cid = () => '', now = () => Date.now(), timeout = 8000 } = {}) {
  const wait = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('timeout')), timeout))])
  async function rpc(fn, args = {}) {
    try {
      const c = await wait(client())
      const { data, error } = await wait(c.rpc(fn, args))
      if (error) return { result: 'error', error: error.message }
      return data && typeof data.result === 'string' ? data : data && fn === 'hidden_clock' ? data : { result: 'error' }
    } catch (e) {
      return { result: 'error', error: String(e && e.message) }
    }
  }
  return {
    demo,
    // 伺服器時鐘：回傳「伺服器時間 − 本機時間」毫秒；取不到回 null（之後再試）
    async offset() {
      if (demo) return 0
      const t0 = Date.now()
      const d = await rpc('hidden_clock')
      if (!Number.isFinite(d?.now)) return null
      return d.now - (t0 + Date.now()) / 2
    },
    roll: (quest, path = 'explore') => (demo ? Promise.resolve({ result: 'win', slot: 1, demo: true }) : rpc('hidden_try', { p_quest: quest, p_cid: String(cid() || ''), p_name: String(name() || '').slice(0, 24), p_path: path })),
    letterPost: () => (demo ? Promise.resolve({ result: 'posted', posted_at: now() }) : rpc('hidden_letter_post', { p_cid: String(cid() || '') })),
    // 進度、完成、領獎都帶這次保留的編號（res）；完成另核對角色編號
    finish: (quest, res) => (demo ? Promise.resolve({ result: 'done', slot: 1, parts: {} }) : rpc('hidden_finish', { p_quest: quest, p_res: res, p_cid: String(cid() || '') })),
    ack: (quest, res, part) => (demo ? Promise.resolve({ result: 'ok' }) : rpc('hidden_reward_ack', { p_quest: quest, p_res: res, p_part: part })),
    progress: (quest, res, step) => (demo ? Promise.resolve({ result: 'ok' }) : rpc('hidden_progress', { p_quest: quest, p_res: res, p_step: step })),
    status: () => (demo ? Promise.resolve(null) : rpc('hidden_status')),
    // 名額滿了之後的痕跡（只讀已完成位置的任務、序號、角色名）
    async traces(quest) {
      if (demo) return DEMO_NAMES[quest] || []
      try {
        const c = await wait(client())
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
export function createStepSender(send, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 4, gap = 1500 } = {}) {
  const st = {}
  async function pump(q) {
    const s = st[q]
    let fail = 0
    for (let guard = 0; guard < 50; guard++) {
      if (s.at !== null && s.at >= s.want) return { result: 'ok', step: s.at }
      const res = s.res
      const next = s.at === null ? s.want : s.at + 1
      const r = (await send(q, res, next)) || { result: 'error' }
      if (s.res !== res) return { result: 'stale' }
      if (r.result === 'ok') s.at = Number.isInteger(r.step) ? r.step : next
      else if (r.result === 'bad_step' && Number.isInteger(r.step) && r.step !== s.at) s.at = r.step
      else if (r.result === 'error' || r.result === 'bad_step') {
        if (++fail >= tries) return { result: 'error' }
        await wait(gap * fail)
      } else return r
    }
    return { result: 'error' }
  }
  function want(q, res, step) {
    if (!res || !Number.isInteger(step)) return Promise.resolve({ result: 'bad' })
    let s = st[q]
    if (!s || s.res !== res) s = st[q] = { res, at: null, want: -1, run: null }
    s.want = Math.max(s.want, step)
    if (!s.run) s.run = pump(q).finally(() => (s.run = null))
    // 目前這一輪可能在看到新目標之前就結束了：結束後還沒到就再跑一輪
    return s.run.then((r) => (r.result === 'ok' && s.at !== null && s.at < step && st[q] === s ? want(q, res, step) : r))
  }
  return {
    want,
    // 還沒送到的（定時重叫 want 用）
    behind: (q) => !!st[q] && !st[q].run && (st[q].at === null || st[q].at < st[q].want),
    target: (q) => st[q]?.want,
    at: (q) => st[q]?.at ?? null,
  }
}
