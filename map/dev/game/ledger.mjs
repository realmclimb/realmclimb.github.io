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
// 任務首領另有 due（待領內容），見下面 dueOf。
// 格式：{ "inv": [已確認…], "xp": [已確認…], "prep": { "inv": [準備中…], "xp": [準備中…] } }，各留最近 LEDGER_MAX 張。
// 舊格式（只有 inv、xp 陣列）當作已確認。
// dev/combat/combat.js 的 ledgerRead／ledgerPrep／ledgerConfirm／ledgerDrop／ledgerFix 是同一套格式的內嵌版本（戰鬥區塊不能 import），
// 兩邊由 grow_ledger.test.mjs 對拍。
export const LEDGER_MAX = 60
export const KINDS = ['inv', 'xp']
export const ledgerKey = (cid) => (cid ? 'rc_ledger_' + cid : '')
// 12-22 Astra 第七串 P2：任務首領的收據（boss: 開頭，一個角色最多兩張）永久保留，不受筆數上限；其他收據照舊留最近 n 張
export const keepReceipts = (a, n) => a.filter((r, i) => r.startsWith('boss:') || i >= a.length - n)
const list = (a) => (Array.isArray(a) ? keepReceipts(a.filter((r) => typeof r === 'string'), LEDGER_MAX) : [])
// 12-22 Astra 第七串 P1：任務首領的待領內容 due＝{ xp: { 收據: 內容 }, inv: { 收據: 內容 } }。擊倒當下先寫這裡，入帳確認時同一筆寫入清掉；
// 沒有待領就不寫這一欄，帳本格式和以前一樣。
const isDue = (q) => !!q && typeof q === 'object' && !Array.isArray(q)
const dueOf = (d) => {
  const due = { inv: {}, xp: {} }
  for (const k of KINDS) if (isDue(d?.due?.[k])) for (const [rc, q] of Object.entries(d.due[k])) if (rc.startsWith('boss:') && isDue(q)) due[k][rc] = q
  return Object.keys(due.inv).length + Object.keys(due.xp).length ? { due } : {}
}

export function readLedger(store, key) {
  const empty = { inv: [], xp: [], prep: { inv: [], xp: [] } }
  if (!store || !key) return empty
  try {
    const d = JSON.parse(store.getItem(key) || 'null')
    return { inv: list(d?.inv), xp: list(d?.xp), prep: { inv: list(d?.prep?.inv), xp: list(d?.prep?.xp) }, ...dueOf(d) }
  } catch (e) {
    return empty
  }
}
function write(store, key, L) {
  try {
    store.setItem(key, JSON.stringify({ inv: L.inv, xp: L.xp, prep: L.prep, ...dueOf(L) }))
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
  if (!L.prep[kind].includes(rc)) L.prep[kind] = keepReceipts([...L.prep[kind], rc], LEDGER_MAX)
  return write(store, key, L) && ledgerPrepped(store, key, kind, rc)
}
// 準備中 → 已確認；讀回核對
export function ledgerConfirm(store, key, kind, rc) {
  if (!store || !key || !rc) return false
  const L = readLedger(store, key)
  L.prep[kind] = L.prep[kind].filter((r) => r !== rc)
  if (!L[kind].includes(rc)) L[kind] = keepReceipts([...L[kind], rc], LEDGER_MAX)
  if (L.due) delete L.due[kind][rc]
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
  L[kind] = keepReceipts([...L[kind], ...done.filter((r) => !L[kind].includes(r))], LEDGER_MAX)
  if (L.due) for (const r of done) delete L.due[kind][r]
  return write(store, key, L) ? done.length : 0
}

// ---------- 任務首領待領內容 ----------
// 帳本寫不進去（容量滿、分頁暫時不能寫）時退到 sessionStorage：同一個分頁重新整理還在，下次讀檔一起補。
const backupKey = (key) => key.replace('rc_ledger_', 'rc_due_')
const session = () => {
  try {
    return globalThis.sessionStorage || null
  } catch (e) {
    return null
  }
}
const readBackup = (key) => {
  try {
    return dueOf({ due: JSON.parse(session()?.getItem(backupKey(key)) || 'null') }).due || { inv: {}, xp: {} }
  } catch (e) {
    return { inv: {}, xp: {} }
  }
}
const writeBackup = (key, due) => {
  try {
    if (Object.keys(due.inv).length + Object.keys(due.xp).length) session()?.setItem(backupKey(key), JSON.stringify(due))
    else session()?.removeItem(backupKey(key))
    return !!session()
  } catch (e) {
    return false
  }
}
export const dueList = (store, key, kind) => ({ ...readBackup(key)[kind], ...(readLedger(store, key).due?.[kind] || {}) })
export function dueAdd(store, key, kind, rc, q) {
  if (!key || !rc) return false
  const L = readLedger(store, key)
  L.due = L.due || { inv: {}, xp: {} }
  L.due[kind][rc] = q
  if (write(store, key, L) && readLedger(store, key).due?.[kind][rc]) return true
  const b = readBackup(key)
  b[kind][rc] = q
  return writeBackup(key, b) && !!readBackup(key)[kind][rc]
}
// 入帳後清掉（帳本那一份在 ledgerConfirm 已經清過）。清不掉也不會重領：收據已確認
export function dueDone(store, key, kind, rc) {
  const L = readLedger(store, key)
  if (L.due?.[kind][rc]) {
    delete L.due[kind][rc]
    write(store, key, L)
  }
  const b = readBackup(key)
  if (b[kind][rc]) {
    delete b[kind][rc]
    writeBackup(key, b)
  }
}
