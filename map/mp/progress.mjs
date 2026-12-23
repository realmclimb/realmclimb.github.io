// 上傳與兩條讀回路徑（登入換帳號、遊戲內同步）用同一套角色篩選。
export const perCharacter = /^rc_(?:quest_act\d+|inv|loot|shop|forge|equip|bag|gold|item|hotbar2?|mine|seen|title|side|bounty|hidden|ledger|practice)_(.+)$/  // 12-21 支線 rc_side_、委託 rc_bounty_、入帳收據帳本 rc_ledger_ 也按角色分開
export function accepts(key, cid) {
  if (!key.startsWith('rc_') || /^rc_party(?:_|$)/.test(key)) return false
  const match = perCharacter.exec(key)
  return !match || match[1] === cid
}

export function progressOf(snapshot) {
  if (!snapshot?.ls || typeof snapshot.ls !== 'object' || Array.isArray(snapshot.ls) ||
      (snapshot.cid && snapshot.ls.rc_cid && snapshot.cid !== snapshot.ls.rc_cid))
    throw new Error('地圖存檔格式或角色不符')
  const cid = snapshot.cid || snapshot.ls.rc_cid
  const result = {}
  for (const [key, value] of Object.entries(snapshot.ls)) {
    if (typeof value === 'string' && accepts(key, cid)) result[key] = value
  }
  if (cid) result.rc_cid = cid
  return result
}

// 以最後確認的快照做三方比對。整份背包（含金額、劍、錢袋）不可拆，避免複製金幣。
// 保留技能與按鍵列、任務與獎勵間的相依性。不確定能否合併時交回既有衝突流程。
export function mergeProgress(base, local, cloud) {
  const cid = local.rc_cid
  if (!cid || base?.rc_cid !== cid || cloud.rc_cid !== cid) return null
  const out = {}
  const changed = [new Set(), new Set()]
  for (const key of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(cloud)])) {
    const a = local[key], b = cloud[key], prev = base[key]
    if (a !== b && a !== prev && b !== prev) return null
    if (a !== b) changed[a === prev ? 1 : 0].add(key)
    const value = a === prev ? b : a
    if (value !== undefined) out[key] = value
  }
  const abilities = ['rc_grow', 'rc_hotbar_' + cid, 'rc_hotbar2_' + cid, 'rc_equip_' + cid]   // 裝哪兩把、兩套快捷列
  const assets = ['rc_inv_' + cid, 'rc_loot_' + cid, 'rc_mine_' + cid]
  const independent = ['rc_qual', 'rc_tut', 'rc_input_v1', 'rc_mouse_invert', 'rc_mouse_sensitivity', 'rc_music_volume']
  const groups = changed.map(side => [...side].filter(k => !independent.includes(k)))
  if (groups.every(g => g.length)) {
    const separate = groups.some((keys, i) => keys.every(k => abilities.includes(k)) &&
      groups[1-i].every(k => assets.includes(k)))
    if (!separate) return null
  }
  const entries = Object.entries(out)
  if (entries.some(([, v]) => v.length > 16000) ||
      entries.reduce((n, [k, v]) => n + k.length + v.length, 0) > 40000) return null
  return out
}

// 本機進度快照。存檔器與開頁的基準要用同一套規則、同一個順序，雜湊才能比。
const CORE = /^rc_(?:cid|name|look|grow)$/
export function collect(store, skipped = () => {}) {
  const cid = store.getItem('rc_cid') || '', keys = [], out = {}
  let total = 0
  for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && accepts(k, cid)) keys.push(k) }
  // 角色核心 → 目前角色的每角色資料 → 其他（設定等）；同一類依名稱排序
  const rank = k => CORE.test(k) ? 0 : perCharacter.test(k) ? 1 : 2
  keys.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))
  for (const k of keys) {
    const v = store.getItem(k)
    if (v == null || v.length > 16000) continue
    if (total + v.length + k.length > 40000) { skipped(k); continue }
    out[k] = v; total += v.length + k.length
  }
  return out
}
/* FNV-1a 32 位元雜湊（比對進度內容有沒有變；40 KB 字串約 0.1 毫秒） */
export function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) } return (h >>> 0).toString(36) }

/* 開頁、玩家能操作之前呼叫。mp_svh＝起點內容的雜湊，mp_svo＝起點屬於誰。
   已經有起點就不動：內容和它不同，表示上次玩出的進度還沒上雲（重整、關頁都還認得）。
   沒有起點、也證明不了這份內容來自雲端（舊版留下的、別人的起點）→ mp_svu 記成「無法證明沒變動」，
   之後雲端不能直接蓋過來，要讓玩家看到兩邊再選。沒有角色時不記，免得把遊戲寫的預設值當成進度。 */
export function seedBase(store, owner) {
  if (!store.getItem('rc_cid') || !store.getItem('rc_name') || !owner) return false
  const had = store.getItem('mp_svh'), whose = store.getItem('mp_svo') || (had ? store.getItem('mp_uid') || owner : '')
  if (whose !== owner) store.setItem('mp_svu', '1')
  if (!had) store.setItem('mp_svh', fnv(JSON.stringify(collect(store))))
  store.setItem('mp_svo', owner)
  return true
}
