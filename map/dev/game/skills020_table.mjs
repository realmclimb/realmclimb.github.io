// v0.20 技能數值總表與擊殺時間模擬。數字全部從資料表（skills020.mjs、combat.js 的 SK、stats_v2_table.mjs）算出來，不手抄。
// 用法（在 map 目錄）：node dev/game/skills020_table.mjs，重寫 dev/docs/skills020/ 的「數值總表」和「擊殺時間模擬」。
// 改了資料表沒重跑，skills020_table.test.mjs 會失敗（總表逐字比、模擬比資料指紋）。
// 單體：逐刀法，按剩餘生命分配暴擊機率、死亡時間加權，算到存活機率低於 1e-8 為止。目標站著不動。
// 群怪：三隻各有位置、生命與死亡，範圍直接用規則的判定函式（skill_rules.mjs 的 covers、chainFrom），傷害取平均值。
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as R from './skill_rules.mjs'
import { derive, V2, kindOf, critChance, remain } from './stats_v2.mjs'
import { lvDeal, skillPower, cooldown } from './act_stats.mjs'
import { NOW, v2Kill, even } from './stats_v2_sim.mjs'

export const DOC = new URL('../docs/skills020/數值總表.md', import.meta.url), SIM = new URL('../docs/skills020/擊殺時間模擬.md', import.meta.url)
const { SK } = (() => {
  const code = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  const cut = (a, b) => code.slice(code.indexOf(a), code.indexOf(b, code.indexOf(a)))
  return runInNewContext([cut('const SK={', 'const SK_KEYS='), cut('Object.assign(SK,{\n judge', '// 技能圖示'), cut('Object.assign(SK,{\n wall:', 'Object.assign(HCLIP,'), '({SK})'].join('\n'))
})()

// ============================== 技能：現有與新增換成同一種格式 ==============================
// mul(d, end)＝攻擊力倍率；base[i]＝第 i 段的基礎傷害；shape＝判定範圍（寫法同 skills020.mjs）
const liveShape = (id, S) => ({
  cleave: { t: 'lane', len: S.len, w: S.w }, dash: { t: 'path', len: S.len, w: S.w }, quake: { t: 'circle', r: S.r }, flurry: { t: 'arc', range: S.range, arc: S.arc },
  pierce: { t: 'lane', len: S.len, w: S.w }, blade: { t: 'shot', range: S.range, w: 0.35, pierce: Infinity }, kick: { t: 'arc', range: S.range, arc: S.arc },
  judge: { t: 'spot', dist: S.leap + 4, r: S.r }, reap: { t: 'arc', range: S.range, arc: S.arc }, fire: { t: 'shot', range: S.range, w: 0.35, pierce: 0, boom: S.r }, missile: { t: 'shot', range: S.range, w: 0.35, pierce: 0, homing: 1 },
})[id]
export const SKILL = {}
const sum = a => a.reduce((x, y) => x + y, 0)
export function loadSkills() {   // RULE.tune 改了要重載
  for (const id in SKILL) delete SKILL[id]
  for (const id in R.KEEP) {
    const S = SK[id] && R.tuned(id, SK[id], 0)
    if (!S) continue // 附魔不是一次性傷害，不列進比較
    const n = S.n || 1
    SKILL[id] = {
      id, name: S.name, wp: R.weaponOf(id), rare: R.isRare(id), lv: R.levelOf(id), req: {}, mp: S.mp, cd: S.cd, cast: S.cast, at: S.at, gap: S.gap || 0, n, kind: kindOf(id), live: S,
      base: S.dmg ? Array.from({ length: n }, (_, i) => S.dmg * (id === 'flurry' && i === n - 1 ? 1.6 : 1)) : [], mul: (d, end) => (kindOf(id) === 'magic' ? R.attackMul('magic', d) : skillPower(id, d, end)), mpUp: S.mpUp,
      sure: () => id === 'dash', critK: id === 'blade' ? 2 : 1, shape: liveShape(id, S),
    }
  }
  for (const id of R.IDS) {
    const S = R.NEW[id]
    SKILL[id] = {
      id, name: S.name, wp: S.wp, rare: S.rare, lv: S.lv, req: S.req, mp: S.mp, cd: S.cd, cast: S.cast + (S.hold ? S.hold.full : 0), at: S.at + (S.hold ? S.hold.full : 0),
      gap: S.gap || 0, n: S.n, kind: S.kind, isNew: S, base: Array(S.n).fill(S.x * R.UNIT), back: S.back ? 1 + S.back : 1, mul: d => R.attackMul(S.kind, d),
      sure: i => !!(S.last?.crit && i === S.n - 1), critK: 1, shape: S.shape.t === 'path' ? { ...S.shape, len: S.move.dist } : S.shape, ignore: S.ignore || 0, delay: S.delay || 0,
    }
  }
}
loadSkills()

// ============================== 角色配點 ==============================
// 每級 10 點照比例分，餘數給第一項。比例是「學得到自己武器招式」的常見配法，不是最佳解
const PLAN = {
  sw: { str: 0.6, end: 0.4 }, gs: { str: 0.6, end: 0.4 }, tw: { agi: 0.45, str: 0.35, acc: 0.2 }, bo: { acc: 0.45, str: 0.35, agi: 0.2 }, st: { int: 0.65, agi: 0.35 },
}
const BASIC_KIND = { sw: 'phys', gs: 'phys', tw: 'phys', bo: 'ranged', st: 'magic' }
export function build(wp, lv) {
  const st = { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }, P = PLAN[wp], total = 10 * (lv - 1)
  let used = 0
  for (const k in P) { const n = Math.floor(total * P[k] + 1e-9); st[k] += n; used += n }
  st[Object.keys(P)[0]] += total - used
  return st
}
// early＝試算用的學習條件 { 招式: [等級, 能力門檻] }，沒寫的照資料表
export const learned = (wp, lv, st, rare, early = {}) => Object.values(SKILL).filter(S => {
  const [need, req] = early[S.id] || [S.lv, S.req]
  return S.wp === wp && S.base.length && need <= lv && (rare || !S.rare) && Object.entries(req).every(([k, n]) => st[k] >= n)
})

// ============================== 模擬 ==============================
export const FOES = {
  deer: { name: '野鹿', lv: 1, group: '一般怪' }, ibex: { name: '岩羊', lv: 2, group: '一般怪', hp: 180 }, boar: { name: '野豬', lv: 3, group: '一般怪' }, wolf: { name: '灰狼', lv: 4, group: '一般怪' },
  lynx: { name: '夜鉤猞', lv: 5, group: '菁英／首領', elite: 1 }, swamp: { name: '沼背獸', lv: 9, group: '首領', elite: 1 },
}
for (const sp in FOES) Object.assign(FOES[sp], { hp: V2.mobs[sp].hp ?? FOES[sp].hp, def: V2.mobs[sp].def })
const COMBO = [{ x: 12, hit: 0.22, next: 0.39, cost: 0 }, { x: 12, hit: 0.2, next: 0.38, cost: 3 }, { x: 22, hit: 0.3, next: 0.64, cost: 7 }]

// 同一場裡同一招同一段、目標防禦相同時結果都一樣，記起來（d 每場新建一份）
const memo = new WeakMap()
function strikeOf(S, i, d, end, c, now, ld, tier) {
  const armor = R.armorNow(c, now), key = i + 10 * tier + 100 * Math.round(armor * 2)
  let all = memo.get(d)
  if (!all) memo.set(d, (all = new Map()))
  let mine = all.get(S)
  if (!mine) all.set(S, (mine = []))
  if (mine[key]) return mine[key]
  const v = d.v2, k = S.kind, attr = k === 'magic' ? v.int : k === 'ranged' ? v.acc : v.str
  const power = (S.base[i] * (S.back || 1) * R.tierK(tier) * S.mul(d, end) + (S.bonus || 0)) * ld * remain(attr, armor * (1 - (S.ignore || 0)), v.armorPen)   // 背襲會繞到背後，照背後命中算
  return (mine[key] = { a: Math.max(1, Math.round(power)), b: Math.max(1, Math.round(power * d.critDmg)), p: S.sure(i) ? 1 : critChance(d.crit * S.critK) })
}
const mean = q => q.a * (1 - q.p) + q.b * q.p
const SWING = {}
const swingOf = kind => (SWING[kind] ||= { kind, base: COMBO.map(a => a.x), mul: x => R.attackMul(kind, x), sure: () => false, critK: 1, shape: { t: 'arc', range: 3, arc: 1.15 }, basic: 1 })
// 每招在這個角色身上的時間：出手、命中、間隔、冷卻
function readied(skills, d, tier, lv) {
  skills = skills.map(S => (S.mpUp && lv >= S.mpUp.lv ? { ...S, mp: S.mpUp.mp } : S))
  return skills.map(S => {
    const k = S.kind === 'magic' ? d.castMul : 1 / d.atkSpeed, T = S.isNew ? R.timing(S.id, d) : { at: S.at * k, cast: S.cast * k, gap: S.gap * k }, extra = S.isNew?.hold ? S.isNew.hold.full : 0
    return { S, at: T.at + extra + (S.delay || 0), gap: T.gap, cast: T.cast + extra, cd: cooldown({ cd: S.cd * R.TIER.cd[tier] }, d.cooldownCut) }
  })
}
// 體力、魔力、冷卻與普攻連段。規則照 combat.js：每一刀各自扣體力（0／3／7）、扣完 0.7 秒後每秒回 11；0.6 秒沒接下一刀就從第一刀重來；魔力 75 秒回滿；出招後 1 秒內不能接另一招
function player(d, light, fill, wait) {
  const kAtk = 1 / d.atkSpeed, cost = i => COMBO[i].cost * light * d.stCost, combo = cost(0) + cost(1) + cost(2)
  let t = 0, mp = d.maxMp, sta = d.maxSt, last = -1e9, gcd = 0, i = 0, swung = -1e9
  const ready = {}, open = q => Math.max(gcd, ready[q.S.id] || 0, mp >= q.S.mp ? 0 : t + ((q.S.mp - mp) * 75) / d.maxMp)
  const pass = to => {
    mp = Math.min(d.maxMp, mp + (d.maxMp / 75) * (to - t))
    const from = Math.max(t, last + 0.7)
    if (to > from) sta = Math.min(d.maxSt, sta + 11 * (to - from))
    t = to
  }
  return {
    get t() { return t }, pass,
    // 想放的招不到 wait 秒就好：等一下直接放，不會為了幾毫秒多揮一刀
    soon(list) { if (!wait || fill) return false; const at = Math.min(...list.map(open)); if (!(at > t + 1e-9 && at <= t + wait)) return false; pass(at); return true },
    can: q => open(q) <= t + 1e-9,
    cast(q) { mp -= q.S.mp; gcd = t + 1; ready[q.S.id] = t + q.cd; const at = t; pass(t + q.cast); i = 0; return at },
    // 揮一刀；體力不夠就等到最早能動的那一刻：體力夠了、連段重來（第一刀不用體力）、或有招式可以放。fill＝舊模擬器的做法（整組不夠就等滿），只給對照測試用
    swing(list) {
      if (i && !fill && t - swung > 0.6) i = 0
      const short = fill ? i === 0 && sta < combo - 1e-9 : sta < cost(i) - 1e-9
      if (short) {
        const back = need => Math.max(t, last + 0.7) + Math.max(0, need - sta) / 11
        if (fill) { pass(back(d.maxSt)); sta = d.maxSt } else pass(Math.max(t + 1e-6, Math.min(back(cost(i)), swung + 0.6 + 1e-6, ...list.map(open))))
        return null
      }
      const a = COMBO[i], c = cost(i), hit = { t: t + a.hit * kAtk, i }
      sta -= c
      if (c > 0) last = t
      pass(t + a.next * kAtk); swung = t; i = (i + 1) % 3
      return hit
    },
  }
}
// 招式排序：每秒多打多少（扣掉同樣時間的普攻）。只決定先後，不拿來剔除；要不要用由外層逐招試
function ranked(list, d, end, st, c, ld, tier) {
  const swing = swingOf(st.kind), basic = (sum(COMBO.map((_, i) => mean(strikeOf(swing, i, d, end, c, 0, ld, 1)))) * (1 - d.miss)) / (sum(COMBO.map(a => a.next)) / d.atkSpeed)
  return list.map(q => ({ ...q, gain: sum(q.S.base.map((_, i) => mean(strikeOf(q.S, i, d, end, c, 0, ld, tier)))) / q.cast - basic })).sort((a, b) => b.gain - a.gain)
}

// ---------- 單體 ----------
// 照這組招式打，直到「全部沒暴擊、沒失手」也累積到 need；回傳每一下 { t, S, i }
// open＝開場依序先放的招，放完才照排序；給短戰找最佳順序用
function plan(o, need) {
  const { d, end, st, ld, foe, tier } = o, c = { armor: foe.def }, list = ranked(o.list, d, end, st, c, ld, tier), P = player(d, o.light, o.fill, o.wait), swing = swingOf(st.kind), hits = []
  let got = 0, lead = 0
  while (got < need && P.t < 6000) {
    const first = o.open?.[lead], q = first ? (P.can(first) ? first : null) : list.find(P.can)
    if (q && first) lead++
    if (q) {
      const t = P.cast(q)
      for (let n = 0; n < q.S.n; n++) { hits.push({ t: t + q.at + n * q.gap, S: q.S, i: n }); got += strikeOf(q.S, n, d, end, c, 0, ld, tier).a }
      continue
    }
    if (P.soon(first ? [first] : list)) continue
    const h = P.swing(list)
    if (h) { hits.push({ t: h.t, S: swing, i: h.i }); got += strikeOf(swing, h.i, d, end, c, 0, ld, 1).a }
  }
  return hits.sort((a, b) => a.t - b.t)
}
const TAIL = 1e-8
function fight(o, exact) {
  const { d, end, ld, foe, tier } = o, hp = foe.hp
  for (let need = hp * 1.1 + 60; ; need *= 1.6) {
    const hits = plan(o, need), c = { armor: foe.def }
    let alive = new Map([[hp, 1]]), out = 0, mass = 1, got = 0
    for (const h of hits) {
      const q = strikeOf(h.S, h.i, d, end, c, h.t, ld, h.S.basic ? 1 : tier), miss = h.S.basic ? d.miss : 0
      if (h.S.isNew?.sunder) R.fxSolo(c, h.S.id, h.t)
      if (!exact) { got += mean(q) * (1 - miss); if (got >= hp) return h.t; continue }
      const next = new Map()
      mass = 0
      for (const [left, w] of alive) for (const [dmg, u] of [[q.a, (1 - q.p) * (1 - miss)], [q.b, q.p * (1 - miss)], [0, miss]]) {
        if (!(u > 0)) continue
        if (left - dmg <= 0) out += w * u * h.t
        else { next.set(left - dmg, (next.get(left - dmg) || 0) + w * u); mass += w * u }
      }
      alive = next
      if (mass < TAIL) return out / (1 - mass)   // 只剩不到一億分之一還活著，才算收斂
    }
    if (need > hp * 40) throw Error('模擬沒有收斂：還有 ' + mass + ' 的機率活著')
  }
}

// ---------- 群怪 ----------
// 四種情境（公尺，玩家在原點、第一隻在正前方；站位照第三輪審查用的配置）。at(k, t)＝第 k 隻在 t 秒的位置
const ring = (r, a) => [Math.sin(a) * r, Math.cos(a) * r]
export const PACKS = {
  close: { name: '三狼包圍', note: '三隻灰狼貼身，相隔 120 度、離 2.2 m', foes: ['wolf', 'wolf', 'wolf'], at: k => ring(2.2, (k * Math.PI * 2) / 3) },
  line: { name: '三狼直線', note: '三隻灰狼在正前方 2、4.5、7 m 排成一列', foes: ['wolf', 'wolf', 'wolf'], at: k => [0, [2, 4.5, 7][k]] },
  spread: { name: '三狼分散', note: '三隻灰狼從 6 m 外的正面與左右約 57 度，以每秒 1.5 m 靠近', foes: ['wolf', 'wolf', 'wolf'], at: (k, t) => ring(Math.max(2.2, 6 - 1.5 * t), [0, 1, -1][k]) },
  mixed: { name: '夜鉤猞帶兩狼', note: '夜鉤猞在正前方，灰狼在左右約 50 度，都離 2.2 m', foes: ['lynx', 'wolf', 'wolf'], at: k => ring(2.2, [0, 0.87, -0.87][k]) },
}
const RUN = 6.6 // 灰狼跑速：前一隻倒下，最近的下一隻從原地跑過來接上
function packFight(o, form) {
  const { d, end, st, tier } = o, P = player(d, o.light, false, o.wait), swing = swingOf(st.kind), list = o.list
  const mobs = PACKS[form].foes.map((sp, k) => { const F = FOES[sp]; return { k, X: 0, Y: 0, head: Math.PI, from: null, ld: lvDeal(F.lv - o.lv), cb: { hp: F.hp, armor: F.def, body: F.elite ? 1.45 : 0.92, st: 'chase' } } }), me = { X: 0, Y: 0, head: 0 }, queue = []
  let front = 0, t0 = 0, seen = 0, done = 0, lead = 0
  const place = t => { for (const m of mobs) {
    const [x, y] = PACKS[form].at(m.k, t)
    if (m.k !== front || !m.from) { m.X = x; m.Y = y; continue }
    const r = Math.hypot(...m.from), u = Math.max(Math.min(2.2, r), r - RUN * (t - t0)) / r   // 被盯上的那隻直線衝到面前
    m.X = m.from[0] * u; m.Y = m.from[1] * u
  } }
  const live = () => mobs.filter(m => m.cb.st !== 'dead'), focus = t => { place(t); const m = mobs[front]; me.head = Math.atan2(m.X, m.Y); return m }
  // 這一下打到誰、各幾成
  function victims(S, tgt) {
    const G = S.shape, up = live()
    if (G.t === 'chain') return Math.hypot(tgt.X, tgt.Y) - tgt.cb.body <= G.range ? R.chainFrom(tgt, up, { ...S.isNew, x: 1 }) : []
    if (G.t === 'spot') { const r = Math.hypot(tgt.X, tgt.Y), u = Math.min(1, (G.dist + tgt.cb.body) / r); return up.filter(m => R.covers({ t: 'circle', r: G.r }, m, tgt.X * u, tgt.Y * u, 0)).map(m => [m, 1]) }
    if (G.homing) return Math.hypot(tgt.X, tgt.Y) <= G.range ? [[tgt, 1]] : []
    if (G.t === 'shot') {
      const on = up.filter(m => R.covers({ t: 'lane', len: G.range, w: 2 * G.w }, m, 0, 0, me.head)).sort((a, b) => Math.hypot(a.X, a.Y) - Math.hypot(b.X, b.Y))
      if (!G.boom) return on.slice(0, G.pierce + 1).map(m => [m, 1])
      return on[0] ? up.filter(m => R.covers({ t: 'circle', r: G.boom }, m, on[0].X, on[0].Y, 0)).map(m => [m, 1]) : []
    }
    return up.filter(m => R.covers(G.t === 'path' ? { t: 'lane', len: G.len + 1.2, w: G.w } : G, m, 0, 0, me.head)).map(m => [m, 1])
  }
  const settle = to => { // 把時間到了的命中照順序結算
    queue.sort((a, b) => a.t - b.t)
    while (queue.length && queue[0].t <= to + 1e-9 && live().length) {
      const h = queue.shift(), tgt = focus(h.t)
      // 箭雨、隕石落在決定時的位置
      const list = h.spot ? live().filter(m => R.covers({ t: 'circle', r: h.S.shape.r }, m, h.spot[0], h.spot[1], 0)).map(m => [m, 1]) : victims(h.S, tgt)
      for (const [m, k] of list) {
        m.cb.hp -= mean(strikeOf(h.S, h.i, d, end, m.cb, h.t, m.ld, h.S.basic ? 1 : tier)) * k * (h.S.basic ? 1 - d.miss : 1)
        if (h.S.isNew?.sunder) R.fxSolo(m.cb, h.S.id, h.t)
        if (m.cb.hp <= 1e-9) { m.cb.st = 'dead'; done = h.t }
      }
      if (mobs[front].cb.st === 'dead' && live().length) { place(h.t); const m = live().sort((a, b) => Math.hypot(a.X, a.Y) - Math.hypot(b.X, b.Y))[0]; front = m.k; m.from = [m.X, m.Y]; t0 = h.t }
    }
  }
  while (live().length && P.t < 600 && seen++ < 20000) {
    settle(P.t)
    if (!live().length) break
    const tgt = focus(P.t), worth = q => sum(victims(q.S, tgt).map(([m, k]) => Math.min(m.cb.hp, k * sum(q.S.base.map((_, i) => mean(strikeOf(q.S, i, d, end, m.cb, P.t, m.ld, tier))))))) / q.cast
    const first = o.open?.[lead], q = first ? (P.can(first) ? first : null) : list.filter(P.can).map(x => [x, worth(x)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0]?.[0]
    if (q && first) lead++
    if (q) {
      const spot = q.S.isNew?.stay ? [tgt.X, tgt.Y] : null, t = P.cast(q)
      for (let n = 0; n < q.S.n; n++) queue.push({ t: t + q.at + n * q.gap, S: q.S, i: n, spot })
      continue
    }
    if (P.soon(first ? [first] : list)) continue
    if (!victims(swing, tgt).length) { P.pass(P.t + 0.05); continue }   // 還沒跑到面前
    const h = P.swing(list)
    if (h) queue.push({ t: h.t, S: swing, i: h.i })
  }
  settle(Infinity)
  return live().length ? Infinity : done
}

// 期望擊殺秒數。pack＝PACKS 的站位（三隻一起）；fill＝用舊模擬器的體力規則（只給對照測試）
function oneKill({ wp, lv, sp, rare = false, none = false, tier = 1, pack = '', without = '', st = build(wp, lv), kind = BASIC_KIND[wp], skills, light = R.LIGHT_STAMINA[wp] ?? 1, over = {}, early, fill = false, blocked = false, wait = 0.15 }) {
  const d = derive(st, lv), foe = FOES[sp]
  const use = (skills || (none ? [] : learned(wp, lv, st, rare, early).filter(S => S.id !== without)).map(S => (over[S.id] ? { ...S, base: S.base.map(b => (b * over[S.id]) / S.isNew.x) } : S)))
  const base = { d, lv, end: st.end, st: { kind }, ld: lvDeal(foe.lv - lv), foe, tier, light, fill, wait }, all = readied(use.map(S => (blocked && S.isNew?.guard ? { ...S, bonus: S.isNew.guard.cap[tier] } : S)), d, tier, lv), run = (list, open) => (pack ? packFight({ ...base, list, open }, pack) : fight({ ...base, list, open }))
  // 找最快的打法。先比四種排序、每種取前 1～全部招當起點，再逐招試「不用它」或「加回來」，直到不能再快
  const raw = q => sum(q.S.base) * q.S.mul(d, st.end), four = [q => raw(q) / q.S.mp, q => raw(q) / q.cast, q => raw(q) / q.cd, q => raw(q)]
  const starts = new Map([['', []], ...[all, all.filter(x => !x.S.rare), ...four.flatMap(f => { const L = [...all].sort((a, b) => f(b) - f(a)); return L.map((_, i) => L.slice(0, i + 1)) })].map(L => [L.map(q => q.S.id).sort().join(), L])])
  let best = null
  const trial = (list, open) => ({ list, open, t: run(list, open) })
  for (let q = [...starts.values()].map(L => trial(L)).sort((x, y) => x.t - y.t)[0]; q && (!best || q.t < best.t - 1e-9);) {
    best = q
    q = all.map(S => trial(best.list.includes(S) ? best.list.filter(x => x !== S) : [...best.list, S])).sort((x, y) => x.t - y.t)[0]
  }
  // 幾秒就結束的戰鬥，先放哪一招差很多，光靠排序會漏掉最快的順序，看起來像「升級反而變慢」。
  // 所以再逐步試開場：每一步留下最快的 WIDE 組往下接，最多先指定 DEEP 招
  if (best.t < 15) {
    let row = [[]]
    const near = [best]   // 平均值差不多的留著，最後用完整機率再比一次
    for (let n = 0; n < DEEP && row.length; n++) {
      const next = row.flatMap(open => all.filter(q => !open.includes(q)).flatMap(q => [trial(all, [...open, q]), ...(best.list.length < all.length ? [trial(best.list, [...open, q])] : [])])).sort((x, y) => x.t - y.t)
      near.push(...next.slice(0, best.t < 5 ? 400 : WIDE * 4))
      if (next[0]?.t < best.t - 1e-9) best = next[0]
      row = [...new Map(next.map(q => [q.open.map(x => x.S.id).join(), q.open])).values()].slice(0, WIDE)
    }
    if (!pack) return Math.min(...near.map(q => fight({ ...base, list: q.list, open: q.open }, true)))
  }
  return pack ? best.t : fight({ ...base, list: best.list, open: best.open }, true)
}
const WIDE = 12, DEEP = 4
// 有稀有技能的人也可以選擇不用它，所以不會比只有基礎技能慢（搜尋打法偶爾會停在次佳解）
// 等不等 0.15 秒兩種打法都算，取快的
const both = o => (o.none || o.fill ? oneKill(o) : Math.min(oneKill(o), oneKill({ ...o, wait: 0 })))
export const killSeconds = o => (o.rare && !o.skills ? Math.min(both(o), both({ ...o, rare: false })) : both(o))

// ============================== 產生文件 ==============================
const f1 = x => x.toFixed(1), f2 = x => String(+x.toFixed(2)), pct = x => (x >= 0 ? '+' : '') + Math.round(x * 100) + '%'
const WPS = Object.keys(PLAN), LVS = Array.from({ length: 10 }, (_, i) => i + 1)
const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map((_, i) => (i ? '---:' : '---')).join('|') + '|', ...rows.map(r => '| ' + r.join(' | ') + ' |'), ''].join('\n')
const total = (S, d, end, tier) => sum(S.base.map(b => Math.max(1, Math.round(b * R.tierK(tier) * S.mul(d, end)))))
const need = S => ['Lv' + S.lv, ...Object.entries(S.req).map(([k, n]) => R.STAT[k] + n)].join(' ')
// 改了哪些資料就要重跑模擬
export const fingerprint = () => createHash('sha1').update(JSON.stringify([SKILL, V2, PLAN, COMBO, FOES, EARLY, R.TIER, R.RULE, R.TUNE, R.LIGHT_STAMINA, WIDE, DEEP], (k, v) => (v === Infinity ? 'inf' : v))).digest('hex').slice(0, 12)

export function docTable() {
  const out = ['# v0.20 技能數值總表', '', '由 `dev/game/skills020_table.mjs` 從資料表自動產生，請勿手改。', '',
    '- 「†」＝代理提的初值，還沒經製作人定案；沒有標的都是製作人定案或正式版現有數字。寫「原定」的是第三輪平衡（Claude 與 Astra 同意）改過的製作人數字，等他點頭。',
    '- 基準傷害＝物理攻擊（或魔法攻擊）100、目標沒有防禦、沒暴擊、全段命中。Lv10 傷害＝該武器常見配點（見模擬文件）在 Lv10 的介面顯示值。',
    '- 每秒傷害＝基準傷害 ÷ 冷卻（單體）。出手期間每秒＝基準傷害 ÷ 出手時間；普攻三連的同一數字是 ' + f1(46 / 1.41) + '，低於它就代表打單體不如繼續普攻。',
    '- 第 2 階傷害 ×1.15，第 3 階傷害 ×1.3、冷卻 ×0.9（現有規則，新技能沿用）。', '']
  const old = [], add = []
  for (const wp of ['gs', 'tw', 'bo', 'st']) for (const S of Object.values(SKILL)) if (S.wp === wp) (S.isNew ? add : old).push(S)
  out.push('## 派工表 29 招：已有與新增', '', table(['武器', '已有', '新增'], ['gs', 'tw', 'bo', 'st'].map(w => [R.WEAPON[w], old.filter(S => S.wp === w).map(S => S.name).join('、') || '無',
    add.filter(S => S.wp === w).length + ' 招：' + add.filter(S => S.wp === w).map(S => S.name + (S.rare ? '（稀有）' : '')).join('、')])))
  for (const wp of WPS) {
    const st = build(wp, 10), d = derive(st, 10), rows = []
    for (const S of Object.values(SKILL).filter(q => q.wp === wp && q.base.length).sort((a, b) => !!a.rare - !!b.rare || a.lv - b.lv)) {
      const old = k => (S.isNew?.was?.[k] != null ? '（原定 ' + (k === 'x' ? f1(S.isNew.was.x * R.UNIT * S.n) : S.isNew.was[k]) + '）' : ''), mark = k => (S.isNew && R.proposed(S.id, k) ? '†' : old(k)), base = sum(S.base)
      for (const t of [1, 2, 3]) {
        const cd = S.cd * R.TIER.cd[t], raw = base * R.tierK(t), back = x => (S.back ? '／背後 ' + x : '')
        rows.push([t === 1 ? '**' + S.name + '**' + (S.rare ? '（稀有）' : '') : '　', t, f1(raw) + (t === 1 ? mark('x') : '') + back(f1(raw * S.back)), total(S, d, st.end, t) + back(Math.round(base * S.back * R.tierK(t) * S.mul(d, st.end))), S.n, f2(cd) + (t === 1 ? mark('cd') : ''),
          S.mp + (t === 1 ? mark('mp') : ''), f1(raw / Math.max(cd, S.cast)), f1(raw / S.cast), f1(raw / S.mp), t === 1 ? need(S) + (mark('lv') || mark('req')) : '', orbText(S, t)])
      }
    }
    out.push('## ' + R.WEAPON[wp], '', table(['技能', '階', '基準傷害', 'Lv10 傷害', '段數', '冷卻', '魔力', '每秒傷害', '出手期間每秒', '每點魔力傷害', '學習條件', '天賦球'], rows))
  }
  out.push('蓄力射以拉滿計，出手時間含拉弓 1.2 秒。背襲的每秒、每點魔力以正面命中計。亂舞不含最後一刀的必定暴擊。鐵壁迎擊不含擋下的傷害，擋滿時第 1～3 階各再加 32／37／42（加在自己的攻擊力之後）。連鎖閃電只算第一隻。', '',
    '## 特殊效果', '', table(['技能', '效果'], R.IDS.map(id => [R.NEW[id].name, R.describe(id)])))
  const one = p => Math.round(1 / p), perElite = one(R.RARE_DROP[1]), perMob = one(R.RARE_DROP[0])
  out.push('## 稀有天賦球要打多少隻', '', '每次擊倒擲一次，中了再決定是哪一招：只給手上武器還用得到的；那把武器的都集滿，才放寬到其他武器還缺的；全部集滿就不掉（†）。以下是幸運 5 的平均值，已把「中了但不是想要的那一招」算進去。單手劍的稀有技能是 ' + R.RULE.swordRare.map(id => R.KEEP[id].name).join('、') + '（†，這幾招因此改吃自己的稀有球，已學會的不受影響）。', '',
    table(['武器', '稀有招數', '拿到任一顆：一般／菁英', '指定一招學會：一般／菁英', '全部升到第 3 階：一般／菁英'], WPS.map(w => { const n = R.rares().filter(id => R.weaponOf(id) === w).length; return [R.WEAPON[w], n, perMob + '／' + perElite, perMob * n + '／' + perElite * n, perMob * n * 3 + '／' + perElite * n * 3] })))
  return out.join('\n')
}
function orbText(S, t) {
  const n = S.rare ? R.TIER.rareOrb[t] : t === 1 ? R.RULE.firstOrb[S.isNew ? 0 : 1] : R.TIER.orb[t]
  return !n ? '不用' : (S.rare ? '自己的稀有球 ×' : '基礎球 ×') + n
}

// 前期差距的另一組解法：只動「幾級學得到、門檻多少」，傷害一個都不動。單手劍把第二、三、四招往後排，其他武器第一招提前到 Lv2、第二招到 Lv3
export const EARLY = {
  dash: [3, {}], pierce: [4, {}], quake: [5, {}], flurry: [6, {}], kick: [7, {}], judge: [8, {}], reap: [9, {}],
  gsSweep: [2, { str: 11 }], gsLunge: [3, { str: 16 }], gsCrag: [5, { str: 22, end: 14 }], twCross: [2, { agi: 9 }], twFlow: [3, { agi: 14 }], twWhirl: [4, { agi: 18 }],
  bowQuick: [2, { acc: 8, agi: 6 }], bowCharge: [3, { acc: 14 }], bowHop: [3, { acc: 14, agi: 9 }], bowPierce: [4, { acc: 18 }], missile: [2, {}], iceSpear: [3, { int: 16 }], nova: [4, { int: 18 }],
}
export function docSim() {
  const out = ['# v0.20 擊殺時間模擬（Lv1～10）', '', '資料指紋 ' + fingerprint() + '。由 `dev/game/skills020_table.mjs` 自動產生，請勿手改。', '', '## 前提', '',
    '- 單體：目標站著不動、每招都中、技能都在第 1 階、武器沒有整備，按剩餘生命分配暴擊機率，算到存活機率低於一億分之一。真實戰鬥會更慢，這裡只比武器之間的差距。',
    '- 體力照遊戲：三連每刀扣 0／3／7，扣完 0.7 秒後每秒回 11；不夠時等到「體力夠、連段重來、或有招式可放」最早的那一刻，再重新決定。換回舊模擬器的體力規則、不放技能時，結果和 `stats_v2_sim.mjs` 完全一致。',
    '- 五種武器的普攻目前都借用單手劍三連（12／12／22、同樣秒數與體力）。模擬假設弓的普攻看物理攻擊與命中、法杖的普攻看魔法攻擊。',
    '- 每次都挑最快的打法。15 秒內結束的戰鬥另外逐步試開場順序（每步留最快的 ' + WIDE + ' 組、最多指定前 ' + DEEP + ' 招）。',
    '- 雙刀普攻體力 ×0.5。鐵壁迎擊預設沒有擋到東西；擋滿的情況另列。',
    '- 配點：' + WPS.map(w => R.WEAPON[w] + ' ' + Object.entries(PLAN[w]).map(([k, v]) => R.STAT[k] + Math.round(v * 100) + '%').join(' ')).join('；') + '。',
    '- 菁英與首領：夜鉤猞在野外是菁英、在任務裡是首領，數值相同；另一隻首領是沼背獸。', '']
  const at = {}
  const cell = (wp, lv, sp, o = {}) => (at[[wp, lv, sp, JSON.stringify(o)]] ??= killSeconds({ wp, lv, sp, ...o }))
  for (const sp in FOES) {
    const F = FOES[sp]
    out.push('## ' + F.name + '（' + F.group + '，Lv' + F.lv + '，生命 ' + F.hp + '、防禦 ' + F.def + '）', '', '秒數：只用基礎技能／加上稀有技能。', '',
      table(['玩家', ...WPS.map(w => R.WEAPON[w])], LVS.map(lv => ['Lv' + lv, ...WPS.map(w => f1(cell(w, lv, sp)) + '／' + f1(cell(w, lv, sp, { rare: true })))])))
  }
  for (const k in PACKS) out.push('## ' + PACKS[k].name, '', PACKS[k].note + '。每隻各有生命與死亡，倒下後最近的一隻以每秒 ' + RUN + ' m 接上；範圍用遊戲的判定算，傷害取平均，秒數是三隻都倒下、含稀有技能。', '',
    table(['玩家', ...WPS.map(w => R.WEAPON[w])], [4, 5, 6, 7, 8, 9, 10].map(lv => ['Lv' + lv, ...WPS.map(w => f1(cell(w, lv, 'wolf', { rare: true, pack: k })))])))
  const mark = x => (Math.abs(x) >= 0.2 ? '**' + pct(x) + '**' : pct(x))
  const gap = (w, lv, sp, o = {}) => cell(w, lv, sp, { rare: true, ...o }) / cell('sw', lv, sp, { rare: true }) - 1
  const spots = [[4, 'wolf'], [7, 'wolf'], [10, 'wolf'], [5, 'lynx'], [7, 'lynx'], [10, 'lynx'], [9, 'swamp'], [10, 'swamp']], head = spots.map(([lv, sp]) => 'Lv' + lv + ' ' + FOES[sp].name)
  out.push('## 和單手劍相比', '', '擊殺時間比單手劍多（＋）或少（−）多少，含稀有技能。差 20% 以上用粗體。', '',
    table(['武器', ...head], ['gs', 'tw', 'bo', 'st'].map(w => [R.WEAPON[w], ...spots.map(([lv, sp]) => mark(gap(w, lv, sp)))])))
  out.push('## Lv10 每一招的價值', '', '少學這一招，擊殺時間多幾 %。0% 代表打這個目標時不放它也一樣快（可能是範圍或控場招式）。', '')
  // 製作人點頭後的樣子：既有招也照第三輪調整
  R.RULE.tune = true; loadSkills()
  try {
    out.push('## 如果同意既有招的調整', '', '收割揮擊半角 2.356 → 1.92、火球術 Lv8 起魔力 16 → 22、魔法飛彈每發 12 → 10、智力 44 點以上每點魔法攻擊 +1.25% → +0.1%。這幾項還沒寫進遊戲，以下是一起套用後的秒數（含稀有技能）。', '',
      table(['情境', ...WPS.map(w => R.WEAPON[w]), '雙手劍（迎擊擋滿）', '最慢比最快'], [[8, 'swamp'], [9, 'swamp'], [10, 'swamp'], [10, 'lynx'], [10, 'wolf'], ...Object.keys(PACKS).map(k => [10, 'wolf', k])].map(([lv, sp, pack = '']) => {
        const at = o => killSeconds({ lv, sp, pack, rare: true, ...o }), a = WPS.map(w => at({ wp: w }))
        return ['Lv' + lv + ' ' + (pack ? PACKS[pack].name : FOES[sp].name), ...a.map(f1), f1(at({ wp: 'gs', blocked: true })), pct(Math.max(...a) / Math.min(...a) - 1)]
      })))
  } finally { R.RULE.tune = false; loadSkills() }
  const val = [['lynx', {}], ['swamp', {}], ...Object.keys(PACKS).map(k => ['wolf', { pack: k }])]
  for (const w of WPS) out.push(table([R.WEAPON[w], '夜鉤猞', '沼背獸', ...Object.values(PACKS).map(q => q.name)], learned(w, 10, build(w, 10), true).map(S => [S.name + (S.rare ? '（稀有）' : ''), ...val.map(([sp, o]) => pct(Math.max(0, killSeconds({ wp: w, lv: 10, sp, rare: true, without: S.id, ...o }) / cell(w, 10, sp, { rare: true, ...o }) - 1)))])))
  // 前期解法
  const when = id => 'Lv' + EARLY[id][0] + Object.entries(EARLY[id][1]).map(([k, n]) => ' ' + R.STAT[k] + n).join(''), low = [[2, 'wolf'], [3, 'boar'], [4, 'wolf'], [4, 'lynx'], [5, 'wolf'], [5, 'lynx'], [6, 'wolf'], [7, 'wolf'], [10, 'wolf'], [10, 'lynx']]
  const lowHead = low.map(([lv, sp]) => 'Lv' + lv + ' ' + FOES[sp].name)
  const vs = (w, lv, sp, mine, sword) => cell(w, lv, sp, { rare: true, ...mine }) / cell('sw', lv, sp, { rare: true, ...sword }) - 1
  const rows = (mine, sword) => ['gs', 'tw', 'bo', 'st'].map(w => [R.WEAPON[w], ...low.map(([lv, sp]) => mark(vs(w, lv, sp, mine(w), sword)))])
  out.push('## 前期差距的另一組解法（只放模擬，還沒套用）', '', '只動學習等級和門檻，不動任何傷害。單手劍 Lv1 仍有重斬，任務 01 的教學不受影響；已經學會的玩家不會失去招式。', '',
    table(['招式', '現在', '試算'], Object.keys(EARLY).map(id => [SKILL[id].name + '（' + R.WEAPON[SKILL[id].wp] + '）', need(SKILL[id]), when(id)])),
    '和單手劍相比，現在：', '', table(['武器', ...lowHead], rows(() => ({}), {})), '只套用這組學習條件：', '', table(['武器', ...lowHead], rows(() => ({ early: EARLY }), { early: EARLY })),
    '單手劍自己會變慢多少：', '', table(['', ...lowHead], [['單手劍', ...low.map(([lv, sp]) => mark(cell('sw', lv, sp, { rare: true, early: EARLY }) / cell('sw', lv, sp, { rare: true }) - 1))]]))
  return out.join('\n')
}
export { build as buildOf, even, v2Kill, NOW }

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  mkdirSync(new URL('.', DOC), { recursive: true })
  writeFileSync(DOC, docTable())
  writeFileSync(SIM, docSim())
  console.log('已重寫', DOC.pathname.split('/').at(-2), fingerprint())
}
