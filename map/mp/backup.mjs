/* 換帳號、登出時留在這台電腦的角色備份（realm.map.local.<帳號>）：什麼時候可以蓋掉、切回來時該用備份還是雲端。account.mjs 使用，不碰畫面、不連網。
   判斷只看兩樣，不靠時間：mp_svc＝這份進度是從雲端第幾版玩下來的；mp_svh＝上次存好的內容雜湊（和現在不同＝有還沒上雲的進度）。
   底線：還沒上雲的進度只有這台有。沒有確定用掉它、或玩家親自選過之前，任何情況都不刪、不蓋。 */
import { collect, fnv, progressOf } from './progress.mjs'

export const BACKUP = 'realm.map.local.', PAST = 'realm.map.past.'   // PAST：玩家看過兩邊、沒有選的那幾份（每個帳號留最近三份）
const LINE = 'mp_line'   // 同一段本機進度的記號：登出時備份後又玩了一下，再備份要換掉同一份，不是多一份
const num = v => Number.isFinite(+v) ? +v : 0
const view = o => { const keys = Object.keys(o); return { length: keys.length, key: i => keys[i], getItem: k => k in o ? o[k] : null } }
export const contents = copy => collect(view(copy))
const same = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every(k => a[k] === b[k]) }
const hero = copy => !!(copy.rc_cid && (copy.rc_name || copy.rc_grow))
/* 有沒有還沒上雲的進度。沒有雜湊＝證明不了，當成有 */
export const pending = copy => num(copy.mp_sv) > num(copy.mp_svc) || !copy.mp_svh || fnv(JSON.stringify(contents(copy))) !== copy.mp_svh

/* 這個帳號的所有備份。看不懂的（copy 為 null）也算佔著位置，不能蓋 */
export function backups(store, who) {
  const list = []
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key !== BACKUP + who && !key?.startsWith(BACKUP + who + '.')) continue
    const text = store.getItem(key)
    let copy = null
    try { const o = JSON.parse(text); if (o && typeof o === 'object' && !Array.isArray(o)) copy = o } catch {}
    list.push({ key, text, copy })
  }
  return list.sort((a, b) => a.key < b.key ? -1 : 1)
}

/* 備份目前的本機資料。只會換掉：同一段進度較早的備份、內容一樣的、或已經在雲端的。其餘一律另外放一份。空間不足會丟錯，由呼叫端停下來 */
export function stash(store, who, prev) {
  if (!Object.keys(prev).length) return
  if (!prev[LINE]) store.setItem(LINE, prev[LINE] = Math.random().toString(36).slice(2, 12))
  const only = copy => hero(copy) && pending(copy)
  const list = backups(store, who), now = contents(prev)
  const mine = list.find(b => b.copy?.[LINE] === prev[LINE]) || list.find(b => b.copy && same(contents(b.copy), now)) ||
    list.find(b => b.copy && !only(b.copy))
  if (!mine && list.length && !only(prev)) return   // 這份已經在雲端：不值得動到還沒上雲的那份
  let key = mine?.key || BACKUP + who
  for (let n = 2; !mine && list.some(b => b.key === key); n++) key = BACKUP + who + '.' + n
  store.setItem(key, JSON.stringify(prev))
}

/* 切回 uid、手上有雲端那一列時該用哪一份。
   cloud：備份都已在雲端（或沒有備份）｜local：只有一份還沒上雲、而且正是從雲端現在這一版玩下去的｜ask：分不清，讓玩家看兩邊再選 */
export function weigh(store, uid, row) {
  const m = row?.map1, cloud = m?.ls ? progressOf(m) : null, csv = num(m?.sv)
  const open = backups(store, uid).filter(b => b.copy && hero(b.copy) && (!cloud || pending(b.copy) && !same(contents(b.copy), cloud)))
  if (!open.length) return { way: 'cloud', open }
  const [one] = open, c = one.copy
  if (open.length === 1 && (!cloud || csv > 0 && num(c.mp_svc) === csv && c.rc_cid === (m.cid || cloud.rc_cid) && (!c.mp_uid || c.mp_uid === uid)))
    return { way: 'local', open, use: one }
  return { way: 'ask', open }
}

/* 把備份放回本機時的同步記號：一定要編成「比雲端新」，不然存檔程式會以為兩邊一樣、不補送 */
export function resume(copy, uid, row) {
  const csv = num(row?.map1?.sv), out = { ...copy, mp_uid: uid, mp_svc: String(csv), mp_sv: String(Math.max(num(copy.mp_sv), num(copy.mp_svc), csv) + 1), mp_svh: copy.mp_svh || '-', mp_pick: String(csv) }
  delete out.mp_yield   // 上一次「重新載入改用雲端」的記號，不能帶進來
  return out
}

/* 用過、或玩家沒選的備份收起來。寫不進去就留在原位，下次再問，不會不見 */
export function settle(store, uid, { use, open, asked }, row) {
  const lost = open.filter(b => b.key !== use?.key).map(b => b.copy)
  if (use && asked && row?.map1?.ls) lost.unshift({ ...row.map1.ls, mp_svc: String(num(row.map1.sv)), mp_sv: String(num(row.map1.sv)) })
  try {
    if (lost.length) {
      let past = []
      try { past = JSON.parse(store.getItem(PAST + uid)) || [] } catch {}
      store.setItem(PAST + uid, JSON.stringify([...lost, ...past].slice(0, 3)))
    }
    for (const b of open) store.removeItem(b.key)
  } catch {}
}
