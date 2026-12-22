/* 登入憑證出問題時怎麼分辨原因（純函式，不碰畫面、不連網；account.mjs 使用，account_gate.test.mjs 逐格測試）。
   能不能進遊戲、先玩哪一份由 index.html 的 accountStart 與 account.mjs 決定，這裡只管「憑證現在是什麼情況」。
   底線：訪客的登入憑證只有這台有，不確定時一律留著，不能換成新訪客。 */

const DEAD = new Set(['refresh_token_not_found', 'session_not_found',
  'session_expired', 'user_not_found', 'user_banned'])
/* 伺服器明確說「這份憑證不能用」才算作廢。額度用完、太多人、專案暫停等回應（402、429、540）元件也會當成登出並刪掉憑證，
   這裡一律算連不上，憑證由 account.mjs 放回去，等服務恢復再用。 */
export function failure(e) {
  const code = String(e?.code || ''), text = String(e?.message || ''), name = String(e?.name || '')
  // 每份憑證只能換一次新。兩個分頁同時換，慢的那個就會收到這個錯誤，新憑證其實在另一個分頁手上。
  if (code === 'refresh_token_already_used' || /refresh token: already used/i.test(text)) return 'used'
  if (DEAD.has(code) || name === 'AuthSessionMissingError' || /invalid_grant|invalid refresh token|refresh token not found/i.test(code + ' ' + text)) return 'gone'
  // 伺服器有回答、但不是認得的答案：狀態不明。額度、太多人、逾時（402、408、425、429）是服務忙，照連不上處理。
  if (name === 'AuthApiError' && e.status >= 400 && e.status < 500 && ![402, 408, 425, 429].includes(e.status)) return 'unknown'
  if (code === 'timeout' || code === 'unavailable' || name.startsWith('Auth') || e?.__isAuthError ||
      /fetch|network|load failed|importing a module|dynamically imported/i.test(text)) return 'down'
  return 'other'
}

/* 本機那份登入資料（登入元件存的）。只看是誰、是不是 Google，不外傳。 */
export function storedUser(text) {
  try {
    const s = JSON.parse(text)
    return s?.refresh_token && s.user?.id ? s.user : null
  } catch { return null }
}

export const tokenOf = text => { try { return JSON.parse(text)?.refresh_token || '' } catch { return '' } }
/* 現在存著的憑證是不是「別的分頁剛換好的」：讀得懂，而且不是失敗的那一份 */
export function freshCredential(text, failed) {
  const user = storedUser(text)
  return user && tokenOf(text) !== failed ? user : null
}
/* 等另一個分頁寫入新憑證。ms 為 0＝一直等。on(f) 接上瀏覽器的 storage 事件並回傳取消函式；另外固定輪詢，事件漏掉也等得到 */
export function awaitFresh({ read, failed, ms = 0, every = 250, on = () => () => {} }) {
  return new Promise(resolve => {
    let off = () => {}, poll = 0, limit = 0
    const end = v => { clearInterval(poll); clearTimeout(limit); off(); resolve(v) }
    const look = () => { const user = freshCredential(read(), failed); if (user) end(user); return !!user }
    if (look()) return
    off = on(look)
    poll = setInterval(look, every)
    if (ms) limit = setTimeout(() => { if (!look()) end(null) }, ms)
  })
}

export const WAITING = '另一個分頁可能正在更新登入狀態，進度已保留在本機。請稍候或重新登入。'
export const UNKNOWN = '暫時無法確認帳號狀態。你的本機進度仍會保留，請稍後重試。'
/* 這一刻的憑證是什麼情況：left＝這台已登出或換了擁有者（舊資料不能恢復）；fresh＝同一個人、已換成新的；same＝還是失敗的那份或沒有 */
export function standing({ text, failed, owner, ownerNow, leaving }) {
  const user = freshCredential(text, failed)
  if (leaving || ownerNow !== owner || user && user.id !== owner) return 'left'
  return user ? 'fresh' : 'same'
}
/* 再問一次憑證為什麼不能用。refresh 途中別的分頁可能剛好換新、登出或換帳號，所以拿到答案之後一定重看一次現在的憑證。
   回傳 user｜left｜gone｜used｜unknown｜down */
export async function recheckCredential({ refresh, verify, look, keep, drop }) {
  let result = 'user'
  const why = e => { const r = failure(e); return r === 'other' ? 'down' : r }
  try { await refresh() } catch (e) { result = why(e) }
  if (look() === 'left') return 'left'
  if (result === 'user') return result
  if (look() === 'fresh') {
    try { await verify(); return look() === 'left' ? 'left' : 'user' } catch (e) { return look() === 'left' ? 'left' : why(e) }
  }
  if (result === 'gone') drop(); else keep()
  return result
}
/* 真的要說「登入已失效」之前最後再看一次：查完到畫面跳出來之間也可能換新或登出 */
export function settle(result, look, act) {
  const now = look()
  if (now === 'left' || result === 'left') return act.left()
  if (now === 'fresh' || result === 'user') return act.restored()
  if (result === 'gone') return act.lost()   // 只有伺服器明確說作廢，才對玩家說失效
  if (result === 'used') return act.wait()
}
