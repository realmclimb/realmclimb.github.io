/* 野獸的生命、死亡、重生、獎勵資格：唯一由世界決定。
   玩家只提出「第幾次出手、用哪一招、打哪隻的哪一代、本機算出多少」，世界檢查招式、距離、節奏、傷害上限後才扣血；
   不合理的那一刀直接作廢（照樣確認編號，前端把預測的血量收回）。主控只管野獸往哪走、做什麼動作，不能改血量、不能宣布死亡、不能替別人報傷害。
   貢獻與請求都記在「這隻、這一代」底下：對甲怪的請求不會變成乙怪的資格，換代就全部清空。
   不認識連線，對外只透過 io 回呼：hit、ack、sen、vit、pay。註解只用區塊註解。 */
import { HOMES } from './mobs.mjs'
import { CANCEL, HOME, LV_CAP, MOVES, RESPAWN_R, RESPAWN_S, SENBA, SHARE_R, SPECIES, capOf, craneCap, inTown, speedOf } from './rules.mjs'
import { whoKey } from './claims.mjs'

export const FIGHT_DEFAULTS = {
  slack: 3 /* 距離寬限（公尺）：兩邊畫面都有零點幾秒的延遲 */, shot: 10 /* 飛行物：出手到命中之間玩家可能已走開 */, bank: 2500 /* 出招時間可以先用後還的毫秒數，吸收網路抖動 */, early: 2500 /* 冷卻可提早的毫秒數，同上 */,
  warpMs: 800 /* 傳送後多久才能出手 */, run: 17, runCap: 40 /* 移動預算：每秒補多少公尺、最多存多少。全點敏捷衝刺每秒 12.4，加上突進與影步平均不到 16 */,
  still: 500 /* 傳送前要停住多少毫秒（卷軸唸 1.5 秒、倒地 3.6 秒，扣掉網路抖動） */, hops: 4, hopMs: 15000 /* 傳送額度：最多存幾次、多久補一次；回西門外不算 */, wallMs: 2500 /* 進城多久之後，牆外的刀就不算（剛跑進來的那一刀照算） */, leash: 300, respawnMs: RESPAWN_S * 1000, hp: null /* 測試用：指定生命 */, loose: false /* 測試用：只驗同步協定時關掉節奏、距離與上限。平台層不開放這個設定 */,
}
const DEAD = 6, int = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max, num = (v, max) => Number.isFinite(v) && Math.abs(v) <= max, r2 = v => Math.round(v * 100) / 100

export class Fight {
  constructor(homes, cfg, io) {
    this.cfg = { ...FIGHT_DEFAULTS, ...cfg }; this.io = io; this.mobs = new Map(); this.pace = new Map(); this.casts = new Map(); this.dirtyIds = new Set()
    this.stats = { ok: 0, shape: 0, move: 0, range: 0, pace: 0, cap: 0, warp: 0, row: 0, respawn: 0, off: 0 }
    for (const [sp, hx, hy, n, rad, id0] of homes || HOMES) for (let i = 0; i < n; i++) { const max = this.cfg.hp?.[sp] ?? SPECIES[sp].hp; this.mobs.set(id0 + i, { id: id0 + i, sp, hx, hy, rad, max, gen: 1, hp: max, dead: false, at: 0, x: hx, y: hy, seen: 0, hist: [], led: new Map(), acc: new Map(), pb: 0, stun: 0, moved: false }) }
  }
  touch(m) { this.dirtyIds.add(m.id); m.moved = true }
  vit(m) { this.touch(m); this.io.vit(m) }
  /* 等級是玩家自己報的：存檔本來就由玩家端寫，讀存檔也擋不住改等級，只能保證不超過滿級的上限 */
  lv(e) { return Math.min(LV_CAP, e.meta?.lv | 0 || 1) }

  /* 玩家位置由世界決定收不收，回傳 true＝收。走路、衝刺、突進、影步都在移動預算內。
     超過預算的只有傳送才收：跳之前要停住（唸卷軸、倒地、任務對話、讀檔），而且有額度；回西門外重生不扣額度。
     不收的時候位置停在上一個點，別人看到的、出手距離都以那裡為準；連續不收 0.7 秒就請前端回到那裡（world.mjs 的 fix）。
     卷軸數量存在玩家端，世界查不到，所以只能把傳送壓在「和正常用卷軸一樣慢、每分鐘幾次」 */
  moved(e, x, y, now) {
    const f = this.cfg
    if (!e.at) { e.fuel = f.runCap; e.fuelAt = e.stillAt = e.hopAt = now; e.hop = f.hops; e.cx = x; e.cy = y; return true }
    /* 這段時間補進來的預算先不封頂：網路停兩秒、獨自走動很久才送一次位置，也照平均速度放行 */
    const have = Math.min(f.runCap, e.fuel ?? f.runCap) + (now - (e.fuelAt || now)) / 1000 * f.run, gap = (now - e.at) / 1000; e.fuelAt = now
    if (gap > 0.3) { e.lagTill = now + 300; e.lagBy = Math.min(8, 9 * gap) } /* 卡住再一起到的請求，是他還在前面位置時打的 */
    if (gap > 0.7) e.lateTill = now + 2000 /* 剛卡過：上一段走路可能晚到，停住多久量不準 */
    const still = now - e.stillAt; if (Math.hypot(x - e.cx, y - e.cy) > 0.5) { e.cx = x; e.cy = y; e.stillAt = now } /* 用他自己報的位置算有沒有停住：一直在動的人不算停 */
    const d = Math.hypot(x - e.x, y - e.y); if (d <= have || f.loose) { e.fuel = Math.max(0, have - d); e.off = 0; return true }
    e.fuel = have
    e.hop = Math.min(f.hops, e.hop + (now - e.hopAt) / f.hopMs); e.hopAt = now; const home = Math.hypot(x - HOME[0], y - HOME[1]) < 8
    if ((still >= f.still || now < (e.lateTill || 0)) && (home || e.hop >= 1)) { if (!home) e.hop--; e.warp = now; e.fuel = f.runCap; e.off = 0; return true }
    this.stats.off++; e.off ||= now; return false
  }
  /* 躲在城牆內打牆外的怪不算（TOWN 沒設就沒有這條） */
  walled(e, m, now) { if (!inTown(e.x, e.y)) { e.townAt = 0; return false } e.townAt ||= now; return now - e.townAt > this.cfg.wallMs && !inTown(m.x, m.y) }
  gap(m, x, y, now) { let d = Math.hypot(m.x - x, m.y - y); for (const h of m.hist) if (now - h[0] < 1000) d = Math.min(d, Math.hypot(h[1] - x, h[2] - y)); return d }

  /* ---------- 攻擊請求：[野獸, 重生代, 重送號, 已確認到第幾擊, [每擊…]] ----------
     每擊＝[一般傷害, 必暴傷害, 僵直力, 力量點, 總點數, 打斷秒, 擊退X, 擊退Y, 畫面等級, 已暴擊, 招式, 出手號] */
  strike(e, rows, blades, now) {
    for (const [id, gen, , seq, hits] of rows) {
      const m = this.mobs.get(id); if (!m || gen !== m.gen || !hits?.length) continue
      let last = m.acc.get(e.peer) || 0; if (seq > last) last = seq /* 世界重啟弄丟最後一點紀錄：從前端的號碼接下去，中間不補 */
      const fx = blades?.[id], fit = Array.isArray(fx) && fx[0] === gen && fx[1] === seq, mine = []
      for (let i = last - seq; i < hits.length; i++) {
        last = seq + i + 1; if (m.dead) continue
        const h = hits[i], why = this.check(e, m, h, now); this.stats[why || 'ok']++; if (why) continue
        const crit = !!h[9] || now < m.stun, d = crit ? h[1] : h[0], blade = fit && int(fx[i + 2], 4) ? fx[i + 2] : 0
        const force = Math.min(h[2], this.cfg.loose ? 6 : MOVES[h[10]].force), T = Math.min(h[4], 10 * LV_CAP), P = Math.min(h[3], T)
        m.pb += force * SPECIES[m.sp].mul
        this.io.hit(m, e, [d, h[8], +crit, blade, force, P, T, h[5], h[6], h[7], 0]); mine.push([last, d, h[8], +crit]); this.hurt(m, e, d, now)
      }
      m.acc.set(e.peer, last); this.touch(m); this.io.ack(e, m, last, mine)
    }
  }
  check(e, m, h, now) {
    if (!Array.isArray(h) || h.length < 10 || !int(h[0], 1e6) || !h[0] || !int(h[1], 1e6) || h[1] < h[0] || !(h[2] >= 0 && h[2] <= 6) || !int(h[3], 1e6) || !int(h[4], 1e6) || !num(h[5], 2) || !num(h[6], 20) || !num(h[7], 20) || !int(h[8], 3) || !int(h[9], 1)) return 'shape'
    const f = this.cfg; if (f.loose) return ''
    const M = Object.hasOwn(MOVES, h[10]) ? MOVES[h[10]] : null; if (!M || !int(h[11], 1e9) || Math.hypot(h[6], h[7]) > 8) return 'move'
    if (now - (e.warp ?? -1e9) < f.warpMs) return 'warp'
    if (this.walled(e, m, now)) return 'range'
    if (!e.at || this.gap(m, e.x, e.y, now) > M.reach + SPECIES[m.sp].body + f.slack + (M.shot ? f.shot : 0) + (now < (e.lagTill || 0) ? e.lagBy : 0)) return 'range'
    const k = M.hold ? Math.min(1, Math.max(0, (h[2] - 3) / 2)) : 1, lv = this.lv(e)
    if (h[0] > capOf(h[10], lv, m.sp, !!h[9], k) || h[1] > capOf(h[10], lv, m.sp, true, k)) return 'cap'
    return this.rhythm(e, m, h[10], M, h[11], k, now) ? '' : 'pace'
  }
  /* 節奏：同一次出手每隻最多打 n 下；每次新的出手要付出招時間與冷卻。記在「帳號的第幾條連線」底下（e.lane，見 world.mjs），重連、換角色編號都不會歸零 */
  rhythm(e, m, move, M, cast, k, now) {
    const key = e.lane ?? e.key, f = this.cfg; let p = this.pace.get(key); if (!p) this.pace.set(key, (p = { tat: 0, cd: {}, casts: new Map(), sen: -1e9, at: 0 })); p.at = now
    const ck = e.peer + cast; let c = p.casts.get(ck)
    if (!c) {
      const v = speedOf(this.lv(e)), cost = ((M.hold ? Math.max(0.24, M.hold * k) : 0) + M.t * CANCEL / v) * 1000, cd = (M.hold ? M.cd + 0.6 * k : M.cd / (M.skill ? 1 : v)) * 1000
      if (Math.max(p.tat, now) + cost - now > f.bank || (p.cd[move] || 0) - f.early > now) return false
      p.tat = Math.max(p.tat, now) + cost; p.cd[move] = Math.max(p.cd[move] || 0, now) + cd
      p.casts.set(ck, (c = { move, at: now, n: 0, hits: new Map() })); if (p.casts.size > 12) p.casts.delete(p.casts.keys().next().value)
    }
    const n = c.hits.get(m.id) || 0; if (c.move !== move || n >= M.n || c.n >= (M.all || 1e9) || now - c.at > 4000) return false
    c.hits.set(m.id, n + 1); c.n++; return true
  }

  /* ---------- 千羽：[施放號, [[紙鶴, 野獸, 重生代, 傷害] 或 [紙鶴, -1, 私有編號, X, Y], …]] ---------- */
  cranes(e, pack, now) {
    if (!Array.isArray(pack) || !int(pack[0], 1e12) || !Array.isArray(pack[1]) || pack[1].length > SENBA.cranes) return
    const [seq, rows] = pack, f = this.cfg, C = SENBA; let c = this.casts.get(e.peer); if (c && seq < c.seq) return
    if (!c || seq > c.seq) {
      const lane = e.lane ?? e.key; let p = this.pace.get(lane); if (!p) this.pace.set(lane, (p = { tat: 0, cd: {}, casts: new Map(), sen: -1e9, at: 0 })); p.at = now
      const ok = f.loose || now - p.sen >= (C.cd * 0.8 - C.dur - 2) * 1000; if (ok) p.sen = now
      this.casts.set(e.peer, (c = { seq, last: -1, first: -1, hits: [], at: now, ok, key: e.key }))
    }
    let news = false
    for (const r of rows) {
      if (!Array.isArray(r) || !int(r[0], C.cranes - 1) || r[0] <= c.last) continue
      const [i, id, gen, d] = r; c.last = i; news = true; if (c.first < 0) c.first = i
      const m = id === -1 ? null : this.mobs.get(id), x = m ? m.x : r[3], y = m ? m.y : r[4]
      if (m ? m.dead || m.gen !== gen || !int(d, 1e6) || !d : id !== -1 || !int(gen, 1e6) || !num(x, 5000) || !num(y, 5000)) continue
      if (!f.loose) {
        const why = !c.ok || now - c.at < (i - c.first) * C.every * 1000 - 1500 || now - c.at > 25000 ? 'pace' : now - (e.warp ?? -1e9) < f.warpMs ? 'warp' : m && this.walled(e, m, now) ? 'range' : !e.at || (m ? this.gap(m, e.x, e.y, now) : Math.hypot(x - e.x, y - e.y)) > C.range + 1 + f.slack * 2 ? 'range' : m && d > craneCap(this.lv(e), m.sp) ? 'cap' : ''
        this.stats[why || 'ok']++; if (why) continue
      }
      let n = 1, bursts = 0, burst = null; for (const [h, b] of c.hits) { if (h[1] === id && h[2] === gen) n++; if (b) bursts++ }
      if (m) { this.io.hit(m, e, [d, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]); this.hurt(m, e, d, now) }
      if (n % C.burstEvery === 0 && bursts < C.burstMax) {
        const v = []
        for (const o of this.mobs.values()) { if (o.dead || Math.hypot(o.x - x, o.y - y) > C.burstR) continue; v.push([o.id, o.gen]); if (o === m) o.pb += C.burstPoise * SPECIES[o.sp].poise; this.io.hit(o, e, [C.burstDmg, 0, 0, 0, 0, 0, 0, 0, 0, 0, o === m ? 1 + C.burstPoise : 1]); this.hurt(o, e, C.burstDmg, now) }
        burst = [r2(x), r2(y), v]
      }
      c.hits.push([r.slice(0, 5), burst])
    }
    c.seen = now; if (news || rows.length) this.io.sen(e, ['senba', e.peer, c.seq, c.last, c.hits])
  }

  /* 扣血與記貢獻：只有真的被世界接受的傷害才會進這隻、這一代的名單 */
  hurt(m, e, d, now) {
    if (m.dead) return
    m.led.set(e.key, (m.led.get(e.key) || 0) + d); m.hp = Math.max(0, m.hp - d); this.touch(m)
    if (!m.hp) { m.dead = true; m.at = now; m.stun = 0; m.pb = 0; this.io.dead(m, e) } this.io.vit(m)
  }
  /* 隊友有出傷、自己沒有、離屍體四十公尺內的人：分享經驗。mates(key) 回傳同隊在線的人 */
  shares(m, mates) { const out = new Map(); for (const k of m.led.keys()) for (const e of mates(k)) if (!m.led.has(e.key) && Math.hypot(e.x - m.x, e.y - m.y) <= SHARE_R) out.set(e.key, e); return out.keys() }

  /* ---------- 主控送來的一列：只採用位置與動作。回傳要存、要轉送的列；null＝不收 ---------- */
  row(e, r, now, near) {
    const m = this.mobs.get(r[0]); if (!m) return null
    /* 放棄追擊（旗標 32，v0.19 之後才有）跑回家：到家補滿血、換一代。要真的跑過一秒以上，不能站在原地說補就補 */
    if (r[1] === m.gen + 1 && !m.dead && r[6] !== DEAD && m.leashAt && now - m.leashAt > 1000 && now - m.leashAt < 90000 && Math.hypot(r[2] - m.hx, r[3] - m.hy) < m.rad + 14) this.respawn(m, r, now)
    if (r[1] !== m.gen) { if (r[1] === m.gen + 1 && m.dead && r[6] !== DEAD && now - m.at >= this.cfg.respawnMs - 1000 && !near(m.hx, m.hy, RESPAWN_R - 3) && Math.hypot(r[2] - m.hx, r[3] - m.hy) < m.rad + 12) this.respawn(m, r, now); else { this.stats.respawn += r[1] > m.gen; this.io.vit(m); return null } }
    if (m.dead !== (r[6] === DEAD)) { if (r[6] === DEAD && !m.dead && now - (m.told || 0) > 500) { m.told = now; this.io.vit(m) } return null } /* 主控以為死了、或還沒聽說死了：以世界為準 */
    const d = Math.hypot(r[2] - m.x, r[3] - m.y), dt = Math.min(20, (now - m.seen) / 1000)
    if (m.seen && !this.cfg.loose && (d > (m.dead ? 8 : SPECIES[m.sp].dash * dt + 4) || Math.hypot(r[2] - m.hx, r[3] - m.hy) > this.cfg.leash)) { this.stats.row++; e.odd = (e.odd || 0) + 1; return null }
    if (d > 0.005 || !m.seen) { m.x = r[2]; m.y = r[3]; m.hist.push([now, m.x, m.y]); if (m.hist.length > 10) m.hist.shift() } m.seen = now
    if (r[18] & 32) m.leashAt ||= now; else m.leashAt = 0
    const p = r[26]; if (Array.isArray(p) && p[2] > 0 && now >= m.stun && m.pb >= SPECIES[m.sp].poise - 0.01) { m.stun = now + Math.min(1.1, p[2]) * 1000 + 100; m.pb = 0 } /* 破綻：累積的僵直力真的夠才算數 */
    r = r.slice(); r[1] = m.gen; r[5] = m.hp; r[24] = []; if (m.dead) r[7] = this.age(m, now); return r
  }
  respawn(m, r, now) { m.gen++; m.leashAt = 0; m.dead = false; m.hp = m.max; m.led = new Map(); m.acc = new Map(); m.pb = 0; m.stun = 0; m.x = r[2]; m.y = r[3]; m.hist = []; m.seen = 0; m.at = now; this.vit(m) }
  age(m, now) { return Math.min(1000, r2((now - m.at) / 1000)) }
  corpse(m, r, now) { const c = r ? r.slice() : [m.id, 0, m.x, m.y, 0, 0, 0, 0, '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, [], [], null]; c[1] = m.gen; c[2] = c[19] = r2(m.x); c[3] = c[20] = r2(m.y); c[5] = 0; c[6] = DEAD; c[7] = this.age(m, now); c[24] = []; if (c.length > 26) c[26] = null; return c }
  /* 該重生卻一直沒重生（主控卡住或故意）：回傳群裡有這種野獸就換主控 */
  late(m, now, near) { return m.dead && now - m.at > this.cfg.respawnMs + 15000 && !near(m.hx, m.hy, RESPAWN_R) }
  vital(m, now) { return m.dead ? [m.id, m.gen, 0, 1, r2(m.x), r2(m.y), this.age(m, now)] : [m.id, m.gen, m.hp, 0] }
  sweep(now) { for (const [k, c] of this.casts) if (now - c.seen > 40000) this.casts.delete(k); for (const [k, p] of this.pace) if (now - p.at > 120000) this.pace.delete(k) }

  /* ---------- 存檔 ---------- */
  save(all) { const d = {}; for (const m of this.mobs.values()) if (all ? m.moved : this.dirtyIds.has(m.id)) d['mob:' + m.id] = { v: 3, gen: m.gen, hp: m.hp, dead: m.dead, at: m.at, x: r2(m.x), y: r2(m.y), l: [...m.led], a: [...m.acc] }; this.dirtyIds.clear(); return d }
  unsave(d) { for (const k in d) if (k.startsWith('mob:')) this.dirtyIds.add(+k.slice(4)) }
  load(all) {
    const pairs = l => (Array.isArray(l) ? l.filter(p => Array.isArray(p) && typeof p[0] === 'string' && Number.isFinite(p[1])) : [])
    for (const k in all || {}) { const m = k.startsWith('mob:') && this.mobs.get(+k.slice(4)), s = all[k]; if (!m || s?.v !== 3 || !int(s.gen, 1e9) || !int(s.hp, m.max) || !s.hp !== !!s.dead) continue; Object.assign(m, { gen: s.gen, hp: s.hp, dead: !!s.dead, at: +s.at || 0, x: +s.x || m.hx, y: +s.y || m.hy, led: new Map(pairs(s.l)), acc: new Map(pairs(s.a)), moved: true }) }
  }
}
export { whoKey }
