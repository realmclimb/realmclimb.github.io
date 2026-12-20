// 12-21 製作人：稱號系統。人物頭上顯示《稱號》流光字，角色面板有「稱號」可以換。
// 試玩版先做介面與示範：網址加 ?title=demo 會拿到全部示範稱號（不存檔）。
// 隱藏任務做好後由任務呼叫 grant(id) 發放；名額判定在伺服器（Supabase），這裡只管顯示與裝備。

export const TITLES = {
  lamp1: { name: '點燈人', tier: 'normal', how: '完成第一幕，點亮遠岸的第一盞燈' },
  lynx: { name: '夜鉤猞獵人', tier: 'normal', how: '擊倒夜鉤猞' },
  ferry: { name: '末班同行者', tier: 'rare', how: '隱藏任務〈最後一班渡船〉（每條 5 人）' },
  eighth: { name: '看見第八盞的人', tier: 'rare', how: '隱藏任務〈第八盞燈〉（每條 5 人）' },
  letter: { name: '回信的人', tier: 'unique', how: '隱藏任務〈舊郵筒裡的第二封信〉（全服 1 人）' },
}
export const TIER_TEXT = { normal: '一般', rare: '稀有', unique: '全服唯一' }

export function createTitles({ key, storage = globalThis.localStorage, demo = false, onEquip = () => {} } = {}) {
  let s = { own: [], on: null }
  try {
    const j = JSON.parse(storage?.getItem(key) || 'null')
    if (j && Array.isArray(j.own)) s = { own: j.own.filter(id => TITLES[id]), on: TITLES[j.on] && j.own.includes(j.on) ? j.on : null }
  } catch {}
  if (demo) for (const id in TITLES) if (!s.own.includes(id)) s.own.push(id)
  const save = () => {
    if (demo) return
    try {
      storage?.setItem(key, JSON.stringify(s))
    } catch {}
  }
  return {
    list: () => Object.keys(TITLES).map(id => ({ id, ...TITLES[id], tierText: TIER_TEXT[TITLES[id].tier], own: s.own.includes(id), on: s.on === id })),
    equipped: () => s.on,
    has: id => s.own.includes(id),
    grant(id) {
      if (!TITLES[id] || s.own.includes(id)) return false
      s.own.push(id)
      save()
      return true
    },
    equip(id) {
      if (id !== null && !s.own.includes(id)) return false
      s.on = id
      save()
      onEquip(id)
      return true
    },
  }
}

// 頭上稱號的 DOM（玩家自己與其他玩家共用）。名字由呼叫端放，這裡只回稱號那一行。
export function titleNode(id, doc = globalThis.document) {
  const t = TITLES[id]
  if (!t || !doc) return null
  const el = doc.createElement('span')
  el.className = 'rcTitle t-' + t.tier
  el.textContent = '《' + t.name + '》'
  return el
}

export const TITLE_CSS = `
.rcTitle{display:block;font:700 14px/1.2 var(--pm-serif,serif);letter-spacing:.06em;white-space:nowrap;text-align:center;pointer-events:none}
.rcTitle.t-normal{color:#f4efe2;text-shadow:0 0 6px #ffffffaa,0 1px 2px #000}
.rcTitle.t-rare{background:linear-gradient(90deg,#8fd0ff,#c9b4ff,#ffffff,#8fd0ff);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 4px #9fc8ff) drop-shadow(0 1px 1px #000);animation:rcTtFlow 3.2s linear infinite}
.rcTitle.t-unique{font-size:15px;background:linear-gradient(90deg,#ffcf5a,#fff6c8,#ff9a3c,#ffe27a,#ffcf5a);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 6px #ffc24a) drop-shadow(0 0 2px #fff3) drop-shadow(0 1px 1px #000);animation:rcTtFlow 2.4s linear infinite,rcTtPulse 1.8s ease-in-out infinite}
#heroTag .rcTitle,.mpName .rcTitle{position:absolute;left:50%;bottom:calc(100% + 4px);transform:translateX(-50%);font-size:16px;text-shadow:none}
#heroTag .rcTitle.t-normal,.mpName .rcTitle.t-normal{text-shadow:0 0 6px #ffffffaa,0 1px 2px #000}
@keyframes rcTtFlow{to{background-position:300% 0}}
@keyframes rcTtPulse{50%{filter:drop-shadow(0 0 10px #ffd36a) drop-shadow(0 0 3px #fff8) drop-shadow(0 1px 1px #000)}}
.lb.rcTtLab{border:0!important;background:none!important;box-shadow:none!important;padding:0!important;transform:translate(-50%,-100%)}
#ttWin{position:fixed;left:50%;top:calc(50vh - 40px);transform:translate(-50%,-50%);z-index:84;width:min(520px,94vw);max-height:min(600px,100vh - 120px);overflow:auto;padding:0 0 12px;border-radius:14px;background:var(--ui-panel,#141a24f2);border:1px solid var(--ui-edge,#ffffff33);box-shadow:0 12px 40px #000a;color:var(--ui-text,#e8edf5)}
#ttWin[hidden]{display:none}
#chPanel .ct .ttBtn{margin-left:auto;margin-right:6px;padding:3px 10px;border-radius:8px;border:1px solid #f2c25a88;background:#f2c25a1f;color:#ffe2a0}
#ttWin .hd{display:flex;align-items:center;gap:10px;padding:12px 16px 6px}
#ttWin .hd strong{font:700 20px Cinzel,var(--pm-serif,serif)}
#ttWin .hd .x{margin-left:auto}
#ttWin .tabs{display:flex;gap:6px;padding:4px 16px 8px}
#ttWin .tabs button{padding:4px 12px;border-radius:8px}
#ttWin .tabs button.on{outline:2px solid #f2c25a}
#ttWin .row,.rcTitleList .row{display:flex;align-items:center;gap:12px;margin:6px 16px;padding:10px 12px;border-radius:10px;background:#ffffff0d;border:1px solid #ffffff1f}
#ttWin .row.lock,.rcTitleList .row.lock{opacity:.5}
#ttWin .row .tx,.rcTitleList .row .tx{flex:1;min-width:0}
#ttWin .row .tx small,.rcTitleList .row .tx small{display:block;margin-top:3px;color:#b9c4d2;font-size:12px}
#ttWin .row .tier,.rcTitleList .row .tier{font-size:11px;padding:2px 7px;border-radius:999px;border:1px solid #ffffff40}
#ttWin .row .tier.t-rare,.rcTitleList .row .tier.t-rare{border-color:#9fc8ff;color:#cfe4ff}
#ttWin .row .tier.t-unique,.rcTitleList .row .tier.t-unique{border-color:#ffc24a;color:#ffe2a0}
#ttWin .note,.rcTitleList .note{margin:8px 16px 0;font-size:12px;color:#b9c4d2}
#ttWin .demo,.rcTitleList .demo{margin:0 16px 6px;padding:6px 10px;border-radius:6px;background:#f2c25a1a;border:1px solid #f2c25a55;color:#ffe2a0;font-size:12px}
`

// 稱號窗（角色面板的「稱號」鈕打開）。外觀分頁由外觀系統接上（appearancePage 有給就顯示「外觀」分頁）。
export function mountTitleWindow({ titles, demo = false, appearancePage = null, onOpen = () => {}, onClose = () => {}, doc = globalThis.document }) {
  if (!doc.getElementById('rcTitleCss')) {
    const st = doc.createElement('style')
    st.id = 'rcTitleCss'
    st.textContent = TITLE_CSS
    doc.head.appendChild(st)
  }
  const win = doc.createElement('div')
  win.id = 'ttWin'
  win.hidden = true
  win.setAttribute('role', 'dialog')
  doc.body.appendChild(win)
  let tab = 0
  function render() {
    if (win.hidden) return
    const tabs = ['稱號'].concat(appearancePage ? ['外觀'] : [])
    let body = ''
    if (tab === 0) {
      body =
        `<div class="row${titles.equipped() === null ? '' : ''}"><div class="tx"><b>不顯示稱號</b><small>頭上只顯示名字。</small></div>${titles.equipped() === null ? '<span>使用中</span>' : '<button data-eq="">選用</button>'}</div>` +
        titles
          .list()
          .map(
            t =>
              `<div class="row${t.own ? '' : ' lock'}"><div class="tx"><span class="rcTitle t-${t.tier}" style="display:inline-block">《${t.name}》</span> <span class="tier t-${t.tier}">${t.tierText}</span><small>${t.how}</small></div>` +
              (t.on ? '<span>使用中</span>' : t.own ? `<button data-eq="${t.id}">選用</button>` : '<span>未取得</span>') +
              '</div>',
          )
          .join('')
    }
    win.innerHTML =
      `<div class="hd"><strong>稱號與外觀</strong><button class="x" data-x>關閉</button></div>` +
      `<div class="tabs">${tabs.map((t, i) => `<button data-tab="${i}" class="${i === tab ? 'on' : ''}">${t}</button>`).join('')}</div>` +
      (demo ? '<p class="demo">示範版：網址有 ?title=demo，已給全部稱號（不存檔）。正式取得方式見每個稱號的說明。</p>' : '') +
      `<div class="body">${tab === 0 ? body : ''}</div>` +
      (tab === 0 ? '<p class="note">稱號會顯示在你的頭上，其他玩家也看得到。</p>' : '')
    if (tab === 1 && appearancePage) appearancePage(win.querySelector('.body'))
    win.querySelector('[data-x]').onclick = () => toggle(false)
    win.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => ((tab = +b.dataset.tab), render())))
    win.querySelectorAll('[data-eq]').forEach(b => (b.onclick = () => (titles.equip(b.dataset.eq || null), render())))
  }
  function toggle(open) {
    const o = open ?? win.hidden
    if (o === !win.hidden) return
    win.hidden = !o
    if (o) onOpen()
    else onClose()
    render()
  }
  return { toggle, render, el: win }
}

// 給共用角色面板的「稱號」分頁用（外觀系統的 window.__ui.registerCharTab('title', render)）。
// 把稱號列表畫進 el，選用後自己重畫。
export function renderTitles(el, titles, { demo = false, doc = globalThis.document } = {}) {
  if (!doc.getElementById('rcTitleCss')) {
    const st = doc.createElement('style')
    st.id = 'rcTitleCss'
    st.textContent = TITLE_CSS
    doc.head.appendChild(st)
  }
  const draw = () => {
    el.classList.add('rcTitleList')
    el.innerHTML =
      (demo ? '<p class="demo">示範版：網址有 ?title=demo，已給全部稱號（不存檔）。</p>' : '') +
      `<div class="row"><div class="tx"><b>不顯示稱號</b><small>頭上只顯示名字。</small></div>${titles.equipped() === null ? '<span>使用中</span>' : '<button data-eq="">選用</button>'}</div>` +
      titles
        .list()
        .map(
          t =>
            `<div class="row${t.own ? '' : ' lock'}"><div class="tx"><span class="rcTitle t-${t.tier}" style="display:inline-block">《${t.name}》</span> <span class="tier t-${t.tier}">${t.tierText}</span><small>${t.how}</small></div>` +
            (t.on ? '<span>使用中</span>' : t.own ? `<button data-eq="${t.id}">選用</button>` : '<span>未取得</span>') +
            '</div>',
        )
        .join('') +
      '<p class="note">稱號會顯示在你的頭上，其他玩家也看得到。</p>'
    el.querySelectorAll('[data-eq]').forEach(b => (b.onclick = () => (titles.equip(b.dataset.eq || null), draw())))
  }
  draw()
}
