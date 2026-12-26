/* 創角介面（12-27，v0.20）：七頁、圖卡、滑桿、比較、光線與表情、名字檢查、最後確認。
   選項的編號、名稱、男女分別一律問 cc/cc.js（CCH.list）；圖卡的圖問 creator_cards.mjs（dev/creator/cards.py 用遊戲自己的引擎拍的）。
   新增或更換髮型、五官：改 cc.js 的 HAIRS／FACE、重跑 cards.py，這個檔案不用動；還沒有圖的款式先只顯示名稱。
   角色、鏡頭、光線是遊戲本身的，由 index.html 的 ccm* 把 host 傳進來。 */
import { CARDS } from './creator_cards.mjs'
import { judgeName } from './name_rules.mjs'

const sheet = document.createElement('link')
sheet.rel = 'stylesheet'
const assetPath = window.rcVersioned || ((s) => s)
sheet.href = new URL(assetPath('./creator.css?v=7612b6ee2a'), import.meta.url).href
export const styled = new Promise((ok) => { sheet.onload = sheet.onerror = () => ok(); setTimeout(ok, 6000) })
document.head.append(sheet)

const H = (t, p = {}, ...k) => {
  const e = document.createElement(t)
  for (const [n, v] of Object.entries(p)) {
    if (v == null || v === false) continue
    if (n === 'on') for (const [x, f] of Object.entries(v)) e.addEventListener(x, f)
    else if (n in e && typeof v !== 'string') e[n] = v
    else e.setAttribute(n, v === true ? '' : v)
  }
  e.append(...k.flat().filter((x) => x != null && x !== false))
  return e
}
const clone = (o) => JSON.parse(JSON.stringify(o)), clamp = (v, a, b) => Math.max(a, Math.min(b, v))

/* ---------- 選擇（S）和存檔欄位的換算 ---------- */
// 滑桿：名稱、左端、正中（預設）、右端。畫面一律 －50～＋50，中間就是預設
export const SLIDERS = {
  height: ['身高', .92, 1, 1.08], shoulder: ['肩寬', .85, 1, 1.15], head: ['頭的大小', .9, 1, 1.1],
  eyeSize: ['眼睛大小', .75, 1, 1.3], eyeGap: ['兩眼距離', .85, 1, 1.15], eyeY: ['眼睛高低', -1, 0, 1], eyeTilt: ['眼角角度', -1, 0, 1],
  browSize: ['眉毛粗細', .8, 1, 1.25], browY: ['眉毛高低', -1, 0, 1], noseH: ['鼻子高度', 0, 1, 2], noseW: ['鼻子寬度', .7, 1, 1.4],
  mouthSize: ['嘴巴大小', .8, 1, 1.25], mouthY: ['嘴巴高低', -1, 0, 1], ear: ['耳朵大小', .7, 1, 1.35], beardA: ['鬍子濃淡', .4, 1, 1.6],
  hairGP: ['漸層位置', .1, .52, .95], hairGS: ['漸層柔和', .1, .55, 1],
}
const real = (k, v) => { const [, a, m, b] = SLIDERS[k]; return +(v < 0 ? m + (m - a) * v / 50 : m + (b - m) * v / 50).toFixed(4) }
const back = (k, x) => { const [, a, m, b] = SLIDERS[k]; return Number.isFinite(x) ? clamp(Math.round(x < m ? (x - m) / (m - a) * 50 : (x - m) / (b - m) * 50), -50, 50) : 0 }
const col = (i) => ({ i, h: 0, s: 0, l: 0 })
const FIRST = { m: { eye: 13, brow: 12, mouth: 5, hair: 1 }, f: { eye: 9, brow: 8, mouth: 1, hair: 2 } }
export const BASE = (sex) => ({ sex, height: 0, shoulder: 0, head: 0, face: 0, eyeC: col(0), eyeSize: 0, eyeGap: 0, eyeY: 0, eyeTilt: 0, browC: col(1), browLink: true, browSize: 0, browY: 0, nose: 1, noseH: 0, noseW: 0, mouthSize: 0, mouthY: 0, ear: 0, hairC: col(1), hairG: false, hairT: col(11), hairGP: 0, hairGS: 0, skin: col(0), mark: 0, beard: 0, beardC: col(1), beardLink: true, beardA: 0, makeup: 0, ...FIRST[sex] })
export const PRESETS = {
  m: [['清爽少年', {}], ['沉穩劍士', { face: 2, eye: 16, brow: 14, hair: 21, hairC: col(0), skin: col(3), beard: 1 }], ['港口水手', { face: 1, eye: 15, eyeC: col(3), brow: 1, hair: 22, hairC: col(4), skin: col(4), mouth: 6, mark: 5 }], ['溫柔書生', { face: 3, eye: 14, eyeC: col(4), brow: 3, hair: 8, mouth: 1 }], ['浪人', { eye: 4, eyeC: col(5), brow: 13, hair: 25, hairC: col(0), skin: col(2), mouth: 8, beard: 3 }], ['銀髮旅人', { face: 3, eyeC: col(7), brow: 4, hair: 24, hairC: col(6), skin: col(1), mark: 6 }], ['大叔', { face: 2, eye: 15, brow: 14, hair: 23, skin: col(2), beard: 6 }], ['淘氣男孩', { face: 1, eye: 1, eyeC: col(8), brow: 2, hair: 6, hairC: col(3), mouth: 7, mark: 3 }]],
  f: [['鄰家女孩', {}], ['森林精靈', { face: 3, eye: 12, eyeC: col(4), brow: 9, hair: 14, hairC: col(5), skin: col(1) }], ['花冠公主', { eye: 5, eyeC: col(3), brow: 5, hair: 131, hairC: col(4), mark: 1, makeup: 1 }], ['俐落鬥士', { face: 2, eye: 11, eyeC: col(8), brow: 4, hair: 5, hairC: col(7), skin: col(3), mouth: 5, mark: 7 }], ['貓系少女', { face: 1, eye: 11, eyeC: col(7), brow: 11, hair: 9, hairC: col(11), mouth: 4, mark: 2 }], ['文靜學者', { eye: 10, eyeC: col(5), brow: 9, hair: 15, hairC: col(0), skin: col(1), mark: 4 }], ['南方姑娘', { face: 1, eyeC: col(2), brow: 7, hair: 12, skin: col(5), mouth: 3, makeup: 4 }], ['星夜旅人', { face: 3, eye: 7, eyeC: col(3), brow: 10, hair: 10, hairC: col(8), hairG: true, hairT: col(15), mouth: 2, makeup: 7 }]],
}
const NUMS = ['height', 'shoulder', 'head', 'eyeSize', 'eyeGap', 'eyeY', 'eyeTilt', 'browSize', 'browY', 'noseH', 'noseW', 'mouthSize', 'mouthY', 'beardA', 'hairGP', 'hairGS']
const PICKS = ['face', 'eye', 'brow', 'nose', 'mouth', 'mark']

// 色票為底，色調、鮮豔、明暗各往兩邊調。c.hex＝讀回來的顏色不在色票上，就以它為底
export function mixer(THREE, pal) {
  const hsl = (hex) => new THREE.Color(hex).getHSL({})
  return (kind, c) => {
    const base = c.hex || pal[kind][c.i]
    if (!c.h && !c.s && !c.l) return base
    const o = hsl(base), k = kind === 'skin' ? .5 : 1
    return '#' + new THREE.Color().setHSL((o.h + c.h / 50 * .09 * k + 1) % 1, clamp(o.s * (1 + c.s / 50 * .7) + (c.s > 0 ? c.s / 50 * .08 : 0), 0, 1), clamp(o.l + c.l / 50 * .17 * k, .03, .97)).getHexString()
  }
}
export function toLook(S, mix) {
  const X = { sex: S.sex, hid: S.hair, hairG: S.hairG ? 1 : 0, beard: S.sex === 'm' ? S.beard : 0, makeup: S.sex === 'f' ? S.makeup : 0, earSize: real('ear', S.ear), skin: mix('skin', S.skin), hairColorP: mix('hair', S.hairC), hairC2: mix('hair', S.hairT), eyeColor: mix('eye', S.eyeC), browColor: mix('hair', S.browLink ? S.hairC : S.browC), beardColor: mix('hair', S.beardLink ? S.hairC : S.beardC) }
  for (const k of PICKS) X[k] = S[k]
  for (const k of NUMS) X[k] = real(k, S[k])
  return X
}
export function fromLook(L, pal) {
  const S = BASE(L.sex === 'f' ? 'f' : 'm')
  const hue = (kind, v, d) => { if (Number.isInteger(v)) return pal[kind][v] ? col(v) : d; if (typeof v !== 'string') return d; const i = pal[kind].indexOf(v); return i >= 0 ? col(i) : { ...col(-1), hex: v } }
  for (const k of [...PICKS, 'beard', 'makeup']) if (Number.isInteger(L[k])) S[k] = L[k]
  for (const k of NUMS) S[k] = back(k, L[k])
  S.ear = back('ear', L.earSize); S.hairG = !!L.hairG
  S.hairC = hue('hair', L.hairColorP, S.hairC); S.hairT = hue('hair', L.hairC2, S.hairT); S.skin = hue('skin', L.skin, S.skin); S.eyeC = hue('eye', L.eyeColor, S.eyeC); S.browC = hue('hair', L.browColor, S.browC); S.beardC = hue('hair', L.beardColor, S.beardC)
  S.browLink = L.browColor === L.hairColorP; S.beardLink = L.beardColor === L.hairColorP
  if (Number.isInteger(L.hid)) S.hair = L.hid
  return S
}
const FEEL = { calm: () => ({}), smile: (s) => ({ mouth: s.mouth === 3 ? 7 : 3, browY: .55, eyeSize: s.eyeSize * .96 }), angry: (s) => ({ mouth: 8, browTilt: .36, browY: -.55, eyeTilt: s.eyeTilt + .35, eyeSize: s.eyeSize * .94 }) }

// 各部位的鏡頭：看的範圍（全身、頭、頭到胸口）、轉多少、俯角。距離不寫死，由 frame() 依身高、頭的大小、髮型算
const SHOT = { full: ['body', .22, .05], face: ['head', .16, .03], eyes: ['head', .08, .02], mouth: ['head', .2, .02], ear: ['head', 1.02, .04], hair: ['head', .5, .1], skin: ['bust', .2, .04] }
export const FOV = 27
const TAN = Math.tan(FOV * Math.PI / 360), MARGIN = { top: .095, bottom: .15, side: .07 }   // 下面多留：工具列在那裡

/* 剛好裝得下的鏡頭：dots＝[離身體中軸多遠, 離地多高]，水平用中軸半徑，所以轉到哪一面都不會切到，轉的時候距離也不會變。
   aspect＝角色這一側的寬高比。回傳 {d, y}：距離、鏡頭看的高度 */
export function frame(dots, aspect, m = MARGIN) {
  const tx = TAN * aspect * (1 - 2 * m.side), up = TAN * (1 - 2 * m.top), dn = TAN * (1 - 2 * m.bottom), side = Math.hypot(1, 1 / tx)
  let wide = 0, lo = Infinity, hi = -Infinity
  for (const [r, y] of dots) { wide = Math.max(wide, r * side); lo = Math.min(lo, y); hi = Math.max(hi, y) }
  // 最靠近鏡頭的那一面看起來最大：上緣、下緣各要多遠，取兩邊一樣遠的高度
  const need = (y) => { let a = 0, b = 0; for (const [r, h] of dots) { a = Math.max(a, r + (h - y) / up); b = Math.max(b, r + (y - h) / dn) } return [a, b] }
  for (let i = 0; i < 24; i++) { const y = (lo + hi) / 2, [a, b] = need(y); if (a > b) lo = y; else hi = y }
  const y = (lo + hi) / 2
  return { d: Math.max(wide, ...need(y)), y }
}

/* host：cc（CCH）、THREE、light(名稱)、snap()＝下一格畫好後的畫布、shape()＝目前頭、臉、頭髮的外形取樣（[離中軸, 離地]）與頭頂高度、screen(離地高度)＝畫面位置、enter()＝正式建立角色、
   checkName(名字, 備選) → {state:'free'|'taken'|'reserved'|'off', free:[…]} */
export function createCreator(root, host) {
  const { cc, THREE } = host, api = cc.api, pal = cc.pal, mix = mixer(THREE, pal)
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches
  const SHORT = { hair131: '及肩公主頭', hair15: '下巴短髮' }
  const FACES = [[0, '鵝蛋臉'], [1, '圓臉'], [2, '方臉'], [3, '尖下巴']]
  const list = (k, s) => { if (k === 'face') return FACES; const l = cc.list(k, s).map(([id, n]) => [id, SHORT[k + id] || (id || k === 'hair' ? n : '沒有')]); return k === 'hair' ? [...l.filter((e) => e[0]), ...l.filter((e) => !e[0])] : l[0]?.[0] === 0 || !['mark', 'beard', 'makeup'].includes(k) ? l : [[0, '沒有'], ...l] }

  // 款式改編號或下架時，預設臉和讀回來的外觀自動換成清單上的第一款，不會選到不存在的
  const known = (S) => { for (const k of ['face', 'eye', 'brow', 'nose', 'mouth', 'mark', 'hair', S.sex === 'm' ? 'beard' : 'makeup']) { const l = list(k, S.sex); if (!l.some((e) => e[0] === S[k])) S[k] = l[0][0] } return S }
  const preset = (s, i) => known(Object.assign(BASE(s), clone(PRESETS[s][i][1])))

  /* ---------- 固定的零件 ---------- */
  const el = {}
  const B = (k, text, p = {}) => (el[k] = H('button', { type: 'button', ...p }, text))
  const seg = (k, label) => (el[k] = H('div', { class: 'ccseg', role: 'presentation' }, H('span', {}, label)))
  el.view = H('section', { id: 'ccView', 'aria-label': '角色預覽。按左右鍵轉動，按加減鍵拉近', tabIndex: 0 },
    el.ttl = H('div', { class: 'ttl' }, H('small', {}, 'REALMCLIMB'), H('h1', {}, '創造你的角色')),
    el.tools = H('div', { class: 'tools', role: 'toolbar', 'aria-label': '整體' }, B('undo', '復原', { title: 'Ctrl＋Z' }), B('redo', '重做', { title: 'Ctrl＋Y' }), B('rand', '隨機', { id: 'ccRand' }), B('cmp', '比較', { 'aria-pressed': 'false' })),
    el.tag = H('div', { id: 'ccTag', hidden: true }),
    el.pair = H('div', { id: 'ccPair', hidden: true }, H('figure', {}, el.pa = H('img', { alt: '剛才的樣子' }), H('figcaption', {}, '剛才', H('small', {}, '進這一頁時'))), H('figure', {}, el.pb = H('img', { alt: '現在的樣子' }), H('figcaption', {}, '現在')), B('back2', '換回剛才的樣子', { class: 'no' })),
    el.bar = H('div', { class: 'bar' }, seg('mood', '光線'), seg('feel', '表情'), seg('shot', '鏡頭')), el.hint = H('p', { class: 'hint' }, '拖曳轉動・滾輪拉近'))
  el.panel = H('section', { id: 'ccPanel', 'aria-label': '外觀選項' }, ...'abcd'.split('').map((c) => H('i', { class: 'cn ' + c })),
    el.rail = H('nav', { id: 'ccRail', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': '分頁' }), el.page = H('div', { id: 'ccPage', role: 'tabpanel', tabIndex: -1 }),
    H('footer', {}, B('prev', '上一頁', { class: 'no' }), B('reset', '這一頁回到預設', { class: 'no' }), B('next', '下一頁', { id: 'ccNext', class: 'go' })))
  el.sure = H('dialog', { id: 'ccSure' }, H('h2', {}, '就用這個樣子嗎？'), H('div', { class: 'who' }, el.sureP = H('img', { alt: '' }), el.sureN = H('p')), H('p', {}, '性別、體型、臉型和五官', H('b', {}, '建立後不能再改'), '。理髮店開放後可以更換髮型和髮色。'), H('div', { class: 'ac' }, B('sNo', '再看看', { class: 'no' }), B('go', '進入遊戲', { id: 'ccGo', class: 'go' })))
  // 名字框一直都在，到「名字」那一頁才擺進去（重畫頁面不會打斷輸入法）
  el.name = H('input', { id: 'ccName', type: 'text', maxlength: '24', placeholder: '2 到 12 個字', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'ccNameMsg' })
  el.msg = H('p', { id: 'ccNameMsg', role: 'status' }, '名字會顯示在角色頭上。')
  el.namebox = H('div', { hidden: true }, H('h3', {}, '角色名字'), el.name, el.msg)
  root.prepend(el.view, el.panel, el.sure)

  /* ---------- 套到角色 ---------- */
  let S = known(fromLook(api.S, pal)), feel = 'calm', busy = null, want = null, fails = 0
  const SHAPE = new Set(['height', 'shoulder', 'head', 'noseH', 'noseW', 'ear', 'hairGP', 'hairGS'])   // 只動模型、不用重畫臉
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  async function run(st, fl, full) {
    const X = toLook(st, mix), flip = api.S.sex !== X.sex
    Object.assign(X, FEEL[fl](X))
    if (flip) { await cc.turn(X); if (api.S.sex !== X.sex) return false } else { api.S = X; api.apply(full) }
    const t0 = performance.now()
    while (api.C && api.C.hairDone !== st.hair && performance.now() - t0 < 12000) await sleep(20)
    return true
  }
  // 拖滑桿時很多次連著來：做完手上這次，再直接做最新的，中間的跳過
  function show(full = true) {
    want = { full: full || !!want?.full }
    return (busy ||= (async () => {
      while (want) {
        const w = want; want = null
        try { if (await run(S, feel, w.full)) fails = 0; else if (!want) { S = known(fromLook(api.S, pal)); keep(); render() } } catch (e) { console.warn('套用外觀失敗', e?.message); if (++fails > 2) want = null }
      }
      busy = null
    })())
  }

  /* ---------- 復原 ---------- */
  let past = [JSON.stringify(S)], at = 0, entry = past[0]
  const tools = () => { el.undo.disabled = at === 0; el.redo.disabled = at >= past.length - 1 }
  function keep() { const j = JSON.stringify(S); if (j === past[at]) return; past = past.slice(0, at + 1); past.push(j); if (past.length > 80) past.shift(); at = past.length - 1; tools() }
  function go(d) { if (!past[at + d]) return; if (cmp) compare(false); at += d; S = JSON.parse(past[at]); show(); render(); tools() }
  // 有連動的款式（cc.js 的 LINK，例如眼型配好的眉、鼻、嘴）一起換，只記一筆，復原一次就全部回去
  const change = (k, v) => { S[k] = v; const more = cc.link?.(k, v); if (more) for (const [n, id] of Object.entries(more)) if (n in S && list(n, S.sex).some((e) => e[0] === id)) S[n] = id; show(!!more || !SHAPE.has(k)); keep(); render() }

  /* ---------- 零件 ---------- */
  // 一組單選：方向鍵移動並選取，Tab 只停一次
  function radio(box, items, cur, pick, make) {
    box.setAttribute('role', 'radiogroup')
    const bs = items.map(([v, n], i) => { const on = v === cur, b = make(v, n, i); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; b.addEventListener('click', () => pick(v)); return b })
    if (!bs.some((b) => b.tabIndex === 0) && bs[0]) bs[0].tabIndex = 0
    box.append(...bs)
    box.addEventListener('keydown', (e) => {
      const i = bs.indexOf(document.activeElement), w = bs.filter((b) => Math.abs(b.offsetTop - bs[0].offsetTop) < 4).length || 1, d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: w, ArrowUp: -w }[e.key]
      if (i < 0 || !d) return
      e.preventDefault(); e.stopPropagation()
      const j = clamp(i + d, 0, bs.length - 1)
      if (j === i) return
      const key = box.dataset.g; pick(items[j][0]); (box.isConnected ? bs[j] : root.querySelector(`[data-g="${key}"] [aria-checked=true]`))?.focus()
    })
    return box
  }
  function thumb(kind, v, sex = S.sex) {
    const q = CARDS[kind + sex], i = q ? q.ids.indexOf(v) : -1, e = H('span', { class: 'p' })
    if (i < 0) { e.classList.add('none'); return e }
    const x = i % q.cols, y = Math.floor(i / q.cols)
    e.style.cssText = `background-image:url("${new URL(assetPath(q.file), import.meta.url).href}");background-size:${q.cols * 100}% ${q.rows * 100}%;background-position:${q.cols > 1 ? x / (q.cols - 1) * 100 : 0}% ${q.rows > 1 ? y / (q.rows - 1) * 100 : 0}%`
    return e
  }
  const PART = { face: '臉型', eye: '眼型', brow: '眉型', nose: '鼻型', mouth: '嘴型', hair: '髮型', mark: '臉上的記號', beard: '鬍子', makeup: '眼妝' }
  const cards = (k, n, ar = 1) => radio(H('div', { class: 'cards', style: `--n:${n};--ar:${ar}`, 'data-g': k, 'aria-label': PART[k] }), list(k, S.sex), S[k], (v) => change(k, v), (v, nm) => H('button', { title: nm, 'data-v': String(v) }, thumb(k, v), H('b', {}, nm)))
  const fmt = (v) => (v > 0 ? '＋' : v < 0 ? '－' : '') + Math.abs(v)
  let serial = 0
  function row(label, get, set, end, track) {
    const id = 'ccr' + ++serial, out = H('output', { for: id }), inp = H('input', { type: 'range', id, min: '-50', max: '50', step: '1' }), re = H('button', { type: 'button', title: label + '回到預設' }, '預設'), e = H('div', { class: 'sl' }, H('label', { for: id }, label), H('span', {}, inp), out, re)
    const paint = () => { const v = get(); inp.value = v; out.textContent = fmt(v); inp.setAttribute('aria-valuetext', fmt(v)); e.classList.toggle('mid', !v); if (track) inp.style.setProperty('--tr', track()); else { inp.style.setProperty('--a', Math.min(50, 50 + v) + '%'); inp.style.setProperty('--b', Math.max(50, 50 + v) + '%') } }
    // 拖曳時靠近中間就吸回預設。鍵盤一格一格調不吸，不然會卡在中間
    let held = false; inp.addEventListener('pointerdown', () => { held = true }); for (const t of ['pointerup', 'pointercancel']) inp.addEventListener(t, () => { held = false })
    inp.addEventListener('input', () => { let v = +inp.value; if (held && Math.abs(v) <= 2) v = 0; set(v); paint() })
    inp.addEventListener('change', end); inp.addEventListener('dblclick', () => { set(0); paint(); end() }); re.addEventListener('click', () => { set(0); paint(); end(); inp.focus() })
    paint(); return e
  }
  const slide = (...ks) => ks.map((k) => row(SLIDERS[k][0], () => S[k], (v) => { S[k] = v; show(!SHAPE.has(k)) }, keep))
  function color(k, kind, count) {
    const fine = H('div'), box = H('div', { class: 'sw', 'data-g': k, 'aria-label': '顏色' }), C = () => S[k]
    radio(box, pal[kind].slice(0, count).map((c, i) => [i, c]), C().i, (i) => change(k, col(i)), (i, c) => H('button', { style: '--c:' + c, 'aria-label': '顏色 ' + (i + 1) }))
    const set = (p) => (v) => { S[k] = { ...C(), [p]: v }; show(); for (const f of fine.children) f.repaint?.() }
    const strip = (p) => () => 'linear-gradient(90deg,' + [-50, -25, 0, 25, 50].map((v) => mix(kind, { ...C(), [p]: v })).join() + ')'
    fine.append(...[['h', '色調'], ['s', '鮮豔'], ['l', '明暗']].map(([p, n]) => { const r = row(n, () => C()[p], set(p), keep, strip(p)); r.repaint = () => r.querySelector('input').style.setProperty('--tr', strip(p)()); return r }))
    return [box, fine]
  }
  const tick = (k, label) => H('label', { class: 'tick' }, H('input', { type: 'checkbox', checked: S[k], on: { change: (e) => change(k, e.target.checked) } }), label)
  const gap = (n) => H('div', { style: `height:${n}px` }), NAT = pal.brow.length

  /* ---------- 七頁 ---------- */
  const subs = { eyes: 'eye', nose: 'nose', hair: 'style', skin: 'skin' }
  const sub = (page, items) => radio(H('div', { class: 'sub', 'data-g': 'sub', 'aria-label': '這一頁的部位' }), items, subs[page], (v) => { subs[page] = v; shotFor(); render() }, (v, n) => H('button', { 'data-v': v }, n))
  const PAGES = [
    ['body', '性別與體型', () => [
      radio(H('div', { class: 'two', 'data-g': 'sex', 'aria-label': '性別' }), [['f', '女生'], ['m', '男生']], S.sex, (v) => { if (v === S.sex) return; S = Object.assign(preset(v, 0), { height: S.height, shoulder: S.shoulder, head: S.head, skin: S.skin }); show(); keep(); render() }, (v, n) => H('button', { 'data-v': v }, n)),
      H('h3', {}, '先挑一張喜歡的臉'), radio(H('div', { class: 'cards', style: '--n:4;--ar:1.12', 'data-g': 'pre', 'aria-label': '預設臉' }), PRESETS[S.sex].map((p, i) => [i, p[0]]), PRESETS[S.sex].findIndex((_, i) => { const q = preset(S.sex, i); return ['face', 'eye', 'brow', 'nose', 'mouth', 'hair', 'mark'].every((k) => q[k] === S[k]) }), (i) => { S = Object.assign(preset(S.sex, i), { height: S.height, shoulder: S.shoulder, head: S.head }); show(); keep(); render() }, (i, n) => H('button', { title: n }, thumb('pre', i), H('b', {}, n))),
      H('h3', {}, '體型'), slide('height', 'shoulder', 'head')], () => ['height', 'shoulder', 'head']],
    ['face', '臉型', () => [H('h3', {}, '臉的形狀'), cards('face', 2, 1.3), H('p', { class: 'nt' }, '之後每一頁都能再回來改。')], () => ['face']],
    ['eyes', '眉眼', () => [sub('eyes', [['eye', '眼睛'], ['brow', '眉毛']]), ...(subs.eyes === 'eye' ? [cards('eye', 4, 1.75), H('h3', {}, '瞳孔顏色'), color('eyeC', 'eye'), H('h3', {}, '位置和大小'), slide('eyeSize', 'eyeGap', 'eyeY', 'eyeTilt')] : [cards('brow', 4, 1.75), H('h3', {}, '眉毛顏色'), tick('browLink', '跟頭髮同一個顏色'), ...(S.browLink ? [] : [gap(10), color('browC', 'hair', NAT)]), H('h3', {}, '位置和粗細'), slide('browSize', 'browY')])], () => subs.eyes === 'eye' ? ['eye', 'eyeC', 'eyeSize', 'eyeGap', 'eyeY', 'eyeTilt'] : ['brow', 'browC', 'browLink', 'browSize', 'browY']],
    ['nose', '鼻嘴耳', () => [sub('nose', [['nose', '鼻子'], ['mouth', '嘴巴'], ['ear', '耳朵']]), ...(subs.nose === 'nose' ? [cards('nose', 4, 1.3), H('h3', {}, '高度和寬度'), slide('noseH', 'noseW')] : subs.nose === 'mouth' ? [cards('mouth', 4, 1.3), H('h3', {}, '位置和大小'), slide('mouthSize', 'mouthY')] : [H('h3', {}, '耳朵'), slide('ear'), H('p', { class: 'nt' }, '有些髮型會蓋住耳朵。')])], () => ({ nose: ['nose', 'noseH', 'noseW'], mouth: ['mouth', 'mouthSize', 'mouthY'], ear: ['ear'] })[subs.nose]],
    ['hair', '頭髮', () => [sub('hair', [['style', '髮型'], ['color', '髮色']]), ...(subs.hair === 'style' ? [cards('hair', 4, 1.02)] : [H('h3', {}, S.hairG ? '髮根顏色' : '顏色'), color('hairC', 'hair'),
      H('h3', {}, '漸層'), radio(H('div', { class: 'two slim', 'data-g': 'hairG', 'aria-label': '單色或漸層' }), [[false, '單色'], [true, '漸層']], S.hairG, (v) => change('hairG', v), (v, n) => H('button', {}, n)),
      ...(S.hairG ? [H('h3', {}, '髮尾顏色'), color('hairT', 'hair'), gap(8), slide('hairGP', 'hairGS')] : []), H('h3', {}, '現成的搭配'), H('div', { class: 'pairs' }, pal.pairs.map(([n, a, b]) => H('button', { type: 'button', title: n, style: `--c:${pal.hair[a]};--d:${pal.hair[b]}`, on: { click: () => { Object.assign(S, { hairG: true, hairC: col(a), hairT: col(b) }); show(); keep(); render() } } }, H('span', {}, n))))])], () => subs.hair === 'style' ? ['hair'] : ['hairC', 'hairG', 'hairT', 'hairGP', 'hairGS']],
    ['skin', '膚色與記號', () => [sub('skin', [['skin', '膚色'], ['mark', '記號'], S.sex === 'm' ? ['beard', '鬍子'] : ['makeup', '眼妝']]), ...({ skin: () => [H('h3', {}, '膚色'), color('skin', 'skin'), H('p', { class: 'nt' }, '可以把光線切到黃昏、夜晚看看差別。')], mark: () => [cards('mark', 3, 1.45)], makeup: () => [cards('makeup', 3, 1.45)],
      beard: () => [cards('beard', 4, 1.15), ...(S.beard ? [H('h3', {}, '鬍子顏色'), tick('beardLink', '跟頭髮同一個顏色'), ...(S.beardLink ? [] : [gap(10), color('beardC', 'hair', NAT)]), gap(8), slide('beardA')] : [])] })[subs.skin]()], () => ({ skin: ['skin'], mark: ['mark'], makeup: ['makeup'], beard: ['beard', 'beardC', 'beardLink', 'beardA'] })[subs.skin]],
    ['name', '名字', () => { const g = (k, v) => list(k, S.sex).find((q) => q[0] === v)?.[1] || ''; return [H('h3', {}, '你選的樣子'), H('dl', { class: 'sum' }, ...[['性別', S.sex === 'm' ? '男生' : '女生'], ['臉型', g('face', S.face)], ['眼睛', g('eye', S.eye)], ['眉毛', g('brow', S.brow)], ['嘴巴', g('mouth', S.mouth)], ['髮型', g('hair', S.hair)]].flatMap(([a, b]) => [H('dt', {}, a), H('dd', {}, b)])), H('p', { class: 'nt' }, '性別、體型、臉型和五官建立後不能再改。理髮店開放後可以更換髮型和髮色。')] }, () => []],
  ]
  const NAME = PAGES.length - 1
  let page = 0
  const body = H('div'); el.page.append(el.namebox, body)
  const SHOTS = { body: () => 'full', face: () => 'face', eyes: () => 'eyes', nose: () => (subs.nose === 'ear' ? 'ear' : 'mouth'), hair: () => 'hair', skin: () => (subs.skin === 'skin' ? 'skin' : 'face'), name: () => 'full' }
  function render() {
    if (subs.skin === (S.sex === 'm' ? 'makeup' : 'beard')) subs.skin = 'skin'
    const [id, title, make] = PAGES[page], f = document.activeElement?.closest?.('#ccPage [data-g]')?.dataset.g, top = el.page.scrollTop, same = el.page.dataset.p === id
    serial = 0; body.replaceChildren(...make().flat(9).filter(Boolean)); el.page.dataset.p = id; el.namebox.hidden = page !== NAME; el.page.scrollTop = same ? top : 0
    if (f) body.querySelector(`[data-g="${f}"] [tabindex="0"]`)?.focus({ preventScroll: true })
    el.page.setAttribute('aria-label', title)
    ;[...el.rail.children].forEach((b, i) => { b.setAttribute('aria-selected', i === page); b.tabIndex = i === page ? 0 : -1 })
    el.prev.disabled = page === 0; el.next.textContent = page === NAME ? '進入遊戲' : '下一頁'; el.reset.style.visibility = page === NAME ? 'hidden' : ''
    el.tag.hidden = page !== NAME || !el.name.value.trim()
  }
  function open(i) { if (i === page) return; if (page === NAME) seq++; if (cmp) compare(false); page = i; entry = JSON.stringify(S); shotFor(); render(); if (i === NAME) { if (el.name.value) check(true); el.name.focus({ preventScroll: true }) } }
  el.rail.append(...PAGES.map(([id, n], i) => H('button', { type: 'button', role: 'tab', 'data-page': id, on: { click: () => open(i) } }, n)))
  el.rail.addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowUp: -1, Home: -9, End: 9 }[e.key]; if (d) { e.preventDefault(); const i = clamp(page + d, 0, NAME); open(i); el.rail.children[i].focus() } })

  /* ---------- 名字 ---------- */
  let askT = 0, seq = 0
  const name = () => el.name.value.normalize('NFKC').trim()
  const say = (c, ...x) => { el.msg.className = c; el.msg.replaceChildren(...x); el.name.classList.toggle('bad', c === 'bad') }
  const ideas = (n) => [...new Set(['小' + n, n + '・' + (S.sex === 'm' ? '風' : '月'), n + '88', '阿' + n])].filter((x) => judgeName(x)[0])
  function taken(n, free) { say('bad', `「${n}」已經有人用了。`, ...(free.length ? ['試試：', H('br'), ...free.slice(0, 3).map((x) => H('button', { type: 'button', on: { click: () => { el.name.value = x; check(true) } } }, x))] : ['請換一個。'])) }
  // 本機先看長度、用字和保留字；都過了再問伺服器有沒有人用。伺服器還沒裝這個功能或連不上時不擋人，建立角色那一刻會再確認一次
  function check(now) {
    const id = ++seq, n = name(), [ok, why] = judgeName(el.name.value)
    clearTimeout(askT); el.tag.textContent = n; el.tag.hidden = page !== NAME || !n
    if (!ok) { if (!n && !now) say('', '名字會顯示在角色頭上。'); else say('bad', why); return Promise.resolve(false) }
    say('', '正在看有沒有人用過…')
    return new Promise((done) => {
      const ask = async () => {
        const more = ideas(n)
        let r; try { r = await host.checkName(n, more) } catch { r = null }
        if (id !== seq) return done(false)
        if (r?.state === 'taken') { taken(n, r.free || []); return done(false) }
        if (r?.state === 'reserved') { say('bad', '這個名字留給遊戲人物或官方，請換一個。'); return done(false) }
        say('ok', r?.state === 'free' ? '這個名字可以用。' : '名字會顯示在角色頭上。'); done(true)
      }
      // 進入遊戲會等結果，不能讓下一次輸入取消計時器後永遠等不到。
      if (now) ask()
      else askT = setTimeout(ask, 420)
    })
  }
  let ime = false, imeEnd = 0
  el.name.addEventListener('compositionstart', () => { ime = true }); el.name.addEventListener('compositionend', () => { ime = false; imeEnd = performance.now(); check() })
  el.name.addEventListener('input', (e) => { if (!ime && !e.isComposing) check() })
  // 注音、倉頡選字時的 Enter 只是選字（有的瀏覽器會在選完字後又補一次 Enter，隔太近的也不算）。真的按 Enter 也只檢查名字，不會直接進遊戲
  el.name.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; e.preventDefault(); if (ime || e.isComposing || e.keyCode === 229 || performance.now() - imeEnd < 120) return; check(true).then((ok) => ok && el.next.focus()) })

  let asking = false
  async function enter() {
    if (asking) return
    asking = true
    try {
      if (!(await check(true))) { if (page === NAME) el.name.focus(); return }
      const checked = seq
      el.sureN.textContent = name()
      const g = { ...goal }, w = part
      shot('face', true); await settle(); const photo = await picture(true)
      // 拍照要等數格，期間可能已改名或離開這頁。
      if (page !== NAME) return
      shot(w, true); Object.assign(goal, g)
      if (checked !== seq || ime || name() !== el.sureN.textContent) return
      el.sureP.src = photo
      el.sure.showModal(); el.sNo.focus()
    } finally { asking = false }
  }
  // 最後確認＝真的建立。先關掉確認框，後面的等待與說明才看得到
  const settle = async () => { await busy; await host.snap(); await host.snap() }
  async function submit() { if (el.sure.open) el.sure.close(); if (feel !== 'calm') { feel = 'calm'; segs(); show() } await busy; host.enter() }

  /* ---------- 左邊的工具 ---------- */
  let cmp = false, sayT = 0
  const tell = (t) => { const e = root.querySelector('#cc_toast'); e.textContent = t; e.classList.add('show'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('show'), 2400) }
  const free = () => innerWidth - el.panel.getBoundingClientRect().width   // 角色這一側的寬度
  async function picture(square) {
    const c = await host.snap(), r = c.width / innerWidth, L = free() * r, w = square ? Math.min(L, c.height) : L * .52, k = Math.min(1, 900 / c.height), o = document.createElement('canvas')
    o.width = Math.round(w * k); o.height = Math.round((square ? w : c.height) * k)
    o.getContext('2d').drawImage(c, (L - w) / 2, square ? (c.height - w) / 2 : 0, w, square ? w : c.height, 0, 0, o.width, o.height)
    return o.toDataURL('image/jpeg', .9)
  }
  let pairing = false, again = false, narrow = 1   // narrow：比較時一半的寬度要裝得下
  async function pair() { // 同一個角度各拍一張。轉動角色後會重拍
    if (pairing) { again = true; return } pairing = true
    do {
      again = false; await settle(); const o = JSON.parse(entry), g = { ...goal }
      narrow = .52
      aim(1); await host.snap(); el.pb.src = await (await host.snap(), picture()); busy = run(o, feel, true).catch(() => {}); await busy; await host.snap(); el.pa.src = await picture(); busy = null; narrow = 1; await show(); Object.assign(goal, g)
    } while (again && cmp)
    pairing = false
  }
  async function compare(on) { if (on && JSON.stringify(S) === entry) { tell('這一頁還沒有改動'); return } cmp = on; el.cmp.setAttribute('aria-pressed', on); if (on) { await pair(); if (!cmp) return } el.pair.hidden = !cmp; root.classList.toggle('cmp', cmp) }
  el.cmp.onclick = () => compare(!cmp)
  el.back2.onclick = () => { S = JSON.parse(entry); compare(false); show(); keep(); render() }
  el.undo.onclick = () => go(-1); el.redo.onclick = () => go(1)
  el.rand.onclick = () => {
    if (cmp) compare(false)
    const ri = (n) => Math.floor(Math.random() * n), of = (k) => { const l = list(k, S.sex); return l[ri(l.length)][0] }, r = (n) => Math.round((Math.random() + Math.random() - 1) * n), hue = Math.random() < .7 ? ri(7) : ri(pal.hair.length)
    let h; do h = of('hair'); while (!h)
    Object.assign(S, { face: of('face'), eye: of('eye'), eyeC: col(ri(pal.eye.length)), eyeSize: r(22), eyeGap: r(18), eyeY: r(20), eyeTilt: r(22), brow: of('brow'), browLink: true, browSize: r(20), browY: r(20), nose: of('nose'), noseH: r(30), noseW: r(25), mouth: of('mouth'), mouthSize: r(20), mouthY: r(20), ear: r(20), hair: h, hairC: col(hue), hairG: Math.random() < .2, hairT: col(ri(pal.hair.length)), skin: col(ri(pal.skin.length)), mark: Math.random() < .35 ? of('mark') : 0, beard: S.sex === 'm' && Math.random() < .35 ? of('beard') : 0, beardLink: true, makeup: S.sex === 'f' && Math.random() < .4 ? of('makeup') : 0 })
    show(); keep(); render()
  }
  el.reset.onclick = () => { const b = known(BASE(S.sex)); for (const k of PAGES[page][3]()) S[k] = b[k]; show(); keep(); render(); tell('這一頁已回到預設') }
  el.prev.onclick = () => open(page - 1); el.next.onclick = () => (page === NAME ? enter() : open(page + 1))
  el.sNo.onclick = () => el.sure.close(); el.go.onclick = submit

  let mood = 'day'
  function segs() {
    for (const [id, items, cur, pick] of [
      ['mood', [['day', '白天'], ['dusk', '黃昏'], ['night', '夜晚'], ['fire', '室內火光']], mood, (v) => { mood = v; host.light(v); if (cmp) pair(); segs() }],
      ['feel', [['calm', '平常'], ['smile', '笑'], ['angry', '生氣']], feel, (v) => { feel = v; show(); if (cmp) pair(); segs() }],
      ['shot', [['full', '全身'], ['face', '看臉']], part === 'full' ? 'full' : 'face', (v) => { shot(v); segs() }]]) {
      const box = el[id], had = box.contains(document.activeElement), b2 = H('div', { 'data-g': id })
      box.querySelector('div')?.remove(); b2.setAttribute('aria-label', box.firstChild.textContent); box.append(b2)
      radio(b2, items, cur, pick, (v, n) => H('button', { 'data-v': v }, n)); if (had) b2.querySelector('[tabindex="0"]').focus()
    }
  }

  /* ---------- 鏡頭 ---------- */
  // goal.z＝玩家自己拉近拉遠的倍數（1＝剛好裝得下）
  let part = 'full', fits = null, top = 1.6, shapeKey = '', seen = '', still3 = 0, wide = .6
  const goal = { yaw: .22, pitch: .05, z: 1 }, view = { yaw: .22, pitch: .05, d: 4.9, y: .84 }
  function shot(p, now) { const s = SHOT[p]; part = p; goal.z = 1; goal.yaw = s[1]; goal.pitch = s[2]; const T = 2 * Math.PI; view.yaw -= T * Math.round((view.yaw - goal.yaw) / T); if (now) aim(1) }
  function shotFor() { shot(SHOTS[PAGES[page][0]](), false); segs() }
  // 外形只在換性別、身高、頭的大小、耳朵、髮型時重量一次，鏡頭不跟著待機動作起伏
  function measure() {
    const L = api.S, C = api.C, k = [L.sex, L.height, L.head, L.shoulder, L.earSize, C?.hairDone, !!C?.hairHi, innerWidth / innerHeight, wide, narrow].join()
    if (k === shapeKey || cc.busy) return
    if (k !== seen) { seen = k; still3 = 0 } if (++still3 < 3) return   // 頭的大小、換髮型要過一兩格才真的套上去
    const h = host.shape(); if (!h) return
    shapeKey = k; top = h.top
    const asp = innerWidth / innerHeight * wide * narrow, H = L.height || 1, body = [[.24, 0], [.42 * H, .72 * H], [.36 * H, .55 * H], [.2, .25 * H]], chin = h.chin - .035, on = (y) => h.dots.filter((q) => q[1] >= y)
    fits = { body: frame([...body, ...h.dots], asp), head: frame([[.1, chin], ...on(chin)], asp), bust: frame([[.3 * H, h.chin - .2], ...on(h.chin - .2)], asp) }
  }
  function aim(k) { measure(); const f = fits?.[SHOT[part][0]] || view, to = { yaw: goal.yaw, pitch: goal.pitch, d: f.d * goal.z, y: f.y }; for (const n in view) view[n] += (to[n] - view[n]) * k }
  let turned = 0
  const later = () => { if (!cmp) return; clearTimeout(turned); turned = setTimeout(pair, 160) }
  const turn = (dx, dy) => { goal.yaw += dx; goal.pitch = clamp(goal.pitch + dy, -.25, .6); later() }
  const zoom = (k) => {
    const y = goal.yaw, p = goal.pitch, z = goal.z * k, to = part === 'full' ? (z < .62 ? 'face' : '') : z > 1.7 ? 'full' : ''
    if (to) { shot(to); goal.yaw = y; goal.pitch = p; segs() } else goal.z = clamp(z, .5, part === 'full' ? 1.12 : 1.7)
    later()
  }
  el.view.addEventListener('keydown', (e) => { if (e.target !== el.view) return; const a = { ArrowLeft: () => turn(.22, 0), ArrowRight: () => turn(-.22, 0), ArrowUp: () => turn(0, .08), ArrowDown: () => turn(0, -.08), '+': () => zoom(.88), '=': () => zoom(.88), '-': () => zoom(1.14) }[e.key]; if (a) { e.preventDefault(); a() } })
  // 比較的兩張圖蓋在角色上面，轉動和縮放由它接
  let drag = null
  el.pair.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; drag = { x: e.clientX, y: e.clientY }; el.pair.setPointerCapture(e.pointerId) })
  el.pair.addEventListener('pointermove', (e) => { if (!drag) return; turn((e.clientX - drag.x) * .006, (e.clientY - drag.y) * .004); drag = { x: e.clientX, y: e.clientY } })
  for (const t of ['pointerup', 'pointercancel']) el.pair.addEventListener(t, () => { drag = null })
  el.pair.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * .0016)) }, { passive: false })
  function keys(e) {
    if (root.hidden || root.inert || el.sure.open || e.isComposing || e.target === el.name) return
    const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase()
    if (z === 'z' || z === 'y') { e.preventDefault(); go(z === 'y' || e.shiftKey ? 1 : -1) }
    else if (e.key === 'Escape' && cmp) compare(false)
    else if (e.key === 'PageDown') { e.preventDefault(); if (page < NAME) open(page + 1) } else if (e.key === 'PageUp') { e.preventDefault(); if (page) open(page - 1) }
  }
  function fit() { // 以 1366×768 為準。大螢幕跟著放大，但不等比放滿，留更多空間給角色
    const r = Math.min(innerWidth / 1366, innerHeight / 768), k = r < 1 ? Math.max(.8, r) : 1 + (r - 1) * .72
    root.style.setProperty('--k', k); root.style.setProperty('--pw', Math.round(530 * k) + 'px')
    for (const e of [el.panel, el.ttl, el.tools, el.bar, el.hint, el.tag]) e.style.zoom = k
    wide = free() / innerWidth
  }
  addEventListener('keydown', keys); addEventListener('resize', fit)
  const placeTag = () => { if (el.tag.hidden || cmp) return; const v = host.screen(top + .06), k = +root.style.getPropertyValue('--k'); if (v) { el.tag.style.left = v.x / k + 'px'; el.tag.style.top = Math.max(110, v.y) / k + 'px' } }

  return {
    start(nm) { root.hidden = false; fit(); el.name.value = nm || ''; host.light('day'); shot('full', true); segs(); tools(); render(); return show().then(() => { shapeKey = ''; aim(1) }) },
    /* 每格一次：回傳鏡頭（轉角、俯角、距離、看的高度、畫面往左讓多少） */
    tick(dt) { aim(1 - Math.pow(still ? 1e-9 : .0012, dt)); placeTag(); return view },
    get side() { return 1 - wide }, turn, zoom, tell,
    /* 遊戲建立角色時用 */
    name, nameOK() { const [ok, why] = judgeName(el.name.value); if (!ok) { open(NAME); say('bad', why); el.name.focus() } return ok },
    taken(n, freeNames) { open(NAME); seq++; clearTimeout(askT); taken(n, freeNames || []); el.name.focus() }, ideas,
    look: () => toLook(S, mix), async calm() { feel = 'calm'; segs(); show(); await busy },
    close() { removeEventListener('keydown', keys); removeEventListener('resize', fit); if (el.sure.open) el.sure.close(); el.name.blur(); root.classList.add('out') },
    /* 拍圖卡和測試用 */
    dev: { mark: keep, open, subs, render, compare, enter, BASE, PRESETS, preset, list, set(o) { Object.assign(S, clone(o)); render(); return show() }, get S() { return S }, get page() { return page }, get idle() { return !busy && !want && !pairing }, get at() { return at }, get past() { return past.length }, get part() { return part }, get view() { return view }, get goal() { return goal } },
  }
}
