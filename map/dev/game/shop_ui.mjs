// 12-15 試玩版：背包（I）、金幣、裝備欄、拾取提示、商店／收購／鍛造（整備、獸飾）面板。
// 規則都在 inventory.mjs（照本體 arsenal.js、game.js）；這裡只畫介面。版面寫法參考本體 ui.js 的 renderShop 與武器架。
// 風格照地圖現有面板（任務對話 quest_ui.css）：深色、黃銅邊；外觀由 theme_parchment.css 蓋成羊皮紙。
// 12-15 晚 製作人：背包太小 → 整體放大（格子 52→68 px、字 14→16 px、面板寬 640→820 px）；新增「當前裝備」面板（E／rc:open-equip）。
import { ITEMS } from '../../../js/core.js'
import { TIERS, TIER_MAX, CHARMS, CHARM_IDS, CHARM_FEE, CHARM_TIER, CLOAKS } from '../../../js/data06.js'
import { SHOPS, sellable, npcText } from './inventory.mjs'
import { ORIGINAL, SWORDS, ALL_SWORDS, swordStyle } from './sword_styles.mjs'
import { itemIcon, weaponIcon } from './item_icons.mjs'
import { KINDS, EXTRA } from './weapon_swap.mjs'
import { panelKey, touchControls as touch } from './input.mjs'

// NPC 職能（照 rebuild/design：布洛克＝鐵匠鋪、瑟琳＝藥草屋、卡斯帕＝費瑞商會）
export const ROLES = {
  brock: { kind: 'forge', title: '布洛克・鐵匠鋪' },
  selene: { kind: 'shop', title: '瑟琳・藥草屋' },
  caspar: { kind: 'sell', title: '卡斯帕・費瑞商會收購' },
}

const CSS = `
.rcb{--brass:#cda865;--gold:#ffda8c;--muted:#aec3ce;color:#f7f4ea;font:16px/1.55 'Noto Sans TC',system-ui,sans-serif}
.rcb *{box-sizing:border-box}
.rcb button{font:inherit;color:inherit;cursor:pointer;border:1px solid #cda86575;background:#ffe1a20d;padding:5px 14px;border-radius:6px;min-height:38px}
.rcb button:hover:not(:disabled){border-color:var(--gold);background:#36404a}
.rcb button:disabled{opacity:.45;cursor:default}
.rcb button.go{background:#eac681;color:#152331;font-weight:700}
.rcb button.go:hover:not(:disabled){background:#ffdf9e}
#rcGold{position:fixed;left:14px;top:14px;z-index:6;display:flex;align-items:center;gap:8px;padding:5px 10px 5px 8px;border-radius:8px;background:linear-gradient(112deg,rgba(24,42,54,.92),rgba(11,24,36,.88));border:1px solid var(--brass);font-variant-numeric:tabular-nums;cursor:pointer;user-select:none}
#rcGold i{display:inline-block;width:16px;height:16px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff3c0,#e8b64a 55%,#a8761c);box-shadow:0 0 6px #ffc85a88}
#rcGold b{color:var(--gold);min-width:2.5em}
#rcGold small{color:var(--muted);font-size:12px;border-left:1px solid #cda86555;padding-left:8px}
#rcFeed{position:fixed;left:14px;top:58px;z-index:6;display:flex;flex-direction:column;gap:4px;pointer-events:none;max-width:min(360px,40vw)}
#rcFeed div{padding:4px 10px;border-radius:6px;background:rgba(11,24,36,.86);border-left:3px solid var(--brass);color:var(--gold);font-size:13px;transition:opacity .5s,transform .5s}
#rcFeed div.warn{color:#ffb39a;border-left-color:#d9734f}
#rcFeed div.off{opacity:0;transform:translateX(-12px)}
#rcPanel{position:fixed;left:50%;top:56px;transform:translateX(-50%);z-index:41;width:min(820px,94vw);max-height:calc(100vh - 112px);display:flex;flex-direction:column;background:linear-gradient(112deg,rgba(24,42,54,.97),rgba(11,24,36,.95));border:1px solid var(--brass);border-radius:9px;box-shadow:0 6px 24px #03122066}
#rcPanel[hidden]{display:none}
#rcPanel.npc{left:auto;right:3vw;transform:none;width:min(600px,50vw)}
#rcPanel header{display:flex;align-items:center;gap:12px;padding:12px 20px 10px;border-bottom:1px solid #cda86555;font-size:21px}
#rcPanel header strong{color:var(--gold);letter-spacing:.04em}
#rcPanel header .g{margin-left:auto;color:var(--gold);font-size:16px;font-variant-numeric:tabular-nums}
#rcPanel header .g i{display:inline-block;width:14px;height:14px;border-radius:50%;margin-right:5px;vertical-align:-1px;background:radial-gradient(circle at 35% 35%,#fff3c0,#e8b64a 55%,#a8761c)}
#rcPanel header button{min-height:34px;padding:0 12px;font-size:18px}
#rcPanel .say{padding:10px 20px 0;color:#e8dfc8;font-size:16px}
#rcPanel nav{display:flex;gap:8px;padding:10px 20px 0}
#rcPanel nav button.on{border-color:var(--gold);background:#cda86533;color:var(--gold)}
#rcPanel .body{overflow:auto;padding:12px 20px 16px;overscroll-behavior:contain}
#rcPanel .row{display:grid;grid-template-columns:46px 1fr auto;gap:12px;align-items:center;padding:8px 0;border-top:1px solid #ffffff14}
#rcPanel .row:first-child{border-top:0}
#rcPanel .row .bt{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
#rcPanel .row small,#rcPanel .note{color:var(--muted);font-size:14.5px;display:block}
#rcPanel .note{margin-top:8px}
#rcPanel .gl{width:46px;height:46px;flex:none;border-radius:7px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:21px;color:#1a1a14;border:1px solid #0006;box-shadow:inset 0 0 0 1px #fff3}
#rcPanel .bag{display:grid;grid-template-columns:250px 1fr;gap:18px}
#rcPanel .eq{display:flex;flex-direction:column;gap:10px}
#rcPanel .slot{border:1px solid #cda86555;border-radius:8px;padding:10px 12px;background:#0b182466}
#rcPanel .slot h4{margin:0 0 3px;font-size:14px;color:var(--muted);font-weight:400}
#rcPanel .slot b{color:var(--gold)}
#rcPanel .slot small{display:block;color:var(--muted);font-size:14px}
#rcPanel .sum{font-size:14.5px;color:var(--muted);line-height:1.75}
#rcPanel .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:8px;align-content:start}
#rcPanel .cell{position:relative;height:68px;padding:0;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:25px;color:#1a1a14}
#rcPanel .cell u{position:absolute;right:4px;bottom:3px;padding:0 3px;text-decoration:none;font:700 13.5px system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 2px #000}
/* 只處理縮圖，濾鏡放在裁好的 SVG 外，避免把鄰格像素帶進來。 */
#rcPanel .dimArt .rcIco{filter:brightness(1.14) drop-shadow(0 0 1px #ffedbd99)}
#rcPanel .cell[data-mark]::before{content:attr(data-mark);position:absolute;z-index:1;left:0;top:0;padding:0 2px;border-radius:5px 0 5px 0;background:#101620ed;color:#ffe7ac;font:500 14px/18px system-ui;text-shadow:none;pointer-events:none}
#rcItemTip{position:fixed;z-index:42;pointer-events:none;width:min(344px,95vw);padding:12px;background:#101b26fa;color:#e4e9ed;border:1px solid var(--brass);border-radius:8px;box-shadow:0 5px 20px #0008;font-size:15px}
#rcItemTip:not([hidden]){display:flex;align-items:center;gap:12px}
#rcItemTip b{display:block;color:var(--gold);font-size:17px}
#rcItemTip .rcIco{width:96px!important;height:96px!important;flex:none}
#rcPanel .cell.sel{outline:2px solid var(--gold);outline-offset:1px}
#rcPanel .rcIco{width:62%;height:62%;display:block;pointer-events:none}
#rcPanel .gl.ic{background:var(--ui-slot,#00000040)!important;border:1px solid var(--ui-edge-dim,#0006)}
#rcPanel .empty{color:var(--muted);font-size:15px;padding:10px 0}#rcPanel .grid>.empty{grid-column:1/-1}
#rcPanel .det{margin-top:12px;border-top:1px solid #cda86555;padding-top:10px;min-height:76px}
#rcPanel .det b{color:var(--gold)}
#rcPanel .det p{margin:3px 0 8px;color:#e8dfc8;font-size:15px}
#rcPanel .mats{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:14.5px}
#rcPanel .mats .ok{color:#a8e0a0}#rcPanel .mats .no{color:#ff9f8a}
#rcPanel .tier{display:flex;gap:4px;margin:4px 0 8px}
#rcPanel .tier span{flex:1;text-align:center;font-size:14px;padding:3px 0;border-radius:4px;background:#ffffff0d;color:var(--muted)}
#rcPanel .tier span.on{background:#cda86544;color:var(--gold)}
#rcPanel .why{color:#ff9f8a;font-size:14.5px}
#rcPanel .row.off{opacity:.45}
#rcCast{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:7;width:min(300px,70vw);padding:6px 12px 8px;border-radius:8px;background:linear-gradient(112deg,rgba(24,42,54,.92),rgba(11,24,36,.88));border:1px solid var(--brass);text-align:center;pointer-events:none}
#rcCast[hidden]{display:none}
#rcCast span{display:block;font-size:13px;color:var(--gold);margin-bottom:4px}
#rcCast i{display:block;height:6px;border-radius:3px;background:#ffffff1a;overflow:hidden}
#rcCast b{display:block;height:100%;width:0;background:var(--gold)}
/* 當前裝備：三個大欄位（武器、獸飾、披肩）＋加成總計 */
#rcPanel .eqv{display:flex;flex-direction:column;gap:10px}
#rcPanel .eqv .slot{display:grid;grid-template-columns:58px 1fr;gap:4px 16px;align-items:center;padding:10px 16px}
#rcPanel .eqv .slot .gl{width:58px;height:58px;font-size:26px;grid-row:span 2}
#rcPanel .eqv .slot .gl.none{background:#0000;border-style:dashed;color:var(--muted)}
#rcPanel .eqv .slot b{font-size:19px}
#rcPanel .eqv .slot .tier{grid-column:2;margin:2px 0 0}
#rcPanel .eqv .slot .arms{margin-top:6px;font-size:14px;color:var(--muted)}#rcPanel .eqv .slot .arms button{min-height:30px;padding:2px 10px;margin-left:4px}
#rcPanel .eqv .slot.off{opacity:.62}
#rcPanel .eqs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px 28px;margin-top:12px;padding:10px 14px;border:1px solid #cda86555;border-radius:8px;font-size:15.5px}
#rcPanel .eqs b{float:right;font-variant-numeric:tabular-nums}
#rcPanel .eqb{display:flex;gap:10px;margin-top:12px}
@media (max-width:760px){#rcPanel .eqs{grid-template-columns:1fr 1fr}}
@media (max-width:700px),(max-height:500px){#rcPanel{top:8px;max-height:calc(100vh - 16px)}#rcPanel .bag{grid-template-columns:1fr}#rcFeed{top:52px}}
`

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
// 背包沒有常駐品名。同圖或近色時仍可靠一字辨認，商店等已有品名的地方不加。
const marks = {
  trophy_frost:'霜', trophy_scar:'疤', trophy_shadow:'尾', trophy_bison:'牛', trophy_python:'蟒', trophy_irontooth:'鐵',
  trophy_blackridge:'黑', trophy_whitecrest:'冠', trophy_croc:'鱷', trophy_whiteback:'白', trophy_warden:'鑰', trophy_cliffhorn:'崖',
  orb_cleave:'重', orb_dash:'疾', orb_wall:'壁', orb_blade:'刃', orb_fire:'火', orb_heal:'癒', orb_warcry:'吼', orb_quake:'踏',
  orb_blink:'影', orb_pierce:'刺', orb_missile:'彈', orb_triple:'箭', orb_flurry:'連', orb_nova:'震', orb_backshot:'射', orb_kick:'踢', orb_gather:'採',
}
const darkArt = new Set(['pelt_ape', 'horn', 'pelt_bear', 'cloak_bear', 'ore_upper', 'collar', 'pelt_croc', 'charm_horn'])
const artClass = id => darkArt.has(id) ? ' dimArt' : ''
const glyph = (id) => {
  const it = ITEMS[id] || {}
  const ic = itemIcon(id, it) // 12-16 道具圖示；沒畫到的道具維持原本的字
  return ic ? `<span class="gl ic${artClass(id)}" data-preview="${id}">${ic}</span>` : `<span class="gl" style="background:${it.color || '#999'}">${esc(it.glyph || '？')}</span>`
}
// 12-17 製作人否決過填色、Q 版的道具圖：劍圖示統一用能力值那套線條畫法，依款式換色（調淡）
const paleTint = (t) => '#' + [16, 8, 0].map((k) => Math.round(((t >> k) & 255) + (255 - ((t >> k) & 255)) * 0.35).toString(16).padStart(2, '0')).join('')
const swordIcon = (s) => weaponIcon(s.icon || 'sword', s.tint === 0xffffff ? '#dfe6ee' : paleTint(s.tint))   // 12-17 青鋼、赤銅各有照模型畫的圖示（item_icons.mjs）
const swordGlyph = s => `<span class="gl ic" data-preview="${s.id}">${swordIcon(s)}</span>`
// 任何一種武器的圖示：單手劍照款式，其他種類照 weapon_swap.mjs
const armIcon = (id) => KINDS[id]?.wp ? weaponIcon(KINDS[id].icon, '#dfe6ee') : swordIcon(swordStyle(id))
const armGlyph = (id) => KINDS[id]?.wp ? `<span class="gl ic">${armIcon(id)}</span>` : swordGlyph(swordStyle(id))
const swordNote = '每把劍各自整備、各自的獸飾格，換新劍要重新整備；不用的劍可以找布洛克熔掉，隨機拿回 10%～50% 的整備素材。'
const pct = (v) => Math.round(v * 100)
// 劍的傷害：總加成，後面小字拆成劍身與整備（兩者相乘）
const dmgText = (w) => `傷害 +${pct(w.total)}%` + (w.base && w.dmg ? `（劍身 +${pct(w.base)}%、整備 +${pct(w.dmg)}%）` : '')
const charmLocked = '試玩版只能製作，無法裝上。'
const desc = (id) => CLOAKS[id] ? `受到的傷害 −${Math.round(CLOAKS[id].dr * 100)}%。一次穿一件。` : esc(npcText((ITEMS[id] && ITEMS[id].desc) || ''))
const tierName = (t) => (t > 0 ? `${'一二三四五'[t - 1]}階「${TIERS[t].name}」` : '基礎款')

// tp（傳送卷軸，可省略）：list()＝[{id,name,on}]、why()＝現在不能用的原因（'' 可用）、start(id)＝關面板後開始施放
// opts：inv（createInventory）、onModal(open)、bagKey()＝背包鍵名、healKey()、hp01()＝目前生命比例、talkLine(id)＝NPC 一句話
// isEquipKey(code)／equipKey()＝當前裝備面板的鍵（預設 E）；也可用 window 事件 rc:open-bag、rc:open-equip 開關
export function mountShopUI({ arms = null, putArm = () => {}, inv, canLearnOrb, learnAndPlace, root = document.body, onModal = () => {}, bagKey = () => 'I', healKey = () => 'R', hp01 = () => 0, talkLine = () => '', isBagKey = (c) => c === 'KeyI', isEquipKey = (c) => c === 'KeyE', equipKey = () => 'E', tp = null }) {
  const st = document.createElement('style')
  st.textContent = CSS
  document.head.appendChild(st)
  const wrap = document.createElement('div')
  wrap.className = 'rcb'
  wrap.innerHTML = `<div id="rcGold" title="背包"><i></i><b>0</b><small>背包 ${esc(bagKey())}</small></div><div id="rcFeed"></div><section id="rcPanel" hidden role="dialog" aria-modal="true"></section><div id="rcCast" hidden><span></span><i><b></b></i></div>`
  root.appendChild(wrap)
  const goldEl = wrap.querySelector('#rcGold'),
    goldB = goldEl.querySelector('b'),
    goldK = goldEl.querySelector('small'),
    feed = wrap.querySelector('#rcFeed'),
    panel = wrap.querySelector('#rcPanel'),
    castEl = wrap.querySelector('#rcCast')
  let mode = '',
    npc = '',
    tab = 'tier',
    sel = '',
    receipt = '',
    meltAsk = '', // 熔劍要按兩次：第一次變成「確定熔掉」，避免誤按
    line = ''

  // 沿用格內已裁好的同一張圖。只在停留時量位置，滑過數量角標不重新計時。
  const tip = document.createElement('aside')
  tip.id = 'rcItemTip'
  tip.hidden = true
  wrap.appendChild(tip)
  let tipTimer
  function hideTip() {
    clearTimeout(tipTimer)
    tip.hidden = true
  }
  const targetSlot = el => el?.closest?.('[data-sel],[data-preview]')
  panel.addEventListener('pointerover', e => {
    const slot = targetSlot(e.target)
    if (!slot || e.pointerType === 'touch' || slot === targetSlot(e.relatedTarget)) return
    hideTip()
    tipTimer = setTimeout(() => {
      const art = slot.querySelector('.rcIco')
      if (!art || panel.hidden || !panel.contains(slot) || !slot.matches(':hover')) return
      const id = slot.dataset.sel || slot.dataset.preview
      const it = ITEMS[id] || swordStyle(id)
      const text = ITEMS[id] ? desc(id) : `劍身傷害 +${pct(it.base)}%`
      tip.innerHTML = `<div><b>${esc(it.name)}</b>${text}</div>`
      tip.prepend(art.cloneNode(true))
      tip.hidden = false
      const r = slot.getBoundingClientRect()
      // 寬螢幕優先留出整個面板，較窄時才貼著格子。
      const box = panel.getBoundingClientRect(), gap = tip.offsetWidth + 10
      const x = box.right + gap <= innerWidth - 6 ? box.right + 10
        : box.left >= gap + 6 ? box.left - gap
        : r.right + gap <= innerWidth - 6 ? r.right + 10 : r.left - gap
      tip.style.left = Math.max(6, x) + 'px'
      tip.style.top = Math.max(6, Math.min(r.top, innerHeight - tip.offsetHeight - 6)) + 'px'
    }, 200)
  })
  panel.addEventListener('pointerout', e => {
    if (targetSlot(e.target) !== targetSlot(e.relatedTarget)) hideTip()
  })
  // 捲到底後的最後一次 scroll 可能比 pointerover 晚到。保留未到期的計時，顯示前再查游標。
  panel.addEventListener('scroll', () => { tip.hidden = true }, true)
  window.addEventListener('blur', hideTip)
  window.addEventListener('resize', hideTip)

  function feedLine(text, kind) {
    if (!text) return
    const d = document.createElement('div')
    d.textContent = text
    if (kind === 'warn') d.className = 'warn'
    feed.appendChild(d)
    while (feed.children.length > 4) feed.firstChild.remove()
    // 12-17：3.5 秒淡出；分頁在背景時計時器會被延後，回到前景要立刻清掉過期的（不會卡在畫面上）
    d.dataset.until = Date.now() + 3500
    setTimeout(() => d.classList.add('off'), 3500)
    setTimeout(() => d.remove(), 4100)
    // 同時記進聊天視窗的系統訊息（有歷史可查）
    try { window.RC_CHATLOG?.(text, kind === 'warn' ? 'warn' : 'sys') } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return
    for (const d of [...feed.children]) if (+d.dataset.until < Date.now()) d.remove()
  })
  const keyHint = (key) => key && key !== '—' ? '（' + esc(key) + '）' : ''
  // 12-17 Astra T154 P2：觸控版沒有鍵盤，換裝提示改成告訴他從右下選單打開
  const equipHint = () => touch() ? '（右下選單 ☰ 裡）' : keyHint(equipKey())
  function hud() {
    goldB.textContent = inv.P.gold
    goldK.textContent = bagKey() === '—' ? '背包' : '背包 ' + bagKey()
  }

  function head(title) {
    return `<header><strong>${esc(title)}</strong><span class="g"><i></i>${inv.P.gold} 金</span><button data-a="close" title="關閉（Esc）">✕</button></header>`
  }

  const previewCharm = w => w.t < CHARM_TIER && inv.DEMO_TIER < CHARM_TIER
  const cloakHint = () => Object.keys(CLOAKS).some(id => inv.count(id) > 0)
    ? '在背包選擇披肩，再點「穿上」' : '帶狼皮與鹿皮到布洛克的鐵匠鋪訂做'

  function renderBag() {
    const w = inv.weapon(),
      P = inv.P,
      G = inv.gear
    const charm = w.c ? `${esc(ITEMS[w.c].name)}<small>${esc(npcText(CHARMS[w.c].text))}</small>` : `<small>${w.t >= CHARM_TIER ? '空著（找布洛克裝上）' : previewCharm(w) ? charmLocked : '二階「鑲牙」起才有獸飾格'}</small>`
    const ck = P.cloak ? `<b>${esc(ITEMS[P.cloak].name)}</b><small>受到的傷害 −${Math.round(CLOAKS[P.cloak].dr * 100)}%</small>` : '<small>未穿戴</small>'
    const ids = Object.keys(P.inv).filter((id) => ITEMS[id] && P.inv[id] > 0)
    ids.push(...P.swords)
    const kinds = EXTRA.filter((k) => inv.ownsKind?.(k))
    ids.push(...kinds)
    if (sel && !ids.includes(sel)) sel = ''
    const cells = ids.map(id => {
      if (kinds.includes(id)) return `<button class="cell${id === sel ? ' sel' : ''}" data-sel="${id}" style="background:#34404f" aria-label="${esc(KINDS[id].name)}">${armIcon(id)}<u>1</u></button>`
      const sword = P.swords.includes(id), it = sword ? swordStyle(id) : ITEMS[id]
      const icon = sword ? swordIcon(it) : itemIcon(id, it) || esc(it.glyph || '？')
      return `<button class="cell${artClass(id)}${id === sel ? ' sel' : ''}" data-sel="${id}" style="background:${sword ? '#34404f' : it.color || '#eadbbb'}" aria-label="${esc(it.name)} ×${sword ? 1 : P.inv[id]}"${marks[id] ? ` data-mark="${marks[id]}"` : ''}>${icon}<u>${sword ? 1 : P.inv[id]}</u></button>`
    }).join('')
    let det = '<p class="empty">點一格看說明。</p>'
    if (kinds.includes(sel)) {
      const kw = inv.weapon(sel)
      det = `<b>${esc(kw.name)}</b>　${tierName(kw.t)}<p>${dmgText(kw)}。${esc(KINDS[sel].note)}</p>${arms?.slot.includes(sel) ? '已裝備' : `在「當前裝備」${equipHint()}裝上`}`
    } else if (P.swords.includes(sel)) {
      const sw = inv.weapon(sel)
      det = `<b>${esc(sw.name)}</b>　${tierName(sw.t)}<p>${dmgText(sw)}${sw.c ? '；獸飾：' + esc(ITEMS[sw.c].name) : ''}。${swordNote}</p>${P.style === sel ? '已裝備' : `在「當前裝備」${equipHint()}換上`}`
    } else if (sel) {
      const it = ITEMS[sel],
        acts = []
      if (it.heal || it.regen) {
        const left = cooldown()
        cdWas = left > 0
        acts.push(`<button class="go" data-a="use" data-id="${sel}" ${left > 0 ? 'disabled' : ''}>${left > 0 ? '冷卻中 ' + Math.ceil(left) + ' 秒' : '使用'}</button>`)
      }
      if (it.teaches && learnAndPlace) acts.push(`<button class="go" data-a="learnOrb" data-id="${sel}" ${canLearnOrb?.(it.teaches) ? '' : 'disabled'}>使用並學習</button>`)
      if (it.tp && tp) acts.push(`<button class="go" data-a="tpPick">使用（選擇地點）</button>`)
      if (it.kind === 'cloak') acts.push(`<button class="go" data-a="use" data-id="${sel}">${P.cloak === sel ? '脫下' : '穿上'}</button>`)
      const detail = CHARMS[sel] && previewCharm(w) ? `裝上後：${esc(npcText(CHARMS[sel].text))}。${charmLocked}` : desc(sel)
      det = `<b>${esc(it.name)}</b>　×${P.inv[sel]}${sellable(P).includes(sel) ? `<small>商會收購價 ${it.sell} 金</small>` : ''}<p>${detail}</p>${acts.join(' ')}`
    }
    panel.innerHTML =
      head('背包') +
      `<div class="body"><div class="bag"><div class="eq">` +
      `<div class="slot"><h4>武器</h4><b>${esc(w.name)}</b>　${tierName(w.t)}<small>${dmgText(w)}</small></div>` +
      `<div class="slot"><h4>獸飾</h4>${charm}</div>` +
      `<div class="slot"><h4>披肩</h4>${ck}</div>` +
      `<div class="sum">造成的傷害 ×${G.dmg.toFixed(2)}<br>重擊 ×${G.heavy.toFixed(2)}　暴擊率 +${Math.round(G.crit * 100)}%<br>體力消耗 ×${G.act.toFixed(2)}　減傷 ${Math.round(G.dr * 100)}%</div>` +
      // 12-16 製作人：背包介面很不滿意 → 改成 MMORPG 常見的固定格子（至少 6×5 格），空格也畫出來，一眼看得出容量
      `</div><div><div class="grid slots">${cells}${'<i class="cell blank"></i>'.repeat(Math.max(0, 30 - ids.length))}</div>${ids.length ? '' : '<p class="empty">背包是空的。擊敗野獸有機會獲得毛皮、獠牙或獸肉。</p>'}<div class="det">${det}</div></div></div>` +
      `<p class="note">${healKey() === '—' ? '在背包選擇回復道具，點「使用」。' : `按 ${esc(healKey())} 使用回復道具，交戰時優先喝速效藥水，脫戰後優先吃獸肉。`}到費瑞商會找卡斯帕賣素材，到鐵匠鋪找布洛克整備武器，到藥草屋找瑟琳買藥水。</p></div>`
  }

  // 12-15 晚 當前裝備：武器（階級條）、獸飾、披肩（防具），下方是裝備加成總計；資料同背包左欄（inv.weapon()、inv.P.cloak、inv.gear）
  function renderEquip() {
    const w = inv.weapon(),
      P = inv.P,
      G = inv.gear
    const bar = (t) => `<div class="tier">${Array.from({ length: TIER_MAX }, (_, i) => `<span class="${i < t ? 'on' : ''}">${esc(TIERS[i + 1].name)}</span>`).join('')}</div>`
    const none = (t) => `<span class="gl none">${t}</span>`
    const charmOn = w.t >= CHARM_TIER
    const charm = w.c
      ? `${glyph(w.c)}<div><h4>獸飾</h4><b>${esc(ITEMS[w.c].name)}</b><small>${esc(npcText(CHARMS[w.c].text))}</small></div>`
      : `${none('飾')}<div><h4>獸飾</h4><b>${charmOn ? '空著' : '未開放'}</b><small>${charmOn ? '找鐵匠鋪的布洛克製作、裝上' : '武器整備到二階「鑲牙」就有獸飾格'}</small></div>`
    const mine = ALL_SWORDS.filter(s => inv.owns(s.id))
    const choices = mine.length > 1 ? mine.map(s => {
      const sw = inv.weapon(s.id)
      return `<button data-a="equipSword" data-id="${s.id}" ${P.style === s.id ? 'disabled' : ''} title="${esc(tierName(sw.t) + '，' + dmgText(sw))}">${s.name}${P.style === s.id ? ' ✓' : ''}</button>`
    }).join(' ') : ''
    // 主武器、副武器各一格，不能放同一把（選另一格那把就兩格對調）
    const slots = arms ? arms.slot : ['sw', '']
    const mineKinds = ['sw', ...EXTRA.filter((k) => inv.ownsKind?.(k))]
    const armSlot = (k, i) => {
      const x = k ? inv.weapon(k === 'sw' ? P.style : k) : null
      const pick = mineKinds.length > 1 ? mineKinds.filter((q) => q !== k).map((q) => `<button data-a="putArm" data-i="${i}" data-id="${q}">${KINDS[q].name}</button>`).join(' ') + (i && k ? ` <button data-a="putArm" data-i="1" data-id="">拿下</button>` : '') : ''
      const title = `${i ? '副武器' : '主武器'}${arms && slots[1] && arms.on === i ? '（手上）' : ''}`
      return x
        ? `<div class="slot">${armGlyph(k === 'sw' ? P.style : k)}<div><h4>${title}</h4><b>${esc(x.name)}</b>　${tierName(x.t)}<small>${dmgText(x)}</small>${k === 'sw' ? choices : ''}${pick ? `<div class="arms">換成：${pick}</div>` : ''}</div>${bar(x.t)}</div>`
        : `<div class="slot">${none('副')}<div><h4>副武器</h4><b>空著</b><small>${mineKinds.length > 1 ? '裝上後，戰鬥中可以直接切換' : '到鐵匠鋪買一把，戰鬥中可以直接切換'}</small>${pick ? `<div class="arms">裝上：${pick}</div>` : ''}</div></div>`
    }
    const ck = P.cloak
      ? `${glyph(P.cloak)}<div><h4>披肩（防具）</h4><b>${esc(ITEMS[P.cloak].name)}</b><small>受到的傷害 −${Math.round(CLOAKS[P.cloak].dr * 100)}%</small></div>`
      : `${none('披')}<div><h4>披肩（防具）</h4><b>未穿戴</b><small>${cloakHint()}</small></div>`
    panel.innerHTML =
      head('當前裝備') +
      `<div class="body"><div class="eqv">` +
      armSlot(slots[0], 0) + armSlot(slots[1], 1) +
      `<div class="slot${w.c || charmOn ? '' : ' off'}">${charm}</div>` +
      `<div class="slot">${ck}</div></div>` +
      `<div class="eqs"><span>造成的傷害<b>×${G.dmg.toFixed(2)}</b></span><span>重擊<b>×${G.heavy.toFixed(2)}</b></span><span>暴擊率<b>+${Math.round(G.crit * 100)}%</b></span><span>體力消耗<b>×${G.act.toFixed(2)}</b></span><span>減傷<b>${Math.round(G.dr * 100)}%</b></span></div>` +
      `<div class="eqb"><button data-a="toBag">開啟背包${touch() ? '' : keyHint(bagKey())}</button></div>` +
      `<p class="note">找鐵匠鋪的布洛克整備武器。試玩版開放到二階「鑲牙」。${touch() ? '' : `按 ${equipKey() === '—' ? '' : esc(equipKey()) + ' 或 '}Esc 關閉。`}</p></div>`
  }

  function renderShop() {
    const rows = (SHOPS[npc] || [])
      .map((id) => {
        const it = ITEMS[id],
          own = inv.count(id),
          full = inv.room(id) < 1,
          poor = inv.P.gold < it.buy
        return `<div class="row">${glyph(id)}<div><b>${esc(it.name)}</b>${own ? `　×${own}` : ''}<small>${desc(id)}</small></div><div class="bt"><button class="go" data-a="buy" data-id="${id}" ${full || poor ? 'disabled' : ''} title="${poor ? '金幣不夠' : ''}">${full ? (it.once ? '已擁有' : '背包已滿') : `購買　${it.buy} 金`}</button></div></div>`
      })
      .join('')
    panel.innerHTML = head(ROLES[npc].title) + (line ? `<p class="say">${esc(line)}</p>` : '') + `<div class="body">${rows}</div>`
  }

  // 傳送卷軸：已走到過的地點（沒去過的灰掉）
  function renderTp() {
    const L = tp ? tp.list() : [],
      why = tp ? tp.why() : '',
      n = inv.count('tpscroll')
    const rows = L.map(
      (w) =>
        `<div class="row${w.on ? '' : ' off'}">${glyph('tpscroll')}<div><b>${esc(w.on ? w.name : '？？？')}</b><small>${w.on ? '曾經到過' : '還沒去過'}</small></div><div class="bt"><button class="go" data-a="tpGo" data-id="${esc(w.id)}" ${w.on && !why && n > 0 ? '' : 'disabled'}>傳送</button></div></div>`
    ).join('')
    panel.innerHTML =
      head('傳送卷軸　×' + n) +
      `<div class="body">${why ? `<p class="why">${esc(why)}</p>` : ''}${rows}<p class="note">選擇地點後需施放 1.5 秒。移動、閃避、出招、受擊或進入交戰都會中斷傳送，不消耗卷軸。</p><button data-a="back">回背包</button></div>`
  }

  function renderSell() {
    const ids = sellable(inv.P)
    const rows = ids
      .map((id) => {
        const it = ITEMS[id],
          n = inv.count(id)
        return `<div class="row">${glyph(id)}<div><b>${esc(it.name)}</b>　×${n}<small>${desc(id)}</small></div><div class="bt"><button data-a="sell" data-id="${id}">賣 1 個　+${it.sell} 金</button><button class="go" data-a="sellAll" data-id="${id}">全賣　+${it.sell * n} 金</button></div></div>`
      })
      .join('')
    panel.innerHTML =
      head(ROLES[npc].title) +
      (line ? `<p class="say">${esc(line)}</p>` : '') +
      `<div class="body">${rows || '<p class="empty">背包裡沒有可以賣的素材。擊敗野獸有機會獲得毛皮、獠牙或獸肉。</p>'}<p class="note">商會收購野獸素材和獸肉，不收藥水、獸飾和戰利品。</p></div>`
  }

  function matsHtml(rows) {
    return `<div class="mats">${rows.map(([, name, need, have]) => `<span class="${have >= need ? 'ok' : 'no'}">${esc(name)} ${have}/${need}</span>`).join('')}</div>`
  }
  function purchaseRows() {
    const swords = SWORDS.map(s => {
      const own = inv.owns(s.id)
      return `<div class="row">${swordGlyph(s)}
        <div><b>單手劍・${s.name}</b><small>劍身傷害 +${pct(s.base)}%（原劍 +0%），限購一把，買來是零階</small></div>
        <div class="bt"><button class="go" data-a="buySword" data-id="${s.id}" ${own || inv.P.gold < s.price ? 'disabled' : ''}>${own ? '已擁有' : '購買　' + s.price + ' 金'}</button></div></div>`
    }).join('')
    const others = EXTRA.map((k) => {
      const x = KINDS[k], own = inv.ownsKind(k)
      return `<div class="row${x.ready ? '' : ' off'}">${armGlyph(k)}
        <div><b>${x.name}</b><small>${esc(x.note)}${x.ready ? '限購一把，買來是零階' : '還在打造，之後開賣'}</small></div>
        <div class="bt"><button class="go" data-a="buyArm" data-id="${k}" ${own || !x.ready || inv.P.gold < x.price ? 'disabled' : ''}>${own ? '已擁有' : x.ready ? '購買　' + x.price + ' 金' : '製作中'}</button></div></div>`
    }).join('')
    const id = 'cloak_wolf', K = CLOAKS[id], why = inv.cloakCheck(id)
    const mats = matsHtml(inv.matRows(K.mats))
    const wolf = `<div class="row">${glyph(id)}<div><b>${ITEMS[id].name}</b>　建議 Lv.${K.lv}<small>減傷 ${Math.round(K.dr * 100)}%・狼皮短肩披外觀</small>${mats}<small>${why || '訂做後自動穿上'}</small></div>
      <div class="bt"><button class="go" data-a="makeCloak" data-id="${id}" ${why ? 'disabled' : ''}>訂做　${K.fee} 金</button></div></div>`
    const later = ['cloak_bear', 'cloak_tiger'].map(k =>
      `<div class="row">${glyph(k)}<div><b>${ITEMS[k].name}</b><small>${k === 'cloak_bear' ? '需要熊皮與狼皮' : '需要虎皮與熊皮'}（第三幕開放）</small></div><button disabled>未開放</button></div>`).join('')
    // 12-17 試玩版開放二階：鐵礦石在這裡買；也賣礦鎬（買一次就夠），帶著到伯恩溪谷崖邊的鐵礦脈自己敲（mining.mjs）
    const ore = (SHOPS.brock || []).map(oid => {
      const it = ITEMS[oid], own = inv.count(oid), full = inv.room(oid) < 1, poor = inv.P.gold < it.buy
      return `<div class="row">${glyph(oid)}<div><b>${esc(it.name)}</b>${own ? `　×${own}` : ''}<small>${desc(oid)}</small></div><div class="bt"><button class="go" data-a="buy" data-id="${oid}" ${full || poor ? 'disabled' : ''} title="${poor ? '金幣不夠' : ''}">${full ? (it.once ? '已擁有' : '背包已滿') : `購買　${it.buy} 金`}</button></div></div>`
    }).join('')
    return `<p class="note">${swordNote}購買後在「當前裝備」${equipHint()}換上。</p>${swords}${others}${ore}${wolf}${later}`
  }
  // 熔掉不用的劍：列出拿在手上以外的劍，預覽返還的素材
  function meltRows() {
    const list = ALL_SWORDS.filter(s => inv.owns(s.id) && s.id !== inv.P.style)
    if (!list.length) return ''
    return '<p class="note"><b>熔掉不用的劍</b>（每種素材隨機返還這把用掉的 10%～50%，無條件捨去、每種至少 1 個；工錢不退）</p>' + list.map(s => {
      const sw = inv.weapon(s.id), back = inv.meltBack(s.id), why = inv.meltCheck(s.id)
      const items = Object.keys(back).map(k => `${esc(ITEMS[k].name)} ×${back[k][0] === back[k][1] ? back[k][0] : back[k][0] + '～' + back[k][1]}`)
      if (sw.c) items.push(esc(ITEMS[sw.c].name) + '（拆下）')
      return `<div class="row">${swordGlyph(s)}<div><b>${esc(sw.name)}</b>　${tierName(sw.t)}<small>${why ? esc(why) : items.length ? '可能拿回：' + items.join('、') : '沒有整備過，沒有素材可以還'}。熔掉後這把劍就沒有了。</small></div><div class="bt"><button class="${meltAsk === s.id ? 'go' : ''}" data-a="melt" data-id="${s.id}" ${why ? 'disabled' : ''} title="${esc(why)}">${meltAsk === s.id ? '確定熔掉' : '熔掉'}</button></div></div>`
    }).join('')
  }
  function renderForge() {
    const w = inv.weapon()
    let body = ''
    if (tab === 'purchase') body = purchaseRows()
    else if (tab === 'tier') {
      const I = inv.upgradeInfo()
      const bar = Array.from({ length: TIER_MAX }, (_, i) => `<span class="${i < w.t ? 'on' : ''}">${TIERS[i + 1].name}</span>`).join('')
      body = `<div class="row">${armGlyph(w.kind || inv.P.style)}<div><b>${esc(w.name)}</b>　${tierName(w.t)}<small>目前${dmgText(w)}</small></div><div></div></div><div class="tier">${bar}</div>`
      if (I.max) body += '<p class="empty">已經整備到最高階了。</p>'
      else if (w.t >= inv.DEMO_TIER) body += '<p class="empty">這把已經整備到試玩版的上限。</p>'
      else {
        const show = I.show.length ? `<div class="mats">要出示（不消耗）：${I.show.map(([, n, ok]) => `<span class="${ok ? 'ok' : 'no'}">${esc(n)}</span>`).join('')}</div>` : ''
        body += `<div class="det"><b>下一階：${tierName(I.tier)}</b>　${dmgText({ base:w.base, dmg:I.dmg, total:(1+w.base)*(1+I.dmg)-1 })}${I.slot ? '，開獸飾格' : ''}<p>工錢 ${I.fee} 金${I.half ? '（這一階做過，素材減半）' : ''}</p>${matsHtml(I.mats)}${show}<p>${I.why ? `<span class="why">${esc(I.why)}</span>` : ''}</p><button class="go" data-a="upgrade" ${I.why ? 'disabled' : ''}>整備（${I.fee} 金）</button></div>`
      }
      if (w.t < inv.DEMO_TIER) body += `<p class="note">整備必定成功。${arms?.other() ? '整備的是手上這把，要整備另一把先換到手上。' : ''}${swordNote}</p>`
      body += meltRows()
    } else {
      const slotOk = w.t >= CHARM_TIER
      const terms = previewCharm(w)
        ? `每件製作費 ${CHARM_FEE.make} 金。${charmLocked}`
        : `獸飾：製作 ${CHARM_FEE.make} 金、裝上免費、拆下 ${CHARM_FEE.move} 金。`
      body = `<p class="note" style="margin-top:0">${terms}武器二階「鑲牙」起才有獸飾格。目前：${w.c ? esc(ITEMS[w.c].name) + `　<button data-a="unset">拆下（${CHARM_FEE.move} 金）</button>` : slotOk ? '空著' : '還沒有獸飾格'}</p>`
      body += CHARM_IDS.map((id) => {
        const K = CHARMS[id],
          why = inv.charmCheck(id),
          setWhy = inv.setCharmCheck(id),
          have = inv.count(id)
        return `<div class="row">${glyph(id)}<div><b>${esc(ITEMS[id].name)}</b>${have ? `　×${have}` : ''}<small>${esc(npcText(K.text))}</small>${matsHtml(inv.matRows(K.mats))}</div><div class="bt"><button data-a="make" data-id="${id}" ${why ? 'disabled' : ''} title="${esc(why)}">製作　${CHARM_FEE.make} 金</button><button class="go" data-a="set" data-id="${id}" ${setWhy ? 'disabled' : ''} title="${esc(setWhy)}">裝上</button></div></div>`
      }).join('')
    }
    // 購劍回饋沿用鐵匠說話的位置，避免左上角訊息遮住生命、體力。
    const message = tab === 'purchase' && receipt || line
    panel.innerHTML =
      head(ROLES.brock.title) +
      (message ? `<p class="say">${esc(message)}</p>` : '') +
      `<nav><button data-tab="tier" class="${tab === 'tier' ? 'on' : ''}">整備武器</button><button data-tab="charm" class="${tab === 'charm' ? 'on' : ''}">獸飾</button><button data-tab="purchase" class="${tab === 'purchase' ? 'on' : ''}">購買裝備</button></nav><div class="body">${body}<p class="note">試玩版開放到二階「鑲牙」（含獸飾格），三階以上在正式版開放。鐵礦石可以在「購買裝備」買。</p></div>`
  }

  function render() {
    hideTip()
    hud()
    if (panel.hidden) return
    const sc = panel.querySelector('.body'),
      top = sc ? sc.scrollTop : 0
    if (mode === 'bag') renderBag()
    else if (mode === 'shop') renderShop()
    else if (mode === 'sell') renderSell()
    else if (mode === 'forge') renderForge()
    else if (mode === 'tp') renderTp()
    else if (mode === 'equip') renderEquip()
    const b2 = panel.querySelector('.body')
    if (b2) b2.scrollTop = top
  }

  let openEv = null // 開面板的那一個按鍵事件（同一事件不再拿來關）
  function open(m, id) {
    const was = !panel.hidden
    openEv = window.event || null
    mode = m
    npc = id || ''
    panel.classList.toggle('npc', !!npc) // 12-17：跟 NPC 交易時面板靠右，左半邊留給拉近的 NPC
    panel.classList.toggle('bag', m === 'bag') // 12-20：背包開著時快捷列浮在上方，可直接拖道具上去
    receipt = meltAsk = ''
    line = id ? talkLine(id) || '' : ''
    if (m === 'forge') tab = 'tier'
    panel.hidden = false
    render()
    if (!was) onModal(true)
  }
  function close(later) {
    hideTip()
    if (panel.hidden) return
    panel.hidden = true
    mode = ''
    // 用按鍵關的：等這個按鍵事件跑完才放開遊戲輸入（免得同一下 Esc 又打開遊戲選單）
    if (later) setTimeout(() => panel.hidden && onModal(false), 0)
    else onModal(false)
  }
  // 開關切換：同一下按鍵可能同時觸發按鍵處理與 rc:open-* 事件，150 毫秒內只算一次
  // 12-17 T129 P2：只擋同一個動作的重複觸發；I 接 E 不同動作要立刻切換
  const lastT = {}
  function soon(kind = '') {
    const t = performance.now()
    if (t - (lastT[kind] ?? -1e9) < 150) return true
    lastT[kind] = t
    return false
  }
  // 能力值面板（地圖 #chPanel）開著：先關掉它（有未確認的加點會先問，回傳 false 就不開）
  function charOff() {
    const ui = window.__ui
    return !(ui && ui.charOn && ui.charOn()) || ui.charClose()
  }
  function toggleBag() {
    if (soon('toggleBag')) return
    if (!panel.hidden && (mode === 'bag' || mode === 'tp')) return close()
    if (!panel.hidden && mode === 'equip') {
      mode = 'bag'
      return render()
    }
    if (!charOff()) return
    if (panel.hidden && window.RC_MODAL) return // 其他對話開著時不疊開
    open('bag')
  }
  function toggleEquip() {
    if (soon('toggleEquip')) return
    if (!panel.hidden && mode === 'equip') return close()
    if (!panel.hidden && (mode === 'bag' || mode === 'tp')) {
      mode = 'equip'
      return render()
    }
    if (!charOff()) return
    if (panel.hidden && window.RC_MODAL) return
    open('equip')
  }
  const onBagEv = e => { e.preventDefault(); toggleBag() },
    onEquipEv = e => { e.preventDefault(); toggleEquip() }
  window.addEventListener('rc:open-bag', onBagEv)
  window.addEventListener('rc:open-equip', onEquipEv)
  // NPC 職能：有就開面板，回傳 true
  function talk(id) {
    const R = ROLES[id]
    if (!R) return false
    open(R.kind, id)
    return true
  }

  // 12-20 製作人：背包裡的回復道具、傳送卷軸可以直接拖到快捷列；沒拖動就照舊是點選
  panel.addEventListener('pointerdown', (e) => {
    if (mode !== 'bag' || e.button !== 0) return
    const id = e.target.closest?.('.cell[data-sel]')?.dataset.sel
    const it = id && ITEMS[id]
    if (it && (it.heal || it.regen || it.tp)) window.__hbDrag?.(e, { t: 'it', id })
  })
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    const a = b.dataset.a,
      id = b.dataset.id
    if (a !== 'melt') meltAsk = ''
    if (b.dataset.tab) {
      tab = b.dataset.tab
      return render()
    }
    if (b.dataset.sel) {
      sel = b.dataset.sel === sel ? '' : b.dataset.sel
      return render()
    }
    if (a === 'close') return close()
    // 12-16 晚 製作人：傳送卷軸改成開大地圖點亮區傳送
    if (a === 'tpPick' && tp && tp.openMap) {
      close()
      tp.openMap()
      return
    }
    if (a === 'tpPick' || a === 'back' || a === 'toBag') {
      mode = a === 'tpPick' ? 'tp' : 'bag'
      return render()
    }
    if (a === 'tpGo') {
      if (!tp || tp.why()) return render()
      close()
      tp.start(id)
      return
    }
    if (a === 'learnOrb' && ITEMS[id]?.teaches) learnAndPlace?.(ITEMS[id].teaches)
    else if (a === 'use') inv.use(id, hp01())
    else if (a === 'makeCloak') inv.makeCloak(id)
    else if (a === 'buySword') inv.buySword(id)
    else if (a === 'equipSword') inv.equipSword(id)
    else if (a === 'buyArm') inv.buyWeapon(id)
    else if (a === 'putArm') putArm(+b.dataset.i, id)
    else if (a === 'melt') {
      if (meltAsk === id) { meltAsk = ''; inv.melt(id) } else meltAsk = id
    }
    else if (a === 'buy') inv.buy(id)
    else if (a === 'sell') inv.sell(id, false)
    else if (a === 'sellAll') inv.sell(id, true)
    else if (a === 'upgrade') inv.upgrade()
    else if (a === 'make') inv.makeCharm(id)
    else if (a === 'set') inv.setCharm(id)
    else if (a === 'unset') inv.removeCharm()
    render()
  })
  goldEl.addEventListener('click', toggleBag)
  // Esc 關面板（攔在最前面，不讓遊戲選單同時打開）
  function keydown(e) {
    if (panel.hidden || e === openEv || e.repeat) return
    const pk = panelKey(e) || e.code   // 和開窗一致：Alt 組合鍵有綁定才用組合鍵，否則退回單鍵
    const bagK = (mode === 'bag' || mode === 'tp' || mode === 'equip') && isBagKey(pk),
      eqK = (mode === 'bag' || mode === 'tp' || mode === 'equip') && isEquipKey(pk)
    if (e.code !== 'Escape' && !bagK && !eqK) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.code === 'Escape') return close(true)
    if (soon(bagK ? 'toggleBag' : 'toggleEquip')) return
    // 背包與裝備互切；按自己的鍵就關
    if ((bagK && mode === 'equip') || (eqK && mode !== 'equip')) {
      mode = bagK ? 'bag' : 'equip'
      return render()
    }
    close(true)
  }
  window.addEventListener('keydown', keydown, true)
  // 冷卻倒數：面板開著且選到回復道具時每秒更新一次
  // 面板開著時，別的程式（例如創角轉場結束）把 RC_MODAL 清掉了，就再設回去，免得遊戲按鍵穿過面板
  // 速效藥水單獨計時，治療藥水與獸肉共用冷卻。
  const cooldown = () => sel === 'qpot' ? inv.qLeft() : inv.potLeft()
  let cdN = 0,
    cdWas = false
  const cdT = setInterval(() => {
    if (panel.hidden) return
    if (!window.RC_MODAL) onModal(true)
    if (++cdN % 4) return
    // 玩家可能剛揮完劍就開店，脫戰時原地更新訂做按鈕。
    if (mode === 'forge' && tab === 'purchase') {
      const button = panel.querySelector('[data-a="makeCloak"]')
      if (button && button.disabled !== !!inv.cloakCheck('cloak_wolf')) render()
    }
    // 冷卻倒數：每秒重畫；倒數到零那一次也要重畫（按鈕恢復可用）
    const cd = cooldown() > 0
    if (mode === 'bag' && sel && (cd || cdWas)) render()
    cdWas = cd
  }, 250)
  const off = inv.on((t, m) => {
    if (t === 'msg' && m.kind === 'sword' && mode === 'forge') receipt = m.text
    else if (t === 'msg') feedLine(m.text, m.kind === 'toast' ? 'warn' : '')
    else render()
  })
  hud()
  return {
    open,
    close,
    // 12-17：跟 NPC 交易時（鐵匠、商店），遊戲用這個判斷要不要拉近對話鏡頭
    get npc() {
      return panel.hidden ? '' : npc
    },
    toggleBag,
    toggleEquip,
    talk,
    feed: feedLine,
    // 施放進度條：frac＝0–1；null＝收起
    castBar(text, frac) {
      if (frac == null) {
        castEl.hidden = true
        return
      }
      castEl.hidden = false
      castEl.firstChild.textContent = text
      castEl.querySelector('b').style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'
    },
    render,
    isOpen: () => !panel.hidden,
    mode: () => (panel.hidden ? '' : mode),
    el: panel,
    dispose() {
      off()
      clearInterval(cdT)
      window.removeEventListener('keydown', keydown, true)
      window.removeEventListener('rc:open-bag', onBagEv)
      window.removeEventListener('rc:open-equip', onEquipEv)
      hideTip()
      window.removeEventListener('blur', hideTip)
      window.removeEventListener('resize', hideTip)
      wrap.remove()
      st.remove()
    },
  }
}
