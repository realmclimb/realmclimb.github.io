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
   s：{ waiting 地圖還沒建好、還沒開始連（載入再久也不算連不上）, room 有沒有房間, moved 這頁已交接, connected, ever 連上過, downAt 從何時開始沒連上, connectedAt 上次連上的時間, error＝stats.wsError, now }
   error.code：4003／'full' 滿員、4005 驗證不過（第二次起不再重試）、4002 被同一個連線取代（不再重試） */
export function wsPhase(s) {
  if (s.moved) return 'moved'
  if (s.waiting) return 'connecting'
  if (!s.room) return 'paused'
  if (s.connected) return 'online'
  const e = s.error && s.error.at >= (s.connectedAt || 0) ? s.error : null
  if (e?.code === 4002) return 'replaced'
  if (e?.code === 4005 && e.tries > 1) return 'paused'
  if ((e?.code === 4003 || e?.code === 'full') && s.now - e.at < FULL_FRESH) return 'full'
  if (s.now - s.downAt > PATIENCE) return 'paused'
  return s.ever ? 'reconnecting' : 'connecting'
}
