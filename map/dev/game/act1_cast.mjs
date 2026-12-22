// 第一幕的現場安排（純函式，可在 node 測試）：依任務進度決定露米、蓋文站在哪、任務野獸放哪、黃昏要不要亮。
// 地圖（index.html 的 castTick、soloTick、storyHour）每 0.25 秒照結果擺放。讀檔、重整都由同一份進度重建，不靠一次性事件。
// 只搬玩家自己畫面上的人，不同步給其他玩家。

// 站位候選：由前往後找第一個沒被擋住的。露米離郵筒 4 m 以上，才不會搶走郵筒的互動鍵。
const MAILBOX = { key: 'mailbox', spots: [[424.6, 248.2], [424.8, 252.4], [425.5, 250], [416, 246.5]], face: [420, 250] }
const POST = { key: 'post', spots: [[263.4, 325.2], [264.6, 326.8], [262.2, 324.2], [265.6, 324.6]], face: [262, 328] }
// 萊特岬：玩家從城那側（南邊）走近觀測台，兩人站在台子東西兩側，不擋路也不擋信號柱
const CAPE_LUMI = { key: 'cape', spots: [[590.4, 349.6], [590.8, 351], [591.5, 348.6], [592, 350]], face: [585, 350] }
const CAPE_GAVIN = { key: 'cape', spots: [[579.6, 349.8], [579.2, 351], [578.6, 348.8], [578, 350]], face: [585, 350] }
// 撞台之後：蓋文躺在台腳，露米蹲不下來（沒有動作），先站在他旁邊
const FALLEN = { key: 'fallen', spots: [[579.6, 349.8], [579.2, 351], [578.6, 348.8], [578, 350]], face: [585, 348], pose: 'down' }
const HELP = { key: 'help', spots: [[577.6, 348.4], [577.2, 350.6], [576.8, 349.4], [576.4, 348]], face: [579.6, 349.8] }
// 照護廊：瑟琳在藥草屋門前 (515.3,215.9)
const WARD_GAVIN = { key: 'ward', spots: [[518.6, 216.6], [519, 215.4], [519.4, 217.4], [511.8, 216.6]], face: [515.3, 213] }
const WARD_LUMI = { key: 'ward', spots: [[520.6, 217.4], [521, 215.8], [521.4, 218], [510.4, 217.2]], face: [518, 214] }

// null＝回平常的崗位與走動路線
export function castOf(v) {
  const s = v?.step ?? 0
  if (v?.quest === '02') return { lumi: MAILBOX, gavin: s === 5 ? POST : null }
  if (v?.quest === '04') {
    // 第 3 步（抉擇）起觀測台已被撞斷；擊倒夜鉤猞後兩人回城，在照護廊等玩家
    if (s <= 2) return { lumi: CAPE_LUMI, gavin: CAPE_GAVIN }
    if (s <= 4) return { lumi: HELP, gavin: FALLEN }
    return { lumi: WARD_LUMI, gavin: WARD_GAVIN }
  }
  return { lumi: null, gavin: null }
}

// 任務野獸（只有自己看得到、不進多人同步、不重生）：確保走到就有得打。同種的野外野獸打倒也算數，載入失敗也不會卡住。
export const SOLO = [
  { id: 'q-boar', sp: 'boar', x: 434, y: 250.5 },
  { id: 'q-wolf', sp: 'wolf', x: 404, y: 236 }, // 離拖痕那群野豬 28 m，真的只有牠一隻
]
export function soloOf(v) {
  if (v?.quest === '01' && v.step === 1) return 'q-boar'
  // 看腳印時狼就在前面草裡，露米那句「你走前面」才看得到對象
  if (v?.quest === '02' && (v.step === 1 || v.step === 2)) return 'q-wolf'
  return null
}

// 04 從領到燈件到回城報信，城北一帶固定是黃昏；離開這一帶就照大家共用的晝夜
export const DUSK = 17.85
export function storyHour(v, x, y) {
  return v?.quest === '04' && v.step >= 1 && Math.hypot(x - 585, y - 352) < 220 ? DUSK : null
}
// 光線往目標時刻走：走近的那一邊，最多 10 秒走完半天，看起來像太陽很快落下，不會一格跳過去
export function towardHour(from, to, dt) {
  const d = ((((to - from + 12) % 24) + 24) % 24) - 12
  const n = Math.min(Math.abs(d), dt * 1.2)
  return (((from + Math.sign(d) * n) % 24) + 24) % 24
}
