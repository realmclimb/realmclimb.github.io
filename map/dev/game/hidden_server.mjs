// 12-21 隱藏任務的伺服器接口（v2，對應 dev/docs/hidden/hidden_quota.sql）：擲骰、佔位、投信、完成、發獎記號都在 Supabase 的函式裡，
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
