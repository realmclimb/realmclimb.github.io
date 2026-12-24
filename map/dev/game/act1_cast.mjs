// 第一幕的現場安排（純函式，可在 node 測試）：依任務進度決定露米、蓋文站在哪、任務野獸放哪、黃昏要不要亮。
// 地圖（index.html 的 castTick、soloTick、storyHour）每 0.25 秒照結果擺放。讀檔、重整都由同一份進度重建，不靠一次性事件。
// 只搬玩家自己畫面上的人，不同步給其他玩家。

// 站位候選：由前往後找第一個沒被擋住的。露米離郵筒 4 m 以上，才不會搶走郵筒的互動鍵。
const MAILBOX = { key: 'mailbox', spots: [[424.6, 248.2], [424.8, 252.4], [425.5, 250], [416, 246.5]], face: [420, 250] }
// 找回郵袋後蓋文也趕到郵筒旁（12-22：走路改慢，原本要多跑一趟巡守哨，來回 500 公尺沒有事情發生）。離露米 3 m 以上，對話不會點錯人
const MAILBOX_GAVIN = { key: 'mailbox', spots: [[427.6, 246.6], [428, 254], [428.6, 250], [427.4, 244.4]], face: [420, 250] }
// 萊特岬：玩家從城那側（南邊）走近觀測台，兩人站在台子東西兩側，不擋路也不擋信號柱
const CAPE_LUMI = { key: 'cape', spots: [[590.4, 349.6], [590.8, 351], [591.5, 348.6], [592, 350]], face: [585, 350] }
const CAPE_GAVIN = { key: 'cape', spots: [[579.6, 349.8], [579.2, 351], [578.6, 348.8], [578, 350]], face: [585, 350] }
// 撞台之後：蓋文趴著、左腿壓在斷木下面，露米跪在他前面拉著他的手。位置就是演出座標（act1_rescue.mjs 的 SITE）裡兩人的位置，固定不挑。
// 姿勢由 rescue_motion.mjs 擺；模組還沒載好之前先用整個人躺平代替
const FALLEN = { key: 'fallen', fixed: true, spots: [[581.45, 347.89]], face: [585, 350], pose: 'down' }
const HELP = { key: 'help', fixed: true, spots: [[580.79, 346.78]], face: [581.45, 347.89] }
// 照護廊：瑟琳在藥草屋門前 (515.3,215.9)
const WARD_GAVIN = { key: 'ward', spots: [[518.6, 216.6], [519, 215.4], [519.4, 217.4], [511.8, 216.6]], face: [515.3, 213] }
const WARD_LUMI = { key: 'ward', spots: [[520.6, 217.4], [521, 215.8], [521.4, 218], [510.4, 217.2]], face: [518, 214] }

// 重新整理時人還留在原地用：地點名稱 → 站位（演出中的位置不留）
const PLACES = { lumi: { mailbox: MAILBOX, cape: CAPE_LUMI, ward: WARD_LUMI }, gavin: { mailbox: MAILBOX_GAVIN, cape: CAPE_GAVIN, ward: WARD_GAVIN } }
export const placeOf = (id, key) => PLACES[id]?.[key] ?? null

// null＝回平常的崗位與走動路線
export function castOf(v) {
  const s = v?.step ?? 0
  if (v?.quest === '02') return { lumi: MAILBOX, gavin: s >= 4 ? MAILBOX_GAVIN : null }
  if (v?.quest === '04') {
    // 第 3 步（抉擇）起觀測台已被撞斷；選完、演完，兩人就先回城，在照護廊等玩家
    if (s <= 2) return { lumi: CAPE_LUMI, gavin: CAPE_GAVIN }
    if (s === 3) return { lumi: HELP, gavin: FALLEN }
    // 選完之後露米攙著他走回城（act1_rescue.mjs），打夜鉤猞時已經不在現場；讀檔直接在照護廊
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
  if (v?.quest === '02' && (v.step === 1 || v.step === 2) && !v.flags?.wolfDown) return 'q-wolf'
  return null
}

// 路上的事：用走的要 40 秒以上的路，中段補一句話，不停下來、不用按鍵。每次進遊戲每句最多一次。
export const WAY = [
  { quest: '02', step: 0, x: 500, y: 250, r: 14, text: '蓋文在城門邊喊：「又要出去？草裡有狼，自己小心！」' },
  { quest: '02', step: 4, x: 351, y: 183, r: 14, text: '草叢裡掛著一小截紅線，和郵袋上的縫線一樣。' },
  { quest: '02', step: 5, x: 371, y: 201, r: 18, text: '郵袋破縫裡滑出一張明信片：「阿姨，今年的蘋果先別摘，我月底就到家。」你把它塞了回去。' },
  // 凱爾平常在鐘樓前那條街上走動，不在地圖屋裡
  { quest: '03', step: 0, x: 480, y: 249, r: 14, text: '露米在後頭喊：「凱爾八成又在鐘樓前面數步子，嘴裡唸個不停的就是他！」' },
  { quest: '03', step: 2, x: 575, y: 250, r: 22, text: '越往東走風越涼，聞得到河水的味道。碼頭就在前面。' },
  { quest: '03', step: 3, x: 585, y: 295, r: 24, text: '石板路上沾著新的泥印，一路往北門外拖過去，像是有什麼東西剛經過。' },
  { quest: '04', step: 0, x: 575, y: 318, r: 22, text: '風裡有一股桐油味。繩燈工坊就在城門裡頭，博特應該還在。' },
  { quest: '04', step: 6, x: 547, y: 268, r: 24, text: '街上的人都往北邊張望：「剛剛那一聲是什麼？你從岬上下來的？」' },
]
export function wayOf(v, x, y) {
  return WAY.find((w) => w.quest === v?.quest && w.step === v.step && Math.hypot(x - w.x, y - w.y) < w.r) ?? null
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
