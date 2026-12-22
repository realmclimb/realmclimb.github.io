/* 領獎憑據：綁「帳號＋角色＋結算編號」，不綁分頁。重新整理、換裝置、世界重啟都還在，領過回報才刪。
   結算編號＝世界編號.野獸.重生代，同一次死亡對同一個角色只有一張；前端把領過的編號和角色存檔放在一起（map/mp/world_pay.mjs），
   所以「發了獎、回報沒送到」再補送時也不會領第二次。註解只用區塊註解。 */
export const KEEP_MS = 72 * 3600e3 /* 沒領的保留三天（要求至少 24 小時） */
export const SHARDS = 32, MAX_PER = 2000
export const whoKey = (uid, cid) => uid + '|' + (cid || '')
const shardOf = k => { let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return ((h ^ (h >>> 13)) >>> 5) % SHARDS }
export class Claims {
  constructor() { this.m = new Map(); this.dirty = new Set() }
  /* 1＝自己出過傷（經驗、掉落、任務）；2＝隊友打倒、自己在附近（只有經驗） */
  add(key, sid, id, gen, kind, total, now) {
    let l = this.m.get(key); if (!l) this.m.set(key, (l = new Map())); if (l.has(sid)) return false
    if (l.size >= MAX_PER) l.delete(l.keys().next().value)
    l.set(sid, [sid, id, gen, kind, total, now]); this.dirty.add(shardOf(key)); return true
  }
  /* 給前端的列：[結算編號, 野獸, 重生代, 種類, 總傷害]。一次最多 100 張，領完再給 */
  list(key) { const l = this.m.get(key); return l ? [...l.values()].slice(0, 100).map(v => v.slice(0, 5)) : [] }
  got(key, sids) { const l = this.m.get(key); if (!l) return 0; let n = 0; for (const s of sids) if (l.delete(s)) n++; if (n) this.dirty.add(shardOf(key)); if (!l.size) this.m.delete(key); return n }
  expire(now) { for (const [k, l] of this.m) { for (const [s, v] of l) if (now - v[5] > KEEP_MS) { l.delete(s); this.dirty.add(shardOf(k)) } if (!l.size) this.m.delete(k) } }
  /* 分成 32 格存，有變的格才寫，避免一格太大 */
  save(all) {
    const out = {}, want = all ? new Set(Array.from({ length: SHARDS }, (_, i) => i)) : this.dirty; if (!want.size) return out
    for (const i of want) out['pay:' + i] = []
    for (const [k, l] of this.m) { const a = out['pay:' + shardOf(k)]; if (a) a.push([k, [...l.values()]]) }
    this.dirty = new Set(); return out
  }
  unsave(d) { for (const k in d) if (k.startsWith('pay:')) this.dirty.add(+k.slice(4)) }
  load(all) {
    for (const f in all || {}) if (f.startsWith('pay:') && Array.isArray(all[f])) for (const e of all[f]) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !Array.isArray(e[1])) continue
      const l = new Map(); for (const v of e[1]) if (Array.isArray(v) && typeof v[0] === 'string' && Number.isSafeInteger(v[1]) && Number.isFinite(v[5])) l.set(v[0], v)
      if (l.size) this.m.set(e[0], l)
    }
  }
}
