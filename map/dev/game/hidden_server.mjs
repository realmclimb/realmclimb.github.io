// 12-21 隱藏任務的伺服器接口：擲機率與搶名額都在 Supabase 的 hidden_try() 裡一次做完（dev/docs/hidden/hidden_quota.sql），
// 前端只送「我做到條件了」與角色名，帳號由伺服器用 auth.uid() 認。
// 示範模式（?hiddendemo，只在本機、預覽站、開發模式）：一律擲中、名額不寫進資料庫、完成者痕跡用示範名字。
export const DEMO_NAMES = { ferry: ['（示範）阿岳', '（示範）小滿', '（示範）霧砂', '（示範）河童', '（示範）燈芯'], eighth: ['（示範）七七', '（示範）潮音', '（示範）晚星', '（示範）阿栗', '（示範）一燈'], letter: ['（示範）回信的人'] }

export function createRoller({ demo = false, client = null, name = () => '', timeout = 8000 } = {}) {
  const wait = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('timeout')), timeout))])
  async function roll(quest) {
    if (demo) return { result: 'win', slot: 1, demo: true }
    try {
      const c = await wait(client())
      const { data, error } = await wait(c.rpc('hidden_try', { p_quest: quest, p_name: String(name() || '').slice(0, 24) }))
      if (error) return { result: 'error', error: error.message }
      return data && typeof data.result === 'string' ? data : { result: 'error' }
    } catch (e) {
      return { result: 'error', error: String(e && e.message) }
    }
  }
  // 名額滿了之後的痕跡（只讀任務、序號、角色名）
  async function traces(quest) {
    if (demo) return DEMO_NAMES[quest] || []
    try {
      const c = await wait(client())
      const { data, error } = await wait(c.from('hidden_slots').select('slot,char_name').eq('quest', quest).order('slot'))
      return error || !Array.isArray(data) ? [] : data.map((r) => r.char_name)
    } catch (e) {
      return []
    }
  }
  // 示範：名額滿了的樣子（拍「痕跡」用）
  async function demoFull(quest) {
    return { result: 'full', names: DEMO_NAMES[quest] || [] }
  }
  return { roll, traces, demoFull, demo }
}
