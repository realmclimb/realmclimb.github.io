// 12-21 製作人：稱號系統。人物頭上顯示《稱號》流光字，角色面板有「稱號」可以換。
// 示範只限本機與預覽站。0.16 不開放限量發放，已持有的稱號仍可選用。
export { appearanceDemo } from './appearance_demo.mjs'

export const TITLES = {
  lamp1: { name: '點燈人', tier: 'normal', how: '完成第一幕，點亮遠岸的第一盞燈' },
  lynx: { name: '夜鉤猞獵人', tier: 'normal', how: '擊倒夜鉤猞' },
  ferry: { name: '末班同行者', tier: 'rare', how: '隱藏任務〈最後一班渡船〉（全服 5 人）' },
  eighth: { name: '看見第八盞的人', tier: 'rare', how: '隱藏任務〈第八盞燈〉（全服 5 人）' },
  letter: { name: '回信的人', tier: 'unique', how: '隱藏任務〈舊郵筒裡的第二封信〉（全服 1 人）' },
}
export const TIER_TEXT = { normal: '一般', rare: '稀有', unique: '全服唯一' }

export function titleId(value) {
  return typeof value === 'string' && Object.hasOwn(TITLES, value) ? value : null
}

export function normalTitleEarned(id, view) {
  if (!titleId(id) || TITLES[id].tier !== 'normal' || !view) return false
  const done = view.completed?.includes('04') === true
  if (id === 'lamp1') return done
  return id === 'lynx' && (done || (view.quest === '04' && view.step >= 5))
}

export function createTitles({key, canGrantLimited = () => false, storage = globalThis.localStorage, demo = false, writable = () => true,
  onEquip = () => {}, onSave = () => {}} = {}) {
  const own = new Set(), listeners = new Set()
  let on = null
  try {
    const data = JSON.parse(storage?.getItem(key) || 'null')
    if (Array.isArray(data?.own)) {
      for (const id of data.own) if (titleId(id)) own.add(id)
      if (own.has(data.on)) on = data.on
    }
  } catch {}
  if (demo) for (const id of Object.keys(TITLES)) own.add(id)

  // 先寫成功才更新本機名牌和 presence，避免唯讀分頁或空間不足造成假成功。
  function save(next, ids) {
    if (!writable()) return false
    if (demo) return true
    if (!storage || !key) return false
    try { storage.setItem(key, JSON.stringify({own:ids, on:next})) }
    catch { return false }
    onSave()
    return true
  }
  return {
    list: () => Object.entries(TITLES).map(([id,t]) => ({
      id, ...t, tierText:TIER_TEXT[t.tier], own:own.has(id), on:on===id
    })),
    equipped: () => on,
    has: id => own.has(id),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    grant(id, proof) {
      if (!titleId(id) || (TITLES[id].tier !== 'normal' && (demo || canGrantLimited(id, proof) !== true)) || own.has(id) || !save(on, [...own,id])) return false
      own.add(id)
      for (const fn of listeners) fn()
      return true
    },
    equip(id) {
      if (id !== null && !own.has(id)) return false
      if (id === on) return true
      if (!save(id, [...own])) return false
      on = id
      onEquip(id)
      for (const fn of listeners) fn()
      return true
    },
  }
}

export function titleNode(id, doc = globalThis.document) {
  if (!titleId(id) || !doc) return null
  const el = doc.createElement('span')
  el.className = 'rcTitle t-' + TITLES[id].tier
  const ink = doc.createElement('span')
  ink.className = 'rcTitleInk'
  ink.textContent = '《' + TITLES[id].name + '》'
  el.appendChild(ink)
  if (TITLES[id].tier !== 'normal') {
    // 亮字層不重複朗讀，不影響名牌的 textContent。
    const shine = doc.createElement('span')
    shine.className = 'glint'
    shine.dataset.glint = el.textContent
    shine.setAttribute('aria-hidden','true')
    el.appendChild(shine)
  }
  return el
}

// 固定按鈕節點，切換後保留鍵盤焦點。關閉或離開分頁時取消訂閱。
export function renderTitles(el, titles, {demo = false} = {}) {
  el.classList.add('rcTitleList')
  const options = [{id:'', name:'不顯示稱號', how:'頭上只顯示名字。'}, ...titles.list()]
  el.innerHTML = (demo ? '<p class="demo">示範模式只在本機預覽，選擇不會存檔或公開。</p>' : '') +
    options.map(t => `<div class="row"><div class="tx">${t.id ?
      `<span class="rcTitle t-${t.tier}">《${t.name}》</span> <span class="tier t-${t.tier}">${t.tierText}</span>` :
      '<b>不顯示稱號</b>'}<small>${t.how}</small></div>
      <button data-eq="${t.id}" aria-label="選用「${t.name}」"></button></div>`).join('') +
    '<p role="status"></p>'
  const status = el.querySelector('[role=status]')
  const buttons = el.querySelectorAll('[data-eq]')
  function update() {
    for (const b of buttons) {
      const id = b.dataset.eq || null, active = id === titles.equipped()
      b.disabled = !!id && !titles.has(id)
      b.textContent = b.disabled ? '未取得' : active ? '使用中' : '選用'
      b.setAttribute('aria-pressed', String(active))
    }
    status.textContent = demo ? '' : '選用的稱號會顯示在名字上方，其他玩家也看得到。'
  }
  for (const b of buttons) b.onclick = () => {
    if (!titles.equip(b.dataset.eq || null)) status.textContent = '無法儲存稱號，請確認分頁可寫入且儲存空間足夠。'
  }
  update()
  return titles.subscribe(update)
}

// 本機名牌獨立播放。沿用多人迴圈的距離及上一幀的投影、遮擋結果，避免讀 DOM 佈局。
// 固定長度的插入排序，保留既有名額半公尺，避免兩人並肩移動時交替重啟流光。
export const TITLE_LIMIT = 6
export function createTitleFlow() {
  const nearest = new Array(TITLE_LIMIT)
  const rank = new Float64Array(TITLE_LIMIT)
  let count = 0
  function consider(r, distance) {
    if (!r.title || r.titleFar || !r.lab.shown || TITLES[r.tt]?.tier === 'normal') return
    const score = distance - (r.flowing ? .5 : 0)
    if (count === TITLE_LIMIT && score >= rank[count-1]) return
    let i = count
    if (count < TITLE_LIMIT) count++
    while (i && score < rank[i-1]) {
      if (i < TITLE_LIMIT) {
        rank[i] = rank[i-1]
        nearest[i] = nearest[i-1]
      }
      i--
    }
    rank[i] = score
    nearest[i] = r
  }
  function apply(peers) {
    for (let i=0; i<peers.length; i++) {
      const r = peers[i]
      if (!r.title && !r.flowing) continue
      const active = nearest.includes(r)
      if (!!r.flowing !== active) {
        r.flowing = active
        r.lab.d.classList.toggle('flowTitle',active)
      }
    }
    nearest.fill(null,0,count)
    count = 0
  }
  return {consider,apply}
}
