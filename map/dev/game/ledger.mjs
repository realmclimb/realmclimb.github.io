// 12-21 Astra 複審 #318 P1 二：委託、支線入帳收據的獨立帳本 rc_ledger_<角色編號>。
// 正式站 v0.14 舊版不認識這個鍵，完全不會碰；舊版存背包（rc_inv_<角色>）、成長（rc_grow）時會把那兩份存檔裡的收據洗掉，
// 所以「入帳過了沒」一律看「原本存檔裡的收據 ∪ 這本帳」。
// 格式：{ "inv": [背包收據…], "xp": [經驗收據…] }，各留最近 LEDGER_MAX 張。
// dev/combat/combat.js 的 ledgerRead／ledgerAdd／ledgerDrop 是同一套格式的內嵌版本（戰鬥區塊不能 import），兩邊由 ledger.test.mjs 對拍。
// 寫入順序（不會重複發）：先把收據記進帳本並讀回確認 → 再寫背包／成長存檔（含收據）→ 存檔失敗就把帳本這張收據拿掉。
// 任何一步中斷：帳本記了但存檔沒寫成 → 之後判定「已入帳」，最多少發這一筆，不會多發；帳本沒記成 → 整筆不做，之後重來。
export const LEDGER_MAX = 60
export const ledgerKey = (cid) => (cid ? 'rc_ledger_' + cid : '')
const list = (a) => (Array.isArray(a) ? a.filter((r) => typeof r === 'string').slice(-LEDGER_MAX) : [])

export function readLedger(store, key) {
  if (!store || !key) return { inv: [], xp: [] }
  try {
    const d = JSON.parse(store.getItem(key) || 'null')
    return { inv: list(d?.inv), xp: list(d?.xp) }
  } catch (e) {
    return { inv: [], xp: [] }
  }
}
export const ledgerHas = (store, key, kind, rc) => !!rc && readLedger(store, key)[kind].includes(rc)

// 記一張收據；寫完讀回來核對，確定寫進去了才回 true
export function ledgerAdd(store, key, kind, rc) {
  if (!store || !key || !rc) return false
  const L = readLedger(store, key)
  if (!L[kind].includes(rc)) L[kind] = [...L[kind], rc].slice(-LEDGER_MAX)
  try {
    store.setItem(key, JSON.stringify(L))
  } catch (e) {
    return false
  }
  return ledgerHas(store, key, kind, rc)
}

// 存檔失敗時把剛記的收據拿掉（拿不掉也只是「少發」，不會多發）
export function ledgerDrop(store, key, kind, rc) {
  if (!store || !key || !rc) return false
  const L = readLedger(store, key)
  if (!L[kind].includes(rc)) return true
  L[kind] = L[kind].filter((r) => r !== rc)
  try {
    store.setItem(key, JSON.stringify(L))
    return true
  } catch (e) {
    return false
  }
}
