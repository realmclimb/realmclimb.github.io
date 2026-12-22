/* 上傳內容的白名單檢查：不在表上的欄位、型別不對、太長的一律丟掉，不解讀遊戲內容。註解只用區塊註解。 */
const int = (a, b) => v => Number.isSafeInteger(v) && v >= a && v <= b
const str = n => v => typeof v === 'string' && v.length <= n
const orNull = f => v => v === null || f(v)
const PEER = /^[A-Za-z0-9_-]{1,40}$/, PID = v => typeof v === 'string' && v.length <= 80
const arr = (n, f) => v => Array.isArray(v) && v.length <= n && v.every(f)
const obj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const small = n => v => { try { return JSON.stringify(v).length <= n } catch (e) { return false } }
export const isPeer = v => typeof v === 'string' && PEER.test(v)
/* 看不見的控制字元、會把整行文字左右顛倒的字元：名字不收，聊天刪掉 */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/, HIDE = new RegExp(HIDDEN, 'g')

/* 看得到這個人的玩家才收到 */
export const META = {
  g: v => v === 'm1', n: v => typeof v === 'string' && v.length <= 16 && !HIDDEN.test(v), k: v => typeof v === 'string' && v.length <= 8192 && /^[A-Za-z0-9+/=]*$/.test(v), style: str(24), tt: orNull(str(24)), ci: orNull(v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v)),
  cosmetics: int(0, 255), cloak: str(24), lv: int(1, 999), enchant: orNull(v => v === 'fire' || v === 'ice'), mv: int(0, 1e6),
}
/* 只給隊友與邀請對象 */
export const SOCIAL = {
  pty: v => obj(v) && PID(v.id) && (v.ld === '' || isPeer(v.ld)) && arr(6, isPeer)(v.m),
  pinv: arr(5, v => obj(v) && isPeer(v.to) && PID(v.id) && int(0, 1e9)(v.n) && small(240)(v)),
  pans: arr(8, v => obj(v) && isPeer(v.to) && PID(v.id) && int(0, 1e9)(v.n) && small(240)(v)),
}
/* 攻擊請求：只有世界會讀，不轉給任何玩家。這裡只查外框，合不合理由 fight.mjs 判斷。
   d72＝[[野獸, 重生代, 重送號, 已確認到第幾擊, [每擊…]], …]；sc72＝千羽 [施放號, [[紙鶴, 野獸, 重生代, 傷害]…]] */
const hitRow = h => Array.isArray(h) && h.length >= 10 && h.length <= 12 && h.every(v => typeof v === 'number' || (typeof v === 'string' && v.length <= 12))
export const DAMAGE = {
  d72: arr(56, r => Array.isArray(r) && r.length === 5 && int(0, 199)(r[0]) && int(1, 1e9)(r[1]) && int(0, 1e9)(r[2]) && int(0, 1e6)(r[3]) && arr(64, hitRow)(r[4])),
  dBlade72: orNull(v => obj(v) && small(8192)(v)), sc72: orNull(v => Array.isArray(v) && v.length === 2 && arr(12, r => Array.isArray(r) && r.length <= 5 && r.every(Number.isFinite))(v[1])),
}
export function pick(d, table) {
  let out = null
  for (const k in table) if (Object.hasOwn(d, k)) { let ok = false; try { ok = table[k](d[k]) } catch (e) {} if (ok) (out || (out = {}))[k] = d[k] }
  return out
}
/* 聊天：一次更新最多帶 8 句（{n,t,q}），只收還沒收過的 */
export function chatLines(say, after) {
  if (!obj(say)) return []
  const out = []
  for (const l of (Array.isArray(say.q) ? say.q.slice(-7) : []).concat(say))
    if (obj(l) && int(1, 1e9)(l.n) && l.n > after && typeof l.t === 'string') { after = l.n; const t = l.t.replace(HIDE, '').trim().slice(0, 80); if (t) out.push([l.n, t]) }
  return out
}
/* 戰鬥特效事件環 → 只取新事件，並把暴擊、附魔旗標拆回每一筆：[序號, 種類, …, 暴擊, 附魔] 另包成 [事件, 旗標] */
export function newEvents(list, crit, blade, after) {
  if (!Array.isArray(list)) return []
  const out = [], n = Math.min(16, list.length), base = list.length - n
  crit = int(0, 65535)(crit) ? crit : 0; blade = int(0, 2 ** 48 - 1)(blade) ? blade : 0
  for (let i = 0; i < n; i++) {
    const e = list[base + i]; if (!Array.isArray(e) || e.length > 10 || !int(1, 1e12)(e[0]) || e[0] <= after) continue
    if (!e.every(v => typeof v === 'number' || (typeof v === 'string' && v.length <= 40))) continue
    const off = n - 1 - i; after = e[0]
    out.push([e, ((crit >>> off) & 1) | (Math.floor(blade / 8 ** off) % 8 << 1)])
  }
  return out
}
/* 野獸快照列：只查外框（長度、編號、數字範圍），內容由前端 apply() 再查一次 */
/* 生命、重生代、死活由世界覆寫，主控填什麼都沒用（見 fight.mjs 的 row） */
export const mobRow = r => Array.isArray(r) && (r.length === 26 || r.length === 27) && int(0, 199)(r[0]) && int(0, 1e9)(r[1]) && Number.isFinite(r[2]) && Number.isFinite(r[3]) && int(0, 1e7)(r[5]) && int(0, 6)(r[6]) && small(4096)(r)
/* 回報已領的結算編號 */
export const sidOk = v => typeof v === 'string' && v.length <= 40 && /^[a-z0-9.]+$/.test(v)
export const cidOk = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v)
