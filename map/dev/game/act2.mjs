// 12-21 第二幕〈七燈舊渡〉主線 05～09 的場景狀態（純函式，可在 node 測試）與兩岸燈號輸入面板。
// 地圖（index.html）每 0.25 秒依任務進度呼叫 scene(view)，照結果擺放暫代人物、道具、個人暴雨、任務首領與配樂；
// 讀檔、重整都由同一份進度重建，不靠一次性事件，所以重登不會重播選擇或重發獎勵。
//
// 暫代 → 待建模（製作人 12-21 核准：只在預覽站，正式版要換掉）
//   人物：卡斯帕（05 西岸）、埃德蒙（06 水門）、老錫德（07 西岸）、露米（09 西岸）、博特（09 東岸）都是城裡同一個 NPC 模型複製到現場，
//         只有待機動作；博特受困、被拖出、包紮用「整個模型躺平／坐低」代替（待補受困、拉人、穩燈、包紮動作）。
//   怪物：沼背獸＝野豬模型放大、改成深灰綠，沿用野豬的戰鬥動作與招式（原稿指定鱷魚變體，待補鱷魚戰鬥、預警、受擊、死亡動作與背苔材質）。
//   道具：第七盞倒柱 12-21 換成製作人 Meshy 新模型：斷座 LS1、柱身 LF1、繩樁 LR1（尺寸與姿勢見下方 L7）；
//         纜繩＝程式畫的麻繩色圓管；受困接觸面仍待建（博特整個模型躺平）。
//         07 釣竿與鉤線＝一條細線（待建手持竿與鉤）；08 紙屑＝白色小紙片；06 燈芯、清單、08 拓片＝對話文字（待做近拍或 2D 特寫）。

export const ACT2 = ['05', '06', '07', '08', '09']

// 兩岸燈號：信上的順序。04 守住燈號（clear）看得到全部；放開燈柄（partial）中間那一下要到現場試。
export const CODE = { west: ['long', 'short', 'long'], east: ['short', 'long', 'short'] }
export const WORD = { long: '長', short: '短' }
export function codeHint(reply, side) {
  const c = CODE[side]
  return c.map((k, i) => (reply === 'clear' || i !== 1 ? WORD[k] : '？')).join('、')
}
// 比對一次輸入。錯了只重試這一岸；partial 打錯一次後揭露中間那一下（對岸回一下光）。
export function checkCode(side, input) {
  const c = CODE[side]
  if (input.length !== c.length) return { ok: false, wrong: -1 }
  const wrong = c.findIndex((k, i) => input[i] !== k)
  return { ok: wrong < 0, wrong }
}

const at = (v, q, a, b = a) => v.quest === q && v.step >= a && v.step <= b
// 依任務進度回傳場景：actors 暫代人物、pillar 第七盞燈柱（null＝原樣立著／'fallen'＝倒向河面／'held'＝纜繩拉住斜立）、storm 個人暴雨、
// boss（null／'wait'＝待登場／'fight'＝重建一隻任務獸）、scraps 紙屑引路、line 釣線、west／east 兩岸信號燈亮度。
export function scene(v) {
  const out = { actors: [], pillar: null, storm: false, boss: null, scraps: false, line: null, west: 0, east: 0 }
  if (!v || !v.quest) {
    // 第二幕完成：兩岸信號燈常亮（第六盞仍留給主線 21）
    if (v?.completed?.includes('09')) {
      out.west = out.east = 0.6
      // 先穩燈：柱子已修好立回原位、第七盞亮；先救人：燈柱留在河邊等修（主線 21 前不寫 lamp7）
      out.pillar = v.flags?.a2Priority === 'lamp' ? null : 'fallen'
    }
    return out
  }
  const f = v.flags || {}
  if (at(v, '05', 4, 5)) out.actors.push({ id: 'caspar', x: 632, y: 650, face: [628.5, 653.5] })
  if (at(v, '06', 0)) out.actors.push({ id: 'edmund', x: 603, y: 588.5, face: [610, 586] })
  if (at(v, '07', 0)) out.actors.push({ id: 'sid', x: 624, y: 655, face: [628, 650] })
  if (at(v, '07', 3)) out.line = 'taut'
  if (at(v, '08', 2)) out.scraps = true
  if (v.quest === '09') {
    const s = v.step
    // 博特：先在東岸顧燈柱，燈柱倒下後受困，抉擇後被拖出、退到高地，戰後站起來交代下一站
    if (s <= 2) out.actors.push({ id: 'bort', x: 704.5, y: 657.5, face: [702, 656] })
    else if (s <= 4) out.actors.push({ id: 'bort', x: 700.2, y: 657.2, face: [697, 655], pose: 'down' })
    else if (s <= 6) out.actors.push({ id: 'bort', x: 707.5, y: 667.5, face: [705, 678], pose: 'sit' })
    else if (s === 7) out.actors.push({ id: 'bort', x: 705, y: 669, face: [705, 674] })
    // 露米到西岸信號柱掌燈（城裡的露米照常，個人進度只改這裡看得到的人）
    if (s >= 1 && s <= 8) out.actors.push({ id: 'lumi', x: 625, y: 653.5, face: [640, 660] })
    const lamp = f.a2Priority === 'lamp'
    out.pillar = s <= 2 ? null : s <= 4 ? 'fallen' : s <= 8 ? (lamp ? 'held' : 'fallen') : lamp ? null : 'fallen'
    out.west = f.a2West ? 0.6 : 0
    out.east = f.a2East && out.pillar !== 'fallen' ? 0.6 : 0
    out.storm = !!f.a2East && !f.a2Defeated
    out.boss = s === 6 ? 'fight' : null
  }
  return out
}

// ---- 第七盞倒柱（12-21 製作人 Meshy 建模：斷座 LS1、柱身 LF1，各有近 3.6 萬／遠 9 千面兩級） ----
// 座標同地圖：X 往東、Y 往北、h 往上（公尺）。地圖（index.html）只負責載入、擺放與碰撞開關，尺寸與姿勢都在這裡算，可在 node 測試。
// 現場地形（12-21 實測）：第七盞立在一道朝南的陡岸中段（地面 4.9 m，往南每公尺降約 1.1 m），河道在南邊 Y≈646～651
//   （中潮水面約 0.8 m、高潮約 1.6 m），北邊 Y≈662 以上是 11.5 m 高的平台；西邊 X≈684 是小丘。所以「倒向河面」＝往南倒。
//   斷座：原燈（LP1，高 8 m、石座寬 2.9 m）的位置、朝向與地基高度，漩渦浮雕（模型 +z）朝原本正面（南偏西）；
//         放大 2.2 倍 → 高 4.2 m、石座寬 2.4 m、石座高 1.5 m（對齊原燈三層石座的中段），木樁半徑 0.7 m。
//   柱身：放大 3.5 倍 → 長 6.7 m、木身半徑 0.59 m（同原燈木身）。斷口（模型 -y）是尖刺木頭和半截鐵箍，頂端（+y）是鐵蓋。
//   倒下：柱身從斷座頂上斷開，往南偏東（避開正面漩渦浮雕）順著陡岸倒向河面：斷口落在斷座下坡側旁邊，
//         頂端（鐵蓋）落進河道邊的水裡；整根貼著坡面躺（restLine：不懸空、不穿地）。
//   拉住：斷口卡在斷座尖刺中段，柱身斜 22°（同暫代版）往河面倒；纜繩從柱身上段（全長 72%）往北拉到岸頂平台的繩樁 LR1 綁結。
//   繩樁倒下、拉住時都在（倒下時纜繩鬆垂在地上，繞過斷座接到柱身）；纜繩本身是程式畫的麻繩色圓管。
export const L7 = {
  at: [697, 655],
  h: 1.903, // 兩個模型的原始高（Meshy 單位）
  stumpK: 2.2,
  shaftK: 3.5,
  crown: 0.88, // 斷座尖刺中段（佔全高的比例）：拉住時柱身斷口卡在這裡
  stumpR: 1.25, // 斷座碰撞半徑（石座）
  // 柱身截面剖面：每 2% 長度一段（斷口 → 頂端），單位＝模型單位（99.5 百分位，含鐵箍、繩圈、鐵蓋凸出）。
  //   prof＝上下（躺平時模型 ±z 朝上下）、side＝左右（模型 ±x）；斷口的半截鐵箍往左右彎開，所以左右比上下寬
  prof: [0.05, 0.06, 0.13, 0.15, 0.15, 0.15, 0.16, 0.18, 0.19, 0.18, 0.17, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16,
    0.18, 0.2, 0.19, 0.2, 0.19, 0.2, 0.18, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.19, 0.19, 0.19, 0.17, 0.16, 0.16,
    0.16, 0.16, 0.16, 0.16, 0.16, 0.18, 0.22, 0.22, 0.22, 0.2],
  side: [0.04, 0.06, 0.12, 0.21, 0.22, 0.24, 0.25, 0.24, 0.2, 0.19, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17,
    0.19, 0.2, 0.19, 0.2, 0.19, 0.2, 0.19, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.2, 0.21, 0.2, 0.17, 0.17, 0.17,
    0.17, 0.17, 0.17, 0.16, 0.16, 0.18, 0.22, 0.22, 0.22, 0.2],
  fall: [Math.sin((160 * Math.PI) / 180), Math.cos((160 * Math.PI) / 180)], // 倒向（水平單位向量，北＝0°順時針）：160°＝南偏東 20°，河面在南
  fallen: { gap: 1.8, sink: 0.06 }, // 斷口離斷座中心的水平距離；sink＝陷進泥裡的深度
  held: { tilt: 0.38 }, // 斜 22°，方向同 fall
  anchor: [694.5, 663], // 繩樁 LR1 位置：岸頂平台邊（地面約 11.7 m、較平）
  // 繩樁 LR1（製作人 12-21 Meshy 建模：整根原木、頂端敲寬、細鐵箍、中段兩圈麻繩加綁結）：放大 0.62 倍 → 高 1.18 m、直徑 0.46 m；
  //   底部埋進土裡 0.24 m（從腳下最低點算，坡上也不懸空）→ 露出約 0.95 m；綁結在全高 49%、模型 +z 0.39（正面），朝向燈柱
  post: { k: 0.62, bury: 0.24, r: 0.24, knot: [0.49, 0.39] },
  // 倒下時纜繩鬆垂在地上：從繩樁綁結沿地面往下坡，繞過斷座西側，接到柱身上段（路線點，地圖照地形貼地）
  slack: [[695.0, 657.2], [695.6, 652.6]],
  rope: 0.72, // 纜繩綁在柱身全長 72% 處（上鐵箍下方）
}
export const shaftLen = () => L7.h * L7.shaftK
export const stumpH = () => L7.h * L7.stumpK
// 柱身沿長度 t（0＝斷口、1＝頂端）的半徑（公尺）；side＝左右半寬
export function shaftR(t, side = false) {
  const p = side ? L7.side : L7.prof, i = Math.min(p.length - 1, Math.max(0, Math.floor(t * p.length)))
  return p[i] * L7.shaftK
}
const unit2 = (a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1
  return [dx / l, dy / l]
}
// 柱身躺在地上：斷口在 a（水平位置）、往水平方向 dir 倒，柱身長 len。對每個仰俯角 φ（往下為負），
// 每個取樣點都要「軸心高 − 半徑／cos φ ≥ 地面 − sink」，求出需要的斷口高度；取平均高度最低的姿勢
// → 柱身靠在一～兩個最高點上（不懸空、不穿地），三維長度固定為 len。回傳兩端軸心 {a:[X,Y,h], b:[X,Y,h]}。
export function restLine(ground, a, dir, len = shaftLen(), sink = L7.fallen.sink) {
  // 剖面每 2% 一段、段內半徑固定：取每段頭尾兩點（地面在段內近似直線，最高點一定在兩端）
  const n = L7.prof.length, ts = []
  for (let i = 0; i < n; i++) ts.push(i / n, (i + 0.999) / n)
  let best = null
  for (let deg = -70; deg <= 30.0001; deg += 0.25) {
    const f = (deg * Math.PI) / 180, ch = Math.cos(f), sh = Math.sin(f)
    let c = -Infinity
    for (const t of ts) {
      const X = a[0] + dir[0] * len * ch * t, Y = a[1] + dir[1] * len * ch * t
      c = Math.max(c, ground(X, Y) + shaftR(t) / ch - sink - sh * len * t)
    }
    const avg = c + (sh * len) / 2
    if (!best || avg < best.avg - 1e-9) best = { c, ch, sh, avg }
  }
  return { a: [a[0], a[1], best.c], b: [a[0] + dir[0] * len * best.ch, a[1] + dir[1] * len * best.ch, best.c + best.sh * len] }
}
// 倒下的姿勢（地面函式 ground(X,Y) 由地圖給）
export function fallenPose(ground) {
  const d = L7.fall, g = L7.fallen.gap
  return restLine(ground, [L7.at[0] + d[0] * g, L7.at[1] + d[1] * g], d)
}
// 拉住的姿勢：斷口卡在斷座尖刺中段，往 held.to 方向斜 tilt。base＝原燈地基高度。回傳軸心兩端與纜繩起點。
export function heldPose(base) {
  const H = L7.held, len = shaftLen(), d = L7.fall, s = Math.sin(H.tilt), c = Math.cos(H.tilt)
  const a = [L7.at[0], L7.at[1], base + stumpH() * L7.crown]
  const b = [a[0] + d[0] * s * len, a[1] + d[1] * s * len, a[2] + c * len]
  const k = L7.rope, r = shaftR(k), m = [a[0] + d[0] * s * len * k, a[1] + d[1] * s * len * k, a[2] + c * len * k]
  const w = unit2(m, L7.anchor) // 繩子從柱身朝綁點那一側的表面出發
  return { a, b, rope: [m[0] + w[0] * r * 0.9, m[1] + w[1] * r * 0.9, m[2]] }
}
// 繩樁：底部埋進地面（腳下一圈最低點再往下 bury）、綁結朝 toward（地圖 X,Y）。回傳 {base 模型底高, rot 朝向（同 placeM：0＝正面朝南）, knot 綁結 [X,Y,h], top 樁頂高}
export function postPose(ground, toward) {
  const P = L7.post, [x, y] = L7.anchor, H = L7.h * P.k
  let g = ground(x, y)
  for (let i = 0; i < 8; i++) g = Math.min(g, ground(x + Math.cos((i * Math.PI) / 4) * P.r, y + Math.sin((i * Math.PI) / 4) * P.r))
  const base = g - P.bury, d = unit2([x, y], toward)
  return { base, rot: Math.atan2(d[0], -d[1]), knot: [x + d[0] * P.knot[1] * P.k, y + d[1] * P.knot[1] * P.k, base + P.knot[0] * H], top: base + H }
}
// 倒下時鬆垂纜繩的水平路線：綁結 → 路線點 → 柱身上段（全長 72%）朝路線那一側的表面。回傳 {pts:[[X,Y]…], end:[X,Y,h]}
export function slackPath(line, knot) {
  const [ax, ay, ah] = line.a, [bx, by, bh] = line.b, k = L7.rope
  const m = [ax + (bx - ax) * k, ay + (by - ay) * k, ah + (bh - ah) * k], last = L7.slack[L7.slack.length - 1]
  const w = unit2(m, last), r = shaftR(k, true)
  const end = [m[0] + w[0] * r * 0.9, m[1] + w[1] * r * 0.9, m[2]]
  return { pts: [[knot[0], knot[1]], ...L7.slack, [end[0], end[1]]], end }
}
// 倒下柱身的碰撞：沿軸切成約 1.6 m 一段的長方框（半寬＝該段最寬的左右半寬），頂＝該段最高的柱身頂面
export function shaftCols(line, seg = 1.6) {
  const [ax, ay, ah] = line.a, [bx, by, bh] = line.b, L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / seg))
  const ang = Math.atan2(by - ay, bx - ax), k = Math.hypot(L, bh - ah) / L, out = [] // k＝1／cos（仰俯角）：斜躺時頂面比軸心高 r／cos
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2
    let r = 0, w = 0
    for (let t = t0; t <= t1 + 1e-9; t += 0.02) r = Math.max(r, shaftR(Math.min(t, 0.999))), w = Math.max(w, shaftR(Math.min(t, 0.999), true))
    out.push({ x: ax + (bx - ax) * tm, y: ay + (by - ay) * tm, ang, hl: L / n / 2, hw: w * 0.9, top: Math.max(ah + (bh - ah) * t0, ah + (bh - ah) * t1) + r * k })
  }
  return out
}

// 任務地點曲：06 潛入（維修道到燈房）、08 比對紀錄時播潛入曲；離開現場（追逐、回城）就交還地點或區域曲。
export function spot(v, X, Y) {
  if (!v || !v.quest) return null
  if (at(v, '06', 1, 5) && Math.hypot(X - 628, Y - 594) < 70) return 'sneak'
  if (at(v, '08', 1) && Math.hypot(X - 700, Y - 465) < 40) return 'sneak'
  return null
}

// 互動要先過小遊戲的任務點（成功才送任務引擎事件）
export const GATED = { a2WestSignal: 'west', a2EastSignal: 'east', a2Hook: 'hook' }

// 07 拋鉤：失手原地重拋、不耗物品。第三次一定掛上，避免運氣差卡關。
export function castHook(tries, roll) {
  return tries >= 2 || roll < 0.6
}

// 兩岸燈號輸入面板（DOM）。open({side, reply, onDone, onClose}) 期間由 modal(true) 擋住移動與出招。
export function signalPad({ root = document.body, modal = () => {}, flash = () => {}, sound = () => {} } = {}) {
  let box = null,
    input = [],
    cur = null,
    misses = 0
  const css = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:60;min-width:320px;max-width:92vw;padding:16px 18px;border-radius:10px;' +
    'background:rgba(28,22,14,.92);border:1px solid #c9a35a;color:#f3e6c8;font:16px/1.5 "Noto Serif TC",serif;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.5)'
  const btn = 'margin:8px 6px 0;padding:8px 18px;border-radius:6px;border:1px solid #c9a35a;background:#4a3418;color:#fff4dc;font:inherit;cursor:pointer'
  function close() {
    if (!box) return
    box.remove()
    box = null
    removeEventListener('keydown', key, true)
    modal(false)
    cur?.onClose?.()
    cur = null
  }
  function render(msg = '') {
    const side = cur.side === 'west' ? '西岸' : '東岸'
    const hint = codeHint(misses ? 'clear' : cur.reply, cur.side)
    box.innerHTML = ''
    const h = document.createElement('div')
    h.style.cssText = 'font-weight:700;color:#ffd98a;margin-bottom:4px'
    h.textContent = side + '燈號　信上的順序：' + hint
    const p = document.createElement('div')
    p.textContent = input.length ? '已打出：' + input.map((k) => WORD[k]).join('、') : '按「長光」「短光」依序打出三下'
    const m = document.createElement('div')
    m.style.cssText = 'min-height:1.5em;color:#ffb38a;font-size:14px'
    m.textContent = msg
    const row = document.createElement('div')
    for (const [k, label, code] of [['long', '長光（1）', 'Digit1'], ['short', '短光（2）', 'Digit2']]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.style.cssText = btn
      b.textContent = label
      b.dataset.code = code
      b.onclick = () => press(k)
      row.append(b)
    }
    const x = document.createElement('button')
    x.type = 'button'
    x.style.cssText = btn + ';background:#2b2417'
    x.textContent = '稍後（Esc）'
    x.onclick = close
    row.append(x)
    box.append(h, p, m, row)
  }
  function press(k) {
    if (!cur) return
    input.push(k)
    flash(k)
    sound(k)
    if (input.length < 3) return render()
    const r = checkCode(cur.side, input)
    if (r.ok) {
      const done = cur.onDone
      input = []
      misses = 0
      cur.onClose = null
      close()
      done?.()
      return
    }
    misses++
    input = []
    render(cur.reply !== 'clear' && misses === 1
      ? '對岸沒有回應……隔了一下，遠處回了一下' + WORD[CODE[cur.side][1]] + '光。中間那一下，也許是' + WORD[CODE[cur.side][1]] + '的。'
      : '順序不對，對岸沒有回應。再打一次（只要重打這一岸）。')
  }
  function key(e) {
    if (!box) return
    if (e.code === 'Escape') close()
    else if (e.code === 'Digit1' || e.code === 'Numpad1') press('long')
    else if (e.code === 'Digit2' || e.code === 'Numpad2') press('short')
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return {
    get open() {
      return !!box
    },
    show(opts) {
      if (box) return false
      cur = opts
      input = []
      box = document.createElement('div')
      box.id = 'rcSignalPad'
      box.style.cssText = css
      root.append(box)
      modal(true)
      addEventListener('keydown', key, true)
      render()
      return true
    },
    close,
  }
}
