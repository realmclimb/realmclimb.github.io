// 12-21 Astra 複審 #318 P1 二：委託、支線入帳收據的獨立帳本 rc_ledger_<角色編號>。
// 正式站 v0.14 舊版不認識這個鍵，完全不會碰；舊版存背包（rc_inv_<角色>）、成長（rc_grow）時會把那兩份存檔裡的收據洗掉。
// 第四輪（Astra 逐筆中斷測試）：每張收據分兩種狀態——
//   準備中（prep）：要開始入帳了，主檔（背包或 rc_grow）還沒確認寫進去；
//   已確認（inv／xp）：主檔寫入並讀回確認之後才改成已確認。
// 判斷「入帳過了沒」＝主檔收據 ∪ 帳本「已確認」。帳本只有「準備中」而主檔沒有收據＝沒發過，要補發。
// 舊版洗掉主檔收據、帳本已確認＝發過（擋住重複發）。
// 寫入順序：帳本記準備中（讀回確認）→ 主檔寫入（讀回確認）→ 帳本改已確認（讀回確認）；
//   主檔失敗：拿掉準備中；改已確認失敗：主檔還原成發獎前、拿掉準備中（整筆當沒發，之後補發）。
//   讀檔時「準備中、但主檔已有收據」的自動改成已確認（中斷在主檔與確認之間，重開會補上）。
// 格式：{ "inv": [已確認…], "xp": [已確認…], "prep": { "inv": [準備中…], "xp": [準備中…] } }，各留最近 LEDGER_MAX 張。
// 舊格式（只有 inv、xp 陣列）當作已確認。
// dev/combat/combat.js 的 ledgerRead／ledgerPrep／ledgerConfirm／ledgerDrop／ledgerFix 是同一套格式的內嵌版本（戰鬥區塊不能 import），
// 兩邊由 grow_ledger.test.mjs 對拍。
export const LEDGER_MAX = 60
export const KINDS = ['inv', 'xp']
export const ledgerKey = (cid) => (cid ? 'rc_ledger_' + cid : '')
const list = (a) => (Array.isArray(a) ? a.filter((r) => typeof r === 'string').slice(-LEDGER_MAX) : [])

export function readLedger(store, key) {
  const empty = { inv: [], xp: [], prep: { inv: [], xp: [] } }
  if (!store || !key) return empty
  try {
    const d = JSON.parse(store.getItem(key) || 'null')
    return { inv: list(d?.inv), xp: list(d?.xp), prep: { inv: list(d?.prep?.inv), xp: list(d?.prep?.xp) } }
  } catch (e) {
    return empty
  }
}
function write(store, key, L) {
  try {
    store.setItem(key, JSON.stringify(L))
    return true
  } catch (e) {
    return false
  }
}
// 已確認（只有這個算「發過」）
export const ledgerHas = (store, key, kind, rc) => !!rc && readLedger(store, key)[kind].includes(rc)
export const ledgerPrepped = (store, key, kind, rc) => !!rc && readLedger(store, key).prep[kind].includes(rc)

// 記成準備中；寫完讀回核對，確定寫進去了才回 true
export function ledgerPrep(store, key, kind, rc) {
  if (!store || !key || !rc) return false
  const L = readLedger(store, key)
  if (L[kind].includes(rc)) return true
  if (!L.prep[kind].includes(rc)) L.prep[kind] = [...L.prep[kind], rc].slice(-LEDGER_MAX)
  return write(store, key, L) && ledgerPrepped(store, key, kind, rc)
}
// 準備中 → 已確認；讀回核對
export function ledgerConfirm(store, key, kind, rc) {
  if (!store || !key || !rc) return false
  const L = readLedger(store, key)
  L.prep[kind] = L.prep[kind].filter((r) => r !== rc)
  if (!L[kind].includes(rc)) L[kind] = [...L[kind], rc].slice(-LEDGER_MAX)
  return write(store, key, L) && ledgerHas(store, key, kind, rc) && !ledgerPrepped(store, key, kind, rc)
}
// 拿掉準備中（主檔沒寫成）；拿不掉也沒關係：準備中本來就不算發過
export function ledgerDrop(store, key, kind, rc) {
  if (!store || !key || !rc) return false
  const L = readLedger(store, key)
  if (!L.prep[kind].includes(rc)) return true
  L.prep[kind] = L.prep[kind].filter((r) => r !== rc)
  return write(store, key, L)
}
// 讀檔時修補：準備中、但主檔已經有這張收據 → 改成已確認（中斷在主檔寫入與帳本確認之間）
export function ledgerFix(store, key, kind, mainRcpt = []) {
  if (!store || !key) return 0
  const L = readLedger(store, key)
  const done = L.prep[kind].filter((r) => mainRcpt.includes(r))
  if (!done.length) return 0
  L.prep[kind] = L.prep[kind].filter((r) => !done.includes(r))
  L[kind] = [...L[kind], ...done.filter((r) => !L[kind].includes(r))].slice(-LEDGER_MAX)
  return write(store, key, L) ? done.length : 0
}
