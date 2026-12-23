/* 帳號還沒查清楚、先讓人玩本機進度的那一頁（index.html 的 RC_ENTRY），什麼時候可以在原地接上雲端與多人。mp.js 使用，entry.test.mjs 逐項測試。
   只有「登入的就是這份進度的主人」才接。別的帳號、憑證沒了、換帳號或登出做到一半都不接，等重新載入走 account.mjs 的完整判定。
   這裡只看身分，不寫雲端，也不替人建立新訪客（真正第一次來的人除外，照平常由存檔程式建立）。 */
const SESSION = 'dengjie-sb-auth', KEPT = 'realm.map.auth'   // KEPT：登入元件刪掉的憑證，account.mjs 也用
const read = text => { try { return JSON.parse(text) || {} } catch { return {} } }

/* ls：本機資料。raw：開頁當下的憑證。leaving()：正要去 Google 登入。client()：登入元件。back()：登入的是別的帳號，而且它的雲端讀得到了。
   tell(why)：為什麼還沒接上（cloud_note.mjs 的代號），給右上角的說明用。
   used：另一個分頁已經用掉的憑證。還沒換成新的之前不能再送，重複使用會讓伺服器連新的那份一起撤銷 */
export function createEntry({ ls, raw, leaving = () => false, client, back = () => {}, tell = () => {}, used = '' }) {
  let dead = '', told = false
  const owner = () => ls.get('realm.map.owner') || ls.get('mp_uid') || ''
  const moving = () => !!(ls.get('realm.map.switch') || ls.get('realm.map.signout') || leaving())
  return async function ready() {
    if (moving()) return false
    if (used && read(ls.get(SESSION)).refresh_token === used) return false
    const own = owner(), c = await client()
    c.auth.lastRefreshFailure = null   // 元件對失敗的憑證有一分鐘只回舊答案。這裡已經排了間隔，每次都真的問
    let user = (await c.auth.getSession()).data?.session?.user
    if (!user && own) {
      if (!ls.get(SESSION) && read(raw).user?.id === own) ls.set(KEPT, raw)
      const kept = read(ls.get(KEPT))
      if (kept.user?.id === own && kept.refresh_token !== dead && kept.refresh_token !== used) {
        const r = await c.auth.refreshSession({ refresh_token: kept.refresh_token })
        user = r.data?.session?.user
        // 伺服器明確說這份不能用了：這一頁不再問，留著下次開遊戲再試
        if (!user && /not_found|expired|already_used|banned/.test(r.error?.code || '')) dead = kept.refresh_token
        if (dead) tell('gone')
      }
    }
    if (moving() || owner() !== own) return false   // 等回應的時候，另一個分頁換了帳號或登出
    if (!user) return !own && !raw
    if (own ? user.id === own : user.is_anonymous === true) { ls.set(KEPT, null); return true }
    tell(told ? 'back' : 'other')
    if (!told && !(await c.rpc('player_get', {})).error) { told = true; tell('back'); back() }
    return false
  }
}
