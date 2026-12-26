/* 主武器、副武器與戰鬥中切換（12-23 製作人）。純資料與流程，不碰畫面；combat.js、inventory.mjs、shop_ui.mjs 使用，weapon_swap.test.mjs 逐項測試。
   存檔：買到的武器在 rc_inv_<角色> 的武器架（wp 8～11，舊版程式也會原樣保留）；裝了哪兩把、手上是哪把在 rc_equip_<角色>；
   副武器的快捷列在 rc_hotbar2_<角色>，主武器那套就是原本的 rc_hotbar_<角色>。 */

/* wp：武器架的編號（0～2 是三種單手劍，8 以後給別種武器）。ready：動作做好、可以買。base：武器本身的傷害加成。block：能不能用它格擋。
   雙手劍、雙刀目前借用單手劍的招式時間與判定，加成先一樣，免得買了就純粹變強。 */
export const PRICE = 60   // 12-23 製作人定案：和青鋼劍同價，讓玩家自己選要升級單手劍還是添一把別種武器
export const KINDS = {
  sw: { name: '單手劍', mark: '劍', icon: 'sword', block: true, ready: true },
  gs: { name: '雙手劍', mark: '重', icon: 'great', wp: 8, price: PRICE, base: 0, block: true, ready: true, note: '雙手握持的長劍。' },
  tw: { name: '雙刀', mark: '雙', icon: 'twin', wp: 9, price: PRICE, base: 0, block: true, ready: true, note: '一手一把的短刀。' },
  bo: { name: '弓', mark: '弓', icon: 'bow', wp: 10, price: PRICE, base: 0, block: true, ready: false, note: '搭箭遠射的獵弓。' },
  st: { name: '法杖', mark: '杖', icon: 'staff', wp: 11, price: PRICE, base: 0, block: true, ready: false, note: '施法用的長杖。' },
}
export const EXTRA = Object.keys(KINDS).filter((k) => KINDS[k].wp)
export const isKind = (k) => typeof k === 'string' && Object.hasOwn(KINDS, k)
/* 預覽站的驗收角色（window.RC_QA）可以先裝還沒開賣的，讓製作人在遊戲裡看。鐵匠鋪照樣寫製作中 */
const wearable = (k) => KINDS[k].ready || globalThis.RC_QA === true
export const canBlock = (k) => !!KINDS[k]?.block
/* 盾還沒開賣。開賣時照這條：只有手上是單手劍才拿得了盾，換到別種武器盾就收起來 */
export const canShield = (k) => k === 'sw'

/* 技能要拿哪一種武器才能用。沒列的不限（法術、治療、防身、位移照原本規則）。新武器的技能做好後加在這裡 */
export const NEED = Object.fromEntries(['cleave', 'dash', 'pierce', 'flurry', 'kick', 'blade', 'quake', 'judge', 'reap'].map((id) => [id, 'sw']))
export const needOf = (id) => (Object.hasOwn(NEED, id) ? NEED[id] : '')
export const lacks = (id, hand) => { const k = needOf(id); return k && k !== hand ? '需要' + KINDS[k].name : '' }

/* 快捷列的存檔鍵。第一次裝上副武器：只把主武器那套的道具抄到同樣的格子，技能留空給玩家自己放。已經有第二套就不動 */
export const barKey = (cid, on) => (on ? 'rc_hotbar2_' : 'rc_hotbar_') + (cid || '0')
export function seedBar(store, cid) {
  if (store.getItem(barKey(cid, 1)) !== null) return false
  let main = []
  try { main = JSON.parse(store.getItem(barKey(cid, 0)) || '[]') } catch {}
  if (!Array.isArray(main)) main = []
  store.setItem(barKey(cid, 1), JSON.stringify(Array.from({ length: 20 }, (_, i) => (main[i]?.t === 'it' && typeof main[i].id === 'string' ? { t: 'it', id: main[i].id } : null))))
  return true
}

/* 裝備的兩把。owns(kind)：有沒有這把。current()：這份資料還是不是目前角色的 */
export function createLoadout({ store, cid, owns, current = () => true, onChange = () => {} }) {
  const key = 'rc_equip_' + cid
  let slot = ['sw', ''], on = 0
  const good = (k) => isKind(k) && wearable(k) && (k === 'sw' || owns(k))
  function load() {
    let d = null
    try { d = JSON.parse(store.getItem(key) || 'null') } catch {}
    const s = Array.isArray(d?.slot) ? d.slot : []
    slot = [good(s[0]) ? s[0] : 'sw', '']
    if (good(s[1]) && s[1] !== slot[0]) slot[1] = s[1]
    on = d?.on === 1 && slot[1] ? 1 : 0
  }
  function write(next, hand) {
    if (current() === false) return false
    const text = JSON.stringify({ v: 1, slot: next, on: hand })
    try { store.setItem(key, text); if (store.getItem(key) !== text) return false } catch { return false }
    const was = kind()
    slot = next; on = hand
    onChange({ changed: kind() !== was })
    return true
  }
  const kind = () => slot[on] || 'sw'
  load()
  return {
    key, load, kind,
    get slot() { return [...slot] },
    get on() { return on },
    other: () => (slot[1] ? slot[on ? 0 : 1] : ''),
    /* 放進主（0）或副（1）。放的是另一格那把就兩格對調；副武器可以拿下（空字串），主武器不能空 */
    put(i, k) {
      if (i !== 0 && i !== 1 || k !== '' && !good(k) || k === slot[i]) return false
      const next = [...slot]
      if (k && k === next[1 - i]) { if (!next[i]) return false; next[1 - i] = next[i] }
      next[i] = k
      if (!next[0]) return false
      if (i === 1 && k) try { seedBar(store, cid) } catch { return false }
      return write(next, next[1] ? on : 0)
    },
    /* 換手。存不進去也照樣換，下次開遊戲回到存著的那把 */
    toggle() {
      if (!slot[1]) return false
      if (!write([...slot], on ? 0 : 1)) { on = on ? 0 : 1; onChange({ changed: true }) }
      return true
    },
  }
}

/* 換手的時間：前段收起，中點換過去，後段拿出來 */
export const SWAP = 0.35, MID = 0.16
/* 畫面上的姿勢另外算（look）：武器一回到背上就停手，直接去握另一把，不必把手放回身側再伸一次，手才不會一格甩過半圈。
   BACK：離握住還差多少（這時武器一定在背上）。REST：換過去之後先停這麼久，讓手移到新的握柄 */
export const BACK = 0.05, REST = 0.06
/* 拿武器時手伸去哪裡。同一個地方停一下轉個腕就好 */
const PLACE = { sw: 1, gs: 1, st: 1, tw: 2, bo: 3 }
/* 雙刀掛在後腰：手放開後往身側多退一點再換，往肩後伸時前臂才不會掃過剛出現在背上的那把。弓在左後、法杖在右肩後，同理（數字是逐格量穿身試出來的） */
const AWAY = { tw: 0.22, bo: 0.33, st: 0.15 }
const restOf = (a, b) => (PLACE[a] === PLACE[b] ? 0.035 : REST)
/* 出招命中之後過了收招的一半，就可以換 */
export const recovering = (a) => !!a?.done && a.t >= a.hit + (a.dur - a.hit) * 0.5
/* 單手劍出鞘每一段手要轉多少（從握住到拿好，實機每 0.0193 量一次）。照轉角平均分配時間，換手時才不會有兩格特別快 */
const TURN = [3, 6, 7, 11, 14, 17, 20, 20, 20, 17, 14, 11, 10, 10, 12, 14, 17, 18, 17, 15, 13, 11, 10, 9, 8, 7, 7, 6, 5], FROM = 24 / 54
const SUM = TURN.reduce((a, v) => [...a, a.at(-1) + v], [0])
export function swordPace(p) {
  if (p <= FROM || p >= 1) return p
  const d = ((p - FROM) / (1 - FROM)) * SUM.at(-1), i = SUM.findIndex((v) => v > d)
  return FROM + ((1 - FROM) * (i - 1 + (d - SUM[i - 1]) / TURN[i - 1])) / TURN.length
}
export function createSwap(commit) {
  let t = -1, drawn = false, done = false, from = 1
  return {
    get on() { return t >= 0 },
    get done() { return done },
    /* p：起手時武器拿出來多少。拔到一半、收到一半時接著收，不會先彈回手上 */
    start(inHand, p = 1) { if (t >= 0) return false; t = 0; drawn = !!inHand; from = p > 0 && p < 1 ? p : 1; done = false; return true },
    /* 被打、翻滾、倒下：過了中點算換好，還沒過就是原來那把。武器一定停在完整拿著或完整收著 */
    stop() { if (t < 0) return null; t = -1; return drawn ? 1 : 0 },
    /* 姿勢用的進度。grab：手上這把拔出到多少才握住（換之前給原本那把的，換之後給新的）；pair：[另一把, 手上這把]，決定換過去先停多久、放手後退多遠；pace：這把的節奏。沒在換、收在背上換都回傳 null */
    look(grab, pair, pace) {
      if (t < 0 || !drawn) return null
      const rest = pair ? restOf(...pair) : REST
      const low = Math.max(0, grab - (pair && AWAY[pair[1]] || BACK)), beat = pace && (done || from === 1) ? pace : (u) => u
      if (!done) return from <= low ? from + (low - from) * (t / MID) : beat(from + (low - from) * Math.pow(t / MID, 1.4))
      const v = Math.max(0, (t - MID - rest) / (SWAP - MID - rest))
      return beat(low + (1 - low) * (1 - Math.pow(1 - v, 1.15)))
    },
    /* 回傳 { p 武器拿出來多少（0 收在背上、1 在手上）, end 這一格剛換完 } */
    step(dt) {
      if (t < 0) return null
      t += dt
      if (!done && t >= MID) { done = true; commit() }
      const end = t >= SWAP
      const p = !drawn ? 0 : end ? 1 : t < MID ? from * (1 - t / MID) : (t - MID) / (SWAP - MID)
      if (end) t = -1
      return { p, end }
    },
  }
}
