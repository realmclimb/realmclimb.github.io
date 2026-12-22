/* 連不上雲端時多久再試（純函式＋一個旁聽器，不碰畫面；mp.js、account.mjs 使用，cloud_retry.test.mjs 測試）。
   依錯誤性質分開：
     斷線、逾時、5xx   常常幾秒就好：2、4、8、15 秒，之後每 20 秒
     429 太多人        照伺服器給的 Retry-After；沒給就 10、20、30、60 秒
     402／540          額度用完、專案暫停，要等人處理：固定每 20 秒問一次，十次之後每 60 秒
     其他              5、10、20、40、60 秒
   畫面回到前景、網路回來、玩家按重試：立刻檢查一次（kick），彼此最少隔 3 秒。
   伺服器指定了等待時間就一定等到那時候：上面三種都不能提早，也不設上限。 */
const STEPS = { net: [2, 4, 8, 15, 20], busy: [10, 20, 30, 60], wait: [20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 60], other: [5, 10, 20, 40, 60] }
export const KICK_GAP = 3000
const TIMER_MAX = 2 ** 31 - 1   // 瀏覽器計時器的上限（約 24 天），更久就分段等

export function kindOf(status, code) {
  if (status === 429) return 'busy'
  if (status === 402 || status === 540) return 'wait'
  if (status >= 500 || ['timeout', 'unavailable'].includes(code)) return 'net'
  return 'other'
}
/* n＝第幾次連續失敗（從 0 起）。after＝伺服器要求的等待毫秒（沒有就 0）。前後 15% 隨機，免得大家同一秒回來 */
export function waitMs({ status = 0, code = '', after = 0 }, n, rnd = Math.random()) {
  if (after > 0) return after + Math.round(1000 * rnd)   // 只能比伺服器要求的晚，不能早
  const s = STEPS[kindOf(status, code)]
  return Math.round(s[Math.min(n, s.length - 1)] * 1000 * (.85 + .3 * rnd))
}
/* Retry-After：秒數或日期 */
export function retryAfter(text, now = Date.now()) {
  if (!text) return 0
  const v = /^\s*\d+\s*$/.test(text) ? +text * 1000 : Date.parse(text) - now
  return v > 0 ? v : 0
}
/* 資料庫與登入元件不會把 HTTP 狀態和 Retry-After 交出來。旁聽往雲端的請求，只記最後一次的結果，內容不動。 */
export function listen(win, isCloud, now = Date.now) {
  const last = { status: 0, code: '', after: 0, at: 0, until: 0 }
  const fetch0 = win.fetch
  // until＝伺服器要我們等到什麼時候。別的請求失敗不會取消它，只有服務真的又肯回答（成功）才取消
  const note = o => {
    Object.assign(last, { status: 0, code: '', after: 0, at: now() }, o)
    if (o.after) last.until = Math.max(last.until, now() + o.after)
    else if (o.status >= 200 && o.status < 300) last.until = 0
  }
  win.fetch = function (input, init) {
    const p = fetch0.apply(this === undefined ? win : this, arguments)
    let mine = false
    try { mine = isCloud(String(input?.url || input)) } catch {}
    if (mine) p.then(r => note({ status: r.status, after: r.status === 429 || r.status === 503 ? retryAfter(r.headers.get('Retry-After'), now()) : 0 }), () => note({ code: 'unavailable' }))
    return p
  }
  return last
}
/* 排程：fail() 之後排下一次，kick() 立刻檢查一次。run 自己負責不重複執行 */
/* held()＝伺服器指定的最早時間（沒有就 0） */
export function createRetry({ run, held = () => 0, now = Date.now, set = setTimeout, clear = clearTimeout, rnd = Math.random }) {
  let n = 0, timer = 0, kicked = -Infinity, at = 0
  function arm() {
    const ms = Math.max(0, at - now())
    timer = set(() => { timer = 0; if (ms > TIMER_MAX) return arm(); at = 0; run() }, Math.min(ms, TIMER_MAX))
  }
  return {
    fail(why) { clear(timer); const ms = Math.max(waitMs(why, n++, rnd()), held() - now()); at = now() + ms; arm(); return ms },
    kick() { if (now() < held() || now() - kicked < KICK_GAP) return false; kicked = now(); clear(timer); timer = 0; run(); return true },
    ok() { clear(timer); timer = 0; n = 0; at = 0 },
    get at() { return at },
  }
}
