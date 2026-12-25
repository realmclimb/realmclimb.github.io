// v0.20 技能規則：學習與升階、傷害、範圍、施放流程、特殊效果、快捷列與冷卻。數值在 skills020.mjs。
// 純邏輯：不碰畫面、存檔、網路，全部由呼叫端傳進來（combat.js 接線時只做轉接）。座標沿用戰鬥的 X、Y 與面向（0 朝 +Y、順時針）。
import { UNIT, NEW, TIER, RULE, RARE_DROP, spellGrowth, WEAPON, STAT, infoOf, isRare, rares, weaponOf, levelOf } from './skills020.mjs'
import { remain, critChance } from './stats_v2.mjs'

export * from './skills020.mjs'

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const turn = a => Math.atan2(Math.sin(a), Math.cos(a))
const EPS = 1e-9
const alive = m => !!m?.cb && m.cb.st !== 'dead' && m.cb.hp > 0
const bodyR = m => m.cb.body ?? 0.6

// ============================== 學習與升階 ==============================
// 存檔都在 rc_grow：sk 已學會的（原欄位）、orb 基礎天賦球（原欄位）、skT { 招式: 2 或 3 }、orbS { 招式: 稀有天賦球數 }。
// 同一個鍵一次寫入，扣球和學會不會只成功一半。舊存檔沒有後兩欄；舊版程式不認得時會原樣保留（GROW.xtra）。
const whole = v => (Number.isSafeInteger(v) && v > 0 ? v : 0)
const table = (o, ok) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([, v]) => ok(v)))
export function growView(j) {
  return {
    lv: Math.max(1, whole(j?.lv)),
    sk: Array.isArray(j?.sk) ? [...new Set(j.sk.filter(k => typeof k === 'string'))] : [],
    orb: whole(j?.orb),
    skT: table(j?.skT, v => v === 2 || v === 3),
    orbS: table(j?.orbS, v => whole(v) > 0),
  }
}
// 寫回時其他欄位原樣帶著；沒用到的新欄位不寫，舊存檔不會無故變動
export function growPatch(j, g) {
  const out = { ...j, sk: g.sk, orb: g.orb }
  for (const k of ['skT', 'orbS']) {
    if (Object.keys(g[k]).length) out[k] = g[k]
    else delete out[k]
  }
  return out
}
export const tierOf = (g, id) => (!g.sk.includes(id) ? 0 : infoOf(id)?.noTier ? 1 : g.skT[id] || 1)

// 下一步要什麼：{ tier, lv, req, orb: 'basic'｜'rare'｜'', n }；已到頂或不認得回 null
export function nextStep(g, id) {
  const S = infoOf(id), tier = tierOf(g, id) + 1
  if (!S || tier > (S.noTier ? 1 : TIER.max)) return null
  const n = isRare(id) ? TIER.rareOrb[tier] : tier === 1 ? RULE.firstOrb[NEW[id] ? 0 : 1] : TIER.orb[tier]
  // 等級與能力只在第一次學時看；升階只要天賦球（換下加能力的外觀，不會讓已學會的招式升不了）
  return { tier, lv: tier === 1 ? levelOf(id) : 1, req: (tier === 1 && S.req) || {}, orb: !n ? '' : isRare(id) ? 'rare' : 'basic', n }
}
const held = (g, id, orb) => (orb === 'rare' ? g.orbS[id] || 0 : g.orb)
// stats＝有效能力（含外觀加成，和現行技能視窗相同）。lack 逐項列出還缺什麼，介面直接照著寫
export function check(g, stats, id) {
  const step = nextStep(g, id)
  if (!step) return { ok: false, step: null, lack: [] }
  const lack = []
  if (g.lv < step.lv) lack.push({ k: 'lv', need: step.lv, have: g.lv, text: '等級 ' + step.lv })
  for (const [k, n] of Object.entries(step.req)) if (!(stats[k] >= n)) lack.push({ k, need: n, have: stats[k] ?? 0, text: STAT[k] + ' ' + n })
  if (step.n && held(g, id, step.orb) < step.n)
    lack.push({ k: 'orb', need: step.n, have: held(g, id, step.orb), text: orbName(id, step.orb) + ' ×' + step.n })
  return { ok: !lack.length, step, lack }
}
export const orbName = (id, orb) => (orb === 'rare' ? '稀有天賦球「' + infoOf(id).name + '」' : '基礎天賦球')

// 學會或升一階。save(next) 要真的寫進存檔並回 true；失敗就當沒發生，球不會不見
export function advance(g, stats, id, save) {
  const c = check(g, stats, id)
  if (!c.ok) return { ok: false, lack: c.lack, g }
  const { step } = c, next = { ...g, sk: [...g.sk], skT: { ...g.skT }, orbS: { ...g.orbS } }
  if (step.orb === 'rare') {
    if (!(next.orbS[id] -= step.n)) delete next.orbS[id]
  } else if (step.orb) next.orb -= step.n
  if (step.tier === 1) next.sk.push(id)
  else next.skT[id] = step.tier
  if (save(next) !== true) return { ok: false, lack: [], failed: true, g }
  return { ok: true, tier: step.tier, g: next }
}

// 擊倒掉稀有天賦球：先擲一次有沒有掉，中了再挑哪一招。只給手上武器還用得到的；那把武器的都集滿了，才放寬到其他武器還缺的，全部集滿就不掉
export function rollRare(elite, luck, hand, g, rand = Math.random) {
  if (!(rand() < Math.min(1, RARE_DROP[elite ? 1 : 0] * luck))) return ''
  const wants = rares().filter(id => TIER.max - tierOf(g, id) > (g.orbS[id] || 0)), mine = wants.filter(id => infoOf(id).wp === hand), pool = mine.length ? mine : wants
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))] : ''
}

// ============================== 數值 ==============================
const spec = id => NEW[id]
export const tierK = tier => TIER.mul[tier] || 1
export const cdOf = (id, tier = 1) => spec(id).cd * (TIER.cd[tier] || 1)
// 出手時間：法術看 castMul，其餘看攻速（和現行技能相同）。格擋的 0.8 秒、蓄力的 1 秒是規則，不會被攻速縮短
export function timing(id, d) {
  const S = spec(id), k = S.kind === 'magic' ? d.castMul || 1 : 1 / (d.atkSpeed || 1), fixed = S.guard?.win ?? S.charge ?? 0
  return { k, at: fixed + (S.at - fixed) * k, cast: fixed + (S.cast - fixed) * k, gap: (S.gap || 0) * (S.stay ? 1 : k) }
}
// 攻擊力倍率：物理攻擊、魔法攻擊；弓是物理攻擊再乘命中的遠程加成（能力表原有的「命中：遠程 +1%／點」）
export const attackMul = (kind, d) => (kind === 'magic' ? (RULE.tune ? spellGrowth(d.v2.int) : d.spellMul) : kind === 'ranged' ? d.dmgMul * d.throwMul : d.dmgMul)
const attr = (kind, v) => (kind === 'magic' ? v.int : kind === 'ranged' ? v.acc : v.str)

// 一擊的傷害。hit＝{ id, tier, x, sure 必暴, back 背擊, add 加進這一刀的固定傷害 }
// c＝野獸的 cb；o＝{ d 角色派生值, gear, lvDeal 等差, boost 反擊倍率, war 戰吼倍率, ench 火附魔倍率, now 戰鬥時鐘, rand }
// 回傳兩個取整後的值：一般與暴擊。出手端算一次就送出去，主控只在兩個之間選，所以每個人看到的數字相同。
export function strike(hit, c, o) {
  const S = spec(hit.id), { d } = o, v = d.v2, gear = o.gear || { dmg: 1, crit: 0 }
  const base = (hit.x ?? S.x) * UNIT * tierK(hit.tier) * (hit.back ? 1 + S.back : 1) * (o.ench || 1)
  const def = remain(attr(S.kind, v), armorNow(c, o.now) * (1 - (S.ignore || 0)), v.armorPen)
  const own = base * attackMul(S.kind, d) * gear.dmg, power = (own + Math.min(hit.add || 0, S.guard?.cap[hit.tier || 1] ?? 0)) * (o.lvDeal ?? 1) * def
  const boost = (o.boost || 1) * (o.war || 1)
  const rolled = !!hit.sure || (o.rand || Math.random)() < critChance(d.crit + gear.crit)
  const normal = Math.max(1, Math.round(power * boost)), forced = Math.max(1, Math.round(power * d.critDmg * boost))
  return { normal, forced, rolled, value: rolled ? forced : normal }
}
// 一擊的完整結果：傷害、僵直招式力、打斷、推力、要掛的效果 fx（補上目標的 gen 交給 fxHit）。先用原本的防禦算傷害、扣血，目標沒死才掛
export function resolve(hit, m, o) {
  const S = spec(hit.id)
  return { ...strike(hit, m.cb, o), force: S.force, brk: !!S.brk, push: S.push || 0, stag: S.stag || 0, fx: fxTable(hit.id).length ? { id: hit.id, by: hit.by || 'me', cast: hit.cast || 0, i: hit.i || 0 } : null }
}
// 介面顯示的傷害：自己的攻擊力算進去、還沒扣目標防禦；多段回傳每段與合計；back 背後命中、min 沒蓄力
export function shown(id, tier, d, gear = { dmg: 1 }) {
  const S = spec(id), raw = S.x * UNIT * tierK(tier) * attackMul(S.kind, d) * gear.dmg, one = Math.round(raw)
  return { one, n: S.n, all: one * S.n, back: Math.round(raw * (1 + (S.back || 0))), min: Math.round((raw * (S.min || S.x)) / S.x) }
}
// 說明文字：把 {欄位} 換成數字
export function describe(id) {
  const S = spec(id), p = v => Math.round(v * 100)
  const m = {
    ...S, ...S.shape, ...S.guard, dist: Math.abs(S.move?.dist ?? S.shape.dist ?? 0), ignore: p(S.ignore || 0), back: p(S.back || 0), blink: S.blink?.range,
    sunder: p(S.sunder?.k || 0), sdur: S.sunder?.dur, slow: p(S.slow?.k || 0), sldur: S.slow?.dur, root: S.root?.dur, rootE: S.root?.elite, cap: S.guard?.cap.slice(1).join('／'), fall: p(1 - (S.shape.fall ?? 1)),
  }
  return S.desc.replace(/\{(\w+)\}/g, (_, k) => m[k])
}

// ============================== 掛在野獸身上的效果 ==============================
// 存在野獸的 cb.skillFx：{ on: { 種類: { 招式: { k 強度, until 到期, by 最後刷新的人 } } }, seq 已套用到第幾號事件, seen 收過的命中 }。
// 每一招各自計時，生效的是還沒到期裡最強的：強的先結束，弱的還在就接手。全隊共用同一份，同一招再中只重新計時，不疊加。
// 多人規則：命中由掌管這隻怪的人確認（fxHit）→ 廣播 → 其他人照單套用（fxSync）。強度和秒數都查表，不收別人傳來的數字。
//   命中＝{ id 招式, by 施放者, cast 這個人的第幾次施放, i 第幾段, gen 目標第幾代 }；同一筆只算一次，重送、太舊、別代的都不收。
const KINDS = ['sunder', 'slow', 'root'], KEEP_SEEN = 48, OLD_CASTS = 24
const newFx = () => ({ on: {}, seq: 0, seen: [] })
const fxTable = id => (typeof id === 'string' && Object.hasOwn(NEW, id) ? KINDS.filter(k => NEW[id][k]) : [])
// 菁英的減速與定身照表縮短，破甲不縮
export const fxOf = (id, elite, boss = false) => fxTable(id).map(k => { const E = NEW[id][k]; return [k, k === 'root' ? 1 : E.k, boss && E.boss != null ? E.boss : elite && E.elite != null ? E.elite : E.dur] })
const uint = v => Number.isSafeInteger(v) && v >= 0
function put(c, id, by, now, left = Infinity) {
  const F = (c.skillFx ||= newFx())
  for (const [kind, k, dur] of fxOf(id, !!c.elite, !!c.boss)) {
    const all = (F.on[kind] ||= {}), was = all[id], until = now + Math.min(dur, left)
    for (const q in all) if (all[q].until <= now) delete all[q]
    if (until > now) all[id] = { k, until: was ? Math.max(was.until, until) : until, by }
  }
}
// 掌管這隻怪的人：確認一筆命中。收了就套用並回傳要廣播的列；不收回 null
export function fxHit(c, gen, hit, now) {
  if (c.st === 'dead' || !fxTable(hit?.id).length || typeof hit.by !== 'string' || !hit.by || !uint(hit.cast) || !uint(hit.i) || hit.i > 63 || hit.gen !== gen) return null
  const F = (c.skillFx ||= newFx()), key = hit.by + '|' + hit.cast + '|' + hit.i
  if (F.seen.some(q => q[0] === key)) return null
  if (F.seen.some(q => q[1] === hit.by && q[2] - hit.cast > OLD_CASTS)) return null   // 早就過去的施放，不管有沒有收過都不算
  F.seen.push([key, hit.by, hit.cast])
  if (F.seen.length > KEEP_SEEN) F.seen.shift()
  put(c, hit.id, hit.by, now)
  return [hit.id, hit.by, gen, ++F.seq]
}
// 其他人：照廣播套用。號碼比已套用的舊（亂序、重送）、別代、看不懂的都略過。late＝這一列在路上多久（秒），從到期扣掉
export function fxSync(c, gen, row, now, late = 0) {
  if (c.st === 'dead' || !Array.isArray(row) || row.length !== 4) return false
  const [id, by, g, seq] = row
  if (!fxTable(id).length || typeof by !== 'string' || g !== gen || !uint(seq) || !(late >= 0)) return false
  const F = (c.skillFx ||= newFx())
  if (seq <= F.seq) return false
  F.seq = seq
  put(c, id, by, now - late)
  return true
}
// 單人或還沒接多人時：直接掛上
export const fxSolo = (c, id, now, by = 'me') => (fxTable(id).length ? (put(c, id, by, now), true) : false)
// 換人掌管、重連：只帶剩餘秒數，連同已收過的命中一起交接，舊事件不會因為換人又算一次
export function fxPack(c, now) {
  const F = c.skillFx, live = Object.values(F?.on || {}).flatMap(all => Object.entries(all)).filter(([, e]) => e.until > now + EPS)
  return F ? [F.seq, [...new Map(live.map(([id, e]) => [id, [id, e.by, +(e.until - now).toFixed(2)]])).values()], F.seen.map(q => [q[1], q[2], +q[0].split('|').at(-1)])] : null
}
export function fxRestore(c, pack, now) {
  delete c.skillFx
  if (c.st === 'dead' || !Array.isArray(pack) || !uint(pack[0]) || !Array.isArray(pack[1]) || !Array.isArray(pack[2]) || pack[1].length > 27 || pack[2].length > KEEP_SEEN) return false
  const F = (c.skillFx = newFx())
  F.seq = pack[0]
  for (const [by, cast, i] of pack[2]) if (typeof by === 'string' && uint(cast) && uint(i)) F.seen.push([by + '|' + cast + '|' + i, by, cast])
  for (const [id, by, left] of pack[1]) if (fxTable(id).length && typeof by === 'string' && left > 0) put(c, id, by, now, left)
  return true
}
const fxK = (c, kind, now) => {
  let best = 0
  for (const e of Object.values(c.skillFx?.on[kind] || {})) if (e.until > now + EPS && e.k > best) best = e.k
  return best
}
// 現在的破甲是誰最後刷新的（介面、貢獻用）；沒有回 ''
export const sunderBy = (c, now) => Object.values(c.skillFx?.on.sunder || {}).find(e => e.until > now + EPS)?.by || ''
export const armorNow = (c, now = 0) => (c.armor || 0) * (1 - fxK(c, 'sunder', now))
export const moveMul = (c, now) => (fxK(c, 'root', now) ? 0 : 1 - fxK(c, 'slow', now))
// 倒下、重生、回家回滿血、任務重置時呼叫。號碼和收過的命中留著：同一代重置後，重送的舊事件也不能又掛回來
export const clearFx = c => { if (c.skillFx) c.skillFx.on = {} }

// ============================== 範圍 ==============================
const arcHit = (m, x, y, dir, range, arc) => {
  const dx = m.X - x, dy = m.Y - y, dd = Math.hypot(dx, dy), b = bodyR(m)
  return dd <= range + b && (dd <= 1 + b || Math.abs(turn(dir - Math.atan2(dx, dy))) <= arc)
}
const laneHit = (m, x, y, dir, len, w) => {
  const dx = m.X - x, dy = m.Y - y, fx = Math.sin(dir), fy = Math.cos(dir), al = dx * fx + dy * fy, sd = Math.abs(dx * fy - dy * fx), b = bodyR(m)
  return al > -b && al < len + b && sd < w / 2 + b
}
const ringHit = (m, x, y, r) => Math.hypot(m.X - x, m.Y - y) < r + bodyR(m)
// 站著不動就能判定的範圍（圓、扇形、直線）；其他形狀由施放流程處理
export const covers = (G, m, x, y, dir) => (G.t === 'circle' ? ringHit(m, x, y, G.r) : G.t === 'arc' ? arcHit(m, x, y, dir, G.range, G.arc) : G.t === 'lane' ? laneHit(m, x, y, dir, G.len, G.w) : false)
// 站在背後：和野獸面向夾角超過 120°
export const isBehind = (m, x, y) => Math.abs(turn(Math.atan2(x - m.X, y - m.Y) - (m.head || 0))) > Math.PI * 2 / 3
// 可以穿過去的小型野獸：菁英、首領和重量超過野豬的不行
export const canPass = m => !m.cb.elite && (m.cb.mass ?? 1) <= 1.2
// 連鎖：從第一隻開始，每次跳到最近一隻還沒中過的
export function chainFrom(first, enemies, S) {
  const out = [[first, S.x]], { jumps, hop, fall } = S.shape
  for (let i = 0; i < jumps; i++) {
    const from = out.at(-1)[0]
    let best = null, near = hop
    for (const m of enemies) {
      const dd = Math.hypot(m.X - from.X, m.Y - from.Y) - bodyR(m)
      if (alive(m) && dd <= near && !out.some(q => q[0] === m)) { best = m; near = dd }
    }
    if (!best) break
    out.push([best, out.at(-1)[1] * fall])
  }
  return out
}

// ============================== 施放流程 ==============================
// W（呼叫端給的世界）：
//   me { X, Y, head }｜enemies() 還活著、打得到的｜hit(m, hit) 結算一擊｜move(公尺, 方向, 能不能穿過小型野獸) 走一小段，自己擋牆
//   place(x, y) 瞬移，去得了才回 true｜wall(x, y) 飛行物會不會撞牆（可省略）
//   cue(名稱, 來源, 資料) 給動作、特效、音效的提示點（可省略，清單見 skill_motion.mjs 的 CUES）；規則本身不看它的結果
const cue = (W, name, from, data) => W.cue?.(name, from, data)
// by、cast：施放者與他的第幾次施放（多人去重用，每次施放要不同）
export function startCast(id, { tier = 1, d, me, target = null, by = 'me', cast = 0 }) {
  const S = spec(id)
  return { id, S, tier, by, cast, time: timing(id, d), t: 0, x0: me.X, y0: me.Y, dir: me.head, target, hits: 0, over: false, held: 0, loose: !S.hold, x: S.x, stored: 0, blocked: new Set(), blinked: false }
}
// 動作檔照攻速 1 製作：回傳現在該播到第幾秒。格擋、蓄力那段不隨攻速變快，其餘跟著縮短
export function clipTime(c) {
  const fixed = c.S.guard?.win ?? c.S.charge ?? 0
  return c.t <= fixed ? c.t : Math.min(c.S.cast, fixed + (c.t - fixed) / c.time.k)
}
export const holding = c => !c.over && !c.loose
export const release = c => { c.loose = true }   // 蓄力射放開
// 正在格擋、正在空中、正在無敵
export const guarding = c => !!c?.S.guard && !c.over && c.t < c.S.guard.win - EPS
const within = (c, r) => !!r && !c.over && c.loose && c.t >= r[0] * c.time.k - EPS && c.t < r[1] * c.time.k - EPS
export const flying = c => !!c && within(c, c.S.air)
export const untouchable = c => !!c && within(c, c.S.safe)
// 野獸這一招打不打得到空中的人：飛撲會跳起來，其他都貼著地面
export const reachesAir = M => M.shape === 'leap' || !!M.air
export const evades = (c, M) => untouchable(c) || (flying(c) && !reachesAir(M))

// 鐵壁迎擊：dmg＝這一下原本會扣的生命（防禦、減傷都算完），event＝這次攻擊的編號（同一下只累積一次）。
// 正面擋下回 true，並記進反砍，滿了照樣擋、只是不再累積；背後打來的照常受傷
export function guardHit(c, dmg, fromAngle, head, event) {
  if (!guarding(c) || Math.abs(turn(fromAngle - head)) > c.S.guard.arc) return false
  if (event == null || !c.blocked.has(event)) c.stored = Math.min(c.S.guard.cap[c.tier], c.stored + Math.max(0, dmg))
  if (event != null) c.blocked.add(event)
  return true
}
// 被打中、暈眩、倒下、換武器。擋下的傷害一起清掉。命中前被打斷就沒有傷害；已經放出去的箭、箭雨、隕石照樣落下（它們不在 c 裡）
export function interrupt(c) {
  if (!c || c.over) return false
  c.over = true
  c.stored = 0
  return c.hits === 0
}
export const canCancel = (c, how) => !c || c.over || c.S.cancel === how

const spot = (c, W, dist) => {
  const { me } = W, m = c.target
  if (alive(m) && Math.hypot(m.X - me.X, m.Y - me.Y) - bodyR(m) <= dist) return [m.X, m.Y]
  return [me.X + Math.sin(me.head) * dist, me.Y + Math.cos(me.head) * dist]
}
const nearest = (W, range, arc = 1.15) => {
  let best = null, score = Infinity
  for (const m of W.enemies()) {
    const dx = m.X - W.me.X, dy = m.Y - W.me.Y, dd = Math.hypot(dx, dy) - bodyR(m), a = Math.abs(turn(Math.atan2(dx, dy) - W.me.head))
    if (dd <= range && a <= arc && dd < score) { best = m; score = dd }
  }
  return best
}
const aim = (c, W, range) => {
  const m = c.target
  return alive(m) && Math.hypot(m.X - W.me.X, m.Y - W.me.Y) - bodyR(m) <= range ? m : nearest(W, range)
}
function fire(c, W, i) {
  cue(W, 'swing', c, i)
  const { S } = c, G = S.shape, { me } = W, hit = { id: c.id, tier: c.tier, by: c.by, cast: c.cast, x: c.x, i, sure: !!(S.last?.crit && i === S.n - 1) }
  if (S.guard) { hit.add = c.stored; c.stored = 0 }   // 只給這一次反砍
  if (G.t === 'shot') {
    const q = newShot(c, me, hit)
    W.shots.push(q)
    return cue(W, 'shot', c, q)
  }
  if (G.t === 'spot') {
    const [x, y] = spot(c, W, G.dist)
    const z = { id: c.id, x, y, r: G.r, n: S.n, i: 0, gap: c.time.gap, t: -(S.delay || 0), hit }
    W.zones.push(z)
    return cue(W, 'mark', c, z)
  }
  if (G.t === 'chain') {
    const m = aim(c, W, G.range)
    const path = m ? chainFrom(m, W.enemies(), S) : []
    if (m) cue(W, 'chain', c, path.map(q => q[0]))
    for (const [q, x] of path) W.hit(q, { ...hit, x })
    return
  }
  const len = Math.hypot(me.X - c.x0, me.Y - c.y0)
  for (const m of W.enemies()) {
    if (!alive(m)) continue
    const ok = G.t === 'path' ? laneHit(m, c.x0, c.y0, c.dir, len + REACH, G.w) : covers(G, m, me.X, me.Y, me.head)
    if (ok) W.hit(m, S.back ? { ...hit, back: isBehind(m, me.X, me.Y) } : hit)
  }
}
const REACH = 1.2   // 突進停在大型野獸身前時，刀尖還搆得到牠
const ease = u => u * u * (3 - 2 * u)
// 推進一格。一格很長（卡頓）時，中間該發生的事照順序補做，不會少一刀
export function stepCast(c, dt, W) {
  if (!c || c.over) return false
  const { S } = c
  if (!c.loose) {
    const before = c.held
    c.held += dt
    if (before < S.hold.full && c.held >= S.hold.full) cue(W, 'full', c)
    if (c.held >= S.hold.max) c.loose = true
    if (!c.loose) return true
  }
  if (S.hold && c.t === 0) {
    if (c.held < S.hold.min) { c.held = Math.min(S.hold.min, c.held + dt); return true }   // 點一下也要拉到最短的弓
    c.x = S.min + (S.x - S.min) * clamp((c.held - S.hold.min) / (S.hold.full - S.hold.min), 0, 1)
  }
  const { at, cast, gap, k } = c.time, was = c.t
  c.t += dt
  const cross = (t, name, data) => { if (was < t - EPS && c.t >= t - EPS) cue(W, name, c, data) }
  if (was === 0) cue(W, 'start', c)
  if (S.guard) cross(S.guard.win, 'counter', c.stored)
  if (S.charge) cross(S.charge, 'full')
  if (S.air) { cross(S.air[0] * k, 'up'); cross(S.air[1] * k, 'down') }
  if (S.blink && !c.blinked && c.t >= S.blink.at * k) {
    c.blinked = true
    const from = [W.me.X, W.me.Y], m = aim(c, W, S.blink.range)
    if (m) {
      const back = bodyR(m) + S.blink.gap, a = m.head || 0
      W.place(m.X - Math.sin(a) * back, m.Y - Math.cos(a) * back)
      W.me.head = Math.atan2(m.X - W.me.X, m.Y - W.me.Y)   // 背後站不了人就留在原地，面向牠照樣出刀
      c.target = m
      cue(W, 'blink', c, from)
    }
  }
  if (S.move) {
    const end = (S.move.until ?? S.at) * k, u = ease(clamp(c.t / end, 0, 1)) - ease(clamp(was / end, 0, 1)), ds = u * S.move.dist
    if (Math.abs(ds) > EPS) W.move(Math.abs(ds), ds > 0 ? c.dir : c.dir + Math.PI, S.move.pass === 'small')
  }
  const total = S.shape.t === 'spot' ? 1 : S.n
  while (c.hits < total && c.t >= at + c.hits * gap - EPS) fire(c, W, c.hits++)
  if (c.t >= cast - EPS && c.hits >= total) { c.over = true; cue(W, 'end', c) }
  return !c.over
}

// ---------- 飛行物與落點 ----------
function newShot(c, me, hit) {
  const G = c.S.shape
  return { id: c.id, x: me.X, y: me.Y, dir: me.head, d: 0, left: c.S.hold && c.x < c.S.x - EPS ? 0 : G.pierce, seen: new Set(), hit, over: false }
}
// 沿路每 0.25 公尺檢查一次，速度快也不會跳過；同一隻只中一次；目標先死了就繼續往前飛
export function stepShot(q, dt, W) {
  if (q.over) return false
  const G = spec(q.id).shape, fx = Math.sin(q.dir), fy = Math.cos(q.dir)
  let go = Math.min(G.speed * dt, G.range - q.d)
  while (go > EPS && !q.over) {
    const ds = Math.min(0.25, go)
    go -= ds
    q.d += ds
    q.x += fx * ds
    q.y += fy * ds
    if (W.wall?.(q.x, q.y)) { q.over = true; break }
    const near = W.enemies().filter(m => alive(m) && !q.seen.has(m) && ringHit(m, q.x, q.y, G.w)).sort((a, b) => Math.hypot(a.X - q.x, a.Y - q.y) - Math.hypot(b.X - q.x, b.Y - q.y))
    for (const m of near) {
      q.seen.add(m)
      W.hit(m, q.hit)
      if (q.left-- <= 0) { q.over = true; break }
    }
  }
  if (q.d >= G.range - EPS) q.over = true
  return !q.over
}
export function stepZone(z, dt, W) {
  z.t += dt
  while (z.i < z.n && z.t >= z.i * z.gap - EPS) {
    const i = z.i++
    cue(W, 'land', z, i)
    for (const m of W.enemies()) if (alive(m) && ringHit(m, z.x, z.y, z.r)) W.hit(m, { ...z.hit, i })
  }
  return z.i < z.n
}

// ============================== 武器、快捷列、冷卻 ==============================
// 和 weapon_swap.mjs 的 lacks 同樣用法、同樣文字；換武器併入後，NEED 改成讀這裡
export const lacks = (id, hand) => {
  const w = weaponOf(id)
  return w && w !== hand ? '需要' + WEAPON[w] : ''
}
// 兩把武器各一套快捷列（主 rc_hotbar_、副 rc_hotbar2_）。學會後放到「裝著那把武器」的那一套第一個空格；不限武器的放手上那套。
// kinds＝[主, 副]。回傳 { bar 第幾套, i 第幾格 }；沒裝那把武器回 bar −1，那套滿了回 i −1，已經在列上就回原位
export function placeFor(bars, kinds, on, id) {
  const w = weaponOf(id), bar = w ? kinds.indexOf(w) : on
  if (bar < 0) return { bar: -1, i: -1 }
  const list = bars[bar], had = list.findIndex(q => q?.t === 'sk' && q.id === id)
  return { bar, i: had >= 0 ? had : list.indexOf(null) }
}
// 冷卻：每招自己算；出招後的 1 秒間隔（GCD）每把武器各算各的，換手不用等
export const GCD = 1
export function createCooldowns() {
  const left = new Map(), total = new Map(), gap = new Map()
  return {
    use(id, hand, sec) { left.set(id, sec); total.set(id, sec); gap.set(hand, GCD) },
    step(dt) { for (const m of [left, gap]) for (const [k, v] of m) v - dt > EPS ? m.set(k, v - dt) : m.delete(k) },
    left: id => left.get(id) || 0,
    total: id => total.get(id) || 0,
    gap: hand => gap.get(hand) || 0,
  }
}
// 能不能放：回傳不能放的原因，可以就回 ''。文字和現行相同；共用間隔中不跳字，回 'gap'
export function blockedBy(id, { g, hand, cds, mp, cost = NEW[id]?.mp || 0 }) {
  const S = infoOf(id)
  if (!S) return '這個版本沒有這招'
  if (!g.sk.includes(id)) return '尚未學會'
  const need = lacks(id, hand)
  if (need) return need
  if (cds.left(id) > 0) return '冷卻中'
  if (cds.gap(hand) > 0) return 'gap'
  if (mp < cost) return '魔力不足'
  return ''
}
