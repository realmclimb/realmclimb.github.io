// 單一世界的領獎收據。結算編號由世界給，一次死亡一個角色只有一張。
// 收據和角色存檔放在同一個地方（rc_wpay_<角色編號>，跟著雲端存檔走），順序是：發獎寫進存檔 → 記收據 → 回報世界。
// 回報沒送到、換分頁、重新整理，世界都會再送同一張，靠這份收據只發一次。
export const KEEP = 120 // 世界收到回報就不再送，留最近的就夠
export function createPay(store = safe(), cid = () => read(store, 'rc_cid')) {
  const memory = new Set() // 存不進去時至少這一頁不會重發
  const key = () => 'rc_wpay_' + (cid() || 'x')
  const list = () => {
    try {
      const l = JSON.parse(read(store, key()) || '[]')
      return Array.isArray(l) ? l.filter((s) => typeof s === 'string') : []
    } catch (e) { return [] }
  }
  return {
    has: (sid) => memory.has(key() + sid) || list().includes(sid),
    add(sid) {
      memory.add(key() + sid)
      const l = list()
      if (l.includes(sid)) return
      try { store?.setItem(key(), JSON.stringify([...l, sid].slice(-KEEP))) } catch (e) {}
    },
  }
}
function safe() { try { return globalThis.localStorage } catch (e) { return null } }
function read(store, k) { try { return store?.getItem(k) || '' } catch (e) { return '' } }
