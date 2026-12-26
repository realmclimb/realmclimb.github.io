// 組隊與好友共用的畫面零件。規矩兩條：
//   1. 名字、訊息都是別的玩家打的字，一律用文字節點放進畫面，這個檔案和兩個視窗都不用 innerHTML。
//   2. 節點建一次就留著，之後只改有變的值。每秒多次更新時不重建，按鈕才不會在手指下面被換掉。
import { panelKey } from './input.mjs'

const assetPath = (p) => (globalThis.rcVersioned ? globalThis.rcVersioned(p) : p)
export const NONE = '—'
// 圖在 ui/weapons5.webp，順序就是第二欄
export const WEAPONS = { sw: ['單手劍', 0], gs: ['雙手劍', 1], tw: ['雙刀', 2], bo: ['弓', 3], st: ['法杖', 4] }
export const weaponName = (w) => WEAPONS[w]?.[0] || NONE
export const num = (v) => (Number.isFinite(v) ? String(v) : NONE)

export function h(tag, props, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue
    if (k in e && k !== 'style' && typeof v !== 'string') e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...kids.filter((x) => x != null))   // 字串會變成文字節點
  return e
}
// 值沒變就不碰畫面
export function text(e, v) {
  v = String(v)
  if (e.rcText !== v) { e.rcText = v; e.textContent = v }
}
export function flag(e, name, on) {
  on = !!on
  if (e.classList.contains(name) !== on) e.classList.toggle(name, on)
}
export function attr(e, name, v) {
  if (v === false || v == null) { if (e.hasAttribute(name)) e.removeAttribute(name) } else if (e.getAttribute(name) !== String(v)) e.setAttribute(name, v)
}
export function hide(e, v) { if (e.hidden !== !!v) e.hidden = !!v }
export function cssVar(e, name, v) {
  v = String(v)
  const m = (e.rcVars ||= {})
  if (m[name] !== v) { m[name] = v; e.style.setProperty(name, v) }
}

// 依鍵值對齊一串節點：留下的不重建，離開的移除。hold＝滑鼠正停在清單上，先不換順序，免得點到別人
export function sync(box, list, keyOf, make, paint, hold = false) {
  const have = (box.rcRows ||= new Map()), seen = new Set()
  let at = box.firstElementChild
  for (const v of list) {
    const k = keyOf(v)
    if (seen.has(k)) continue
    seen.add(k)
    let e = have.get(k)
    if (!e) { have.set(k, (e = make(v))); hold ? box.append(e) : box.insertBefore(e, at) }
    else if (!hold) { if (e === at) at = e.nextElementSibling; else box.insertBefore(e, at) }
    paint(e, v)
  }
  for (const [k, e] of have) if (!seen.has(k)) { e.remove(); have.delete(k) }
}

/* ---------- 頭像 ----------
   拍照模組（任務 37c）交件後呼叫 useAvatars(函式)：給外觀碼，回圖片網址；還沒拍好就回空值，先顯示剪影。
   照片拍好時再發一次 rc:avatar 事件，畫面會重新問一次。 */
let shoot = null
export function useAvatars(fn) { shoot = fn; globalThis.dispatchEvent?.(new Event('rc:avatar')) }
export const hasAvatars = () => !!shoot
export function avatarOf(look) {
  if (!look || !shoot) return ''
  let url = ''
  try { url = shoot(look) || '' } catch {}
  // 只收自己站上或瀏覽器裡產生的圖。外觀碼來自別的玩家，不能讓它指到外站
  return typeof url === 'string' && /^(blob:|data:image\/|\.{0,2}\/[^/])/.test(url) ? url : ''
}
export function face(...kids) { return h('span', { class: 'ph' }, ...kids) }
export function setFace(e, look) {
  const url = avatarOf(look)
  if (e.rcFace === url) return
  e.rcFace = url
  e.style.backgroundImage = url ? 'url(' + JSON.stringify(url) + ')' : ''
  flag(e, 'shot', url)
}
export const weapon = () => h('span', { class: 'wp', role: 'img' })
export function setWeapon(e, w) {
  const q = WEAPONS[w]
  flag(e, 'none', !q)
  cssVar(e, '--w', q ? q[1] : 0)
  attr(e, 'aria-label', q ? q[0] : NONE)
}

/* ---------- 樣式 ---------- */
export function loadStyle() {
  if (document.getElementById('rcSocialCss')) return
  document.head.append(h('link', { id: 'rcSocialCss', rel: 'stylesheet', href: new URL(assetPath('./social.css?v=902991bb86'), import.meta.url).href }))
}

/* ---------- 視窗 ----------
   組隊和好友共用開關、按鍵與縮放，行為才會一致：
   Esc 或自己的鍵關閉；另一個視窗的鍵直接換過去；打字時只認 Esc。
   開著時 RC_MODAL 為真，遊戲按鍵、滑鼠攻擊由輸入模組擋下。 */
const windows = []
export function createWindow({ id, title, onModal = () => {}, keyLabel = () => '', isKey = () => false, allowed = () => true, onOpen = () => {}, onClose = () => {} }) {
  loadStyle()
  const count = h('span', { class: 'cn' }), x = h('button', { type: 'button', class: 'x', 'data-x': true }, '關閉')
  const root = h('div', { id, class: 'rcSoc', hidden: true, role: 'dialog', 'aria-label': title, tabindex: '-1' }, h('div', { class: 'hd' }, h('h2', null, title), count, x))
  document.body.append(root)
  let openEv = null
  function fit() {
    const r = document.getElementById('skBar')?.getBoundingClientRect()
    const touch = document.body.classList.contains('rc-touch'), room = !touch && r?.height ? r.top : innerHeight
    // 介面縮放和矮螢幕都可能放不下。和技能視窗同一個算法：不夠高就整個縮小，不裁掉內容
    const zoom = Number(getComputedStyle(document.body).zoom) || 1
    const k = touch ? 1 : Math.min(zoom, innerWidth / 1060, room / 545)
    if (!(k > 0)) return
    root.style.zoom = String(k / zoom)
    root.style.setProperty('--room', Math.floor(room / k) + 'px')
  }
  function open(v = root.hidden, handoff = false) {
    if (v === !root.hidden) return
    if (v && (!allowed() || (!handoff && globalThis.RC_MODAL))) return
    openEv = v ? globalThis.event : null
    if (!v) {
      // 隱藏後瀏覽器可能到下一格才移除焦點，先放開輸入欄，鍵盤才會馬上回到遊戲
      if (root.contains(document.activeElement)) document.activeElement.blur()
      globalThis.RC_TYPING = false
      onClose()
    }
    root.hidden = !v
    document.body.classList.toggle('rc-soc', windows.some((w) => w.isOpen))
    if (v) {
      attr(x, 'title', '關閉（' + (keyLabel() && keyLabel() !== NONE ? keyLabel() + '／' : '') + 'Esc）')
      onOpen()
      fit()
    }
    if (!handoff) onModal(v)
    if (v) root.focus({ preventScroll: true })
  }
  x.addEventListener('click', () => open(false))
  root.addEventListener('focusin', (e) => { if (e.target.matches('input')) globalThis.RC_TYPING = true })
  root.addEventListener('focusout', (e) => { if (e.target.matches('input')) globalThis.RC_TYPING = false })
  for (const t of ['pointerdown', 'mousedown', 'click', 'wheel']) root.addEventListener(t, (e) => e.stopPropagation())
  addEventListener('resize', () => { if (!root.hidden) fit() })
  addEventListener('keydown', (e) => {
    // 輸入模組可能先收到同一次按鍵，避免剛打開又立刻關掉
    if (root.hidden || e === openEv || e.repeat) return
    const code = panelKey(e)
    if (!code) return
    const other = code !== 'Escape' && !isKey(code) ? windows.find((w) => w !== api && w.isKey(code) && w.allowed()) : null
    if (code !== 'Escape' && !isKey(code) && !other) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (other) { open(false, true); other.open(true, true) } else open(false)
  }, true)
  const api = { root, count, open, isKey, allowed, get isOpen() { return !root.hidden } }
  windows.push(api)
  return api
}
// 分頁列。names：[[代號, 名稱], …]
export function tabs(names, pick) {
  const badge = {}, btn = {}
  const nav = h('div', { class: 'tb', role: 'tablist', style: '--c:' + names.length }, ...names.map(([k, name]) =>
    (btn[k] = h('button', { type: 'button', role: 'tab', 'data-tab': k }, name, (badge[k] = h('i', { hidden: true }))))))
  for (const k in btn) btn[k].addEventListener('click', () => pick(k))
  return { nav, set(k) { for (const q in btn) attr(btn[q], 'aria-selected', q === k) }, badge(k, n) { hide(badge[k], !n); text(badge[k], n > 99 ? '99+' : n || '') } }
}
