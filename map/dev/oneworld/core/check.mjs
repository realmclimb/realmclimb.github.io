/* 上傳內容的白名單檢查：不在表上的欄位、型別不對、太長的一律丟掉，不解讀遊戲內容。註解只用區塊註解。 */
const int = (a, b) => v => Number.isSafeInteger(v) && v >= a && v <= b
const str = n => v => typeof v === 'string' && v.length <= n
const orNull = f => v => v === null || f(v)
const PEER = /^[A-Za-z0-9_-]{1,40}$/, PID = v => typeof v === 'string' && v.length <= 80
const arr = (n, f) => v => Array.isArray(v) && v.length <= n && v.every(f)
const obj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const small = n => v => { try { return JSON.stringify(v).length <= n } catch (e) { return false } }
export const isPeer = v => typeof v === 'string' && PEER.test(v)

/* 看得到這個人的玩家才收到 */
export const META = {
  g: v => v === 'm1', n: str(16), k: v => typeof v === 'string' && v.length <= 8192 && /^[A-Za-z0-9+/=]*$/.test(v), style: str(24), tt: orNull(str(24)), ci: orNull(v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v)),
  cosmetics: int(0, 255), cloak: str(24), lv: int(1, 999), enchant: orNull(v => v === 'fire' || v === 'ice'), mv: int(0, 1e6),
}
/* 只給隊友與邀請對象 */
export const SOCIAL = {
  pty: v => obj(v) && PID(v.id) && (v.ld === '' || isPeer(v.ld)) && arr(6, isPeer)(v.m),
  pinv: arr(5, v => obj(v) && isPeer(v.to) && PID(v.id) && int(0, 1e9)(v.n) && small(240)(v)),
  pans: arr(8, v => obj(v) && isPeer(v.to) && PID(v.id) && int(0, 1e9)(v.n) && small(240)(v)),
}
/* 只給負責那群野獸的主控 */
export const DAMAGE = {
  d72: arr(64, r => Array.isArray(r) && r.length <= 8 && int(0, 199)(r[0]) && int(0, 1e9)(r[1]) && int(0, 1e6)(r[2]) && small(2048)(r)),
  dBlade72: orNull(v => obj(v) && small(2048)(v)), sc72: orNull(v => Array.isArray(v) && small(2048)(v)),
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
    if (obj(l) && int(1, 1e9)(l.n) && l.n > after && typeof l.t === 'string') { after = l.n; const t = l.t.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80); if (t) out.push([l.n, t]) }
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
/* 傷害帳不放在這裡（見 ledRow）；死亡那一列第 25 欄放 [人數, 總傷害]，世界拿來對帳 */
export const mobRow = r => Array.isArray(r) && (r.length === 26 || r.length === 27) && int(0, 199)(r[0]) && int(0, 1e9)(r[1]) && Number.isFinite(r[2]) && Number.isFinite(r[3]) && int(0, 1e7)(r[5]) && int(0, 6)(r[6]) && small(4096)(r)
/* 傷害帳的增量：[野獸編號, 重生代, [[玩家（編號或 peer）, 總傷害, 其中千羽, 已確認到第幾擊], …]]。一次最多 600 人，再多就分批 */
export const ledRow = r => Array.isArray(r) && r.length === 3 && int(0, 199)(r[0]) && int(0, 1e9)(r[1]) && Array.isArray(r[2]) && r[2].length <= 600 && r[2].every(p => Array.isArray(p) && p.length === 4 && (int(1, 65535)(p[0]) || isPeer(p[0])) && int(1, 1e6)(p[1]) && int(0, p[1])(p[2]) && int(0, 1e6)(p[3]))
/* 千羽收據：['senba', 出手者, 施放號, 最後序號, 命中, 群] */
export const senbaRow = r => Array.isArray(r) && r.length === 6 && r[0] === 'senba' && isPeer(r[1]) && int(0, 1e12)(r[2]) && int(0, 63)(r[3]) && Array.isArray(r[4]) && int(0, 99)(r[5]) && small(4096)(r)
