/* 換帳號、登出時留在這台電腦的角色備份（realm.map.local.<帳號>），以及「換掉本機資料」這件事怎麼做到一半關頁也不壞。account.mjs 使用，不碰畫面、不連網。

   底線：還沒上雲的進度只有這台有。沒有確定用掉它、或玩家親自選過之前，任何情況都不刪、不蓋。

   換帳號與登出的步驟（每一步都是一次寫入，在任何兩步之間關頁，重開之後）：
     1 備份目前的進度，讀回確認        沒寫成：什麼都還沒動，從頭再來
     2 把「換完之後的完整內容」記成待辦    沒記成：本機原樣還在、備份多一份（同一段進度，下次換掉它），從頭再來
     3 照待辦清掉、寫入、收備份         做到哪都一樣：重開先照待辦從頭做完（finish），不再備份、不再問、不需要連線
     4 刪掉待辦                         沒刪到：再做一次，結果相同
   待辦放在 realm.map.switch。它在的時候，其他分頁與 mp.js 不寫存檔，標題也不讓人開始（index.html 的 playable）。
   舊版留下的 realm.map.switch 只有帳號：本機可能已經清掉一半，不能再拿去備份。

   切回來該用哪一份，只看兩樣，不靠時間：mp_svc＝這份進度是從雲端第幾版玩下來的；mp_svh＝上次存好的內容雜湊（和現在不同＝有還沒上雲的進度）。 */
import { collect, fnv, perCharacter, progressOf } from './progress.mjs'

export const BACKUP = 'realm.map.local.', PAST = 'realm.map.past.', MOVE = 'realm.map.switch'   // PAST：玩家看過、沒有選的那幾份
const ROOM = 'realm.map.room'
const LINE = 'mp_line'   // 同一段本機進度的記號：登出時備份後又玩了一下，再備份要換掉同一份，不是多一份
const num = v => Number.isFinite(+v) ? +v : 0
const read = text => { try { const o = JSON.parse(text); return o && typeof o === 'object' && !Array.isArray(o) ? o : null } catch { return null } }
const view = o => { const keys = Object.keys(o); return { length: keys.length, key: i => keys[i], getItem: k => k in o ? o[k] : null } }
const keysOf = store => Array.from({ length: store.length }, (_, i) => store.key(i))
// 寫了就讀回來確認。寫不進去會丟錯，由呼叫端停下來
function put(store, key, text) { store.setItem(key, text); if (store.getItem(key) !== text) throw new Error('寫入後讀回不符') }

export const levelOf = o => { const lv = read(o?.rc_grow)?.lv; return Number.isInteger(lv) ? lv : 0 }
/* none 沒有角色（只有設定）｜whole 完整｜odd 有角色的東西，但缺角色編號、成長資料壞掉或整份讀不懂。odd 一律原樣留著、給玩家看，不自動用也不蓋 */
export function kindOf(copy) {
  if (!copy) return 'odd'
  if (!copy.rc_name && !copy.rc_grow && !Object.keys(copy).some(k => perCharacter.test(k))) return 'none'
  return copy.rc_cid && (copy.rc_name || copy.rc_grow) && (!copy.rc_grow || levelOf(copy)) ? 'whole' : 'odd'
}
/* 舊備份缺角色編號：背包、任務的鍵名裡有就用那個，沒有就給一個新的，免得東西認不得主人 */
export function mend(copy) {
  if (!copy || copy.rc_cid) return copy
  const ids = [...new Set(Object.keys(copy).map(k => perCharacter.exec(k)?.[1]).filter(Boolean))]
  return { ...copy, rc_cid: ids.length === 1 ? ids[0] : 'c' + Math.random().toString(36).slice(2, 12) }
}
export const contents = copy => collect(view(copy))
const same = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every(k => a[k] === b[k]) }
/* 有沒有還沒上雲的進度。沒有雜湊＝證明不了，當成有 */
export const pending = copy => num(copy.mp_sv) > num(copy.mp_svc) || !copy.mp_svh || fnv(JSON.stringify(contents(copy))) !== copy.mp_svh
const precious = copy => { const k = kindOf(copy); return k === 'odd' || k === 'whole' && pending(copy) }

export function backups(store, who) {
  return keysOf(store).filter(k => k === BACKUP + who || k?.startsWith(BACKUP + who + '.')).sort()
    .map(key => { const text = store.getItem(key), copy = read(text); return { key, text, copy, kind: kindOf(copy) } })
}

/* 備份目前的本機資料。只會換掉：同一段進度較早的備份、內容一樣的、或已經在雲端的。其餘一律另外放一份 */
export function stash(store, who, prev) {
  if (!Object.keys(prev).length) return
  if (!prev[LINE]) store.setItem(LINE, prev[LINE] = Math.random().toString(36).slice(2, 12))
  const list = backups(store, who), whole = list.filter(b => b.kind === 'whole'), now = contents(prev), rc = Object.keys(prev).filter(k => k.startsWith('rc_'))
  // 舊版清到一半關頁留下的殘骸：東西都在備份裡、只是比較少。備份它只會害到完整的那份
  if (whole.some(b => rc.length < Object.keys(b.copy).filter(k => k.startsWith('rc_')).length && rc.every(k => prev[k] === b.copy[k]))) return
  const mine = whole.find(b => b.copy[LINE] === prev[LINE] && b.copy.rc_cid === prev.rc_cid && levelOf(prev) >= levelOf(b.copy)) ||
    whole.find(b => same(contents(b.copy), now)) || list.find(b => !precious(b.copy))
  if (!mine && list.length && !precious(prev)) return   // 這份已經在雲端：不值得動到還沒上雲的那份
  let key = mine?.key || BACKUP + who
  for (let n = 2; !mine && list.some(b => b.key === key); n++) key = BACKUP + who + '.' + n
  put(store, key, JSON.stringify(prev))
}

/* 切回 uid、手上有雲端那一列時該用哪一份。
   cloud：備份都已在雲端（或沒有備份）｜local：只有一份還沒上雲、而且正是從雲端現在這一版玩下去的｜ask：分不清，讓玩家看過再選 */
export function weigh(store, uid, row) {
  const m = row?.map1, cloud = m?.ls ? progressOf(m) : null, csv = num(m?.sv)
  const open = backups(store, uid).filter(b => b.kind === 'odd' || b.kind === 'whole' && (!cloud || pending(b.copy) && !same(contents(b.copy), cloud)))
  if (!open.length) return { way: 'cloud', open }
  const [one] = open, c = one.copy
  if (open.length === 1 && one.kind === 'whole' && (!cloud || csv > 0 && num(c.mp_svc) === csv && c.rc_cid === (m.cid || cloud.rc_cid) &&
      (!c.mp_uid || c.mp_uid === uid) && levelOf(c) >= levelOf(cloud)))
    return { way: 'local', open, use: one }
  return { way: 'ask', open }
}

/* 把備份放回本機時的同步記號：一定要編成「比雲端新」，不然存檔程式會以為兩邊一樣、不補送 */
export function resume(copy, uid, row) {
  const csv = num(row?.map1?.sv), out = { ...mend(copy), mp_uid: uid, mp_svc: String(csv), mp_sv: String(Math.max(num(copy.mp_sv), num(copy.mp_svc), csv) + 1), mp_svh: copy.mp_svh || '-', mp_pick: String(csv) }
  delete out.mp_yield   // 上一次「重新載入改用雲端」的記號，不能帶進來
  return out
}

/* 用過、或玩家沒選的備份：沒選的收進 PAST（最近十份；讀不懂的不丟），原位清掉 */
export function putAway(store, uid, { use, open, asked }, row) {
  const lost = open.filter(b => b.key !== use?.key).map(b => b.copy || { raw: b.text })
  if (use && asked && row?.map1?.ls) lost.unshift({ ...row.map1.ls, mp_svc: String(num(row.map1.sv)), mp_sv: String(num(row.map1.sv)) })
  const drop = open.map(b => b.key), text = store.getItem(PAST + uid)
  if (!lost.length) return { set: {}, drop }
  let past = []
  if (text) try { past = JSON.parse(text); if (!Array.isArray(past)) throw 0 } catch { past = [{ raw: text }] }
  return { set: { [PAST + uid]: JSON.stringify([...lost, ...past].filter((o, i) => i < 10 || kindOf(o?.raw ? null : o) === 'odd')) }, drop }
}

/* 步驟 2：記下待辦。next＝換完之後的完整內容，drop＝另外要刪的鍵。先確定空間夠把內容再寫一遍，免得清掉之後寫不回來 */
export function commit(store, next, drop = []) {
  const text = JSON.stringify({ v: 1, next, drop })
  try { store.setItem(ROOM, 'x'.repeat(text.length)); put(store, MOVE, text) }
  finally { store.removeItem(ROOM) }
}
/* 步驟 3、4：照待辦做完。沒有待辦（或是舊版的記號）就不動。own(k)＝屬於角色與同步的鍵 */
export function finish(store, own) {
  if (store.getItem(ROOM) !== null) store.removeItem(ROOM)   // 試空間時關頁留下的墊檔
  const plan = read(store.getItem(MOVE))
  if (!plan?.next) return false
  for (const k of keysOf(store)) if (own(k) && !(k in plan.next)) store.removeItem(k)
  for (const [k, v] of Object.entries(plan.next)) if (store.getItem(k) !== v) put(store, k, v)
  for (const k of plan.drop) store.removeItem(k)
  store.removeItem(MOVE)
  return true
}
