// 12-22 主線 05「七盞燈的缺口」：在薩洛坡頂對圖時，畫面上攤開凱爾的手繪圖，照對話唸到的那一句把燈一盞一盞點亮、用炭筆連起來。
// 原本每次調查都把鏡頭轉向兩三百公尺外的河邊，燈台小到看不出要看什麼（製作人：完全沒有重點的畫面轉動）→ 鏡頭不動，看圖就懂。
// 位置都用地圖實際座標（公尺，北在上）；chartOf 是純函式，可在 node 測試。
export const LAMPS = [[702, 352], [628, 400], [706, 440], [634, 497], [690, 548], [652, 600], [697, 655]]
const NAMES = ['第一盞', '第二盞', '第三盞', '第四盞', '第五盞', '第六盞', '第七盞']
const RIVER = [[590, 790], [630, 720], [660, 650], [652, 592], [660, 520], [668, 450], [662, 380], [655, 310], [650, 240]]
const VIEW = { x0: 548, x1: 792, y0: 326, y1: 692 }
const PLACES = [['艾柏城', 578, 335], ['萊特岬', 588, 368], ['克雷渡', 724, 462], ['艾柏水門', 594, 578], ['貝洛池', 606, 684]]

// 目前這一句要看到什麼。lit＝已點亮的盞數（累計）、add＝這一句新點亮的、link＝連到第幾盞、scrape＝被刮掉的那一段、note＝旁邊的小字
export function chartOf(at) {
  if (at?.quest !== '05') return null
  const { step, line } = at
  if (step === 1) return line < 2 ? { lit: 0, add: [], link: 0, river: line === 1 } : { lit: 1, add: [1], link: 0 }
  if (step === 2) return line === 0 ? { lit: 3, add: [2, 3], link: 0 } : { lit: 3, add: [], link: 3, draw: [2, 3] }
  if (step === 3) return { lit: 7, add: line === 0 ? [4, 5, 6, 7] : [], link: 6, draw: line === 0 ? [4, 5, 6] : [], scrape: line >= 1, note: line >= 2 }
  return null
}

// 圖放哪裡、多大：照對話框左邊與上方真正剩下的空間算，離視窗邊與對話框都留 12 像素。左邊、上方哪邊放得大就放哪邊。
const PAD_X = 28, PAD_Y = 22, GAP = 12, RATIO = 244 / 366, MAX = 560, LEAN = 6
export function layoutChart(vw, vh, dlg) {
  const fit = (w, h) => Math.max(0, Math.min(MAX, h - PAD_Y - LEAN, (w - PAD_X - LEAN) / RATIO))
  const side = fit(dlg.left - GAP * 2, vh - GAP * 2), top = fit(vw - GAP * 2, dlg.top - GAP * 2)
  const left = side >= top, h = Math.floor(left ? side : top), W = h * RATIO + PAD_X, H = h + PAD_Y
  if (left) return { place: 'side', h, x: Math.round(dlg.left - GAP - LEAN / 2 - W), y: Math.round(Math.max(GAP, Math.min(vh - GAP - H, (vh - H) / 2))) }
  return { place: 'top', h, x: Math.round((vw - W) / 2), y: Math.round(dlg.top - GAP - LEAN / 2 - H) }
}

const NS = 'http://www.w3.org/2000/svg'
const px = ([x, y]) => [x - VIEW.x0, VIEW.y1 - y]
const at = (x, y) => px([x, y]).join(' ')
const hill = (x, y) => `M${at(x, y)}q7 -11 14 0m-5 -3q6 -9 13 2`
const INK = [
  ['', `M${at(550, 349)}h54v22m-54 -22v22m8 -22v-5h7v5m9 0v-5h7v5m9 0v-5h7v5`],
  ['gate', `M${at(633, 590)}h38m-38 -6v12m38 -12v12`],
  ['', `M${at(652, 452)}l8 -3m5 -2l8 -3m5 -2l8 -3`],
  ['', [[560, 420], [578, 440], [556, 470], [742, 392], [760, 412], [748, 520], [768, 540], [560, 520], [742, 600], [764, 622]].map((p) => hill(...p)).join('')],
]
const CSS = `
.lamp-chart{position:fixed;inset:auto;margin:0;padding:12px 14px 10px;transform:rotate(-.6deg);aspect-ratio:244/366;box-sizing:content-box;border:0;overflow:visible;pointer-events:none;
 background:radial-gradient(circle at 30% 20%,#f3e4bd,#e2cb97 60%,#c9ab72);border-radius:5px 9px 4px 8px;box-shadow:0 10px 34px #000a,inset 0 0 26px #8a6a3466;color:#3b2a17;font-family:inherit}
.lamp-chart:not([hidden]){animation:lc-open .35s ease-out}
.lamp-chart svg{width:100%;height:100%;display:block;overflow:visible}
.lamp-chart text{font-size:12px;fill:#5b4529;paint-order:stroke;stroke:#ecd9ac;stroke-width:3px}
.lamp-chart .nm{font-size:15px;font-weight:700;fill:#2f1f0e}
.lamp-chart .rv{fill:none;stroke:#6f9fae;stroke-width:15;stroke-linecap:round;opacity:.75}
.lamp-chart .bk{fill:none;stroke:#7d6238;stroke-width:18;stroke-linecap:round;opacity:.55}
.lamp-chart .ink{fill:none;stroke:#7d6238;stroke-width:1.6;stroke-linecap:round;opacity:.8}
.lamp-chart .gate{stroke:#5b4025;stroke-width:4;opacity:1}
.lamp-chart .rv.on{animation:lc-river 1.6s ease-in-out infinite}
.lamp-chart .ln{fill:none;stroke:#3a2918;stroke-width:2.2;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:0}
.lamp-chart .ln.new{animation:lc-draw .7s both}
.lamp-chart .glow{fill:#ffb52e;opacity:.55}
.lamp-chart .dot{fill:#fff1b8;stroke:#7a3f0c;stroke-width:2.4}
.lamp-chart .new{animation:lc-pop .45s both}
.lamp-chart .new .glow{animation:lc-pulse 1.3s ease-in-out infinite}
.lamp-chart .scr{stroke:#8a6a3c;stroke-width:2;opacity:.9;fill:none}
.lamp-chart .miss{fill:none;stroke:#b3261e;stroke-width:2.2;stroke-dasharray:5 4;animation:lc-pop .4s both}
.lamp-chart .note{font-size:14px;font-weight:700;fill:#b3261e}
@keyframes lc-open{from{opacity:0;transform:rotate(-.6deg) scaleY(.7)}}
@keyframes lc-pop{from{opacity:0;transform:scale(.3)}}
@keyframes lc-draw{from{stroke-dashoffset:1}}
@keyframes lc-pulse{50%{opacity:.95;transform:scale(1.5)}}
@keyframes lc-river{50%{stroke:#8fd0e6;opacity:1}}
.lamp-chart g,.lamp-chart circle{transform-box:fill-box;transform-origin:center}
`

export function mountLampChart({ root = document.body, sound = () => {} } = {}) {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.append(style)
  const host = document.createElement('aside')
  host.className = 'lamp-chart'
  host.hidden = true
  host.setAttribute('aria-hidden', 'true')
  // 對話框是最上層的 dialog：圖要用 popover 才蓋得過它後面的暗幕
  if ('popover' in host) host.popover = 'manual'
  root.append(host)
  let last = ''
  const el = (tag, at = {}, text) => {
    const n = document.createElementNS(NS, tag)
    for (const k in at) n.setAttribute(k, at[k])
    if (text) n.textContent = text
    return n
  }
  const path = (pts) => 'M' + pts.map((p) => px(p).join(' ')).join('L')
  function place() {
    if (host.hidden) return
    const d = document.querySelector('.rcq-modal[open]')?.getBoundingClientRect()
    if (!d) return
    const l = layoutChart(innerWidth, innerHeight, d)
    Object.assign(host.style, { height: l.h + 'px', left: l.x + 'px', top: l.y + 'px' })
    host.dataset.place = l.place
  }
  addEventListener('resize', place)
  function hide() {
    if (host.hidden) return
    host.hidden = true
    last = ''
    if (host.popover && host.matches(':popover-open')) host.hidePopover()
  }
  function show(at) {
    const c = chartOf(at)
    if (!c) return hide()
    const key = JSON.stringify([at.quest, at.step, at.line])
    if (key === last) return
    last = key
    const svg = el('svg', { viewBox: `0 0 ${VIEW.x1 - VIEW.x0} ${VIEW.y1 - VIEW.y0}` })
    // 河道用平滑曲線
    const R = RIVER.map(px)
    let d = 'M' + R[0].join(' ')
    for (let i = 1; i < R.length - 1; i++) d += `Q${R[i].join(' ')} ${(R[i][0] + R[i + 1][0]) / 2} ${(R[i][1] + R[i + 1][1]) / 2}`
    const clip = el('clipPath', { id: 'lc-clip' })
    clip.append(el('rect', { x: 0, y: 0, width: VIEW.x1 - VIEW.x0, height: VIEW.y1 - VIEW.y0 }))
    svg.append(clip, el('path', { d, class: 'bk', 'clip-path': 'url(#lc-clip)' }), el('path', { d, class: 'rv' + (c.river ? ' on' : ''), 'clip-path': 'url(#lc-clip)' }))
    // 手繪的地形：城牆、水門、渡口的虛線、坡地的短筆觸
    for (const [cls, dd] of INK) svg.append(el('path', { class: 'ink ' + cls, d: dd }))
    for (const [n, x, y] of PLACES) {
      const [u, v] = px([x, y])
      svg.append(el('text', { x: u, y: v, 'text-anchor': 'middle' }, n))
    }
    svg.append(el('text', { x: 14, y: 14 }, '北 ↑'))
    // 炭筆線：一段一段畫；這一句才畫到的依序出現
    for (let i = 2; i <= c.link; i++) {
      const k = c.draw?.indexOf(i) ?? -1
      const l = el('path', { d: path([LAMPS[i - 2], LAMPS[i - 1]]), class: 'ln' + (k >= 0 ? ' new' : ''), pathLength: 1 })
      if (k >= 0) l.style.animationDelay = 0.25 + k * 0.8 + 's'
      svg.append(l)
    }
    if (c.scrape) {
      const [a, b] = [px(LAMPS[5]), px(LAMPS[6])]
      for (let i = 0; i < 9; i++) {
        const u = 0.2 + i * 0.075, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u
        svg.append(el('path', { class: 'scr', d: `M${x - 9} ${y - 5 + (i % 3)}l17 ${8 - (i % 2) * 3}` }))
      }
      svg.append(el('ellipse', { class: 'miss', cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, rx: 25, ry: 15 }))
    }
    for (let i = 1; i <= c.lit; i++) {
      const k = c.add.indexOf(i), [u, v] = px(LAMPS[i - 1]), left = LAMPS[i - 1][0] < 660
      const g = el('g', { class: k >= 0 ? 'new' : '' })
      g.append(el('circle', { cx: u, cy: v, r: 10, class: 'glow' }), el('circle', { cx: u, cy: v, r: 5.5, class: 'dot' }),
        el('text', { x: u + (left ? -13 : 13), y: v + 4.5, 'text-anchor': left ? 'end' : 'start', class: 'nm' }, NAMES[i - 1]))
      if (k >= 0) {
        g.style.animationDelay = 0.2 + k * 0.8 + 's'
        setTimeout(() => last === key && sound(), 200 + k * 800)
      }
      svg.append(g)
    }
    if (c.note) {
      const [u, v] = px([697, 676])
      svg.append(el('text', { x: u, y: v, 'text-anchor': 'middle', class: 'note' }, '「見第七盞西岸」'))
    }
    host.replaceChildren(svg)
    host.hidden = false
    // 對話框每次打開都會疊到最上層，圖跟著重新疊上去
    if (host.popover) {
      if (host.matches(':popover-open')) host.hidePopover()
      host.showPopover()
    }
    place()
  }
  return { show, hide, get isOpen() { return !host.hidden } }
}
