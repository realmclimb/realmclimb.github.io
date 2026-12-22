// 12-21 支線與委託板介面（規格 dev/docs/side/spec.md 第 7 節）。
// - 支線對話沿用主線的對話框（quest_ui 的 chat：逐字、上一句、數字鍵選項）
// - 任務日誌加「支線」「委託」分頁（quest_ui 的 addTab），版型沿用主線日誌（左列表、右說明）
// - 追蹤小卡接在主線追蹤卡正下方
// - 委託板面板（PC 為主，窄螢幕單欄）
import { panelKey, input as gameInput } from './input.mjs'
import { KIND_NAME } from './practice.mjs'

const CSS = `
#rcQuest .rcq-tabs{grid-column:1/-1;display:flex;gap:6px;padding:10px 22px 0;flex-wrap:wrap}
#rcQuest .rcq-tabs button{min-height:32px;padding:4px 16px;border-radius:6px 6px 0 0;opacity:.8}
#rcQuest .rcq-tabs button[aria-pressed=true]{opacity:1;border-color:var(--ui-accent,#ffda8c);color:var(--ui-accent,#ffda8c);background:#ffe1a21f}
#rcQuest .rcq-tab{grid-column:1/-1;display:grid;grid-template-columns:41% minmax(0,1fr);min-height:320px}
#rcQuest .rcq-tab .rcq-route button em,#rcQuest .rcq-tab .rcq-route section em{font:700 13px/34px system-ui}
#rcQuest .rcs-side em{color:#8fd3ff}
#rcQuest .rcs-reward{margin-top:10px;color:var(--ui-accent,#ffda8c);font-size:15px}
#rcQuest .rcs-reward b{margin-right:12px}
#rcQuest .rcs-quote{font:500 16px/1.7 var(--pm-serif,serif);color:var(--ui-text,#f7f4ea);border-left:3px solid #ffffff30;padding:2px 0 2px 12px;margin:8px 0}
#rcQuest .rcs-bar{height:6px;border-radius:3px;background:#ffffff1c;margin:6px 0 10px;overflow:hidden}
#rcQuest .rcs-bar i{display:block;height:100%;background:#7fd28a}
#rcQuest .rcs-goal{display:flex;justify-content:space-between;margin-top:8px;font-weight:700;color:var(--ui-text,#f7f4ea)}
#rcQuest .rcs-goal i{font-style:normal;font-variant-numeric:tabular-nums;color:#9fe0a6}
#rcQuest .rcs-brief-short{margin:4px 0 6px!important;padding:0!important;border:0!important;font-size:15px!important}
#rcQuest .rcs-how{margin:0!important;padding:0!important;border:0!important;font-size:14px!important;line-height:1.55!important;color:var(--ui-dim,#aec3ce)}
#rcQuest .rcs-goal+.rcs-bar{margin-bottom:6px}
#rcQuest .rcs-any{margin-top:18px}
@media (max-height:800px){#rcQuest .rcs-practice{padding-top:22px}#rcQuest .rcs-practice::after{display:none}}
#rcQuest .rcs-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;padding-top:14px}
#rcQuest .rcs-empty{color:var(--ui-dim,#aec3ce);font-size:14px;line-height:1.7}
#rcSideTrack{position:fixed;z-index:40;right:var(--quest-right,14px);width:min(314px,46vw);display:grid;gap:4px;pointer-events:none}
#rcSideTrack[hidden]{display:none}
#rcSideTrack div{background:linear-gradient(112deg,rgba(24,42,54,.93),rgba(11,24,36,.9));border:1px solid #cda86575;border-left:3px solid #7cc4f0;border-radius:7px;padding:5px 12px;font-size:13px;line-height:1.5;color:#f7f4ea;box-shadow:0 4px 14px #03122035}
body[data-ui] #rcSideTrack div{background:linear-gradient(112deg,rgba(24,42,54,.96),rgba(11,24,36,.94))}
#rcSideTrack div.bty{border-left-color:#7fd28a}
#rcSideTrack div.ready{border-left-color:#ffda8c}
#rcSideTrack div{color:#f7f4ea!important}
#rcSideTrack b{color:#8fd3ff!important;font-weight:700;margin-right:6px}
#rcSideTrack div.bty b{color:#9fe0a6!important}
#rcSideTrack div.ready b{color:#ffda8c!important}
#rcSideTrack small{display:block;color:#a9dcea!important;font-size:12px!important}
#rcSideTrack.compact small{display:none}
#rcSideTrack.compact div{padding:3px 10px}
.rcb-card .rcq-go:focus-visible{background:#ffdf9e!important;color:#152331!important;outline:2px solid #fff;outline-offset:1px}
body.rc-modal #rcSideTrack,body.rc-cine #rcSideTrack,body.mmbig #rcSideTrack{display:none}
.rcq .rcb-board{position:fixed;z-index:40;inset:0;margin:auto;padding:0;width:min(1100px,96vw);max-height:90vh;overflow:auto;overscroll-behavior:contain;color:#f7f4ea;
 background:linear-gradient(112deg,rgba(24,42,54,.97),rgba(11,24,36,.95));border:1px solid var(--ui-edge,#cda865);border-radius:var(--round,9px);box-shadow:0 6px 24px #03122045}
body[data-ui=c] .rcq .rcb-board{background:linear-gradient(120deg,#102034e8,#121a26de);backdrop-filter:blur(12px)}
.rcb-board::backdrop{background:linear-gradient(#06132318,#06132355)}
.rcb-board article{padding:0 0 14px}
.rcb-board header{display:flex;align-items:center;gap:8px;padding:12px 20px;background:var(--wash,none);border-bottom:1px solid var(--rim,#cda86555)}
.rcb-board header strong{display:inline-flex;align-items:center;font:700 20px var(--pm-serif,serif);color:var(--ui-text,#f7f4ea)}
.rcb-board header strong::before{content:"";display:inline-block;width:22px;height:22px;margin-right:9px;background:var(--ui-accent,#ffda8c);mask:var(--seal) center/contain no-repeat;-webkit-mask:var(--seal) center/contain no-repeat}
.rcb-board header strong,.rcb-card strong{color:var(--ui-text,#f7f4ea)!important}
.rcb-board small,.rcb-card small{color:#b4c4ce!important}
.rcb-board header .cnt{margin-left:auto;margin-right:10px;color:var(--ui-accent,#ffda8c);font-size:15px}
.rcb-board header button{min-height:30px;padding:2px 14px;font-size:13px}
.rcb-board .intro{font-size:14px;margin:12px 20px;color:var(--ui-dim,#aec3ce);line-height:1.6}
body:has(.rcb-board[open]) #prompt{visibility:hidden}
.rcb-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:0 16px}
@media (max-width:900px){.rcb-cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:560px){.rcb-cards{grid-template-columns:1fr}}
.rcb-card{position:relative;display:flex;flex-direction:column;gap:6px;padding:12px 12px 10px;border:1px solid #cda86555;border-radius:8px;background:#f5e6c40d;cursor:pointer;min-height:300px}
.rcb-card.sel{border-color:var(--ui-accent,#ffda8c);box-shadow:0 0 0 1px var(--ui-accent,#ffda8c) inset}
.rcb-card.active{background:#7cc4f012}
.rcb-card.ready{background:#ffda8c1a;border-color:#ffda8c}
.rcb-card .k{position:absolute;right:10px;top:8px;font:600 12px system-ui;color:var(--ui-dim,#aec3ce)}
.rcb-card .t{align-self:flex-start;font-style:normal;font-size:12px;padding:1px 8px;border-radius:10px;color:#fff;background:var(--c,#777)}
.rcb-card strong{font-size:17px;line-height:1.35}
.rcb-card small{font-size:12px!important;color:var(--ui-dim,#aec3ce)}
.rcb-card q{font-size:13px;line-height:1.6;color:var(--ui-text,#f7f4ea);opacity:.9}
.rcb-card q::before,.rcb-card q::after{content:none}
.rcb-card .g{font-size:13px;color:#9fe0a6}
.rcb-card .rw{font-size:13px;color:var(--ui-accent,#ffda8c);margin-top:auto}
.rcb-card .st{font-size:12px;color:#8fd3ff}
.rcb-card button{width:100%;min-height:34px;padding:4px 8px}
.rcb-board footer{display:flex;margin:12px 20px 0;justify-content:space-between}
.rcb-board footer small{font-size:12px}
`
function injectCSS() {
  if (document.getElementById('rcSideCss')) return
  const st = document.createElement('style')
  st.id = 'rcSideCss'
  st.textContent = CSS
  document.head.append(st)
}
const make = (tag, cls, text) => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text != null) n.textContent = text
  return n
}
const btn = (label, fn, cls = '') => {
  const b = make('button', cls, label)
  b.type = 'button'
  b.onclick = (e) => {
    e.stopPropagation()
    fn()
  }
  return b
}
const ITEM_NAME = { qpot: '速效藥水', tusk: '野豬獠牙', pelt_wolf: '狼皮', meat: '獸肉' }
export const rewardText = (xp, gold, items = []) =>
  [xp ? xp + ' 經驗' : '', gold ? gold + ' 金' : '', ...items.map(([id, n]) => (ITEM_NAME[id] || id) + ' ×' + n)].filter(Boolean).join('　')
const STATUS = { locked: '尚未開放', available: '可接取', active: '進行中', done: '已完成' }

// 防身練習的做法：按鍵讀玩家目前的設定；沒設定就講去哪裡設
export function practiceHow(kind, label = (a) => gameInput.label(a), touch = typeof window !== 'undefined' && 'ontouchstart' in window) {
  const [action, name, button] = kind === 'parry' ? ['guard', '格擋', '擋'] : ['dodge', '翻滾／閃避', '閃']
  const own = label(action),
    key = touch ? '「' + button + '」' : /^[左中右]鍵$/.test(own) ? '滑鼠' + own : own === '空白' ? '空白鍵' : own
  if (!key || key === '—') return '「' + name + '」還沒設定按鍵，請到遊戲選單的「按鍵設定」指定。'
  const pad = /^[\w ]+$/.test(key || '') ? ' ' + key + ' ' : key // 英文鍵名前後留空，中文鍵名直接接
  return kind === 'parry'
    ? '面向野獸，在牠打中你的前一瞬間按下' + pad + '。太早按住只算一般格擋。'
    : '在野獸打中你的前一瞬間按下' + pad + '。太早翻開，牠打空就不算。'
}

// opts：side、board（引擎）、practice（防身練習，可省略）、qui（主線介面）、onModal(open)、where()＝[玩家 X, Y]、targetPos(marker)＝目前位置（NPC 會走動）
export function mountSideUI({ side, board, practice = null, qui, onModal = () => {}, where = () => [NaN, NaN], targetPos = (m) => [m.x, m.y], root = document.getElementById('rcQuest') || document.body }) {
  injectCSS()
  const offs = []
  // ---------- 支線對話 ----------
  let shown = null,
    handing = false // 正在對話框的回呼裡（舊對話剛結束、框還沒關）：可以直接接下一段
  const hand = (fn) => {
    handing = true
    try {
      return fn()
    } finally {
      handing = false
    }
  }
  function syncDialog() {
    const d = side.dialog
    if (!d) {
      shown = null
      return
    }
    if (shown === d) {
      if (qui.chatting?.sideDialog === d || qui.busy) return
      // 對話框被別的東西關掉了：一般對話當作「稍後」，強制的（抉擇、轉折）重新打開
      if (!d.required) {
        shown = null
        side.cancel()
        return
      }
    }
    if (qui.busy && !handing && !qui.chatting?.side) return // 主線對話或其他面板開著：稍後再開
    const ok = qui.chat(d.speaker, d.lines, {
      side: true,
      sideDialog: d,
      title: '支線　' + d.title,
      choices: d.choices,
      required: d.required,
      accept: d.accept,
      endLabel: d.accept ? '接受支線' : d.last ? '完成支線' : d.required ? '繼續' : '確認',
      done: (i) => hand(() => side.confirm(i)),
      cancel: () => hand(() => side.cancel()),
    })
    if (ok) shown = d
  }
  offs.push(
    side.subscribe((e) => {
      if (e.type === 'change') {
        syncDialog()
        renderTrack()
        qui.refresh?.()
      }
      if (e.type === 'reply') queueMicrotask(() => (side.dialog || !qui.chat(e.speaker, [e.text], { title: '支線', endLabel: '繼續' })) && qui.notify(e.text))
      if (e.type === 'note' || e.type === 'hint') qui.notify(e.text, '', /失敗/.test(e.text) ? 9000 : undefined)
      if (e.type === 'accepted' || e.type === 'step') trackId = e.quest
    }),
    board.subscribe((e) => {
      if (e.type === 'change') {
        renderTrack()
        qui.refresh?.()
        if (panel.open) renderBoard()
      }
      // 存檔失敗這類警告留久一點（9 秒），一般提示照舊
      if (e.type === 'hint') panel.open ? flash(e.text) : qui.notify(e.text, '', /失敗/.test(e.text) ? 9000 : undefined)
    }),
  )

  // ---------- 追蹤小卡 ----------
  const track = make('div', '')
  track.id = 'rcSideTrack'
  root.append(track)
  let lastTrack = '',
    trackId = null // 畫面只追蹤一條支線（最近接或推進的，也可在日誌改），其他看任務日誌
  function renderTrack() {
    const [x, y] = where()
    const rows = []
    const act = side.view().quests.filter((q) => q.status === 'active' && q.target)
    const q = act.find((q) => q.id === trackId) || act[0]
    if (q) {
      const [tx, ty] = targetPos({ ...q.target, target: q.target.id, npc: q.target.npc })
      const d = Number.isFinite(x) && Number.isFinite(tx) ? Math.round(Math.hypot(tx - x, ty - y)) : null
      rows.push(['side', '支線', q.title + (act.length > 1 ? '（另有 ' + (act.length - 1) + ' 條）' : ''), q.objective + (d != null ? '・' + (d < 4 ? '就在附近' : d + ' m') : '')])
    }
    // 委託合成一行（12-21 截圖審查：三行委託會蓋到小地圖）：「委託 3 張・1 張可交件」＋進度摘要
    const cards = board.view().active
    if (cards.length) {
      const ready = cards.filter((c) => c.state === 'ready').length
      const sum = cards.map((c) => (c.state === 'ready' ? c.goal.item + ' 可交件' : (c.goal.item || c.title) + ' ' + c.n + '/' + c.need)).join('・')
      rows.push([ready ? 'bty ready' : 'bty', '委託', cards.length + ' 張' + (ready ? '・' + ready + ' 張回委託板交件' : ''), sum])
    }
    const key = JSON.stringify(rows)
    if (key === lastTrack) return
    lastTrack = key
    track.replaceChildren(
      ...rows.map(([cls, tag, title, sub]) => {
        const r = make('div', cls)
        r.append(make('b', '', tag), document.createTextNode(title), make('small', '', sub))
        return r
      }),
    )
    track.hidden = !rows.length
  }
  // 位置：主線追蹤卡下緣（每 0.25 秒量一次）
  function place() {
    const main = document.querySelector('#rcQuest .rcq-track')
    const b = main && !main.hidden ? main.getBoundingClientRect() : null
    const r = b && b.height > 0 ? b : null
    track.style.top = (r ? r.bottom + 8 : innerHeight * 0.18) + 'px'
    if (r) track.style.right = Math.max(0, innerWidth - r.right) + 'px'
    track.style.visibility = main && main.hidden ? 'hidden' : ''
    // 跟小地圖重疊時收成一行一列（不顯示第二行）
    const mm = document.getElementById('mm')
    track.classList.remove('compact')
    if (mm && !track.hidden) {
      const a = track.getBoundingClientRect(),
        b = mm.getBoundingClientRect()
      if (b.height && a.bottom > b.top - 4 && a.left < b.right && a.right > b.left) track.classList.add('compact')
    }
  }

  // ---------- 任務日誌分頁 ----------
  function practiceDetail(detail, v) {
    detail.className = 'rcq-brief rcs-practice'
    detail.append(make('small', '', '隨時可做　·　' + (v.state === 'done' ? '已完成' : '進行中')), make('h2', '', v.title))
    detail.append(make('p', 'rcs-brief-short', '跟野獸交手時順便練。哪種野獸都算，不做也不影響故事。'))
    for (const k of ['parry', 'dodge']) {
      const g = make('div', 'rcs-goal', KIND_NAME[k])
      g.append(make('i', '', v[k] + '／' + v.need))
      const bar = make('div', 'rcs-bar'),
        fill = make('i', '')
      fill.style.width = Math.round((100 * v[k]) / v.need) + '%'
      bar.append(fill)
      detail.append(g, bar, make('p', 'rcs-how', practiceHow(k)))
    }
    const rw = make('div', 'rcs-reward', v.pending ? '獎勵待領　' : v.state === 'done' ? '已領取　' : '練習獎勵　')
    rw.append(make('b', '', rewardText(v.xp, 0, v.items)))
    detail.append(rw)
    if (v.pending) {
      const acts = make('div', 'rcs-acts')
      acts.append(btn('領取獎勵', () => practice.resume(), 'rcq-go'))
      detail.append(acts)
    }
  }
  let pickSide = null,
    pickBounty = null
  const removeSide = qui.addTab({
    id: 'side',
    label: '支線',
    render(box, h) {
      const qs = side.view().quests
      const list = make('div', 'rcq-route rcs-side'),
        detail = make('div', 'rcq-brief')
      const doneN = qs.filter((q) => q.status === 'done').length
      list.append(make('h3', '', '第一幕　支線'), make('small', '', '已完成　' + doneN + ' / ' + qs.length))
      const sel = pickSide && qs.find((q) => q.id === pickSide) ? pickSide : (qs.find((q) => q.status === 'active') || qs.find((q) => q.status === 'available') || qs[0])?.id
      for (const q of qs) {
        const open = q.status !== 'locked'
        const row = make(open ? 'button' : 'section', q.status === 'active' ? 'rcq-current' : q.status === 'done' ? 'rcq-done' : open ? '' : 'rcq-later')
        if (open) {
          row.type = 'button'
          row.setAttribute('aria-pressed', String(q.id === sel && pickSide !== 'practice'))
          row.onclick = () => {
            pickSide = q.id
            h.rerender()
          }
        }
        row.append(make('em', '', '支' + q.id.slice(1)), make('strong', '', q.title), make('small', '', q.area + ' Lv.' + q.lv.join('–') + '・' + STATUS[q.status] + (q.lock ? '（需要 ' + q.lock + '）' : '')))
        list.append(row)
      }
      // 防身練習：不算進支線完成數，另起一個標題放最下面
      const pv = practice?.view()
      const drill = pv && pv.state !== 'hidden'
      const onDrill = drill && pickSide === 'practice'
      if (drill) {
        const row = make('button', pv.state === 'done' ? 'rcq-done' : '')
        row.type = 'button'
        row.setAttribute('aria-pressed', String(onDrill))
        row.onclick = () => {
          pickSide = 'practice'
          practice.open()
          h.rerender()
        }
        row.append(make('em', '', '練'), make('strong', '', pv.title), make('small', '', pv.pending ? '已完成・獎勵待領' : pv.state === 'done' ? '已完成' : KIND_NAME.parry + ' ' + pv.parry + '／' + pv.need + '・' + KIND_NAME.dodge + ' ' + pv.dodge + '／' + pv.need))
        list.append(make('h3', 'rcs-any', '隨時可做'), row)
      }
      if (onDrill) practiceDetail(detail, pv)
      const q = !onDrill && qs.find((x) => x.id === sel)
      if (q) {
        detail.append(make('small', '', '支線 ' + q.id.slice(1) + '　·　' + STATUS[q.status]), make('h2', '', q.title))
        if (q.status === 'done') {
          if (q.choice) detail.append(make('div', 'rcq-caption', '你的選擇'), make('div', 'rcq-extract', q.choice.label))
          if (q.ending?.length) detail.append(make('div', 'rcq-caption', q.giver + '的話'), make('div', 'rcq-extract', '「' + q.ending.join('') + '」'))
        } else {
          detail.append(make('p', '', q.status === 'active' ? q.objective : q.summary))
          if (q.status === 'available') detail.append(make('div', 'rcq-place', '委託人：' + q.giver))
          else if (q.status === 'active' && q.target?.name) detail.append(make('div', 'rcq-place', q.target.name))
          if (q.status === 'active') {
            const acts = make('div', 'rcs-acts')
            const on = (trackId ?? side.view().quests.find((x) => x.status === 'active')?.id) === q.id
            const b = btn(on ? '追蹤中' : '在畫面上追蹤這條', () => {
              trackId = q.id
              lastTrack = ''
              renderTrack()
              h.rerender()
            })
            b.disabled = on
            acts.append(b)
            detail.append(acts)
          }
          else if (q.status === 'locked') detail.append(make('div', 'rcq-place', '需要 ' + q.lock))
          const rw = make('div', 'rcs-reward', '任務獎勵　')
          rw.append(make('b', '', rewardText(q.xp, q.gold, q.items)))
          detail.append(rw)
        }
      }
      box.append(list, detail)
    },
  })
  const removeBounty = qui.addTab({
    id: 'bounty',
    label: '委託',
    render(box, h) {
      const v = board.view()
      const list = make('div', 'rcq-route'),
        detail = make('div', 'rcq-brief')
      list.append(make('h3', '', '委託板'), make('small', '', '進行中　' + v.count + ' / ' + v.max + '　·　累計完成 ' + v.total + ' 張'))
      const sel = pickBounty && v.active.find((c) => c.id === pickBounty) ? pickBounty : v.active[0]?.id
      for (const c of v.active) {
        const row = make('button', c.state === 'ready' ? 'rcq-done' : 'rcq-current')
        row.type = 'button'
        row.setAttribute('aria-pressed', String(c.id === sel))
        row.onclick = () => {
          pickBounty = c.id
          h.rerender()
        }
        row.append(make('em', '', c.typeName.slice(0, 1)), make('strong', '', c.title), make('small', '', c.state === 'ready' ? '可交件・回委託板' : (c.goal.item || '') + ' ' + c.n + ' / ' + c.need))
        list.append(row)
      }
      if (!v.active.length) list.append(make('p', 'rcs-empty', v.unlocked ? '還沒接委託。到艾柏城廣場的委託板（鐘樓西北邊）挑一張吧。' : '委託板在主線 01 完成後開放。'))
      const c = v.active.find((x) => x.id === sel)
      if (c) {
        detail.append(make('small', '', c.typeName + '　·　' + c.who), make('h2', '', c.title), make('div', 'rcs-quote', c.quote))
        detail.append(make('div', 'rcq-caption', '目標'), make('div', 'rcq-extract', c.text + '　' + c.n + ' / ' + c.need + (c.goal.kind === 'kill' ? '（每擊倒一隻就交付一份' + c.goal.item + '，不看掉落）' : '')))
        const bar = make('div', 'rcs-bar'),
          fill = make('i', '')
        fill.style.width = Math.round((100 * c.n) / c.need) + '%'
        bar.append(fill)
        detail.append(bar)
        const rw = make('div', 'rcs-reward', '獎勵　')
        rw.append(make('b', '', rewardText(c.xp, c.gold, c.bonus)))
        detail.append(rw)
        const acts = make('div', 'rcs-acts')
        acts.append(btn('放棄這張委託', () => board.abandon(c.id)))
        detail.append(acts)
      } else detail.append(make('p', '', '委託做完回委託板交件，板上會馬上補一張新的。最多同時接 ' + v.max + ' 張。'))
      box.append(list, detail)
    },
  })

  // ---------- 委託板面板 ----------
  const panel = make('dialog', 'rcb-board')
  panel.setAttribute('aria-label', '艾柏城委託板')
  const art = make('article', '')
  panel.append(art)
  root.append(panel)
  let sel = 0,
    note = '',
    noteTimer = 0
  function flash(text) {
    note = text
    clearTimeout(noteTimer)
    noteTimer = setTimeout(() => {
      note = ''
      if (panel.open) renderBoard()
    }, 3200)
    if (panel.open) renderBoard()
  }
  function act(c) {
    if (c.state === 'ready') return board.claim(c.id)
    if (c.state === 'open') return board.accept(c.id)
    return false
  }
  let shownDaily = '' // 面板目前顯示的每日額度（開著跨過 05:00 時用來發現要重畫）
  function renderBoard() {
    const v = board.view()
    shownDaily = JSON.stringify(v.daily || null)
    if (sel >= v.board.length) sel = 0
    const head = make('header', '')
    const d = v.daily || { max: 5, done: 0, accept: true, note: '' }
    head.append(make('strong', '', '艾柏城委託板'), make('span', 'cnt', '已接 ' + v.count + ' / ' + v.max + '　今天已交 ' + d.done + ' / ' + d.max), btn('關閉', close))
    // 每日上限（台灣時間早上 5 點重置）：到上限就不能接新的，已接的仍可交
    const intro = make('p', 'intro', note || d.note || '狩獵卡每擊倒一隻目標就算交付一份素材，不看掉落。做完回來交件，原位會補一張新委託。每天最多交 ' + d.max + ' 張（早上 5 點重置）。')
    const cards = make('div', 'rcb-cards')
    v.board.forEach((c, i) => {
      const card = make('section', 'rcb-card ' + c.state + (i === sel ? ' sel' : ''))
      card.onclick = () => {
        sel = i
        renderBoard()
      }
      const t = make('em', 't', c.typeName)
      t.style.setProperty('--c', c.color || '#777')
      card.append(make('span', 'k', String(i + 1)), t, make('strong', '', c.title), make('small', '', c.who + '・建議 Lv.' + c.lv + '・約 ' + c.min + ' 分'), make('q', '', c.quote))
      card.append(make('div', 'g', c.text + (c.goal.kind === 'kill' ? '（交付' + c.goal.item + ' ×' + c.need + '）' : ' ×' + c.need)))
      if (c.state !== 'open') card.append(make('div', 'st', c.state === 'ready' ? '已完成，可以交件' : '進行中　' + c.n + ' / ' + c.need))
      card.append(make('div', 'rw', rewardText(c.xp, c.gold, c.bonus)))
      const full = v.count >= v.max
      const daily = !d.accept
      if (c.state === 'ready') card.append(btn('交件', () => board.claim(c.id), 'rcq-go'))
      else if (c.state === 'active') card.append(btn('放棄', () => board.abandon(c.id)))
      else {
        const b = btn(full ? '最多同時接 ' + v.max + ' 張' : daily ? (d.done >= d.max ? '今天交完了' : '今天額度已滿') : '接下委託', () => board.accept(c.id), full || daily ? '' : 'rcq-go')
        b.disabled = full || daily
        card.append(b)
      }
      cards.append(card)
    })
    if (!v.board.length) cards.append(make('p', 'rcs-empty', '板上暫時沒有委託。'))
    const foot = make('footer', '')
    // 板上沒卡時不寫選卡範圍；只有一張時寫「數字鍵 1」
    const n = v.board.length
    foot.append(make('small', '', (n ? '數字鍵 ' + (n > 1 ? '1–' + n : '1') + ' 選卡　Enter 接下／交件　' : '') + 'Esc 關閉'))
    art.replaceChildren(head, intro, cards, foot)
  }
  function keydown(e) {
    if (!panel.open) return
    const key = panelKey(e)
    if (!key || e.altKey) return
    if (key === 'Tab') return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat) return
    const v = board.view()
    if (key === 'Escape') close()
    else if (/^Digit[1-9]$/.test(key)) {
      const i = Number(key.slice(-1)) - 1
      if (v.board[i]) {
        sel = i
        renderBoard()
      }
    } else if (key === 'ArrowRight' || key === 'ArrowLeft') {
      sel = (sel + (key === 'ArrowRight' ? 1 : v.board.length - 1)) % Math.max(1, v.board.length)
      renderBoard()
    } else if (key === 'Enter' || key === 'NumpadEnter' || key === 'Space') {
      if (panel.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON') document.activeElement.click()
      else if (v.board[sel]) act(v.board[sel])
    }
  }
  window.addEventListener('keydown', keydown, true)
  panel.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  function open() {
    if (panel.open || qui.busy) return false
    board.tidy()
    sel = Math.max(0, board.view().board.findIndex((c) => c.state === 'ready'))
    renderBoard()
    onModal(true)
    panel.showModal()
    panel.querySelector('.rcb-card.sel button:not([disabled])')?.focus({ preventScroll: true })
    return true
  }
  function close() {
    if (!panel.open) return false
    panel.close()
    onModal(false)
    return true
  }
  const timer = setInterval(() => {
    place()
    renderTrack()
    syncDialog()
    // 委託板開著跨過早上 5 點（或額度有變）：引擎已換日，面板也要跟著重畫
    if (panel.open && JSON.stringify(board.view().daily || null) !== shownDaily) renderBoard()
  }, 250)
  renderTrack()
  return {
    openBoard: open,
    closeBoard: close,
    get boardOpen() {
      return panel.open
    },
    renderTrack,
    syncDialog,
    destroy() {
      clearInterval(timer)
      clearTimeout(noteTimer)
      offs.forEach((f) => f())
      removeSide()
      removeBounty()
      window.removeEventListener('keydown', keydown, true)
      if (panel.open) close()
      panel.remove()
      track.remove()
    },
  }
}
