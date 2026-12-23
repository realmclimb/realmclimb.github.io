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

export const BACKUP = 'realm.map.local.', PAST = 'realm.map.past.', MOVE = 'realm.map.switch'   // PAST：用掉的、和玩家沒選的，原字串都在這裡
const ROOM = 'realm.map.room'
const LINE = 'mp_line'   // 同一段本機進度的記號：登出時備份後又玩了一下，再備份要換掉同一份，不是多一份
// 角色與同步的鍵：換帳號時備份、清掉、寫回的都是這些
export const syncKeys = ['mp_uid', 'mp_pos', 'mp_post', 'mp_saveT', 'mp_sv', 'mp_svc', 'mp_svh', 'mp_svt', 'mp_yield', 'mp_common', LINE, 'mp_pick', 'mp_svo', 'mp_svu']
export const ownKey = k => k.startsWith('rc_') || syncKeys.includes(k)
const num = v => Number.isFinite(+v) ? +v : 0
const read = text => { try { const o = JSON.parse(text); return o && typeof o === 'object' && !Array.isArray(o) ? o : null } catch { return null } }
const view = o => { const keys = Object.keys(o); return { length: keys.length, key: i => keys[i], getItem: k => k in o ? o[k] : null } }
const keysOf = store => Array.from({ length: store.length }, (_, i) => store.key(i))
// 寫了就讀回來確認。寫不進去會丟錯（code 是 full），由呼叫端停下來
function put(store, key, text) {
  try { store.setItem(key, text) } catch (e) { throw Object.assign(new Error('存檔空間不足', { cause: e }), { code: 'full' }) }
  if (store.getItem(key) !== text) throw new Error('寫入後讀回不符')
}

export const levelOf = o => { if (typeof o?.rc_grow !== 'string') return 0; const lv = read(o?.rc_grow)?.lv; return Number.isInteger(lv) ? lv : 0 }
// 認得的純設定與同步記號。備份裡只有這些才算「沒有角色」、可以換掉；多出任何不認得的東西就原樣留著
const SETTINGS = new Set(['rc_qual', 'rc_qauto', 'rc_qroom', 'rc_input_v1', 'rc_mouse_invert', 'rc_mouse_sensitivity', 'rc_music_volume', 'rc_chat_fold', 'rc_frame_pace', 'rc_frame_guard',
  'mp_uid', 'mp_post', 'mp_saveT', 'mp_sv', 'mp_svc', 'mp_svh', 'mp_svt', 'mp_yield', LINE, 'mp_pick', 'mp_svo', 'mp_svu'])
/* 缺角色編號：背包、任務的鍵名裡只有一個角色就用那個；一個都沒有就給新的；有好幾個＝分不出是誰的，補不了（回傳 null） */
export function mend(copy) {
  if (copy.rc_cid) return copy
  const ids = [...new Set(Object.keys(copy).map(k => perCharacter.exec(k)?.[1]).filter(Boolean))]
  return ids.length > 1 ? null : { ...copy, rc_cid: ids[0] || 'c' + Math.random().toString(36).slice(2, 12) }
}
/* none 只有設定｜whole 完整｜usable 只缺角色編號、補得回來：玩家可以選｜odd 其他形狀：不可選，原樣留著 */
export function kindOf(copy) {
  if (!copy) return 'odd'
  const keys = Object.keys(copy)
  // 有任何一個接回時寫不回去的欄位（不是文字、或不屬於角色與同步的鍵），就不能接回，不然那些東西會不見
  if (!keys.every(k => ownKey(k) && typeof copy[k] === 'string')) return 'odd'
  if (keys.every(k => SETTINGS.has(k))) return 'none'
  if (!copy.rc_name && !copy.rc_grow || copy.rc_grow && !levelOf(copy)) return 'odd'
  return copy.rc_cid ? 'whole' : mend(copy) ? 'usable' : 'odd'
}
export const contents = copy => collect(view(copy))
const same = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every(k => a[k] === b[k]) }
/* 有沒有還沒上雲的進度。沒有雜湊、或起點不可靠（mp_svu，見 progress.mjs 的 seedBase）＝證明不了，當成有 */
export const pending = copy => copy.mp_svu === '1' || num(copy.mp_sv) > num(copy.mp_svc) || !copy.mp_svh || fnv(JSON.stringify(contents(copy))) !== copy.mp_svh
const precious = copy => { const k = kindOf(copy); return k === 'whole' ? pending(copy) : k !== 'none' }

export function backups(store, who) {
  return keysOf(store).filter(k => k === BACKUP + who || k?.startsWith(BACKUP + who + '.')).sort()
    .map(key => { const text = store.getItem(key), copy = read(text); return { key, text, copy, kind: kindOf(copy) } })
}

/* 備份目前的本機資料。只會換掉：同一段進度較早的備份、內容一樣的、或已經在雲端的。其餘一律另外放一份 */
export function stash(store, who, prev) {
  if (!Object.keys(prev).length) return
  if (!prev[LINE]) put(store, LINE, prev[LINE] = Math.random().toString(36).slice(2, 12))
  const list = backups(store, who), whole = list.filter(b => b.kind === 'whole'), now = contents(prev), rc = Object.keys(prev).filter(k => k.startsWith('rc_'))
  // 舊版清到一半關頁留下的殘骸：東西都在備份裡、只是比較少。備份它只會害到完整的那份
  if (whole.some(b => rc.length < Object.keys(b.copy).filter(k => k.startsWith('rc_')).length && rc.every(k => prev[k] === b.copy[k]))) return
  // 認不得形狀的內容已經原樣備份過（登出重試）：不用再放一份
  if (list.some(b => b.copy && same(b.copy, prev))) return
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
  const open = backups(store, uid).filter(b => b.kind === 'odd' || b.kind === 'usable' || b.kind === 'whole' && (!cloud || pending(b.copy) && !same(contents(b.copy), cloud)))
  if (!open.length) return { way: 'cloud', open }
  const [one] = open, c = one.copy
  if (open.length === 1 && one.kind === 'whole' && (!cloud || csv > 0 && num(c.mp_svc) === csv && c.rc_cid === (m.cid || cloud.rc_cid) &&
      (!c.mp_uid || c.mp_uid === uid) && levelOf(c) >= levelOf(cloud)))
    return { way: 'local', open, use: one }
  return { way: 'ask', open }
}

/* 把備份放回本機時的同步記號：一定要編成「比雲端新」，不然存檔程式會以為兩邊一樣、不補送 */
export function resume(copy, uid, row) {
  const csv = num(row?.map1?.sv), out = { ...mend(copy), mp_uid: uid, mp_svc: String(csv), mp_sv: String(Math.max(num(copy.mp_sv), num(copy.mp_svc), csv) + 1), mp_svh: copy.mp_svh || '-', mp_pick: String(csv), mp_svo: uid }
  delete out.mp_svu
  delete out.mp_yield   // 上一次「重新載入改用雲端」的記號，不能帶進來
  return out
}

/* 歷史備份存成 [{raw 原字串, at 搬進來的時間（12-23 起才有）}]。讀不懂的整段當成一份，不丟 */
function pastOf(text) {
  if (!text) return []
  try { const a = JSON.parse(text); if (Array.isArray(a)) return a } catch {}
  return [{ raw: text }]
}
/* 用掉的、玩家沒選的備份，一律把原字串搬進 PAST，搬好了才清原位；一模一樣的不重複放，不刪舊的。
   玩家放棄雲端那份時，也照樣留一份。空間不夠搬就不清原位（activate），下次還看得到 */
export function putAway(store, uid, { use, open, asked }, row) {
  const lost = open.map(b => b.text)
  if (use && asked && row?.map1?.ls) lost.unshift(JSON.stringify({ ...row.map1.ls, mp_svc: String(num(row.map1.sv)), mp_sv: String(num(row.map1.sv)), ...(num(row.map1.t) && { mp_svt: String(num(row.map1.t)) }) }))
  if (!lost.length) return { set: {}, drop: [] }
  const past = pastOf(store.getItem(PAST + uid)), at = Date.now()
  const fresh = lost.filter((raw, i) => lost.indexOf(raw) === i && !past.some(o => o?.raw === raw))
  return { set: { [PAST + uid]: JSON.stringify([...fresh.map(raw => ({ raw, at })), ...past]) }, drop: open.map(b => b.key) }
}

/* 步驟 2：記下待辦。next＝換完之後的完整內容，drop＝另外要刪的鍵，auth＝{key, login} 登出要清的憑證，只清那一次登入的。先確定空間夠把內容再寫一遍，免得清掉之後寫不回來 */
// spare＝做完之後至少還要剩多少字元。存進歷史備份時用：留給之後的存檔，備份不能把空間佔光
export const SPARE = 262144
export function commit(store, next, drop = [], auth = null, spare = 0) {
  const text = JSON.stringify({ v: 1, next, drop, auth })
  try { put(store, ROOM, 'x'.repeat(text.length + spare)); put(store, MOVE, text) }
  finally { store.removeItem(ROOM) }
}
// 憑證屬於哪一次登入（換新憑證時不變，重新登入才變）。讀不到就回空字串
export const loginOf = text => { try { return JSON.parse(atob(read(text).access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id || '' } catch { return '' } }
/* 步驟 3、4：照待辦做完。沒有待辦（或是舊版的記號）就不動。own(k)＝屬於角色與同步的鍵 */
export function finish(store, own) {
  if (store.getItem(ROOM) !== null) store.removeItem(ROOM)   // 試空間時關頁留下的墊檔
  const plan = read(store.getItem(MOVE))
  if (!plan?.next) return false
  for (const k of keysOf(store)) if (own(k) && !(k in plan.next)) store.removeItem(k)
  for (const [k, v] of Object.entries(plan.next)) if (store.getItem(k) !== v) put(store, k, v)
  if (plan.auth) {
    const now = loginOf(store.getItem(plan.auth.key))   // 關頁之後又重新登入了：那是新的憑證，留著
    if (!now || !plan.auth.login || now === plan.auth.login) store.removeItem(plan.auth.key)
  }
  for (const k of plan.drop) store.removeItem(k)
  store.removeItem(MOVE)
  return true
}

/* 清理歷史備份（設定選單、標題畫面）。程式自己從來不刪，只有玩家一份一份勾選才刪。
   只列 PAST：換帳號時沒選的、已經接回用過的。realm.map.local.* 可能是還沒上雲的唯一一份，不列。 */
export const LOW = 1048576   // 剩不到 1 MB（以字元計，瀏覽器一般給五百多萬）就在設定裡出現清理入口
export const TIGHT = 65536   // 再存一次就可能滿：主動說一聲
// 還放不放得下這麼多字。真的寫寫看最準（每種瀏覽器的上限不同），寫完立刻拿掉
export function roomFor(store, chars) {
  try { store.setItem(ROOM, 'x'.repeat(chars)); return true } catch { return false } finally { store.removeItem(ROOM) }
}
export function pastList(store) {
  const mine = store.getItem('realm.map.owner') || store.getItem('mp_uid') || ''
  return keysOf(store).filter(k => k?.startsWith(PAST)).flatMap(key => pastOf(store.getItem(key)).map(o => {
    const raw = typeof o?.raw === 'string' ? o.raw : JSON.stringify(o), copy = read(raw), text = k => typeof copy?.[k] === 'string' ? copy[k] : ''
    const t = [text('mp_svt'), text('mp_post'), text('mp_saveT'), o?.at].map(Number).find(v => v > 1e12) || 0
    return { key, raw, name: text('rc_name'), lv: levelOf(copy), t, size: raw.length, other: key !== PAST + mine }
  })).sort((a, b) => a.t - b.t)
}
/* picks＝pastList 給的那幾份。每次都重讀再寫：別的分頁可能剛放進新的一份 */
export function pastDrop(store, picks) {
  for (const key of new Set(picks.map(p => p.key))) {
    const gone = picks.filter(p => p.key === key).map(p => p.raw)
    const rest = pastOf(store.getItem(key)).filter(o => !gone.includes(typeof o?.raw === 'string' ? o.raw : JSON.stringify(o)))
    if (rest.length) put(store, key, JSON.stringify(rest)); else store.removeItem(key)
  }
}
