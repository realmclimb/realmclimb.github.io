// 非正式站和離線測試保留原本的查詢版本章。
const assetPath = globalThis.rcVersioned ?? (path => path)
// 引導只觀察遊戲事件，不送出按鍵，也不控制角色或暫停戰鬥。
import { actions, input as gameInput, paintPrompts } from './input.mjs'

const key = 'rc_tut'
const steps = ['move', 'camera', 'elaine', 'journal', 'combat', 'skills', 'risk', 'points', 'run', 'level', 'tide']
const skillKeys = Array.from({ length: 8 }, (_, i) => 'skill' + (i + 1))
const movement = ['forward', 'left', 'back', 'right']
// 12-22：原本第一次交戰連跳三張（攻擊 8＋技能 12＋代價 12＝32 秒）。拆到用得上的時候各講一件事：
//   打起來講攻擊、學第一招時講技能、打完第一場才講倒下的代價，每張最多 8 秒。
const duration = { journal: 8, combat: 6, skills: 8, risk: 8, points: 8, run: 8, level: 8, tide: 8 }

function copy(id) {
  if ('ontouchstart' in window) {
    switch (id) {
      case 'move': return ['踏上郵路', '拖動左下搖桿移動。點「組隊」可邀請附近玩家。']
      case 'camera': return ['環顧四周', '單指拖動畫面轉向，雙指一起拖曳看角色正面，放開回正。']
      case 'elaine': return ['路上有封信', '走到發光的標記旁，點「互動」撿起來。']
      case 'journal': return ['追蹤主線', '點任務卡開啟任務日誌，查看下一個目標。']
      case 'combat': return ['遇上野獸', '靠近野獸，點「攻」攻擊。注意牠撲過來的方向。']
      case 'skills': return ['戰鬥技能', '點「技能」開啟技能窗，學會技能後點快捷列施放。']
      case 'learn': return ['學會第一招', '點「技能」打開技能窗，挑一招按「學習」。學會後點快捷列就能施放。']
      case 'level': return ['升級了', '點下方經驗條開啟能力值面板，分配能力點數。']
      case 'tide': return ['會回頭的水', '低潮時可以直接讀碑。其他潮位先拓印，低潮時會自動解讀。']
    }
  }
  switch (id) {
    case 'move':
      return [
        '踏上郵路',
        ...movement.map((action) => ({ action })),
        ' 移動，按住 ',
        { action: 'sprint' },
        ' 跑步。',
      ]
    case 'camera':
      return ['環顧四周', '點一下場景後移動滑鼠，或用手指滑動轉鏡頭。按 ', { action: 'view' }, ' 切換人稱。']
    case 'elaine':
      return ['路上有封信', '走到發光的標記旁，按 ', { action: 'interact' }, ' 撿起來。']
    case 'journal':
      return ['追蹤主線', '右側顯示下一個目標和距離。按 ', { action: 'journal' }, ' 或點任務卡開啟任務日誌。']
    // 12-22 製作人：第一場只教攻擊；格擋、閃避的操作寫在日誌的「防身練習」，玩家自己打開才看得到
    case 'combat':
      return [
        '遇上野獸',
        '靠近野獸，按 ',
        { action: 'attack' },
        ' 攻擊。注意牠撲過來的方向。',
      ]
    case 'skills':
      return [
        '戰鬥技能',
        '快捷列下排由左至右對應 ',
        ...skillKeys.map((action) => ({ action })),
        '。',
      ]
    case 'learn':
      return ['學會第一招', '按 ', { action: 'skills' }, ' 打開技能窗，挑一招按「學習」。它會自己放進快捷列，按 ', { action: 'skill1' }, ' 就能用。']
    // 12-17 T119 A10：不要等倒下才知道代價 → 打完第一場就講
    case 'risk':
      return ['要是倒下了', '會少一點經驗，身上 3% 的金幣也會掉在原地。地圖上會標出錢袋，15 分鐘內撿得回來。']
    // 12-22 不按 Shift 改成慢慢走：第一張卡一動就收掉，多半沒看到 Shift → 走了一段還沒跑過才再提醒一次
    case 'run':
      return ['路還長', '趕路時按住 ', { action: 'sprint' }, ' 就會跑起來，放開就慢慢走。']
    // 12-22：打夜鉤猞前還有 5 點以上沒配 → 蓋文提醒一次，不擋劇情
    case 'points':
      return ['蓋文提醒你', '「先把能力值配一配再上去。」你還有 ' + (window.__grow?.get().pts ?? '幾') + ' 點能力值沒有配（按 ', { action: 'char' }, '）。']
    case 'level':
      return ['升級了', '按 ', { action: 'char' }, ' 開啟能力值面板，分配新獲得的能力點數。']
    case 'tide':
      return ['會回頭的水', '潮汐每 8 分鐘循環一次。低潮時可直接讀碑。其他潮位先拓印，繼續趕路，低潮時會自動解讀。']
  }
}

export function mountTutorial({
  quest,
  input = gameInput,
  canvas = document.getElementById('c'),
  storage,
} = {}) {
  if (!document.querySelector('link[data-rc-tutorial]')) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.dataset.rcTutorial = ''
    link.href = new URL(assetPath('./tutorial.css?v=f85b1b100f'), import.meta.url).href
    document.head.append(link)
  }
  const panel = document.createElement('aside')
  panel.className = 'rc-tut'
  panel.hidden = true
  panel.setAttribute('aria-live', 'polite')
  const heading = document.createElement('strong'),
    text = document.createElement('p'),
    ok = document.createElement('button')
  ok.type = 'button'
  ok.textContent = '知道了'
  ok.dataset.rckey = 'ok'
  panel.append(heading, text, ok)
  document.body.append(panel)
  // 改鍵、換行和開關面板都可能改變提示高度。只在尺寸變動時調整拾取訊息。
  function placeFeed() {
    const r = panel.getBoundingClientRect()
    if (r.height) document.body.style.setProperty('--rc-feed-top', Math.ceil(r.bottom + 8) + 'px')
    else document.body.style.removeProperty('--rc-feed-top')
  }
  // 收起、再出現（戰鬥、演出、面板）都會改變尺寸，按鍵標示一起重畫
  const layout = new ResizeObserver(() => {
    placeFeed()
    paintPrompts()
  })
  layout.observe(panel)
  const done = new Set(),
    ready = new Set(),
    off = []
  let active = null,
    timer,
    drag,
    // 正在任務 01「學第一招」那一步：技能卡改講怎麼學，學會才收，不倒數
    learning = false,
    age = 0
  try {
    if (storage === undefined) storage = globalThis.localStorage
    const s = JSON.parse(storage?.getItem(key) ?? 'null')
    if (s?.version === 1) {
      // 不顯示此版還沒有的提示，但保留其他版本寫下的完成狀態（例如 risk）。
      if (Array.isArray(s.done)) for (const id of s.done) if (typeof id === 'string') done.add(id)
      if (Array.isArray(s.ready)) for (const id of s.ready) if (typeof id === 'string') ready.add(id)
    }
  } catch {}
  function save() {
    try {
      storage?.setItem(key, JSON.stringify({ version: 1, done: [...done], ready: [...ready] }))
      window.__save?.now('poll')
    } catch {}
  }
  function paint() {
    if (!active) return
    const [title, ...parts] = copy(active === 'skills' && learning ? 'learn' : active)
    heading.textContent = title
    text.replaceChildren()
    const unbound = parts.find(p => p.action && input.label(p.action) === '—')
    if (unbound) {
      const action = actions.find(([id]) => id === unbound.action)
      text.textContent = '「' + action[1] + '」尚未設定按鍵。請在遊戲選單的「按鍵設定」中指定按鍵。'
      return
    }
    for (const part of parts) {
      if (typeof part === 'string') text.append(part)
      else {
        const k = document.createElement('kbd')
        const name = input.label(part.action)
        k.textContent = !name || name === '—' ? '未設定' : name
        text.append(k)
      }
    }
  }
  function paused() {
    return document.hidden || !!document.querySelector('body.mmbig,dialog[open],#load,#chPanel:not([hidden]),#rcPanel:not([hidden])')
  }
  function tick() {
    // 觸控邀請卡、選單等會隱藏提示。只計算玩家看得到的秒數。
    if (paused() || !panel.getClientRects().length || getComputedStyle(panel).visibility !== 'visible') return
    age++
    if (active === 'skills' && learning) return
    if (age >= duration[active]) finish(active)
  }
  function render() {
    // 遇敵須即時說明。其餘一次只顯示一張，已觸發的提示保留到輪到它。
    const next =
      steps.find((id) => !done.has(id) && ready.has(id) && ['combat', 'skills', 'risk'].includes(id)) ??
      ['points', 'run', 'level', 'tide'].find((id) => ready.has(id)) ??
      ['move', 'camera', 'elaine'].find((id) => !done.has(id)) ??
      (ready.has('journal') ? 'journal' : undefined)
    if (active === next) return
    clearInterval(timer)
    active = next
    age = 0
    panel.hidden = !active
    panel.dataset.step = active ?? ''
    if (!active) return
    paint()
    if (duration[active]) timer = setInterval(tick, 1000)
  }
  function unlock(...ids) {
    let changed = false
    for (const id of ids)
      if (!done.has(id) && !ready.has(id)) {
        ready.add(id)
        changed = true
      }
    if (changed) {
      save()
      render()
    }
  }
  function finish(id) {
    if (!id || done.has(id)) return
    done.add(id)
    ready.delete(id)
    save()
    render()
  }
  function accepted() {
    finish('elaine')
    unlock('journal')
  }
  function sync() {
    const v = quest?.view()
    if (!v) return
    if (v.quest !== '01' || v.step > 0) accepted()
    // 蓋文受傷倒地之後不再用他的口吻提醒
    if (ready.has('points') && !(v.quest === '04' && v.step < 3)) finish('points')
    if (v.hint || v.marker?.target === 'ST1') unlock('tide')
    const learn = v.marker?.on === 'learn'
    if (learn && !learning) {
      learning = true
      unlock('skills')
    } else if (!learn && learning) {
      learning = false
      finish('skills')
    }
  }
  function listen(el, type, fn, options) {
    if (!el) return
    el.addEventListener(type, fn, options)
    off.push(() => el.removeEventListener(type, fn, options))
  }
  function action(ids, fn) {
    for (const id of ids) if (input.label(id) !== undefined) off.push(input.onPress(id, fn))
  }
  listen(window, 'resize', placeFeed)
  ok.onclick = () => finish(active)
  off.push(input.onChange(paint))
  action(movement, () => {
    if (!done.has('move') && !paused()) finish('move')
  })
  listen(document.getElementById('joy'), 'touchmove', () => finish('move'), { passive: true })
  // 12-17 Astra T154 P2：手機按住搖桿、手指不動時不會再有 touchmove（已經走到伊蓮旁邊還在教移動）→ 改看主角實際走了多遠
  let moveTimer
  function watchMove() {
    clearInterval(moveTimer)
    if (done.has('move')) return
    let from = null
    moveTimer = setInterval(() => {
      if (done.has('move')) return clearInterval(moveTimer)
      const P = window.__mpHost?.P
      if (!P || paused()) return
      if (!from) from = [P.X, P.Y]
      else if (Math.hypot(P.X - from[0], P.Y - from[1]) > 3) finish('move')
    }, 500)
  }
  watchMove()
  off.push(() => clearInterval(moveTimer))
  // 跑步提醒：下一個目標還在 40 公尺外、已經走了 15 公尺都沒跑過才跳。自己按過 Shift 就永遠不跳
  let last = null, walked = 0
  const runTimer = setInterval(() => {
    if (done.has('run')) return clearInterval(runTimer)
    const P = window.__mpHost?.P, m = quest?.view().marker
    if (!P || paused() || ready.has('run') || 'ontouchstart' in window) return
    const d = last ? Math.hypot(P.X - last[0], P.Y - last[1]) : 0
    last = [P.X, P.Y]
    // 傳送、復活那種一次跳很遠的不算
    if (d < 8) walked += d
    if (walked >= 15 && m && Math.hypot(P.X - m.x, P.Y - m.y) > 40) unlock('run')
  }, 500)
  off.push(() => clearInterval(runTimer))
  action(['sprint'], () => {
    if (!paused()) finish('run')
  })
  listen(document, 'mousemove', (e) => {
    if (active === 'camera' && document.pointerLockElement === canvas && (e.movementX || e.movementY)) finish('camera')
  })
  listen(canvas, 'pointerdown', (e) => {
    if (!done.has('camera')) drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
  })
  listen(canvas, 'pointermove', (e) => {
    if (drag?.id !== e.pointerId || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 12) return
    drag = null
    if (active === 'camera') finish('camera')
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    listen(canvas, type, () => {
      drag = null
    })
  // 任務 UI 會攔截日誌的主鍵和追蹤欄點擊，直接觀察日誌開啟，兼容副鍵。
  function journal() {
    if (ready.has('journal')) finish('journal')
  }
  action(['journal'], journal)
  const book = document.querySelector('.rcq-modal')
  const observer = new MutationObserver(() => {
    if (book?.open && book.classList.contains('rcq-book')) journal()
  })
  if (book) observer.observe(book, { attributes: true, attributeFilter: ['open', 'class'] })
  listen(window, 'rc:pointsHint', () => unlock('points'))
  action(['char'], () => {
    if (ready.has('points')) finish('points')
    if (ready.has('level')) finish('level')
  })
  listen(document.querySelector('#cbHud .xp'), 'pointerdown', () => {
    if (ready.has('level')) finish('level')
  })
  action(Array.from({ length: 20 }, (_, i) => 'skill' + (i + 1)), () => {
    if (active === 'skills' && !learning) finish('skills')
  })
  listen(
    document.getElementById('skBar'),
    'pointerdown',
    (e) => {
      if (active === 'skills' && !learning && e.target.closest('.sk[data-k]')) finish('skills')
    },
    true,
  )
  listen(window, 'rc:combat', () => {
    // 舊角色早就過了學第一招那一步：照舊在交戰時補講一次快捷列
    unlock('combat', ...(quest?.view().quest === '01' ? [] : ['skills']))
  })
  listen(window, 'rc:kill', () => {
    finish('combat')
    unlock('risk')
  })
  listen(window, 'rc:level', () => unlock('level'))
  function tideHint() {
    unlock('tide')
  }
  listen(window, 'rc:tideHint', tideHint)
  if (quest)
    off.push(
      quest.subscribe((e) => {
        if (e.type === 'accepted' && e.quest === '01') accepted()
        if (e.type === 'setMarker' || e.type === 'change' || e.type === 'hint') sync()
      }),
    )
  sync()
  render()
  return {
    get current() {
      return active ?? null
    },
    tideHint,
    reset() {
      done.clear()
      watchMove()
      ready.clear()
      drag = null
      active = null
      sync()
      render()
      save()
    },
    destroy() {
      clearInterval(timer)
      observer.disconnect()
      layout.disconnect()
      document.body.style.removeProperty('--rc-feed-top')
      for (const stop of off) stop()
      panel.remove()
    },
  }
}
