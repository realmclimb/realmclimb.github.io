/* 標題畫面的放行規則（純函式，不碰畫面、不連網；account.mjs 使用，account_gate.test.mjs 逐格測試）。
   兩條底線：一、甲的進度不能寫到乙；二、訪客的登入憑證只有這台有，不確定時一律留著，不能換成新訪客。

   查身分的結果 \ 本機      換帳號途中   沒有擁有者     擁有者＝這份憑證       擁有者≠這份憑證
   查到身分                 讀雲端切換   進（*1）       進                     讀雲端切換
   連不上（逾時、斷線、故障） 擋           擋             有角色→離線玩；否則擋  擋（登入做到一半）
   憑證作廢或不見了          重新登入     進（新訪客）   （*2）                  （*2）
   其他錯誤                 擋           擋             擋                     擋
   *1 沒有擁有者但已綁 Google＝第一次在這台登入，先讀雲端。
   *2 Google 帳號→重新登入；訪客或不確定→問要不要只存本機（問過就直接進）；連角色都沒有→當新訪客重新開始。 */

export function gate(s) {
  if (s.outcome === 'user')
    return s.switching || (s.owner ? s.owner !== s.user : s.linked) ? 'activate' : 'play'
  if (s.outcome !== 'down' && s.outcome !== 'gone') return 'blocked'
  if (s.switching) return s.outcome === 'down' ? 'blocked' : 'login'
  if (s.outcome === 'down')
    return s.owner && s.stored === s.owner && s.character ? 'offline' : 'blocked'
  if (!s.owner) return 'play'
  if (s.kind === 'google') return 'login'
  if (!s.character) return 'fresh'
  return s.accepted === s.owner ? 'local' : 'choose'
}

const DEAD = new Set(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found',
  'session_expired', 'user_not_found', 'user_banned'])
/* 伺服器明確說「這份憑證不能用」才算作廢。額度用完、太多人、專案暫停等回應（402、429、540）元件也會當成登出並刪掉憑證，
   這裡一律算連不上，憑證由 account.mjs 放回去，等服務恢復再用。 */
export function failure(e) {
  const code = String(e?.code || ''), text = String(e?.message || ''), name = String(e?.name || '')
  if (DEAD.has(code) || name === 'AuthSessionMissingError' || /invalid_grant|invalid refresh token|refresh token not found/i.test(code + ' ' + text)) return 'gone'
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
