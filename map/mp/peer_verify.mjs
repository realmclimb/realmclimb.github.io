// 0.17（v9，claude-verify）：別人畫面上的限定稱號與限定外觀要經過伺服器核對，不能改存檔就戴給別人看。
// 核對介面由隱藏任務掛上（dev/game/hidden_game.mjs）：window.__hiddenTitles（createTitleVerifier）、window.__hiddenCosmetics（createCosmeticVerifier），
// 兩者都只查公開查詢（hidden_titles／hidden_cosmetics），合併查詢、快取、節流都在 dev/game/hidden_server.mjs 的 createPublicCheck。
// 規則（fail closed）：
//   一般稱號照舊顯示，不查伺服器。
//   限定稱號（稀有、全服唯一）、限定外觀（斗笠、郵差包、提燈）：核對介面不在（隱藏任務沒掛上、已銷毀）、總開關關閉、
//   查詢中、伺服器沒有紀錄、名字不符、查詢失敗、介面丟錯——一律不顯示（稱號拿掉、外觀畫成沒戴）。
//   檢視端自己在本機或預覽站開示範（?title=demo／?cosmetic=demo，appearanceDemo 只看主機名，正式站一律 false）才照廣播顯示。
// 自己的畫面照舊顯示自己存檔的狀態（這裡只處理遠端玩家）。
import { TITLES } from '../dev/game/titles.mjs'
import { pieces } from '../dev/game/cosmetics.mjs'

// 稀有、全服唯一的稱號一律要核對（以後新增的限定稱號就算核對介面還不認得，也是不顯示）
export const limitedTitle = (id) => typeof id === 'string' && Object.hasOwn(TITLES, id) && TITLES[id].tier !== 'normal'
// 外觀碼裡要核對的位元（目前三件都是隱藏任務的限定外觀）
export const LIMITED_WEAR = pieces.reduce((m, p) => m | p.bit, 0)

export function shownTitle(id, ci, name, V, demo = false) {
  if (!id) return null
  if (!limitedTitle(id) || demo) return id
  try {
    if (V && V.isLimited(id) && V.check(ci, name, id) === 'yes') return id
  } catch (e) {}
  return null
}

export function shownWear(code, ci, name, V, demo = false) {
  const c = Number.isInteger(code) && code >= 0 && code <= 7 ? code : 0
  if (!(c & LIMITED_WEAR) || demo) return c
  try {
    const m = V ? V.mask(ci, name, c) : 0
    if (Number.isInteger(m)) return c & (m | ~LIMITED_WEAR)
  } catch (e) {}
  return c & ~LIMITED_WEAR
}

// 自己的廣播要不要帶角色編號（ci）：核對打開（總開關打開、隱藏任務實例有效），而且自己正戴著限定稱號或限定外觀時才帶，
// 別人要用它查伺服器；其他時候不帶（總開關關閉期間不讓角色編號在多人廣播外流，見 spec 第 8 節「搶先登記」）。
export function wantCid(title, code, VT, VC) {
  try {
    if (limitedTitle(title) && VT?.live?.() === true) return true
    return Number.isInteger(code) && !!(code & LIMITED_WEAR) && VC?.live?.() === true
  } catch (e) {
    return false
  }
}

// 遠端角色編號：跟伺服器同一個格式才收（其他一律當作沒有）
export const peerCid = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v) ? v : '')
