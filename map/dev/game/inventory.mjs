// 12-15 試玩版：背包、金幣、裝備欄（武器階級、獸飾、披肩）、回復道具、買賣。
// 規則與數值一律照遊戲本體：物品 js/core.js ITEMS（含 data06.js 的 ITEMS06）、整備／獸飾／披肩 js/arsenal.js（直接呼叫）、
// 買賣 js/game.js buy／sell、喝藥 js/game.js useItem＋drinkDone（POTION／MEAT）、倒下掉金幣 js/game.js die（3%、5 分鐘內不重複、錢袋 15 分鐘）。
// 存在 localStorage rc_inv（雲端存檔會帶走所有 rc_ 鍵）。不碰 DOM，可在 node 測試。
import { ITEMS, POTION, MEAT, clamp } from '../../../js/core.js'
import * as Ars from '../../../js/arsenal.js'
import { ORIGINAL, SWORDS, ALL_SWORDS, swordStyle, MELT_MIN, MELT_MAX } from './sword_styles.mjs'
import { KINDS, EXTRA } from './weapon_swap.mjs'
import { pieces, readSlots, readOwned } from './cosmetics.mjs'
import { DR_CAP } from '../../../js/data06.js'
import { ledgerHas, ledgerPrep, ledgerConfirm, ledgerDrop, ledgerFix, keepReceipts, dueList, dueAdd, dueDone } from './ledger.mjs'

export const KEY = 'rc_inv'
export const WP = 0 // 原劍：本體 WEAPONS[0]（單手劍；新地圖沒有盾，顯示名用「單手劍」）。青鋼、赤銅各占武器架一格（sword_styles.mjs wp）
export const WP_NAME = '單手劍'
// 本體 NPC 名字 → 新地圖 NPC（本體的鐵匠布蘿娜＝布洛克、獵人哈根做披肩）
export const npcText = (t) => String(t || '').replace(/布蘿娜|哈根/g, '布洛克').replace(/重攻擊/g, '重擊').replace(/鍛造素材/g, '整備素材')
// 12-15 試玩版新道具：傳送卷軸（製作人 12-15 決定；本體沒有這個道具，只加在地圖試玩版，不改 js/core.js）。
// 瑟琳的藥草屋賣，30 金、可堆疊；在背包裡使用 → 選一個走到過的傳送點（dev/game/waypoints.mjs）→ 施放 1.5 秒後傳送、扣一張。商會不收（沒有 sell）。
if (!ITEMS.tpscroll) ITEMS.tpscroll = { name: '傳送卷軸', glyph: '傳', color: '#8fb3d9', desc: '點選大地圖亮區，施放 1.5 秒後傳送到附近的安全陸地。交戰中無法使用。移動、閃避、出招、受擊或進入交戰都會中斷傳送，不消耗卷軸。', buy: 30, tp: 1 }
// 0.17 Astra 審查 1：隱藏任務、支線的道具也在這裡登記。背包讀檔只收已登記的道具，原本由 hidden_game.mjs 晚於背包登記，
//   重開後專屬天賦球、空白信紙會被當成不認識的道具丟掉。在背包模組載入時就登記（act_stats.mjs 也先 import 這裡），與模組載入順序無關。
//   hidden_game.mjs 保留同樣的 if (!ITEMS.x) 防呆，誰先載入都是同一份資料。
if (!ITEMS.blank_letter) ITEMS.blank_letter = { name: '空白信紙', glyph: '箋', color: '#efe6cf', desc: '沒有字的信紙。伊蓮說，有人會買來寄給不在的人。', buy: 5, max: 9 }
// 開球前保留驚喜，招名及效果只在學會後的技能窗顯示。
export const CRANES_DESC = '在背包使用後學會一招技能，消耗這顆天賦球。'
if (!ITEMS.orb_thousand_cranes) ITEMS.orb_thousand_cranes = { name: '封存的天賦球', glyph: '球', teaches: 'thousand_cranes', color: '#f3e7b0', desc: CRANES_DESC, max: 1 }
// 12-16 晚 製作人：回血道具被怪打到會中斷 → 分成兩種（試玩版數值，地圖這邊定，不改 js/core.js）：
//   速效藥水 qpot：按下立刻回 25% 生命，不會被打斷，冷卻 10 秒（和治療藥水各算各的冷卻，可以接著喝）。
//   治療藥水 potion：喝 1 秒（被打中斷、藥不扣），喝完 10 秒內慢慢回 60% 生命（回復中挨打不中斷），冷卻 15 秒。
export const QUICK = { heal: 0.25, cd: 10 }
export const SLOW = { use: 1.0, heal: 0.6, dur: 10, cd: 15 }
if (!ITEMS.qpot) ITEMS.qpot = { name: '速效藥水', glyph: '劑', color: '#ff8a7a', heal: 0.25, desc: `立即回復生命上限的 ${Math.round(QUICK.heal * 100)}%，不會被打斷。冷卻 ${QUICK.cd} 秒，與治療藥水分開計算。`, buy: 20, sell: 6 }
if (ITEMS.potion) ITEMS.potion = Object.assign({}, ITEMS.potion, { desc: `喝藥需 ${SLOW.use} 秒，受擊或閃避會中斷，不消耗藥水。喝完後 ${SLOW.dur} 秒內回復生命上限的 ${Math.round(SLOW.heal * 100)}%。冷卻 ${SLOW.cd} 秒，與獸肉共用冷卻。` })
// 試玩版的獸肉回復生命，與治療藥水共用冷卻。背包和技能窗共用這份說明。
if (ITEMS.meat) ITEMS.meat = { ...ITEMS.meat, desc: `進食需 ${POTION.use} 秒，吃完後 ${MEAT.dur} 秒內回復生命上限的 ${Math.round(MEAT.heal * 100)}%。受擊會中斷回復。冷卻 ${MEAT.cd} 秒，與治療藥水共用冷卻。` }
// 商店：本體 data06.js SHOP.merchant 賣的東西裡，第一幕用得到的只有治療藥水（礦鎬、食譜沒有對應的採集與料理系統）；另加試玩版的傳送卷軸
// 12-17 製作人：試玩版開放二階整備，鐵匠布洛克直接賣鐵礦石（本體鐵礦只能用礦鎬敲）。有 buy 的道具商會不收，不會一買一賣套利
export const ORE_PRICE = 15
if (ITEMS.ore_iron) ITEMS.ore_iron = { ...ITEMS.ore_iron, buy: ORE_PRICE, desc: '整備二階「鑲牙」要用。布洛克的鐵匠鋪有賣；帶礦鎬到伯恩溪谷崖邊的鐵礦脈也敲得到。' }
// 12-17 製作人 C2-B：鐵礦第二個來源＝野外礦脈＋礦鎬（dev/game/mining.mjs）。礦鎬照本體 80 金、買一次就夠（once、max 1），布洛克賣
if (ITEMS.pickaxe) ITEMS.pickaxe = { ...ITEMS.pickaxe, desc: '敲伯恩溪谷崖邊的鐵礦脈用（梅朵原西緣、薩洛坡各一處）。不會壞，買一次就夠。' }
export const SHOPS = { selene: ['qpot', 'potion', 'tpscroll'], brock: ['ore_iron', 'pickaxe'] }
// 本體 game.js room：有 max 的道具有攜帶上限
export const room = (P, id) => Math.max(0, ((ITEMS[id] && ITEMS[id].max) || 9999) - (P.inv[id] || 0))
// 本體 ui.js renderShop：可賣＝有 sell、背包裡有、不是商店賣的東西
export const sellable = (P) => Object.keys(P.inv).filter((id) => ITEMS[id] && ITEMS[id].sell && P.inv[id] > 0 && !ITEMS[id].buy)

const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d)

export function createInventory({ store = globalThis.localStorage, key = KEY, ledger = '', now = () => Date.now(), rand = Math.random, heal = null, inCombat = () => false, gear = null, onCosmetics = () => {}, cosmeticDemo = false, canGrantCosmetic = () => false, hand = () => 'sw', current = () => true, canWear = () => true, onStyle = () => {}, sfx = () => {} } = {}) {
  const P = { gold: 0, inv: {}, wps: {}, td: 0, cloak: '', lastDeath: 0, bag: null, potCd: 0, qCd: 0, rcpt: [] }
  const subs = new Set()
  const msgs = [] // 最近的訊息（toast／loot），介面拿去顯示
  const say = (kind, text, icons) => {
    msgs.push({ kind, text: npcText(text), icons: icons || null })
    if (msgs.length > 20) msgs.shift()
    for (const f of subs) f('msg', msgs[msgs.length - 1])
  }
  const changed = () => {
    applyGear()
    save()
    for (const f of subs) f('change')
  }
  const done = (ok) => {
    if (ok) changed()
    return ok
  }
  const take = (id, n = 1) => {
    P.inv[id] = (P.inv[id] || 0) - n
    if (P.inv[id] <= 0) delete P.inv[id]
  }
  const addItem = (id, n = 1) => {
    if (!ITEMS[id]) return 0
    n = Math.min(n, room(P, id))
    if (n <= 0) return 0
    P.inv[id] = (P.inv[id] || 0) + n
    return n
  }
  // arsenal.js 用的環境（本體 game.js 的 ctx 裡它會用到的部分）
  const me = { trial: null, alive: true, swim: false, drink: null, atk: null, cast: null, dodge: null, rush: null, x: 0, z: 0, get combat() { return !!inCombat() } }
  const ctx = {
    P,
    me,
    ITEMS,
    ui: { toast: (t) => say('toast', t), sfx: (k) => sfx(k), loot: (t, ic) => say('loot', t, ic), log: (t) => say('log', t) },
    take,
    addItem,
    save: () => changed(),
    refresh: () => applyGear(),
    quest: () => {},
    lookWp: () => cur(),
    setWp: () => {},
    busy: (k, t, txt, fn) => fn(),
    applyLook: () => {},
  }
  const racks = ALL_SWORDS.map(s => ({ name: s.wp ? WP_NAME + '・' + s.name : WP_NAME }))
  for (const k of EXTRA) racks[KINDS[k].wp] = { name: KINDS[k].name }
  // 手上那把：單手劍看款式，其他種類看 weapon_swap.mjs。整備、獸飾、傷害都照手上那把算
  const held = () => KINDS[hand()]?.wp ? hand() : 'sw'
  function cur() { const k = held(); return k === 'sw' ? swordStyle(P.style).wp : KINDS[k].wp }
  Ars.init(ctx, racks, [0, 0])
  // 擁有的劍＝武器架上有的那幾格（原劍以外，背包顯示用）
  const syncSwords = () => { P.swords = SWORDS.filter(s => Ars.has(s.wp)).map(s => s.id) }

  // 本體 game.js recalc6 的匯總（這裡只有 arsenal 的來源：武器階級、獸飾、披肩）
  const G = gear || { dmg: 1, heavy: 1, crit: 0, act: 1, dr: 0 }
  function applyGear() {
    const m = { hp: 0, st: 0, mp: 0, mpRegen: 0, stRegen: 0, dmg: 1, heavy: 0, act: 0, crit: 0, dr: 0, guard: 0, loot: 0, ooc: 0, steady: 0, enCost: 1 }
    Ars.mods(m)
    G.dmg = m.dmg * (1 + (held() === 'sw' ? swordStyle(P.style).base : KINDS[held()].base))
    G.heavy = 1 + m.heavy
    G.act = Math.max(0.5, 1 + m.act)
    G.crit = m.crit
    G.dr = clamp(m.dr, 0, DR_CAP)
  }

  // 示範穿戴與正式紀錄分開。撿物、鍛造等其他背包寫入也不會保存試戴。
  // 持有與穿戴以私有資料為準。公開的 P 只供面板讀取，不接受外部回寫。
  let savedSlots, slots, ownedIds
  Object.defineProperties(P, {
    ownedCosmetics: { enumerable: true, get: () => [...ownedIds] },
    cosmetics: { enumerable: true, get: () => ({...slots}) },
  })
  // rcpt：12-21 委託交件的收據（最近 20 張），同一張收據只會入帳一次
  const payload = () => JSON.stringify({ v: 2, cosmetics: savedSlots, ownedCosmetics: ownedIds, gold: P.gold, inv: P.inv, h6: Ars.save(), swords: P.swords, style: P.style, ld: P.lastDeath, bag: P.bag, ...(P.rcpt.length ? { rcpt: P.rcpt } : {}) })
  function save() {
    if (!store) return false
    try {
      store.setItem(key, payload())
      return true
    } catch (e) { return false }
  }
  function load() {
    let d = null
    try {
      d = store && JSON.parse(store.getItem(key) || 'null')
    } catch (e) {}
    P.gold = 0
    P.inv = {}
    if (d && typeof d === 'object') {
      P.gold = Math.max(0, num(d.gold, 0) | 0)
      if (d.inv && typeof d.inv === 'object') for (const id in d.inv) if (ITEMS[id]) { const n = Math.max(0, num(d.inv[id], 0) | 0); if (n) P.inv[id] = Math.min(n, (ITEMS[id].max) || 9999) }
      P.lastDeath = Math.max(0, num(d.ld, 0))
      P.rcpt = Array.isArray(d.rcpt) ? keepReceipts(d.rcpt.filter((r) => typeof r === 'string'), 20) : [] // 任務首領的收據永久保留
      // 帳本「準備中」但背包存檔已有收據（中斷在背包寫入與帳本確認之間）→ 改成已確認
      if (ledger) ledgerFix(store, ledger, 'inv', P.rcpt)
      const b = d.bag
      P.bag = b && typeof b === 'object' && num(b.until, 0) > now() ? { x: num(b.x, 0), y: num(b.y, 0), gold: Math.max(0, num(b.gold, 0) | 0), until: b.until } : null
    }
    // v1（12-17 凌晨版）：三把劍共用 wps[0] 的階級與獸飾，swords 是買過的款式。
    // 轉成 v2：共用的階級與獸飾歸給當時拿在手上的那把，其他買過的劍零階、原劍零階。
    let h6 = d && d.h6
    const owned = SWORDS.filter(s => Array.isArray(d?.swords) && d.swords.includes(s.id))
    const style = owned.some(s => s.id === d?.style) ? d.style : ORIGINAL.id
    if (d && d.v !== 2 && h6 && Array.isArray(h6.w)) {
      const w = h6.w.filter(a => Array.isArray(a) && a[0] !== 0), base = h6.w.find(a => Array.isArray(a) && a[0] === 0) || [0, 0, 0, 0, 0]
      const held = swordStyle(style).wp
      w.push([held, ...base.slice(1)])
      for (const s of [ORIGINAL, ...owned]) if (s.wp !== held) w.push([s.wp, 0, 0, 0, 0])
      h6 = { ...h6, w }
    }
    Ars.load(h6, swordStyle(style).wp) // 沒有存檔＝手上這把，零階
    P.style = Ars.has(swordStyle(style).wp) ? style : ORIGINAL.id
    ownedIds = readOwned(d?.ownedCosmetics)
    savedSlots = readSlots(d?.cosmetics, ownedIds)
    slots = cosmeticDemo ? {...savedSlots} : savedSlots
    onCosmetics(P.cosmetics)
    syncSwords()
    // 初次讀檔時 createInventory 尚未返回，外層還拿不到 INV。直接帶入完整款式。
    const equipped = swordStyle(P.style)
    onStyle(equipped.tint, equipped)
    applyGear()
  }
  load()

  const ownsCosmetic = id => pieces.some(p=>p.id===id) && (cosmeticDemo || ownedIds.includes(id))
  const api = {
    P,
    gear: G,
    cosmeticDemo,
    ownsCosmetic,
    grantCosmetic(id, proof) {
      if (cosmeticDemo || !current() || globalThis.RCMP?.writable===false ||
          !pieces.some(p=>p.id===id) || ownedIds.includes(id) || canGrantCosmetic(id, proof) !== true) return false
      ownedIds.push(id)
      if (!save()) { ownedIds.pop(); return false }
      for (const f of subs) f('change')
      return true
    },
    toggleCosmetic(slot) {
      const p = pieces.find(item => item.slot === slot)
      if (!p || !ownsCosmetic(p.id) || !current() || !canWear() || inCombat() || globalThis.RCMP?.writable === false) return false
      const prev=slots[slot]
      slots[slot] = prev ? '' : p.id
      if (!cosmeticDemo) {
        if (!save()) { slots[slot]=prev; return false }
        for (const f of subs) f('change')
      }
      onCosmetics(P.cosmetics)
      return true
    },
    msgs,
    on(f) {
      subs.add(f)
      return () => subs.delete(f)
    },
    count: (id) => P.inv[id] || 0,
    // 0.17 審查 4：這張收據入帳過了沒（背包存檔收據 ∪ 帳本已確認）。技能學習交易讀檔時用來判斷球扣了沒
    hasReceipt(receipt) {
      if (!receipt) return false
      if (ledger) ledgerFix(store, ledger, 'inv', P.rcpt)
      return P.rcpt.includes(receipt) || ledgerHas(store, ledger, 'inv', receipt)
    },
    // 12-22 任務首領待領的戰利品（見 ledger.mjs 的 due）。mine()＝這個背包還是目前角色的
    mine: () => current() !== false,
    dues: () => (ledger ? dueList(store, ledger, 'inv') : {}),
    dueAdd: (rc, q) => dueAdd(store, ledger, 'inv', rc, q),
    dueDone: (rc) => dueDone(store, ledger, 'inv', rc),
    // 12-21 委託交件（Astra 複審 #318）：扣料＋發獎合成「一次」存檔，存檔成功才算數，失敗就把金幣與道具還原。
    // receipt＝收據編號：已經入帳過的收據直接回 { ok, already }（重開補領不會重複發）。其他呼叫者照舊用原本的 save()。
    // P1 二：收據另外記在獨立帳本 ledger（rc_ledger_<角色>，正式站舊版不碰），每張分「準備中」與「已確認」（見 ledger.mjs）。
    //   入帳過了沒＝背包存檔收據 ∪ 帳本「已確認」；只有「準備中」＝沒發過。
    //   順序：帳本記準備中 → 背包存檔（扣料＋發獎＋收據，讀回確認）→ 帳本改已確認；任何一步失敗整筆還原成沒發。
    trade({ remove = [], gold = 0, items = [], receipt = '' } = {}) {
      if (receipt && ledger) ledgerFix(store, ledger, 'inv', P.rcpt)
      if (receipt && (P.rcpt.includes(receipt) || ledgerHas(store, ledger, 'inv', receipt))) return { ok: true, already: true, got: [] }
      if (!store) return { ok: false, why: 'store' }
      for (const [id, n] of remove) if ((P.inv[id] || 0) < n) return { ok: false, why: 'short' }
      const before = { gold: P.gold, inv: { ...P.inv }, rcpt: [...P.rcpt] }
      const undo = () => {
        P.gold = before.gold
        for (const id of Object.keys(P.inv)) delete P.inv[id]
        Object.assign(P.inv, before.inv)
        P.rcpt = before.rcpt
      }
      for (const [id, n] of remove) take(id, n)
      const got = []
      for (const [id, n] of items) {
        const k = addItem(id, n)
        if (k < n) {
          undo()
          return { ok: false, why: 'room' }
        }
        got.push([id, k])
      }
      P.gold += Math.max(0, gold | 0)
      if (receipt) P.rcpt = keepReceipts([...P.rcpt, receipt], 20)
      if (receipt && ledger && !ledgerPrep(store, ledger, 'inv', receipt)) {
        undo()
        return { ok: false, why: 'save' }
      }
      try {
        store.setItem(key, payload())
        if (receipt && !(JSON.parse(store.getItem(key) || 'null')?.rcpt || []).includes(receipt)) throw Error('not saved')
      } catch (e) {
        undo()
        if (receipt && ledger) ledgerDrop(store, ledger, 'inv', receipt)
        return { ok: false, why: 'save' }
      }
      if (receipt && ledger && !ledgerConfirm(store, ledger, 'inv', receipt)) {
        // 帳本改不成已確認：背包存檔還原成發獎前、拿掉準備中（整筆當沒發，之後補發）
        undo()
        try {
          store.setItem(key, payload())
        } catch (e) {}
        ledgerDrop(store, ledger, 'inv', receipt)
        return { ok: false, why: 'save' }
      }
      applyGear()
      for (const f of subs) f('change')
      return { ok: true, got }
    },
    room: (id) => room(P, id),
    // 撿到東西（掉落物）：回傳實際放進背包的 [[id, n]]
    gain(gold, items) {
      const got = []
      if (gold > 0) P.gold += gold | 0
      for (const [id, n] of items || []) {
        const k = addItem(id, n)
        if (k) got.push([id, k])
      }
      changed()
      return got
    },
    // 本體 game.js buy
    buy(id) {
      const it = ITEMS[id]
      if (!it || !it.buy) return false
      if (room(P, id) < 1) {
        say('toast', it.once ? '已擁有' : '背包已滿')
        sfx('deny')
        return false
      }
      if (P.gold < it.buy) {
        say('toast', '金幣不夠')
        sfx('deny')
        return false
      }
      P.gold -= it.buy
      addItem(id)
      sfx('buy')
      changed()
      return true
    },
    // 本體 game.js sell（all＝全賣）
    sell(id, all) {
      const it = ITEMS[id],
        n = all ? P.inv[id] : 1
      if (!it || !it.sell || !(P.inv[id] > 0)) return false
      take(id, n)
      P.gold += it.sell * n
      sfx('sell')
      changed()
      return true
    },
    // 本體 game.js useItem／drinkDone（治療藥水、獸肉）；獸飾、披肩照本體的提示
    canUse: (id) => !!(ITEMS[id] && (ITEMS[id].heal || ITEMS[id].regen || ITEMS[id].kind === 'cloak')),
    potLeft: () => Math.max(0, (P.potCd - now()) / 1000),
    use(id, hp01 = 0) {
      const it = ITEMS[id]
      if (!it || !(P.inv[id] > 0)) return false
      if (it.kind === 'cloak') return done(Ars.wearCloak(id))
      if (it.tp) {
        say('toast', '請在大地圖的亮區選擇傳送地點')
        return false
      }
      if (!it.heal && !it.regen) {
        say('toast', it.kind === 'charm' ? '獸飾要請布洛克裝到武器上' : '這個道具現在還用不到')
        return false
      }
      if (id === 'qpot') {
        const ql = Math.max(0, (P.qCd - now()) / 1000)
        if (ql > 0) {
          say('toast', `速效藥水冷卻中，還剩 ${Math.ceil(ql)} 秒`)
          return false
        }
        if (hp01 >= 0.999) {
          say('toast', '生命已滿')
          return false
        }
        const fin = () => {
          if (!(P.inv.qpot > 0)) return false
          take('qpot', 1)
          P.qCd = now() + QUICK.cd * 1000
          sfx('qpot')
          changed()
          return true
        }
        if (!heal) return fin()
        return heal(QUICK.heal, 0.05, false, 0, fin) !== false
      }
      const left = api.potLeft()
      if (left > 0) {
        say('toast', `${it.name}冷卻中，還剩 ${Math.ceil(left)} 秒`)
        return false
      }
      if (hp01 >= 0.999) {
        say('toast', '生命已滿')
        return false
      }
      const K = id === 'potion' ? SLOW : MEAT
      // 本體：喝藥／進食要 POTION.use 秒的動作，做完才扣道具、開始冷卻（被打中斷不扣）；沒有戰鬥那邊（heal 未給）就直接生效
      // 做完動作時道具已經不在（例如進食中賣掉）→ 回 false，戰鬥那邊就不回血、不進冷卻
      const finish = () => {
        if (!(P.inv[id] > 0)) {
          say('toast', '道具已經不在背包裡，沒有回復')
          return false
        }
        take(id, 1)
        P.potCd = now() + K.cd * 1000
        if (id !== 'potion') sfx('heal')
        changed()
        return true
      }
      // 12-19 治療藥水的聲音（拔塞子、喝兩口、瓶子輕碰，1 秒）改在開始喝時播，和 1 秒的喝藥動作對上；喝完不再補一聲
      if (!heal) {
        const ok = finish()
        if (ok && id === 'potion') sfx('potion')
        return ok
      }
      const ok = heal(K.heal, K.dur, id !== 'potion', id === 'potion' ? SLOW.use : POTION.use, finish) !== false
      if (ok && id === 'potion') sfx('potion')
      return ok
    },
    qLeft: () => Math.max(0, (P.qCd - now()) / 1000),
    // 傳送卷軸：施放完成才扣一張（中斷不扣）；扣不到（例如施放中賣掉、存檔被換掉）回 false，就不傳送
    useScroll() {
      if (!(P.inv.tpscroll > 0)) {
        say('toast', '背包裡沒有傳送卷軸')
        return false
      }
      take('tpscroll', 1)
      sfx('scroll')
      changed()
      return true
    },
    // 快速回復（本體 quickHeal）：戰鬥中喝藥水（沒有才吃肉）；沒在戰鬥先吃肉
    quickId(includeCooling = false) {
      // 提示和快捷鍵都只選能用的道具。獸肉與治療藥水共用冷卻，速效藥水獨立。
      const fast = P.inv.qpot > 0 && (includeCooling || api.qLeft() <= 0) ? 'qpot' : ''
      if (!includeCooling && api.potLeft() > 0) return fast
      const slow = P.inv.potion > 0 ? 'potion' : ''
      const food = P.inv.meat > 0 ? 'meat' : ''
      return inCombat() ? fast || slow || food : food || slow || fast
    },
    quick(hp01 = 0) {
      // 全在冷卻時仍由 use 顯示剩餘秒數，和背包真的沒有道具區分。
      const id = api.quickId() || api.quickId(true)
      if (!id) {
        say('toast', '沒有可用的回復道具')
        return false
      }
      return api.use(id, hp01)
    },
    // 12-17 製作人：每把劍各自整備、各自的獸飾格（本體 arsenal.js 的武器架），劍本身也有傷害加成
    buySword(id) {
      const s = SWORDS.find(s => s.id === id)
      if (!s || Ars.has(s.wp) || P.gold < s.price) return false
      P.gold -= s.price
      P.wps[s.wp] = { t: 0, c: '', hm: 0, d1: 0 }
      syncSwords()
      sfx('buy')
      changed()
      say('sword', '單手劍・' + s.name + '已放入背包，可在「當前裝備」換上（新劍要重新整備）')
      return true
    },
    // 12-23 單手劍以外的武器：扣錢和放上武器架在同一次寫入，寫不進去就還原
    ownsKind: (k) => k === 'sw' || !!KINDS[k]?.wp && Ars.has(KINDS[k].wp),
    buyWeapon(k) {
      const w = KINDS[k]
      if (!w?.wp || !w.ready || Ars.has(w.wp) || P.gold < w.price) return false
      P.gold -= w.price
      P.wps[w.wp] = { t: 0, c: '', hm: 0, d1: 0 }
      if (!save()) {
        P.gold += w.price
        delete P.wps[w.wp]
        say('toast', '存檔空間不足，沒有買成')
        return false
      }
      sfx('buy')
      for (const f of subs) f('change')
      say('sword', w.name + '買好了，可在「當前裝備」裝上')
      return true
    },
    // 換手之後：傷害與面板改照手上那把
    handChanged() {
      applyGear()
      for (const f of subs) f('change')
    },
    owns: (id) => swordStyle(id).id === id && Ars.has(swordStyle(id).wp),
    equipSword(id) {
      const s = swordStyle(id)
      if (s.id !== id || id === P.style || !Ars.has(s.wp)) return false
      if (inCombat()) {
        say('toast', '脫離交戰後才能換劍')
        return false
      }
      P.style = id
      changed()
      onStyle(s.tint, s)
      return true
    },
    weaponTint: () => swordStyle(P.style).tint,
    weaponStyle: () => swordStyle(P.style),
    // 某一把劍的狀態（不給 id＝手上那把）。dmg＝整備階級加成；base＝劍本身；total＝兩者相乘後的總加成
    weapon: (id = held() === 'sw' ? P.style : held()) => {
      if (KINDS[id]?.wp) {
        const w = KINDS[id], t = Ars.tierOf(w.wp), dmg = Ars.tierDmg(t)
        return { wp: w.wp, id, kind: id, name: w.name, t, c: Ars.charmOf(w.wp), dmg, base: w.base, total: (1 + w.base) * (1 + dmg) - 1 }
      }
      const s = swordStyle(id), t = Ars.tierOf(s.wp), dmg = Ars.tierDmg(t)
      return { wp: s.wp, id: s.id, name: s.wp ? WP_NAME + '・' + s.name : WP_NAME, t, c: Ars.charmOf(s.wp), dmg, base: s.base, total: (1 + s.base) * (1 + dmg) - 1 }
    },
    upgradeInfo: () => Ars.upgradeInfo(cur()),
    // 本體 arsenal.js 有些動作（例如做獸飾）只改記憶體不呼叫存檔，成功後一律存一次
    // 試玩版：12-15 只開到一階（第一幕沒有鐵礦）；12-17 10:58 製作人改開到二階「鑲牙」（含獸飾格），
    // 鐵礦來源 A：鐵匠布洛克賣鐵礦石（ORE_PRICE）；B：野外礦脈＋礦鎬（mining.mjs）。三階以上要熊、虎，正式版開放
    DEMO_TIER: 2,
    upgrade: () => {
      if (Ars.tierOf(cur()) >= api.DEMO_TIER) {
        say('toast', '試玩版開放到二階「鑲牙」，三階以上在正式版開放')
        return false
      }
      return done(Ars.upgrade(cur()))
    },
    charmCheck: (id) => Ars.charmCheck(id),
    makeCharm: (id) => done(Ars.makeCharm(id)),
    setCharmCheck: (id) => Ars.setCharmCheck(cur(), id),
    setCharm: (id) => done(Ars.setCharm(cur(), id)),
    removeCharm() {
      const id = Ars.charmOf(cur())
      if (id && !room(P, id)) { say('toast', '背包已滿，請先騰出獸飾空間'); return false }
      return done(Ars.removeCharm(cur()))
    },
    // 熔掉不用的劍：每種素材各自隨機返還 10%～50%（無條件捨去、每種至少 1 個；工錢不退）；裝著的獸飾拆下放回背包
    // meltBack＝預覽可能拿回的範圍 { 素材: [最少, 最多] }
    meltBack(id) {
      const u = Ars.usedMats(swordStyle(id).wp), out = {}
      for (const k in u) out[k] = [Math.max(1, Math.floor(u[k] * MELT_MIN)), Math.max(1, Math.floor(u[k] * MELT_MAX))]
      return out
    },
    meltCheck(id) {
      const s = swordStyle(id)
      if (s.id !== id || !Ars.has(s.wp)) return '沒有這把劍'
      if (id === P.style) return '拿在手上的不能熔，先換成別把'
      if (ALL_SWORDS.filter(x => Ars.has(x.wp)).length <= 1) return '這是你唯一的劍'
      const charm = Ars.charmOf(s.wp)
      if (charm && !room(P, charm)) return '背包已滿，請先騰出獸飾空間'
      for (const [k, [, max]] of Object.entries(api.meltBack(id)))
        if (room(P, k) < max) return '請先騰出空間放回' + ITEMS[k].name
      return ''
    },
    melt(id) {
      const why = api.meltCheck(id)
      if (why) {
        say('toast', why)
        sfx('deny')
        return false
      }
      const s = swordStyle(id), o = P.wps[s.wp], used = Ars.usedMats(s.wp), got = []
      if (o.c) {
        addItem(o.c, 1)
        got.push(ITEMS[o.c].name + '（拆下）')
      }
      for (const k in used) {
        // 用整數百分點抽取，讓四張狼皮也有機會拿回預覽上限的兩張。
        const lo = Math.round(MELT_MIN * 100), hi = Math.round(MELT_MAX * 100)
        const r = Math.min(hi, lo + Math.floor(rand() * (hi - lo + 1))) / 100
        const n = addItem(k, Math.max(1, Math.floor(used[k] * r)))
        if (n) got.push(ITEMS[k].name + ' ×' + n)
      }
      delete P.wps[s.wp]
      syncSwords()
      sfx('forge')
      say('loot', `布洛克把單手劍・${s.name}熔掉了` + (got.length ? '，還給你：' + got.join('、') : '（沒有整備過，沒有素材可以還）') + '。')
      changed()
      return true
    },
    matRows: (m) => Ars.matRows(m),
    // 只開放第一幕的配方。由本體統一扣款、扣素材、發放並穿上。
    // 訂做包含自動穿戴，必須在扣款、扣料前確認可以換裝。
    cloakCheck: (id) => id === 'cloak_wolf' ? Ars.cloakCheck(id) || (inCombat() ? '脫離戰鬥才能換披肩' : '') : '第三幕開放',
    makeCloak(id) {
      const why = api.cloakCheck(id)
      if (why) {
        say('toast', why)
        sfx('deny')
        return false
      }
      return Ars.makeCloak(id)
    },
    wearCloak: (id) => done(Ars.wearCloak(id)),
    // 倒下（本體 game.js die）：5 分鐘內再倒不重複扣；扣 3% 金幣，留在倒下的地方 15 分鐘（只留最新的一袋）
    // 是否在倒下保護期（復活後 5 分鐘內）：戰鬥那邊在扣經驗前先問，經驗與金幣用同一個判定
    inGrace: () => P.lastDeath > 0 && now() - P.lastDeath < 300000,
    died(x, y) {
      const grace = P.lastDeath > 0 && now() - P.lastDeath < 300000
      const gold = grace ? 0 : Math.floor(P.gold * 0.03)
      if (!grace) P.lastDeath = now()
      if (gold > 0) {
        P.gold -= gold
        P.bag = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, gold, until: now() + 15 * 60000 }
      }
      changed()
      return gold
    },
    // 撿回錢袋（本體 1.8 公尺內）
    bagCheck(x, y) {
      const b = P.bag
      if (!b) return 0
      if (now() > b.until) {
        P.bag = null
        changed()
        return 0
      }
      if (Math.hypot(b.x - x, b.y - y) >= 1.8) return 0
      P.gold += b.gold
      sfx('bagReturn')
      P.bag = null
      changed()
      return b.gold
    },
    reload: load,
    save,
  }
  return api
}
