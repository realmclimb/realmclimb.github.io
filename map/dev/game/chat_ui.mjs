// 12-16 凌晨 Claude：聊天介面（製作人：沒有和其他玩家對話的功能，萬獸原野那版有）。
// - 12-17 23:10 製作人：「沒有一個聊天窗的感覺，訊息被洗上去就看不到了，至少要保留 100～200 行，而且會跟等級／經驗遮掩到」
//   → 改成真正的聊天視窗：左下、經驗條上方；保留 200 行可捲動查看；往上捲在看舊訊息時，新訊息不會把畫面拉走（顯示「新訊息 ↓」）；
//     系統訊息（撿東西、提示）也記進來；可收合成一行；閒置 10 秒外框變淡但訊息仍在。
// - 按 Enter 開輸入框（會先放開滑鼠視角），Enter 送出、Esc 取消；送出走 window.RC_CHAT.say（mp/mp.js，presence 的 say 欄位）。
// - 沒連上多人時也能打字，只會顯示在自己畫面上並提示「目前沒有其他玩家在線」。

import { pressPrompt } from './input.mjs'

export function mountChat({ blocked, sync }) {
  const box = document.createElement('div')
  box.id = 'rcChat'
  box.innerHTML = '<header><span>聊天</span><button class="fold" type="button" title="收合／展開聊天視窗" aria-label="收合聊天視窗">－</button></header>' +
    '<div class="log" role="log" aria-live="polite" tabindex="-1"></div><button class="new" type="button" hidden>新訊息 ↓</button>' +
    '<input class="in" maxlength="80" placeholder="輸入訊息，Enter 送出、Esc 取消" hidden><small class="hint">按 Enter 聊天</small>'
  document.body.appendChild(box)
  const log = box.querySelector('.log')
  const input = box.querySelector('.in')
  const more = box.querySelector('.new')
  const fold = box.querySelector('.fold')
  const KEEP = 200
  let fadeT = 0, fraction = 0, anchoredTop = 0
  try { if (localStorage.getItem('rc_chat_fold') === '1') box.classList.add('folded') } catch (e) {}

  function wake() {
    box.classList.add('awake')
    clearTimeout(fadeT)
    fadeT = setTimeout(() => {
      if (input.hidden && !box.matches(':hover')) box.classList.remove('awake')
    }, 10000)
  }
  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight <= 1
  function toBottom() { log.scrollTop = log.scrollHeight; more.hidden = true }

  function line(name, text, cls) {
    const stick = atBottom()
    const p = document.createElement('p')
    if (cls) p.className = cls
    const now = new Date()
    const t = document.createElement('time')
    t.textContent = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
    p.append(t)
    if (name) {
      const b = document.createElement('b')
      b.textContent = name + '：'
      p.append(b)
    }
    p.append(document.createTextNode(text))
    log.appendChild(p)
    if (log.children.length > KEEP) {
      // 換行、行距都算進去，瀏覽器不支援自動捲動錨定時也能留在同一行。
      const top = log.scrollTop
      // scrollTop 會按裝置像素取整，保留小數誤差，避免連收數十行後逐漸漂移。
      const anchor = log.children[1]
      const y = stick ? 0 : anchor.getBoundingClientRect().top
      log.firstElementChild.remove()
      if (!stick) {
        const target = Math.max(0, top + anchor.getBoundingClientRect().top - y + (top === anchoredTop ? fraction : 0))
        log.scrollTop = target
        anchoredTop = log.scrollTop
        fraction = target - anchoredTop
      }
    }
    // 在看舊訊息時不要把畫面拉走，改顯示「新訊息 ↓」
    if (stick) toBottom()
    else if (cls !== 'sys') more.hidden = false
    if (cls !== 'sys' || !box.classList.contains('awake')) wake()
  }
  log.addEventListener('scroll', () => { if (atBottom()) more.hidden = true })
  // 打字時若先失焦，輸入框會縮起來，標題列在按下與放開之間移位，導致點不到。
  // 保留原生 click（含鍵盤觸發）。看新訊息時繼續編輯，收合時才結束輸入。
  for (const button of [more, fold]) button.addEventListener('mousedown', (e) => {
    if (e.button === 0 && !input.hidden) e.preventDefault()
  })
  more.addEventListener('click', toBottom)
  fold.addEventListener('click', () => {
    if (!input.hidden) close()
    const f = box.classList.toggle('folded')
    updateFold()
    try { localStorage.setItem('rc_chat_fold', f ? '1' : '0') } catch (e) {}
    if (!f) toBottom()
  })
  function updateFold() {
    const folded = box.classList.contains('folded')
    fold.textContent = folded ? '＋' : '－'
    fold.setAttribute('aria-expanded', String(!folded))
    fold.setAttribute('aria-label', folded ? '展開聊天視窗' : '收合聊天視窗')
  }
  updateFold()
  // 系統訊息入口：撿東西、商店提示等（shop_ui 的 feedLine 也會寫進來）
  window.RC_CHATLOG = (text, kind) => line('', String(text || ''), kind === 'warn' ? 'sys warn' : 'sys')

  addEventListener('rc:chat', (e) => {
    const d = e.detail || {}
    line(d.name || '旅人', d.text || '', d.pm ? 'pm' : d.me ? 'me' : '')   // pm＝好友私訊，只有自己看得到，用紫色
  })

  function open() {
    window.RC_TYPING = true
    sync()
    if (box.classList.contains('folded')) fold.click()
    input.hidden = false
    input.value = ''
    box.classList.add('typing')
    wake()
    input.focus()
  }
  function close() {
    window.RC_TYPING = false
    input.hidden = true
    sync()
    input.blur()
    box.classList.remove('typing')
    wake()
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      const t = input.value.trim()
      if (t) {
        const ok = window.RC_CHAT && window.RC_CHAT.say(t)
        if (!ok) line('', t, 'me')
        if (!window.RC_CHAT || !window.RC_CHAT.online()) line('', '（目前沒有其他玩家在線，只有你看得到）', 'sys')
      }
      close()
    }
  })
  input.addEventListener('blur', () => { if (!input.hidden) close() })
  input.addEventListener('keyup', (e) => e.stopPropagation())

  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      if (!input.hidden || e.defaultPrevented || blocked(e.code)) return
      const t = e.target
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (document.querySelector('dialog[open], #load:not(.out), body.ccm')) return
      // 畫面上有「知道了　Enter」的提示卡時，這一下先給它；沒有卡片才開聊天
      if (pressPrompt(e)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      open()
    },
    true,
  )
  box.addEventListener('pointerenter', wake)
  // 點聊天視窗（捲動、按鈕）不要變成出招或轉視角
  for (const t of ['pointerdown', 'mousedown', 'click', 'wheel']) box.addEventListener(t, (e) => e.stopPropagation())
  return { line }
}
