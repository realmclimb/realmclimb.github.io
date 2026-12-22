import { input, panelKey } from './input.mjs'

const explore = '梅朵原狩獵・鐵匠鋪整備・組隊同行'
const ACTS = { 1: '第一幕　信落艾柏', 2: '第二幕　七燈舊渡' }

// 回顧只摘錄該任務的原句。缺少選擇的舊檔不能用 otherwise 猜出另一條結局。
export function questRecap(id, quest, flags) {
  const rows = []
  const step = quest.steps.find(s => s.choices)
  const choice = step?.choices.find(c => c.value === flags[step.flag])
  if (step) rows.push(['你的選擇', choice?.label ?? '存檔未記錄這次選擇。'])
  if (id === '04') {
    const reply = quest.steps.find(s => s.variant?.flag === 'reply')?.variant
    if (choice && reply) rows.push(['遠岸的回信', choice.value === reply.equals ? reply.line : reply.otherwise])
  } else {
    const source = { '01': 'S5', '02': 'nest', '03': 'ST1' }[id]
    const entry = quest.steps.find(s => s.target === source)
    // 拓印歸在 03 回顧，低潮前只顯示進度。直接讀碑和舊存檔仍能回看原句。
    if (id === '03' && entry?.rubbing && flags.rubbing) {
      rows.push(['半埋石碑・拓印', flags.rubbing === 'read' ? entry.rubbing.lines.join('') : '已拓印。低潮時會自動解讀，不必回到石碑旁。'])
      return rows
    }
    const lines = entry?.rubbing?.lines ?? entry?.lines
    if (id === '02' && lines) rows.push(['尋回郵袋', lines[0]])
    const quote = lines?.find(line => line.startsWith('「'))
    if (quote) rows.push([{ '01': '舊郵筒裡的信', '02': '郵袋裡的信', '03': '半埋石碑' }[id], quote])
  }
  // 12-21 第二幕：任務資料自帶回顧句（刻字、燈芯、繩結、卡斯帕、第二層答覆）
  if (quest.recap) rows.push(quest.recap)
  return rows
}

// UI 只讀任務狀態，遊戲自行提供位置、按鍵設定與暫停策略。
export function mountQuestUI(
  q,
  { root = document.body, journalCode = () => 'KeyQ', journalKey = null, listen = true, onModal = () => {}, tideEta = null, reach = null, onLine = () => {} } = {},
) {
  const make = (tag, cls, text) => {
    const node = document.createElement(tag)
    node.className = cls
    if (text != null) node.textContent = text
    return node
  }
  const button = (label, fn, cls = '') => {
    const b = make('button', cls, label)
    b.type = 'button'
    b.onclick = fn
    return b
  }
  const host = make('section', 'rcq')
  host.id = 'rcQuest'
  const tracker = button('', toggleJournal, 'rcq-track')
  const heading = make('strong', ''),
    task = make('span', ''),
    distance = make('small', '')
  const chapter = make('em', 'rcq-chapter')
  const shortcut = make('kbd', 'rcq-shortcut')
  tracker.append(chapter, heading, task, distance, shortcut)
  const toast = make('span', 'rcq-toast')
  toast.hidden = true
  toast.setAttribute('role', 'status')
  const modal = make('dialog', 'rcq-modal')
  const box = make('article', '')
  modal.append(box)
  host.append(tracker, toast, modal)
  root.append(host)
  let journal = false,
    review = null,
    active = null,
    line = 0,
    x,
    y,
    timer,
    marker,
    focusBefore,
    // 12-17 製作人：隨意的互動對話（不是任務）也要有拉近的對話感 → 閒聊也用同一個對話框（標題為 NPC 名字）
    talk = null, // { speaker, lines }；12-21 支線另帶 title、choices、required、endLabel、done(選項)、cancel()
    // 12-21 任務日誌分頁（支線、委託由外部模組畫內容，主線維持原樣）
    tab = 'main'
  const tabs = []
  const code = () => (typeof journalCode === 'function' ? journalCode() : journalCode)
  let reading = null
  function notify(text, use = '', duration = use ? 6800 : 3600) {
    // 觸控的補給提示暫借追蹤卡的目標欄，避免遮住教學、隊伍或整備通知。
    const inline = use && document.body.classList.contains('rc-touch')
    toast.className = inline ? 'rcq-supply' : use ? 'rcq-toast rcq-supply' : 'rcq-toast'
    const parent = inline ? tracker : host
    if (toast.parentNode !== parent) parent.append(toast)
    toast.textContent = text
    if (use) toast.append(make('span', '', use))
    toast.hidden = false
    clearTimeout(timer)
    timer = setTimeout(() => (toast.hidden = true), duration)
  }
  let finishedAct = false
  function update(X, Y, TX, TY, targetName) {
    x = X
    y = Y
    // 12-15：巡走的 NPC 會離開任務資料的座標，遊戲可傳入目前實際位置 TX、TY
    const binding = code() || ''
    if (shortcut.textContent !== binding) {
      shortcut.textContent = binding
      tracker.title = '任務日誌 ' + binding
    }
    const mx = marker && Number.isFinite(TX) ? TX : marker?.x,
      my = marker && Number.isFinite(TY) ? TY : marker?.y
    // 12-17 T119 A3／A4：進到可互動範圍就寫「可交談／可調查」，差一點才寫「再靠近一點」，不再顯示「4 m」讓人以為還沒到
    let label = finishedAct ? explore : ''
    if (marker && Number.isFinite(X) && Number.isFinite(Y)) {
      const d = Math.hypot(X - mx, Y - my), r = reach ? reach(marker) : null
      // 12-22 任務 01 學第一招：不必站在原地，直接寫按哪個鍵
      const key = marker.on === 'learn' ? input.label('skills') : null
      label = marker.on === 'learn'
        ? key && key !== '—' && !('ontouchstart' in window) ? '按 ' + key + ' 打開技能窗' : '點快捷列的「技能」'
        : (targetName || marker.name) +
        '・' +
        (r == null || d > r + 2.5 ? Math.round(d) + ' m'
          : d >= r ? '再靠近一點'
          : marker.rubbing ? '可拓印'
          : waiting ? '等待' + TIDE_NAME[waiting]
          : marker.on === 'talk' || marker.speaker ? '可交談' : '可調查')
    }
    if (distance.textContent !== label) distance.textContent = label
  }
  function toggleJournal() {
    if (active) return false
    review = null
    journal = !journal
    render()
    return true
  }
  // pick：選項編號、true（看完最後一句）或省略（取消）。回呼可以接著開下一段對話
  function endTalk(pick) {
    if (!talk) return false
    const t = talk
    talk = null
    typed = null
    if (pick === undefined) t.cancel?.()
    else t.done?.(pick === true ? undefined : pick)
    renderModal()
    return true
  }
  function chat(speaker, lines, opts = {}) {
    if (active || !lines?.length) return false
    journal = false
    talk = { ...opts, speaker, lines: lines.filter(Boolean) }
    line = 0
    typed = null
    renderModal()
    return true
  }
  const dlg = () => active || talk
  function close() {
    if (talk) return talk.required ? false : endTalk()
    if (active) return q.cancel()
    if (journal) return toggleJournal()
    return false
  }
  // 12-16 製作人：對話不能回上一句、點太快會跳過中間句 → 逐字顯示（打字中點一下先顯示完整句）、
  // 新句出現 0.35 秒內不接受「下一句」（防連點），並加「上一句」（按鈕、← 或 Backspace）。
  let typed = null // { key, shown, full, timer, at }
  function typing() {
    return typed && typed.shown < typed.full.length
  }
  function finishTyping() {
    if (!typing()) return false
    clearInterval(typed.timer)
    typed.shown = typed.full.length
    if (typed.el) typed.el.textContent = typed.full
    return true
  }
  function prev() {
    if (!dlg() || line === 0) return false
    finishTyping()
    line--
    typed = null
    renderModal()
    return true
  }
  function next() {
    const D = dlg()
    if (!D) return false
    if (finishTyping()) return true
    if (typed && performance.now() - typed.at < 350) return true
    if (line + 1 < D.lines.length) {
      line++
      renderModal()
      return true
    }
    if (talk) return talk.choices?.length ? false : endTalk(true)
    if (active.choices.length) return false
    return q.confirm()
  }
  // showModal 會讓外面的邀請卡失去操作能力。沿用同一個節點，保留回覆事件和到期時間。
  function closeModal() {
    const invites = modal.querySelector('#rcPartyInv')
    if (invites) document.body.append(invites)
    modal.close()
    onModal(false)
  }
  function renderModal() {
    const D = dlg()
    const open = !!D || journal
    tracker.hidden = open
    if (!open || journal || !active) onLine(null)
    if (!open) {
      if (modal.open) {
        closeModal()
        focusBefore?.focus({ preventScroll: true })
      }
      return
    }
    const v = q.view(),
      title = D ? D.speaker : '任務日誌'
    modal.classList.toggle('rcq-book', journal)
    modal.classList.toggle('rcq-chat', !!talk)
    modal.setAttribute('aria-label', title)
    const top = make('header', '')
    top.append(make('strong', '', title))
    if (!active?.required && !talk?.required) top.append(button(journal || (talk && !talk.accept) ? '關閉' : '稍後', close))
    box.replaceChildren(top)
    const actions = make('footer', '')
    if (journal && tabs.length) {
      const bar = make('nav', 'rcq-tabs')
      for (const t of [{ id: 'main', label: '主線' }, ...tabs]) {
        const b = button(t.label, () => {
          tab = t.id
          review = null
          renderModal()
        })
        b.setAttribute('aria-pressed', String(tab === t.id))
        bar.append(b)
      }
      box.append(bar)
    }
    const other = journal && tab !== 'main' && tabs.find((t) => t.id === tab)
    if (other) {
      const body = make('div', 'rcq-tab')
      other.render(body, { make, button, rerender: renderModal, close: toggleJournal })
      box.append(body)
    } else if (journal) {
      const quests = Object.entries(q.data.quests)
      const list = make('div', 'rcq-route')
      const detail = make('div', 'rcq-brief')
      // 進度一幕一幕分開算，第一幕全破不會顯示成 5 / 9
      const tally = (n) => {
        const own = quests.filter(([, x]) => (x.act ?? 1) === n)
        return make('small', '', '已完成　' + own.filter(([id]) => v.completed.includes(id)).length + ' / ' + own.length)
      }
      list.append(make('h3', '', '第一幕　信落艾柏'), tally(1))
      let act = 1
      detail.setAttribute('aria-live', 'polite')
      const selected = review ?? v.quest ?? v.completed.at(-1)
      for (const [id, quest] of quests) {
        // 12-21 第二幕任務接在第一幕後面，另起一個標題
        if ((quest.act ?? 1) !== act) {
          act = quest.act
          list.append(make('h3', '', ACTS[act] ?? '第' + act + '幕'), tally(act))
        }
        const done = v.completed.includes(id)
        const here = v.quest === id
        const status = done ? '已完成' : here ? (v.step ? '進行中' : '待接取') : '尚未開放'
        const row = make(done || here ? 'button' : 'section', here ? 'rcq-current' : done ? 'rcq-done' : 'rcq-later')
        if (here) row.setAttribute('aria-current', 'step')
        if (done || here) {
          row.type = 'button'
          row.setAttribute('aria-pressed', String(id === selected))
          row.onclick = () => {
            review = done ? id : null
            list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
            row.setAttribute('aria-pressed', 'true')
            showDetail()
            if (matchMedia('(max-width:720px)').matches) modal.scrollTop = 0
          }
        }
        row.append(make('em', '', id), make('strong', '', quest.title),
          make('small', '', done ? status + '・' + quest.xp + ' 經驗' : status))
        if (done) row.append(make('span', 'rcq-read', '回顧'))
        list.append(row)
        if (id === selected) showDetail()
        function showDetail() {
          detail.replaceChildren()
          if (done) {
            detail.append(make('small', '', '主線 ' + id + '　·　任務回顧'), make('h2', '', quest.title))
            for (const [label, text] of questRecap(id, quest, v.flags)) {
              detail.append(make('div', 'rcq-caption', label), make('div', 'rcq-extract', text))
            }
            if (!v.quest) detail.append(make('div', 'rcq-explore', '還可探索　' + explore))
          } else if (here) {
            const location = marker ? marker.name + (globalThis.RC_DEV ? '　(' + marker.x + ', ' + marker.y + ')' : '') : ''
            detail.append(make('small', '', '主線 ' + id + '　·　' + status),
              make('h2', '', quest.title), make('p', '', task.textContent))
            if (location) detail.append(make('div', 'rcq-place', location))
            const reward = make('div', 'rcq-reward', '任務獎勵')
            reward.append(make('b', '', quest.xp + ' 經驗'))
            detail.append(reward)
          }
        }
      }
      box.append(list, detail)
    } else {
      if (active) box.append(make('small', '', v.title + '　' + (line + 1) + ' / ' + active.lines.length))
      else if (talk.title) box.append(make('small', '', talk.title + '　' + (line + 1) + ' / ' + talk.lines.length))
      const full = D.lines[line]
      const key = (active ? v.title : 'talk:' + talk.speaker) + '|' + line + '|' + full
      const body = make('p', '', '')
      body.onclick = next
      box.append(body)
      if (!typed || typed.key !== key) {
        if (typed) clearInterval(typed.timer)
        typed = { key, shown: 0, full, at: performance.now(), el: body }
        typed.timer = setInterval(() => {
          if (!typed || typed.key !== key) return
          typed.shown = Math.min(full.length, typed.shown + 2)
          if (typed.el) typed.el.textContent = full.slice(0, typed.shown)
          if (typed.shown >= full.length) clearInterval(typed.timer)
        }, 45)
      }
      typed.el = body
      body.textContent = full.slice(0, typed.shown)
      if (line > 0) actions.append(button('‹　上一句', prev, 'rcq-back'))
      const last = line === D.lines.length - 1
      if (talk && last && talk.choices?.length) {
        talk.choices.forEach((label, i) => actions.append(button(i + 1 + '　' + label, () => endTalk(i), 'rcq-choice')))
      } else if (talk) actions.append(button(last ? talk.endLabel || '再見' : '下一句　›', next, 'rcq-go'))
      else if (last && active.choices.length) {
        active.choices.forEach((label, i) =>
          actions.append(button(i + 1 + '　' + label, () => q.confirm(i), 'rcq-choice')),
        )
      } else {
        const end = active.accept
          ? '接受任務'
          : v.step === q.data.quests[v.quest].steps.length - 1
            ? '完成任務'
            : '確認'
        actions.append(button(last ? end : '下一句　›', next, 'rcq-go'))
      }
      box.append(actions)
    }
    if (!modal.open) {
      focusBefore = document.activeElement
      onModal(true)
      const invites = document.getElementById('rcPartyInv')
      if (invites) modal.append(invites)
      modal.showModal()
    }
    // 目前唸到哪一句（05 對圖跟著畫）。放在 showModal 之後，圖才疊得到對話框上層
    if (active && !journal) onLine({ quest: v.quest, step: v.step, line })
    ;(actions.querySelector('.rcq-go,.rcq-choice') ?? actions.firstElementChild ?? top.lastElementChild).focus({ preventScroll: true })
  }
  // 12-17 T119 A7：等潮的步驟直接顯示倒數（「距低潮 04:41」），每秒更新；不再只寫「中潮 1 分後轉潮」讓玩家自己推算
  let waiting = null
  const TIDE_NAME = { low: '低潮', mid: '中潮', high: '高潮' }
  function tideLine(v) {
    const seconds = tideEta?.(v.waitTide)
    if (seconds == null) return ''
    const eta = Math.max(1, Math.ceil(seconds))
    return '距' + TIDE_NAME[v.waitTide] + ' ' + String(Math.floor(eta / 60)).padStart(2, '0') + ':' + String(Math.floor(eta % 60)).padStart(2, '0')
  }
  function taskText(v) {
    if (!v.quest && v.completed.at(-1) === '09') return '已完成・回顧第二幕'
    if (!v.quest) {
      const step = q.data.quests['04'].steps.find(s => s.flag === 'reply')
      return step?.choices?.some(c => c.value === v.flags.reply)
        ? '已完成・回看你的選擇與回信' : '已完成・回顧第一幕'
    }
    const line = v.waitTide && tideLine(v)
    if (line) return v.objective + '　（' + line + '）'
    return (v.hint || v.objective) + (v.total > 1 ? '　' + v.count + '/' + v.total : '')
  }
  const tideTimer = setInterval(() => {
    // 碑文只作提示，不開啟對話或搶走輸入。等既有通知和面板結束再顯示。
    if (reading && toast.hidden && !document.hidden && !window.RC_MODAL &&
        !document.querySelector('#load, dialog[open], body.mmbig')) {
      notify('拓印解讀　' + reading, '', 10000)
      reading = null
    }
    if (waiting) task.textContent = taskText(q.view())
  }, 1000)
  function render() {
    const v = q.view()
    marker = v.canRub ? { ...v.marker, rubbing: true } : v.marker
    if (active !== v.dialog) {
      active = v.dialog
      line = 0
    }
    if (active) {
      journal = false
      talk = null
    }
    finishedAct = !v.quest
    distance.classList.toggle('rcq-next', finishedAct)
    const act2 = !v.quest && v.completed.at(-1) === '09'
    chapter.textContent = v.quest ? '主線 ' + v.quest : act2 ? '第二幕' : '第一幕'
    heading.textContent = v.quest ? v.title : act2 ? '七燈舊渡' : '信落艾柏'
    task.textContent = taskText(v)
    waiting = v.waitTide
    tracker.title = '任務日誌 ' + (code() || '')
    update(x, y)
    renderModal()
  }
  function handleKey(e) {
    const key = panelKey(e)
    if (!key) return false
    // 只有日誌能用同一組鍵關閉，閒聊和任務對話不能被切換成日誌。
    if (!dlg() && (journalKey ? journal && journalKey(key) : key === code())) {
      if (!e.repeat) toggleJournal()
      return true
    }
    if (e.altKey) return false
    if (!modal.open) return false
    if (key === 'Tab') return false
    if (e.repeat) return true
    if (key === 'Escape') close()
    else if (dlg() && (key === 'ArrowLeft' || key === 'Backspace')) prev()
    else if (dlg() && key === 'ArrowRight') next()
    else if (key === 'Enter' || key === 'Space' || key === 'NumpadEnter') {
      if (modal.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON')
        document.activeElement.click()
      else next()
    } else if (active && line === active.lines.length - 1 && /^Digit[1-9]$/.test(key)) {
      const index = Number(key.slice(-1)) - 1
      if (active.choices[index]) q.confirm(index)
    } else if (talk?.choices?.length && line === talk.lines.length - 1 && /^Digit[1-9]$/.test(key)) {
      const index = Number(key.slice(-1)) - 1
      if (talk.choices[index]) endTalk(index)
    }
    return true
  }
  function keydown(e) {
    if (handleKey(e)) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }
  modal.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  for (const type of ['pointerdown', 'mousedown', 'click', 'wheel'])
    host.addEventListener(type, (e) => e.stopPropagation())
  if (listen) window.addEventListener('keydown', keydown, true)
  const off = q.subscribe((e) => {
    if (e.type === 'change') render()
    if (e.type === 'rubbingRead') reading = e.lines.join('')
    if (e.type === 'accepted') {
      if (e.qpot) {
        const key = input.label('heal')
        const use = key === '—' || 'ontouchstart' in window ? '背包選藥水，點「使用」' : '交戰時按 ' + key + ' 優先使用'
        notify((e.quest === '04' ? '瑟琳送來' : '試玩補給：') + '速效藥水 × ' + e.qpot, use + '，立即回復 25% 生命。')
      } else if (e.qpot === 0) notify('速效藥水已達上限，無法再放入。')
    }
    // 畫面頂端已公告接取與完成的任務名，這裡只補充獎勵及使用方式。
    if (e.type === 'completed') notify('任務獎勵　＋' + e.amount + ' 經驗')
    if (e.type === 'hint') {
      const v = q.view()
      const line = v.waitTide && tideLine(v)
      notify(line ? '潮水還沒退到能讀碑的位置：' + line + '。低潮時會提醒你。' : e.text)
    }
    if (e.type === 'saveError') notify('任務進度無法儲存')
  })
  render()
  if (q.view().error) notify('任務紀錄讀取失敗，請檢查儲存空間')
  // 12-21 加日誌分頁：{ id, label, render(容器, 工具) }，回傳移除函式
  function addTab(t) {
    tabs.push(t)
    if (journal) renderModal()
    return () => {
      const i = tabs.indexOf(t)
      if (i >= 0) tabs.splice(i, 1)
      if (tab === t.id) tab = 'main'
      if (journal) renderModal()
    }
  }
  return {
    update,
    chat,
    addTab,
    // 外部資料變了：日誌開著就重畫
    refresh() {
      if (journal && !dlg()) renderModal()
    },
    openJournal(id) {
      if (active || talk) return false
      tab = id && (id === 'main' || tabs.some((t) => t.id === id)) ? id : tab
      review = null
      journal = true
      render()
      return true
    },
    get chatting() {
      return talk
    },
    get talking() {
      return !!talk
    },
    toggleJournal,
    handleKey,
    next,
    close,
    notify,
    get busy() {
      return modal.open
    },
    destroy() {
      off()
      clearInterval(tideTimer)
      clearTimeout(timer)
      if (modal.open) {
        closeModal()
      }
      window.removeEventListener('keydown', keydown, true)
      host.remove()
    },
  }
}
