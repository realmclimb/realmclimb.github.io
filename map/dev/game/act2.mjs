// 12-21 第二幕〈七燈舊渡〉主線 05～09 的場景狀態（純函式，可在 node 測試）與兩岸燈號輸入面板。
// 地圖（index.html）每 0.25 秒依任務進度呼叫 scene(view)，照結果擺放暫代人物、道具、個人暴雨、任務首領與配樂；
// 讀檔、重整都由同一份進度重建，不靠一次性事件，所以重登不會重播選擇或重發獎勵。
//
// 暫代 → 待建模（製作人 12-21 核准：只在預覽站，正式版要換掉）
//   人物：卡斯帕（05 西岸）、埃德蒙（06 水門）、老錫德（07 西岸）、露米（09 西岸）、博特（09 東岸）都是城裡同一個 NPC 模型複製到現場，
//         只有待機動作；博特受困、被拖出、包紮用「整個模型躺平／坐低」代替（待補受困、拉人、穩燈、包紮動作）。
//   怪物：沼背獸＝野豬模型放大、改成深灰綠，沿用野豬的戰鬥動作與招式（原稿指定鱷魚變體，待補鱷魚戰鬥、預警、受擊、死亡動作與背苔材質）。
//   道具：東岸可倒燈柱＝萊特岬信號柱模型（SG1）複製後整根傾倒（待建可倒柱身、斷座、纜繩、受困接觸面）；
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
