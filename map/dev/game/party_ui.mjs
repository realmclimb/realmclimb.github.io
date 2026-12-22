import { paintPrompts, panelKey } from './input.mjs'

// 12-17 製作人：組隊功能（P 鍵）。
//   介面比照任務日誌；可直接輸入玩家名稱邀請；受邀玩家畫面上會跳出隊伍邀請；也可以指著玩家按滾輪＋右鍵邀請。
//   P 鍵面板內有兩頁：「隊伍」（上限 6 人，可用）與「攻略團」（上限 100 人，先做介面，功能之後開放）。
// 連線與名單邏輯在 mp/mp.js 的 window.RC_PARTY（presence 欄位，不改伺服器）；這裡只負責畫面。

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const RAID_GROUPS = 20, RAID_SIZE = 5 // 攻略團 100 人＝20 個小隊 × 5 人

export function mountParty({ toast = () => {}, onModal = () => {}, keyLabel = () => 'P', isKey = (c) => c === 'KeyP', inviteKey = () => '中鍵＋右鍵' } = {}) {
  const P = () => window.RC_PARTY
  const panel = document.createElement('div')
  panel.id = 'rcParty'
  panel.hidden = true
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', '隊伍')
  const inv = document.createElement('div')
  inv.id = 'rcPartyInv'
  const frame = document.createElement('div')
  frame.id = 'rcPartyFrame'
  frame.hidden = true
  document.body.append(panel, inv, frame)
  const touch = 'ontouchstart' in window
  if (touch) {
    const button = document.createElement('button')
    button.id = 'rcPartyOpen'
    button.textContent = '組隊'
    button.onclick = () => open()
    document.body.append(button)
  }
  // 教學佔用同一欄。隊員人數改變時讓邀請卡排在名單下方。
  const layout = new ResizeObserver(() => {
    inv.style.setProperty('--party-offset', frame.hidden ? '0px' : Math.ceil(frame.getBoundingClientRect().height + 8) + 'px')
  })
  layout.observe(frame)
  let openEv = null, lastMarkup = '', touching = false
  let tab = 'party', msg = '', timer = 0, typed = ''

  function say(t) {
    msg = t || ''
    clearTimeout(timer)
    if (msg) timer = setTimeout(() => { msg = ''; render() }, 4000)
  }
  function open(v) {
    const o = v ?? panel.hidden
    if (o === !panel.hidden) return
    if (o && window.RC_MODAL) return
    openEv = o ? window.event : null
    // 隱藏後瀏覽器可能到下一幀才移除焦點，先讓邀請欄釋放鍵盤與滑鼠。
    if (!o) {
      panel.querySelector('input:focus')?.blur()
      window.RC_TYPING = false
    }
    panel.hidden = !o
    onModal(o)
    if (o) { render(); panel.querySelector('.body').scrollTop = 0 }
  }
  function membersHtml(st) {
    const slots = []
    for (let i = 0; i < 6; i++) {
      const m = st.members[i]
      if (m) slots.push(`<div class="mem${m.me ? ' me' : ''}"><i class="crown${m.leader ? ' on' : ''}" title="${m.leader ? '隊長' : ''}"></i><b>${esc(m.name)}</b>${m.lv ? `<em class="lv">Lv.${m.lv}</em>` : ''}${m.me ? '<small>你</small>' : ''}${st.isLeader && !m.me ? `<button data-kick="${esc(m.peer)}">移出</button>` : ''}</div>`)
      else {
        const w = st.invited[i - st.members.length]
        slots.push(w ? `<div class="mem wait"><i class="crown"></i><b>${esc(w.name)}</b><small>邀請中・${w.left} 秒</small></div>` : '<div class="mem empty"><i class="crown"></i><span>空位</span></div>')
      }
    }
    return slots.join('')
  }
  function render() {
    renderFrame()
    renderInv()
    if (panel.hidden || touching) return
    const api = P()
    const st = api ? api.state() : { members: [], invited: [], incoming: [] }
    const online = !!api?.online
    const head = `<header><strong>${tab === 'raid' ? '攻略團' : '隊伍'}</strong><span class="cnt">${tab === 'raid' ? '上限 100 人' : (st.id ? st.members.length : 0) + ' / 6'}</span><button data-x title="關閉（${keyLabel() === '—' ? '' : esc(keyLabel()) + '／'}Esc）">關閉</button></header>
      <nav><button data-tab="party" class="${tab === 'party' ? 'on' : ''}">隊伍</button><button data-tab="raid" class="${tab === 'raid' ? 'on' : ''}">攻略團</button></nav>`
    let body = ''
    if (tab === 'party') {
      const near = online && api ? api.nearby().filter((n) => !n.inParty).slice(0, 8) : []
      const canInvite = online && (!st.id || st.isLeader)
      body = `<div class="body">
        <section class="mems">${membersHtml(st)}</section>
        ${st.pending ? '<p class="note">已接受邀請，等待隊長確認……</p>' : ''}
        <section class="ask">
          <h3>邀請玩家</h3>
          <form data-f><input name="who" maxlength="16" placeholder="輸入玩家名稱" autocomplete="off" value="${esc(typed)}" ${canInvite ? '' : 'disabled'}><button ${canInvite ? '' : 'disabled'}>邀請</button></form>
          <small>${touch ? '也可以在附近玩家名單點「邀請」。' : `也可以對準玩家，按 ${esc(inviteKey())} 邀請組隊。`}</small>
        </section>
        <section class="near">
          <h3>附近玩家</h3>
          ${!online ? '<p class="note">目前沒有連線，無法組隊。</p>' : near.length ? near.map((n) => `<div class="row"><b>${esc(n.name)}</b><small>${Math.round(n.dist)} m</small><button data-inv="${esc(n.peer)}" ${canInvite ? '' : 'disabled'}>邀請</button></div>`).join('') : `<p class="note">${st.id ? '附近沒有隊伍以外的玩家。' : '附近沒有其他玩家。'}</p>`}
        </section>
        ${msg ? `<p class="msg">${esc(msg)}</p>` : ''}
      </div>
      <footer>${st.id ? `<button data-leave>${st.isLeader ? '解散隊伍' : '離開隊伍'}</button>` : '<span></span>'}<small>隊伍上限 6 人。隊友擊倒灰狼、野豬或野鹿時，距野獸倒下處 40 公尺內共享全額一般經驗。首殺加成與掉落需自己出傷。</small></footer>`
    } else {
      const groups = Array.from({ length: RAID_GROUPS }, (_, g) => `<div class="grp"><em>${g + 1}</em>${Array.from({ length: RAID_SIZE }, () => '<i></i>').join('')}</div>`).join('')
      body = `<div class="body raid">
        <p class="note">攻略團最多 100 人，分成 20 個小隊、每隊 5 人，用來挑戰大型首領與團體活動。<b>即將開放</b></p>
        <section class="grid">${groups}</section>
      </div>
      <footer><button disabled>建立攻略團（即將開放）</button><button disabled>尋找攻略團（即將開放）</button></footer>`
    }
    // 倒數每秒更新，保留玩家在小螢幕捲到的邀請列。
    const markup = head + body
    if (markup === lastMarkup) return
    lastMarkup = markup
    const scroll = panel.querySelector('.body')?.scrollTop || 0
    panel.innerHTML = markup
    panel.querySelector('.body').scrollTop = scroll
    const f = panel.querySelector('[data-f]')
    if (f) {
      const input = f.querySelector('input')
      input.onfocus = () => { window.RC_TYPING = true }
      input.onblur = () => { window.RC_TYPING = false }
      input.oninput = () => { typed = input.value }
      f.onsubmit = (e) => {
        e.preventDefault()
        const r = P()?.invite(input.value)
        if (r) { say(r.msg); if (r.ok) typed = '' }
        render()
      }
    }
  }
  function renderInv() {
    const st = P()?.state()
    const list = st ? st.incoming : []
    const key = list.map((v) => v.peer).join()
    if (inv.dataset.k === key) return
    inv.dataset.k = key
    inv.innerHTML = list.map((v, i) => `<div class="card" data-p="${esc(v.peer)}"><i class="seal"></i><div><b>${esc(v.name)}</b> 邀請你加入隊伍<small>${v.size > 1 ? '目前 ' + v.size + ' 人' : '新隊伍'}・60 秒內回覆</small></div><button data-acc${i ? '' : ' data-rckey="yes"'}>接受</button><button data-dec${i ? '' : ' data-rckey="no"'}>婉拒</button></div>`).join('')
    paintPrompts()
  }
  function rangeHint(m) {
    if (m.me || touch) return ''
    const d = P()?.distance?.(m.peer)
    if (!Number.isFinite(d)) return '<small>位置未知</small>'
    return d > 40 ? '<small>較遠・約 ' + Math.ceil(d) + ' m</small>' : ''
  }
  function renderFrame() {
    const st = P()?.state()
    const on = !!(st && st.id && st.members.length > 1)
    frame.hidden = !on
    if (!on) return
    const html = '<em>隊伍</em>' + st.members.map((m) => `<div class="${m.me ? 'me' : ''}"><i class="crown${m.leader ? ' on' : ''}"></i>${m.lv ? `Lv.${m.lv} ` : ''}${esc(m.name)}${rangeHint(m)}</div>`).join('')
    if (frame.innerHTML !== html) frame.innerHTML = html
  }

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    if (b.hasAttribute('data-x')) return open(false)
    if (b.dataset.tab) { tab = b.dataset.tab; panel.querySelector('.body').scrollTop = 0; return render() }
    if (b.dataset.inv) { const r = P()?.invite(b.dataset.inv); if (r) say(r.msg); return render() }
    if (b.dataset.kick) { P()?.kick(b.dataset.kick); return render() }
    if (b.hasAttribute('data-leave')) { P()?.leave(); return render() }
  })
  inv.addEventListener('click', (e) => {
    const b = e.target.closest('button'), c = e.target.closest('.card')
    if (!b || !c) return
    if (b.hasAttribute('data-acc')) P()?.accept(c.dataset.p)
    else P()?.decline(c.dataset.p)
    delete inv.dataset.k   // 不能設成空字串：那剛好等於「沒有邀請」，最後一張回覆後會留在畫面上
    render()
  })
  for (const t of ['pointerdown', 'mousedown', 'click', 'wheel']) {
    panel.addEventListener(t, (e) => e.stopPropagation())
    inv.addEventListener(t, (e) => e.stopPropagation())
  }
  addEventListener('keydown', (e) => {
    // 輸入模組可能先收到同一次 P 鍵，避免剛開啟又立刻關閉。
    if (panel.hidden || e === openEv || e.repeat) return
    const combo = panelKey(e)
    if (!combo || (combo !== 'Escape' && !isKey(combo))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    open(false)
  }, true)
  addEventListener('rc:party', (e) => {
    const d = e.detail || {}
    if (d.msg) { say(d.msg); toast(d.msg) }
    if (d.type === 'invite') toast(d.name + (touch ? ' 邀請你加入隊伍' : ' 邀請你加入隊伍（畫面左側可接受或婉拒）'))
    render()
  })
  // 觸控捲動、按下邀請到放手期間，不能換掉手指下面的按鈕。
  for (const type of ['touchstart', 'touchend', 'touchcancel']) {
    panel.addEventListener(type, e => { touching = !!e.targetTouches.length }, { passive: true })
  }
  // 邀請倒數、附近玩家距離：開著時每秒更新
  setInterval(() => { if (!panel.hidden && !panel.querySelector('input:focus')) render(); else { renderInv(); renderFrame() } }, 1000)

  return {
    toggle: () => open(),
    open: () => open(true),
    close: () => open(false),
    get isOpen() { return !panel.hidden },
    // 滾輪＋右鍵：邀請準心（或游標）附近的玩家
    invitePoint(sx, sy) {
      const api = P()
      if (!api?.online) return toast('目前沒有連線，無法組隊')
      const peer = api.pick(sx, sy)
      if (!peer) return toast('沒有對準其他玩家（把準心移到玩家身上）')
      const r = api.invite(peer)
      toast(r.msg)
      render()
    },
  }
}
