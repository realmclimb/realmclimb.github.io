// 12-21 21:50 製作人：「多一個時鐘告訴玩家遊戲內時間，可以做小一點放在右上角 線上幾人 已同步 下方」；21:55「時鐘風格要參照血魔球」。
// 做法照血魔球（vital_orb.mjs）的畫法：一顆小玻璃球，外圈同一個金屬環（CSS），球裡是當下遊戲時刻的天空，
// 太陽／月亮沿弧線從左升起、往右落下，夜裡有星星閃爍；底下一圈遠山剪影。玻璃用同一套：內緣變暗、左上月牙反光、右下環境反光。
// 數字照血魔球：無描邊的乾淨字體＋柔和陰影，時刻寫在球上，下方小字寫時段（白天／黃昏／夜晚／黎明）。
// 遊戲時刻由 index.html 的 window.__gameTime 提供（所有玩家同一刻同一時段）；沒有晝夜系統時整顆藏起來。
// 每秒只畫 4 張（太陽、月亮走得很慢）；分頁在背景、或被藏起來時不畫。這個檔案不碰 three。

// 天空色（上、下）依遊戲時刻內插：[時刻, 天頂, 地平線]
const SKY = [
  [0, [6, 9, 26], [16, 24, 56]],
  [4.5, [8, 12, 34], [22, 30, 66]],
  [5.6, [40, 44, 96], [226, 138, 92]],
  [7, [52, 112, 196], [156, 200, 236]],
  [12, [40, 108, 204], [164, 208, 242]],
  [17, [56, 110, 186], [190, 196, 210]],
  [18.2, [58, 50, 112], [240, 134, 74]],
  [19.5, [12, 14, 40], [30, 34, 70]],
  [24, [6, 9, 26], [16, 24, 56]],
]
export const PHASE_NAMES = { day: '白天', dusk: '黃昏', night: '夜晚', dawn: '黎明' }

export function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24
  let i = 0
  while (i < SKY.length - 2 && h >= SKY[i + 1][0]) i++
  const [h0, a0, b0] = SKY[i], [h1, a1, b1] = SKY[i + 1], f = (h - h0) / (h1 - h0)
  const mix = (p, q) => p.map((v, j) => Math.round(v + (q[j] - v) * f))
  return [mix(a0, a1), mix(b0, b1)]
}

// 太陽 06:00 從左邊升起、12:00 在頂、18:00 落到右邊；月亮 18:00～06:00 走同一條弧線。回傳 [0～1 的進度, 是不是太陽]
export function bodyAt(hour) {
  const h = ((hour % 24) + 24) % 24
  if (h >= 6 && h < 18) return [(h - 6) / 12, true]
  return [((h - 18 + 24) % 24) / 12, false]
}

export function clockText(hour) {
  const m = Math.floor((((hour % 24) + 24) % 24) * 60)
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}

const STARS = Array.from({ length: 14 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453, b = Math.sin(i * 78.233) * 12543.123
  return [a - Math.floor(a), (b - Math.floor(b)) * .55, .5 + (i % 3) * .25, i * 1.7]
})

export const SKY_CLOCK_CSS = `
#rcClock{position:fixed;top:40px;right:14px;z-index:11;width:66px;height:66px;pointer-events:auto;cursor:default}
body.dev #rcClock{right:270px}
#rcClock::before{content:'';position:absolute;inset:-4px;border-radius:50%;pointer-events:none;
 background:radial-gradient(circle at 50% 50%,transparent 58%,var(--ui-edge-dim,#6d5528) 59%,var(--ui-edge,#c9a35a) 63%,#2a1f10 66%,transparent 67%)}
#rcClock canvas{position:absolute;inset:4px;width:calc(100% - 8px);height:calc(100% - 8px);border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,.45)}
#rcClock[hidden]{display:none}
@media(min-width:701px) and (max-width:1000px),(min-width:701px) and (max-height:660px){#rcClock{width:54px;height:54px;top:38px}body[data-ui]:not(.rc-touch) #rcQuest .rcq-track{top:102px}}
@media(max-width:700px){#rcClock{top:8px;right:8px;width:56px;height:56px}}
@media(min-width:721px) and (max-height:540px){body.rc-touch #rcClock{top:8px;right:8px;width:56px;height:56px}}
`

export function createSkyClock(host, getTime) {
  const el = document.createElement('div')
  el.id = 'rcClock'
  el.setAttribute('role', 'img')
  const cv = document.createElement('canvas')
  el.appendChild(cv)
  host.appendChild(el)
  const g = cv.getContext('2d')
  let px = 0, size = 0, R = 0, k = 1, rim, shine, hills, font, font2, lastLabel = '', raf = 0, lastDraw = 0

  function fit() {
    const w = cv.clientWidth || 58, d = Math.min(3, window.devicePixelRatio || 1)
    if (Math.round(w * d) === px) return
    px = Math.round(w * d); cv.width = cv.height = px
    size = px; R = px / 2; k = px / 58
    rim = g.createRadialGradient(R * .95, R * .85, R * .45, R, R, R)
    rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(.8, 'rgba(0,0,0,.22)'); rim.addColorStop(1, 'rgba(0,0,0,.72)')
    shine = g.createLinearGradient(R * .3, R * .3, R * .9, R * .9)
    shine.addColorStop(0, 'rgba(255,255,255,.4)'); shine.addColorStop(1, 'rgba(255,255,255,0)')
    hills = g.createLinearGradient(0, size * .55, 0, size)
    hills.addColorStop(0, 'rgba(14,16,20,.92)'); hills.addColorStop(1, 'rgba(4,5,7,1)')
    font = `600 ${Math.round(size * .21)}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif`
    font2 = `500 ${Math.round(size * .135)}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif`
  }

  function draw(now) {
    const T = getTime()
    if (!T || !isFinite(T.hour)) { el.hidden = true; return }
    el.hidden = false
    fit()
    if (!size) return
    const t = now / 1000, hour = T.hour, [top, bot] = skyAt(hour)
    g.clearRect(0, 0, size, size)
    g.save()
    g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip()
    // 天空
    const sky = g.createLinearGradient(0, 0, 0, size * .78)
    sky.addColorStop(0, `rgb(${top})`); sky.addColorStop(1, `rgb(${bot})`)
    g.fillStyle = sky; g.fillRect(0, 0, size, size)
    // 星星：夜裡亮、黎明黃昏淡出
    const dark = Math.max(0, 1 - (top[0] + top[1] + top[2]) / 110)
    if (dark > .02) {
      for (const [x, y, r, p] of STARS) {
        g.globalAlpha = dark * (.55 + .45 * Math.sin(t * 1.3 + p))
        g.fillStyle = '#f4f1e2'
        g.beginPath(); g.arc(size * (.1 + x * .8), size * (.08 + y), r * k, 0, Math.PI * 2); g.fill()
      }
      g.globalAlpha = 1
    }
    // 太陽／月亮：沿球內的弧線走
    const [f, sun] = bodyAt(hour), ang = Math.PI * (1 - f)
    const bx = R + Math.cos(ang) * R * .7, by = size * .66 - Math.sin(ang) * R * .82
    const br = (sun ? 6 : 5) * k
    const glow = g.createRadialGradient(bx, by, br * .4, bx, by, br * (sun ? 3.4 : 2.6))
    glow.addColorStop(0, sun ? 'rgba(255,214,140,.75)' : 'rgba(210,226,255,.45)'); glow.addColorStop(1, 'rgba(255,214,140,0)')
    g.fillStyle = glow; g.fillRect(0, 0, size, size)
    g.fillStyle = sun ? (hour < 8 || hour > 16.5 ? '#ffc078' : '#fff2c8') : '#e8eefc'
    g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fill()
    if (!sun) { g.fillStyle = `rgb(${top})`; g.beginPath(); g.arc(bx + br * .45, by - br * .25, br * .85, 0, Math.PI * 2); g.fill() }
    // 遠山剪影（像血魔球裡的液面，讓下半部的字讀得清楚）
    g.beginPath(); g.moveTo(0, size)
    for (let x = 0; x <= size; x += 2 * k) {
      const q = x / size
      g.lineTo(x, size * (.57 + .05 * Math.sin(q * 7.1 + 1.3) + .03 * Math.sin(q * 15.7)))
    }
    g.lineTo(size, size); g.closePath(); g.fillStyle = hills; g.fill()
    // 玻璃：內緣變暗、左上月牙反光、右下環境反光（同血魔球）
    g.fillStyle = rim; g.fillRect(0, 0, size, size)
    g.beginPath(); g.arc(R, R, R * .86, Math.PI * 1.05, Math.PI * 1.62); g.arc(R * 1.06, R * 1.08, R * .86, Math.PI * 1.58, Math.PI * 1.1, true); g.closePath()
    g.fillStyle = shine; g.fill()
    g.beginPath(); g.arc(R, R, R * .9, Math.PI * .12, Math.PI * .45)
    g.lineWidth = 1.6 * k; g.strokeStyle = 'rgba(255,240,220,.16)'; g.lineCap = 'round'; g.stroke()
    g.restore()
    // 字：無描邊、柔和陰影（同血魔球的數字）
    const time = clockText(hour), name = PHASE_NAMES[T.phase] || ''
    g.save()
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 4 * k; g.shadowOffsetY = 1 * k
    g.font = font; g.fillStyle = '#fbf3e4'; g.fillText(time, R, R * 1.3)
    g.font = font2; g.fillStyle = 'rgba(236,220,186,.92)'; g.fillText(name, R, R * 1.62)
    g.restore()
    const label = '遊戲時間 ' + time + '・' + name
    if (label !== lastLabel) { lastLabel = label; el.setAttribute('aria-label', label); el.title = label }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop)
    if (document.hidden) return
    if (now - lastDraw < 250) return
    lastDraw = now
    draw(now)
  }
  raf = requestAnimationFrame(loop)
  return { el, draw: () => draw(performance.now()), stop: () => cancelAnimationFrame(raf) }
}
