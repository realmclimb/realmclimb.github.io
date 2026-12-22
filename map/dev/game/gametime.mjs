// 12-21 晝夜系統（預覽版，製作人選 A 方案，0.17 之後才上線）：遊戲時間換算、伺服器校時、各時刻的光線參數。
// 規則：遊戲一天＝現實 2 小時；夜晚 30 分鐘、黎明 7 分鐘、白天 76 分鐘、黃昏 7 分鐘（白天連同黎明、黃昏共 90 分鐘）。
// 所有玩家同一刻看到同一個時段：遊戲時間只由「校正後的現在時刻（UTC 毫秒）」算出，不需要伺服器存狀態，也不看電腦的時區。
// 錨點：台灣時間 2026-01-01 00:00＝遊戲午夜。一輪 2 小時剛好整除 24 小時，所以「台灣時間每逢偶數整點＝遊戲午夜 00:00、奇數整點＝正午 12:00」。
// 伺服器（SQL）要核對時可以用同一條公式：週期內分鐘＝((epoch 毫秒 − ANCHOR) mod 7200000) / 60000，再查下面 SEGMENTS。
// 這個檔案不碰 DOM、不碰 three，可在 node 測試；畫面套用在 dev/render/daynight.mjs。

export const CYCLE = 2 * 3600e3
export const ANCHOR = Date.UTC(2025, 11, 31, 16) // 台灣時間 2026-01-01 00:00
export const PHASES = { day: '白天', dusk: '黃昏', night: '夜晚', dawn: '黎明' }

// [週期內起始分鐘, 結束分鐘, 相位, 遊戲時刻起, 遊戲時刻迄]；夜晚跨過午夜，拆成頭尾兩段
export const SEGMENTS = [
  [0, 15, 'night', 0, 4.5],
  [15, 22, 'dawn', 4.5, 7],
  [22, 98, 'day', 7, 17],
  [98, 105, 'dusk', 17, 19.5],
  [105, 120, 'night', 19.5, 24],
]

const mod = (a, n) => ((a % n) + n) % n

// 校正後的毫秒 → 遊戲時間。out 可傳入同一個物件重複使用（每幀不建新物件）
export function gameTimeAt(ms, out = {}) {
  const rel = ms - ANCHOR
  const inCycle = mod(rel, CYCLE)
  const min = inCycle / 60e3
  let s = SEGMENTS[SEGMENTS.length - 1]
  for (let i = 0; i < SEGMENTS.length; i++)
    if (min < SEGMENTS[i][1]) {
      s = SEGMENTS[i]
      break
    }
  const k = (min - s[0]) / (s[1] - s[0])
  out.minute = min
  out.hour = mod(s[3] + (s[4] - s[3]) * k, 24)
  out.phase = s[2]
  out.night = s[2] === 'night'
  out.day = Math.floor(rel / CYCLE) // 第幾個遊戲日（錨點那天＝0）
  return out
}

// 遊戲時刻（0～24）→ 相位；固定時刻（?gt=）與光線用
export function phaseOfHour(h) {
  h = mod(h, 24)
  return h < 4.5 || h >= 19.5 ? 'night' : h < 7 ? 'dawn' : h < 17 ? 'day' : 'dusk'
}

// 遊戲時刻 → 週期內第幾分鐘（gameTimeAt 的反函數，影片加速與測試用）
export function minuteOfHour(h) {
  h = mod(h, 24)
  for (const s of SEGMENTS) if (h >= s[3] && h < s[4]) return s[0] + ((h - s[3]) / (s[4] - s[3])) * (s[1] - s[0])
  return 0
}

export const clockText = (h) => {
  const m = Math.floor(mod(h, 24) * 60 + 1e-6)
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}

// ---------- 伺服器校時 ----------
// 來源（越準越優先）：多人連線中繼的 welcome（帶伺服器毫秒，誤差約單程延遲）＞ 同源回應的 Date 標頭（只到秒）＞ 本機時間。
// 取不到任何校正值時退回本機時間（offset 0）。
export function createClock({ now = () => Date.now() } = {}) {
  let offset = 0,
    err = Infinity,
    source = 'local'
  const sample = (server, at, uncertainty, src) => {
    if (!Number.isFinite(server) || !Number.isFinite(at) || server <= 0) return false
    // 同等或更準的來源才換；重連拿到新的 welcome 也會更新
    if (uncertainty > err) return false
    offset = server - at
    err = uncertainty
    source = src
    return true
  }
  return {
    now: () => now() + offset,
    get offset() {
      return offset
    },
    get source() {
      return source
    },
    // 中繼 welcome：server＝伺服器的 Date.now()，at＝收到時的本機時間
    relay: (server, at = now()) => sample(server, at, 250, 'relay'),
    // 一般回應的 Date 標頭（整秒，取中間值 +0.5 秒）；at＝收到標頭時的本機時間
    header(date, at = now()) {
      const t = Date.parse(date || '')
      return Number.isFinite(t) && sample(t + 500, at, 1500, 'http')
    },
  }
}

// 整頁共用一個（mp.js 的中繼 welcome、index.html 的 Date 標頭都餵給它；importmap 讓兩邊拿到同一個模組實例）
export const serverClock = createClock()

// 包一層 WebSocket：只多聽一個 message 事件，看到中繼的 welcome 就回報伺服器時間；不改原本的傳輸行為
export function serverTimeSocket(WS, onTime, now = () => Date.now()) {
  if (typeof WS !== 'function') return WS
  return class extends WS {
    constructor(...a) {
      super(...a)
      try {
        this.addEventListener('message', (ev) => {
          const raw = ev && ev.data
          if (typeof raw !== 'string' || !raw.startsWith('{"t":"welcome"')) return
          const at = now()
          try {
            const m = JSON.parse(raw)
            if (m && m.t === 'welcome' && Number.isFinite(m.now)) onTime(m.now, at)
          } catch (e) {}
        })
      } catch (e) {}
    }
  }
}

// ---------- 光線參數 ----------
// 只回傳「相對於現在白天光線」的倍率與混色，正午（白天中段）全部是原值：關掉晝夜時看到的就是正午。
const SS = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const DEG = Math.PI / 180
const set3 = (a, x, y, z) => {
  a[0] = x
  a[1] = y
  a[2] = z
}
// 太陽：06:00 日出、18:00 日落，正午方向＝現在固定的太陽方向（仰角約 56°）
export const NOON_DIR = (() => {
  const x = -0.45,
    y = 0.75,
    z = 0.35,
    l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
})()
const NOON_ELEV = Math.asin(NOON_DIR[1])
const NOON_AZ = Math.atan2(NOON_DIR[2], NOON_DIR[0])
// 遊戲時刻 → 太陽方向與仰角（弧度）。仰角可以是負的（在地平線下）
export function sunPath(h, out = [0, 0, 0]) {
  const e = NOON_ELEV * Math.sin((Math.PI * (h - 6)) / 12)
  const a = NOON_AZ + ((h - 12) / 6) * 80 * DEG
  const c = Math.cos(e)
  out[0] = c * Math.cos(a)
  out[1] = Math.sin(e)
  out[2] = c * Math.sin(a)
  return out
}

// 夜晚程度（0 白天～1 夜晚）與晨昏暖光（0～1，日出日落最強）
export function nightness(h) {
  h = mod(h, 24)
  if (h >= 12) return SS(17.95, 19.3, h)
  return 1 - SS(4.7, 6.05, h)
}
export function twilight(h) {
  h = mod(h, 24)
  const g = (c, w) => Math.exp(-(((h - c) / w) ** 2))
  const v = Math.min(1, g(17.9, 0.62) + g(6.1, 0.62))
  return v < 1e-3 ? 0 : v // 白天中段剛好是 0（正午不動任何顏色）
}

// 夜晚可玩性下限：這幾個值是給製作人調的（夜晚亮度、月光、燈光顏色）
export const NIGHT = {
  moon: 0.4, // 月光強度（白天太陽＝1）
  ambient: 0.5, // 天光（半球光）
  exposure: 0.6, // 整體曝光
  lamp: [1.0, 0.62, 0.3], // 燈火顏色（暖琥珀）
}
// 12-21 製作人第二輪：黎明和黃昏要「不看字幕也一眼分得出早上還是傍晚」。
//   黎明：偏冷、淡粉紫配淡藍、飽和度低、地面有晨霧、影子短而淡（主光仰角至少 38°、主光弱、天光強）。
//   黃昏：暖橘金、飽和度高、影子長、對比強（主光仰角最低 12°、主光加強、天光壓低、霧少）。
export const DAWN = {
  minElev: 38, // 主光最低仰角（度）：影子短
  sun: -0.5, // 主光強度在晨光最濃時 ×(1−0.5)：影子淡
  ambient: 0.1, // 天光加一點：影子更淡
  sunColor: [1, 0.86, 0.95], // 太陽很低時的顏色：淡粉紫
  fog: [0.8, 0.82, 0.92], // 霧色：淡藍紫
  fogMix: 0.8,
  mist: 1.4, // 霧的濃度 ×(1＋1.4)：晨霧
  skyGlow: [0.46, 0.38, 0.6], // 地平線光暈
  skyTint: [0.95, 0.94, 1.03], // 整片天空的色偏（稍微降飽和、偏冷）
  cloud: [0.97, 0.9, 1.0], // 雲的顏色
}
export const DUSK = {
  minElev: 12, // 影子長
  sun: 0.3, // 主光 ×(1＋0.3)：對比強
  ambient: -0.24, // 天光壓低
  sunColor: [1, 0.58, 0.22], // 暖橘金
  fog: [0.98, 0.55, 0.28],
  fogMix: 0.5, // 霧混得少，畫面清楚、飽和
  mist: -0.1,
  skyGlow: [0.92, 0.34, 0.05],
  skyTint: [1.07, 0.76, 0.54],
  cloud: [1.0, 0.62, 0.36],
}
const NIGHT_FOG = [0.12, 0.16, 0.28]

// 一次算好這個時刻的所有參數，寫進 out（每幀重用）
export function lookAt(h, out = {}) {
  h = mod(h, 24)
  const n = nightness(h),
    w = twilight(h)
  out.dawn = h < 12
  const sd = out.sunDir || (out.sunDir = [0, 0, 0])
  sunPath(h, sd)
  const md = out.moonDir || (out.moonDir = [0, 0, 0])
  sunPath(h + 12, md)
  // 月亮太低時抬到 22° 以上，影子不會拉到整片
  if (md[1] < Math.sin(22 * DEG)) {
    const c = Math.cos(22 * DEG),
      l = Math.hypot(md[0], md[2]) || 1
    md[0] = (md[0] / l) * c
    md[2] = (md[2] / l) * c
    md[1] = Math.sin(22 * DEG)
  }
  const T = out.dawn ? DAWN : DUSK
  const up = SS(-0.12, 0.12, sd[1]) // 太陽在地平線附近淡出
  const moon = n * NIGHT.moon
  out.useMoon = moon > up
  // 主光方向：太陽低於下限仰角時抬到下限（黎明 38°＝影子短、黃昏 12°＝影子長，也避免整片長影子和陰影痘），月亮另算
  const dir = out.dir || (out.dir = [0, 0, 0])
  if (out.useMoon) set3(dir, md[0], md[1], md[2])
  else {
    const m = Math.sin(T.minElev * DEG)
    if (sd[1] >= m) set3(dir, sd[0], sd[1], sd[2])
    else {
      const l = Math.hypot(sd[0], sd[2]) || 1,
        c = Math.cos(T.minElev * DEG)
      set3(dir, (sd[0] / l) * c, m, (sd[2] / l) * c)
    }
  }
  out.sun = Math.max(up * (1 + T.sun * w), moon)
  // 主光顏色倍率：太陽越低越接近晨昏色（黎明淡粉紫、黃昏橘金），月光偏藍
  const low = 1 - SS(0.12, 0.5, sd[1])
  const sc = out.sunColor || (out.sunColor = [1, 1, 1])
  if (out.useMoon) set3(sc, 0.56, 0.7, 1.0)
  else for (let i = 0; i < 3; i++) sc[i] = 1 + (T.sunColor[i] - 1) * low
  out.hemi = 1 - (1 - NIGHT.ambient) * n + T.ambient * w * (1 - n)
  const hc = out.hemiColor || (out.hemiColor = [1, 1, 1])
  // 天光顏色：黎明偏冷（藍紫）、黃昏偏暖（橘紅），夜晚偏藍
  const ww = w * (1 - n)
  hc[0] = 1 - 0.58 * n + (out.dawn ? -0.05 : 0.12) * ww
  hc[1] = 1 - 0.44 * n + (out.dawn ? -0.03 : -0.14) * ww
  hc[2] = 1 - 0.05 * n + (out.dawn ? 0.08 : -0.3) * ww
  out.exposure = 1 - (1 - NIGHT.exposure) * n + (out.dawn ? 0.03 : -0.02) * ww
  // 霧與地平線：晨昏各自的顏色、夜晚深藍（sRGB 目標色＋混合量）；黎明另外加濃（晨霧）
  const fc = out.fogColor || (out.fogColor = [0, 0, 0])
  for (let i = 0; i < 3; i++) fc[i] = T.fog[i] * (1 - n) + NIGHT_FOG[i] * n
  out.fogMix = Math.min(1, 0.92 * n + T.fogMix * ww)
  out.fogDensity = 1 + T.mist * ww
  // 天空與雲（daynight.mjs 讀）：晨昏色偏、地平線光暈顏色
  out.skyGlow = T.skyGlow
  const st = out.skyTint || (out.skyTint = [1, 1, 1]),
    ct = out.cloudTint || (out.cloudTint = [1, 1, 1])
  for (let i = 0; i < 3; i++) {
    st[i] = 1 + (T.skyTint[i] - 1) * w
    ct[i] = 1 + (T.cloud[i] - 1) * w
  }
  out.night = n
  out.warm = w
  // 地面主光先切到月亮，天空餘暉獨立延續到黃昏結束。最後 16 分鐘平滑入夜。
  out.afterglow = SS(17, 18.5, h) * (1 - SS(19 + 14 / 60, 19.5, h))
  out.lamps = h >= 12 ? SS(17.75, 18.45, h) : 1 - SS(5.55, 6.25, h) // 燈火：日落前後亮起、日出前後熄滅
  out.stars = SS(0.55, 0.95, n)
  return out
}
