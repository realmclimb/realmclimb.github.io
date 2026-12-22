/* 右上角的多人連線狀態：先把傳輸層的訊號翻成「階段」，再把階段翻成玩家看得懂的字。
   換連線層時只要換 wsPhase（或讓新連線層直接給階段名），PHASES 和畫面都不用動。這個檔不碰畫面、不連網。 */

/* 階段 → [樣式, 文字]。樣式：on 綠燈、wait 黃燈（會自己好）、空字串灰燈 */
export const PHASES = {
  connecting: ['wait', '連線中'],
  reconnecting: ['wait', '重新連線中'],
  full: ['wait', '人數已滿，先單機遊玩，有空位會自動加入'],
  paused: ['', '多人暫停，單機可以玩'],
  replaced: ['', '多人已中斷，請重新整理'],
  moved: ['', '多人已移到另一個分頁'],
}
export function statusText(phase, online = 1) {
  return phase === 'online' ? ['on', '線上 ' + online + ' 人'] : PHASES[phase] || PHASES.paused
}

const FULL_FRESH = 45000   /* 滿員時每 30 秒重試一次。超過這麼久沒再收到「滿員」，表示現在是別的原因 */
const PATIENCE = 60000     /* 連不上超過一分鐘（中繼故障、額度用完）就不再說「連線中」，但背景仍會繼續試 */

/* 目前中繼連線（js/sb/transport-ws.js）的訊號 → 階段。
   s：{ waiting 地圖還沒建好、還沒開始連（載入再久也不算連不上）, room 有沒有房間, moved 這頁已交接, connected, ever 連上過, downFor 沒連上多久, error 這次斷線後的 stats.wsError, errorFor 這個錯誤多久沒更新 }
   兩個「多久」由 netClock 用畫面醒著的時間算：整頁卡住或分頁在背景時，重試也停著，不能把那段算成連不上。
   error.code：4003／'full' 滿員、4005 驗證不過（第二次起不再重試）、4002 被同一個連線取代（不再重試） */
export function wsPhase(s) {
  if (s.moved) return 'moved'
  if (s.waiting) return 'connecting'
  if (!s.room) return 'paused'
  if (s.connected) return 'online'
  const e = s.error
  if (e?.code === 4002) return 'replaced'
  if (e?.code === 4005 && e.tries > 1) return 'paused'
  if ((e?.code === 4003 || e?.code === 'full') && s.errorFor < FULL_FRESH) return 'full'
  if (s.downFor > PATIENCE) return 'paused'
  return s.ever ? 'reconnecting' : 'connecting'
}

/* 醒著的時間：每次更新最多算 2 秒。mp.js 每 1.5 秒與連線變動時呼叫，回傳 wsPhase 要的那幾項 */
export function netClock(now = Date.now) {
  let awake = 0, last = now(), down = 0, on = false, ever = false, error = null, errorAt = 0, old = null, wired = false
  return (connected, wsError, ready) => {
    const t = now(); awake += Math.min(2000, Math.max(0, t - last)); last = t
    if (ready && !wired) { wired = true; down = awake }   /* 拿到連線程式才開始計時：進場時它要排在模型下載後面 */
    if (connected !== on) { on = connected; down = awake; if (on) { ever = true; old = wsError || null } }
    if (wsError && wsError !== error) { error = wsError; errorAt = awake }
    return { connected, ever, downFor: awake - down, error: error === old ? null : error, errorFor: awake - errorAt }
  }
}
