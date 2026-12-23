// v0.20 技能數值總表與擊殺時間模擬。數字全部從資料表（skills020.mjs、combat.js 的 SK、stats_v2_table.mjs）算出來，不手抄。
// 用法（在 map 目錄）：node dev/game/skills020_table.mjs，重寫 dev/docs/skills020/ 的「數值總表」和「擊殺時間模擬」。
// 改了資料表沒重跑，skills020_table.test.mjs 會失敗（總表逐字比、模擬比資料指紋）。
// 模擬沿用 stats_v2_sim.mjs 的逐刀法：站著不動的目標、體力與魔力照規則消耗回復、按剩餘生命分配暴擊機率、死亡時間加權。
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
// mul(d, end)＝攻擊力倍率；base[i]＝第 i 段的基礎傷害；many＝三隻圍上來時大約打得到幾隻
const LIVE_MANY = { cleave: 2, quake: 3, flurry: 2, pierce: 2, dash: 2, judge: 3, reap: 3, blade: 2, fire: 3 }
const many = S => {
  const G = S.shape
  if (G.t === 'chain') return Array.from({ length: Math.min(3, G.jumps + 1) }, (_, i) => G.fall ** i).reduce((a, b) => a + b, 0)
  if (G.t === 'circle' || G.t === 'spot') return 3
  if (G.t === 'shot') return G.pierce ? 2 : 1
  return 2
}
export const SKILL = {}
for (const id in R.KEEP) {
  const S = SK[id]
  if (!S) continue // 附魔不是一次性傷害，不列進比較
  const n = S.n || 1
  SKILL[id] = {
    id, name: S.name, wp: R.weaponOf(id), lv: R.levelOf(id), req: {}, mp: S.mp, cd: S.cd, cast: S.cast, at: S.at, gap: S.gap || 0, n, kind: kindOf(id), live: S,
    base: S.dmg ? Array.from({ length: n }, (_, i) => S.dmg * (id === 'flurry' && i === n - 1 ? 1.6 : 1)) : [], mul: (d, end) => skillPower(id, d, end),
    sure: () => id === 'dash', critK: id === 'blade' ? 2 : 1, many: LIVE_MANY[id] || 1,
  }
}
for (const id of R.IDS) {
  const S = R.NEW[id]
  SKILL[id] = {
    id, name: S.name, wp: S.wp, rare: S.rare, lv: S.lv, req: S.req, mp: S.mp, cd: S.cd, cast: S.cast + (S.hold ? S.hold.full : 0), at: S.at + (S.hold ? S.hold.full : 0),
    gap: S.gap || 0, n: S.n, kind: S.kind, isNew: S, base: Array(S.n).fill(S.x * R.UNIT * (S.back ? 1 + S.back : 1)), mul: d => R.attackMul(S.kind, d),
    sure: i => !!(S.last?.crit && i === S.n - 1), critK: 1, many: many(S), ignore: S.ignore || 0, delay: S.delay || 0,
  }
}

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

function strikeOf(S, i, d, end, c, now, ld, tier) {
  const v = d.v2, k = S.kind, attr = k === 'magic' ? v.int : k === 'ranged' ? v.acc : v.str
  const power = S.base[i] * R.tierK(tier) * S.mul(d, end) * ld * remain(attr, R.armorNow(c, now) * (1 - (S.ignore || 0)), v.armorPen)
  return { a: Math.max(1, Math.round(power)), b: Math.max(1, Math.round(power * d.critDmg)), p: S.sure(i) ? 1 : critChance(d.crit * S.critK) }
}
// 一場：回傳每一下的 { t, S, i }。能放的裡面先放每秒多打最多傷害的
function plan({ d, end, st, skills, hp, ld, foe, tier, group, light }) {
  const kAtk = 1 / d.atkSpeed, hits = [], ready = {}, c = { armor: foe.def }
  const swing = { kind: st.kind, base: COMBO.map(a => a.x), mul: x => R.attackMul(st.kind, x), sure: () => false, critK: 1, many: 1, basic: 1 }
  const mean = (S, i) => { const q = strikeOf(S, i, d, end, c, 0, ld, S.basic ? 1 : tier); return (q.a * (1 - q.p) + q.b * q.p) * (group ? S.many : 1) }
  const comboDps = (COMBO.reduce((s, _, i) => s + mean(swing, i), 0) * (1 - d.miss)) / (COMBO.reduce((s, a) => s + a.next, 0) * kAtk)
  const list = skills.map(S => {
    const k = S.kind === 'magic' ? d.castMul : S.kind === 'phys' || S.kind === 'ranged' ? kAtk : 1
    const T = S.isNew ? R.timing(S.id, d) : { at: S.at * k, cast: S.cast * k, gap: S.gap * k }, extra = S.isNew?.hold ? S.isNew.hold.full : 0
    const all = S.base.reduce((s, _, i) => s + mean(S, i), 0), cast = T.cast + extra, gain = all - comboDps * cast
    return { S, at: T.at + extra + (S.delay || 0), gap: T.gap, cast, all, gain, cd: cooldown({ cd: S.cd * R.TIER.cd[tier] }, d.cooldownCut) }
  }).filter(q => q.gain > 0).sort((a, b) => b.gain / b.cast - a.gain / a.cast)
  let t = 0, mp = d.maxMp, sta = d.maxSt, last = -1e9, gcd = 0, i = 0, sum = 0
  const pass = to => {
    mp = Math.min(d.maxMp, mp + (d.maxMp / 75) * (to - t))
    const from = Math.max(t, last + 0.7)
    if (to > from) sta = Math.min(d.maxSt, sta + 11 * (to - from))
    t = to
  }
  while (sum < hp * 1.02 + 60 && t < 3000) {
    const q = gcd <= t + 1e-9 ? list.find(s => (ready[s.S.id] || 0) <= t + 1e-9 && mp >= s.S.mp) : null
    if (q) {
      mp -= q.S.mp; gcd = t + 1; ready[q.S.id] = t + q.cd
      for (let n = 0; n < q.S.n; n++) { hits.push({ t: t + q.at + n * q.gap, S: q.S, i: n }); sum += strikeOf(q.S, n, d, end, c, 0, ld, tier).a * (group ? q.S.many : 1) }
      pass(t + q.cast); i = 0
      continue
    }
    const a = COMBO[i], cost = a.cost * light * d.stCost
    if (i === 0 && sta < COMBO.reduce((s, q) => s + q.cost, 0) * light * d.stCost - 1e-9) { pass(Math.max(t, last + 0.7) + (d.maxSt - sta) / 11); sta = d.maxSt; i = 0; continue }
    sta -= cost
    if (cost > 0) last = t
    hits.push({ t: t + a.hit * kAtk, S: swing, i }); sum += strikeOf(swing, i, d, end, c, 0, ld, 1).a * (1 - d.miss)
    pass(t + a.next * kAtk); i = (i + 1) % 3
  }
  return hits.sort((a, b) => a.t - b.t)
}
// 期望擊殺秒數。group＝三隻一起（生命合計，範圍技按大約打到幾隻計，只算平均值）
function oneKill({ wp, lv, sp, rare = false, none = false, tier = 1, group = false, without = '', st = build(wp, lv), kind = BASIC_KIND[wp], skills, light = 1, over = {}, early }) {
  const d = derive(st, lv), foe = FOES[sp], hp = foe.hp * (group ? 3 : 1), ld = lvDeal(foe.lv - lv)
  const use = skills || (none ? [] : learned(wp, lv, st, rare, early).filter(S => S.id !== without)).map(S => (over[S.id] ? { ...S, base: S.base.map(b => (b * over[S.id]) / S.isNew.x) } : S))
  const mean = hits => { // 只用平均值估一次，拿來比哪種打法快
    const c = { armor: foe.def }
    let got = 0
    for (const h of hits) {
      const q = strikeOf(h.S, h.i, d, st.end, c, h.t, ld, h.S.basic ? 1 : tier)
      if (h.S.isNew?.sunder) R.applyFx(c, 'sunder', h.S.isNew.sunder.k, h.S.isNew.sunder.dur, h.t)
      got += (q.a * (1 - q.p) + q.b * q.p) * (1 - (h.S.basic ? d.miss : 0)) * (group ? h.S.many : 1)
      if (got >= hp) return h.t
    }
    return Infinity
  }
  // 找最快的打法：從「基礎技能」「每點魔力最划算的前幾招」裡最快的開始，逐招試「不用它」或「加回來」，直到不能再快（當作會玩的人，不會把魔力花在不划算的招）
  let set, hits, quick = Infinity
  const trial = list => {
    const h = plan({ d, end: st.end, st: { kind }, skills: list, hp, ld, foe, tier, group, light })
    return { list, h, t: mean(h) }
  }
  const per = S => S.base.reduce((a, b) => a + b, 0) * S.mul(d, st.end) / S.mp, order = [...use].sort((a, b) => per(b) - per(a))
  const first = [use.filter(S => !S.rare), ...order.map((_, i) => order.slice(0, i + 1)), []].map(trial).sort((x, y) => x.t - y.t)[0]
  for (let q = first; q && q.t < quick - 1e-9;) {
    ;({ list: set, h: hits, t: quick } = q)
    q = use.map(S => trial(set.includes(S) ? set.filter(x => x !== S) : [...set, S])).sort((x, y) => x.t - y.t)[0]
  }
  if (group) return quick
  const c = { armor: foe.def }
  let alive = new Map([[hp, 1]]), sum = 0
  for (const h of hits) {
    const q = strikeOf(h.S, h.i, d, st.end, c, h.t, ld, h.S.basic ? 1 : tier), miss = h.S.basic ? d.miss : 0
    if (h.S.isNew?.sunder) R.applyFx(c, 'sunder', h.S.isNew.sunder.k, h.S.isNew.sunder.dur, h.t)
    const next = new Map()
    let mass = 0
    for (const [left, w] of alive) for (const [dmg, u] of [[q.a, (1 - q.p) * (1 - miss)], [q.b, q.p * (1 - miss)], [0, miss]]) {
      if (!(w * u > 1e-12)) continue
      if (left - dmg <= 0) sum += w * u * h.t
      else { next.set(left - dmg, (next.get(left - dmg) || 0) + w * u); mass += w * u }
    }
    alive = next
    if (mass < 1e-9) break
  }
  return sum
}
// 有稀有技能的人也可以選擇不用它，所以不會比只有基礎技能慢（搜尋打法偶爾會停在次佳解）
export const killSeconds = o => (o.rare && !o.skills ? Math.min(oneKill(o), oneKill({ ...o, rare: false })) : oneKill(o))

// ============================== 產生文件 ==============================
const f1 = x => x.toFixed(1), f2 = x => String(+x.toFixed(2)), pct = x => (x >= 0 ? '+' : '') + Math.round(x * 100) + '%'
const WPS = Object.keys(PLAN), LVS = Array.from({ length: 10 }, (_, i) => i + 1)
const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map((_, i) => (i ? '---:' : '---')).join('|') + '|', ...rows.map(r => '| ' + r.join(' | ') + ' |'), ''].join('\n')
const sum = a => a.reduce((x, y) => x + y, 0)
const total = (S, d, end, tier) => sum(S.base.map(b => Math.max(1, Math.round(b * R.tierK(tier) * S.mul(d, end)))))
const need = S => ['Lv' + S.lv, ...Object.entries(S.req).map(([k, n]) => R.STAT[k] + n)].join(' ')
// 改了哪些資料就要重跑模擬
export const fingerprint = () => createHash('sha1').update(JSON.stringify([SKILL, V2, PLAN, COMBO, FOES, SUGGEST, EARLY, R.TIER], (k, v) => (v === Infinity ? 'inf' : v))).digest('hex').slice(0, 12)

export function docTable() {
  const out = ['# v0.20 技能數值總表', '', '由 `dev/game/skills020_table.mjs` 從資料表自動產生，請勿手改。', '',
    '- 「†」＝代理提的初值，還沒經製作人定案；沒有標的都是製作人定案或正式版現有數字。',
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
      const mark = k => (S.isNew && R.proposed(S.id, k) ? '†' : ''), base = sum(S.base)
      for (const t of [1, 2, 3]) {
        const cd = S.cd * R.TIER.cd[t], raw = base * R.tierK(t)
        rows.push([t === 1 ? '**' + S.name + '**' + (S.rare ? '（稀有）' : '') : '　', t, f1(raw) + (t === 1 ? mark('x') : ''), total(S, d, st.end, t), S.n, f2(cd) + (t === 1 ? mark('cd') : ''),
          S.mp + (t === 1 ? mark('mp') : ''), f1(raw / Math.max(cd, S.cast)), f1(raw / S.cast), f1(raw / S.mp), t === 1 ? need(S) + (mark('lv') || mark('req')) : '', orbText(S, t)])
      }
    }
    out.push('## ' + R.WEAPON[wp], '', table(['技能', '階', '基準傷害', 'Lv10 傷害', '段數', '冷卻', '魔力', '每秒傷害', '出手期間每秒', '每點魔力傷害', '學習條件', '天賦球'], rows))
  }
  out.push('蓄力射以拉滿計，出手時間含拉弓 1.2 秒。背襲以背擊計。亂舞不含最後一刀的必定暴擊。鐵壁迎擊不含擋下的傷害。連鎖閃電只算第一隻。', '',
    '## 特殊效果', '', table(['技能', '效果'], R.IDS.map(id => [R.NEW[id].name, R.describe(id)])))
  const one = p => Math.round(1 / p), perElite = one(R.RARE_DROP[1]), perMob = one(R.RARE_DROP[0])
  out.push('## 稀有天賦球要打多少隻', '', '每次擊倒擲一次，中了再決定是哪一招；只給手上武器還用得到的（†）。以下是幸運 5 的平均值，已把「中了但不是想要的那一招」算進去。', '',
    table(['武器', '稀有招數', '拿到任一顆：一般／菁英', '指定一招學會：一般／菁英', '全部升到第 3 階：一般／菁英'], ['gs', 'tw', 'bo', 'st'].map(w => { const n = R.RARE.filter(id => R.NEW[id].wp === w).length; return [R.WEAPON[w], n, perMob + '／' + perElite, perMob * n + '／' + perElite * n, perMob * n * 3 + '／' + perElite * n * 3] })))
  return out.join('\n')
}
function orbText(S, t) {
  const n = S.rare ? R.TIER.rareOrb[t] : t === 1 ? R.RULE.firstOrb[S.isNew ? 0 : 1] : R.TIER.orb[t]
  return !n ? '不用' : (S.rare ? '自己的稀有球 ×' : '基礎球 ×') + n
}

// 建議值：只在模擬裡試，不改資料表。light＝普攻體力倍率
export const SUGGEST = {
  gs: { over: { gsSweep: 1.9, gsCrag: 2.9, gsLunge: 2.1, gsGuard: 2.5, gsSever: 2.6, gsWave: 3.8, gsSky: 3.3 }, light: 1 },
  tw: { over: { twFlow: 1.5 }, light: 0.5 },
}
// 前期差距的另一組解法：只動「幾級學得到、門檻多少」，傷害一個都不動。單手劍把第二、三、四招往後排，其他武器第一招提前到 Lv2、第二招到 Lv3
export const EARLY = {
  dash: [3, {}], pierce: [4, {}], quake: [5, {}], flurry: [6, {}], kick: [7, {}], judge: [8, {}], reap: [9, {}],
  gsSweep: [2, { str: 11 }], gsLunge: [3, { str: 16 }], gsCrag: [5, { str: 22, end: 14 }], twCross: [2, { agi: 9 }], twFlow: [3, { agi: 14 }], twWhirl: [4, { agi: 18 }],
  bowQuick: [2, { acc: 8, agi: 6 }], bowCharge: [3, { acc: 14 }], bowHop: [3, { acc: 14, agi: 9 }], bowPierce: [4, { acc: 18 }], missile: [2, {}], iceSpear: [3, { int: 16 }], nova: [4, { int: 18 }],
}
export function docSim() {
  const out = ['# v0.20 擊殺時間模擬（Lv1～10）', '', '資料指紋 ' + fingerprint() + '。由 `dev/game/skills020_table.mjs` 自動產生，請勿手改。', '', '## 前提', '',
    '- 沿用 `stats_v2_sim.mjs` 的逐刀法，不放技能時和它的結果完全一致。目標站著不動、每招都中、技能都在第 1 階、武器沒有整備。真實戰鬥會更慢，這裡只比武器之間的差距。',
    '- 五種武器的普攻目前都借用單手劍三連（12／12／22、同樣秒數與體力）。模擬假設弓的普攻看物理攻擊與命中、法杖的普攻看魔法攻擊。',
    '- 每次都挑最快的打法；搜尋到的是近似最佳解；三、四秒內就結束的戰鬥，差一招就會差 0.3～0.5 秒，看趨勢就好，不要看單格。',
    '- 配點：' + WPS.map(w => R.WEAPON[w] + ' ' + Object.entries(PLAN[w]).map(([k, v]) => R.STAT[k] + Math.round(v * 100) + '%').join(' ')).join('；') + '。',
    '- 菁英與首領：夜鉤猞在野外是菁英、在任務裡是首領，數值相同；另一隻首領是沼背獸。', '']
  const at = {}
  const cell = (wp, lv, sp, o = {}) => (at[[wp, lv, sp, JSON.stringify(o)]] ??= killSeconds({ wp, lv, sp, ...o }))
  for (const sp in FOES) {
    const F = FOES[sp]
    out.push('## ' + F.name + '（' + F.group + '，Lv' + F.lv + '，生命 ' + F.hp + '、防禦 ' + F.def + '）', '', '秒數：只用基礎技能／加上稀有技能。', '',
      table(['玩家', ...WPS.map(w => R.WEAPON[w])], LVS.map(lv => ['Lv' + lv, ...WPS.map(w => f1(cell(w, lv, sp)) + '／' + f1(cell(w, lv, sp, { rare: true })))])))
  }
  out.push('## 三隻灰狼一起（只算平均值）', '', '範圍技能按大約打得到幾隻計，秒數含稀有技能。', '',
    table(['玩家', ...WPS.map(w => R.WEAPON[w])], [4, 5, 6, 7, 8, 9, 10].map(lv => ['Lv' + lv, ...WPS.map(w => f1(cell(w, lv, 'wolf', { rare: true, group: true })))])))
  const mark = x => (Math.abs(x) >= 0.2 ? '**' + pct(x) + '**' : pct(x))
  const gap = (w, lv, sp, o = {}) => cell(w, lv, sp, { rare: true, ...o }) / cell('sw', lv, sp, { rare: true }) - 1
  const spots = [[4, 'wolf'], [7, 'wolf'], [10, 'wolf'], [5, 'lynx'], [7, 'lynx'], [10, 'lynx'], [9, 'swamp'], [10, 'swamp']], head = spots.map(([lv, sp]) => 'Lv' + lv + ' ' + FOES[sp].name)
  out.push('## 和單手劍相比', '', '擊殺時間比單手劍多（＋）或少（−）多少，含稀有技能。差 20% 以上用粗體。', '',
    table(['武器', ...head], ['gs', 'tw', 'bo', 'st'].map(w => [R.WEAPON[w], ...spots.map(([lv, sp]) => mark(gap(w, lv, sp)))])))
  out.push('## Lv10 每一招的價值', '', '少學這一招，擊殺時間多幾 %。0% 代表打這個目標時不放它也一樣快（可能是範圍或控場招式）。', '')
  const val = [['lynx', {}], ['wolf', {}], ['wolf', { group: true }]]
  for (const w of WPS) out.push(table([R.WEAPON[w], '夜鉤猞', '灰狼', '三隻灰狼'], learned(w, 10, build(w, 10), true).map(S => [S.name + (S.rare ? '（稀有）' : ''), ...val.map(([sp, o]) => pct(Math.max(0, killSeconds({ wp: w, lv: 10, sp, rare: true, without: S.id, ...o }) / cell(w, 10, sp, { rare: true, ...o }) - 1)))])))
  out.push('## 建議值（還沒套用，等製作人決定）', '')
  for (const w in SUGGEST) {
    const G = SUGGEST[w]
    out.push('**' + R.WEAPON[w] + '**：' + [...Object.entries(G.over).map(([id, x]) => SKILL[id].name + ' ' + R.NEW[id].x + ' → ' + x + ' 倍'), ...(G.light !== 1 ? ['普攻體力 ×' + G.light] : [])].join('、') + '。', '')
  }
  out.push('套用後和單手劍相比：', '', table(['武器', ...head], Object.keys(SUGGEST).map(w => [R.WEAPON[w], ...spots.map(([lv, sp]) => mark(gap(w, lv, sp, SUGGEST[w])))])))
  // 前期解法
  const when = id => 'Lv' + EARLY[id][0] + Object.entries(EARLY[id][1]).map(([k, n]) => ' ' + R.STAT[k] + n).join(''), low = [[2, 'wolf'], [3, 'boar'], [4, 'wolf'], [4, 'lynx'], [5, 'wolf'], [5, 'lynx'], [6, 'wolf'], [7, 'wolf'], [10, 'wolf'], [10, 'lynx']]
  const lowHead = low.map(([lv, sp]) => 'Lv' + lv + ' ' + FOES[sp].name), both = w => ({ ...(SUGGEST[w] || {}), early: EARLY })
  const vs = (w, lv, sp, mine, sword) => cell(w, lv, sp, { rare: true, ...mine }) / cell('sw', lv, sp, { rare: true, ...sword }) - 1
  const rows = (mine, sword) => ['gs', 'tw', 'bo', 'st'].map(w => [R.WEAPON[w], ...low.map(([lv, sp]) => mark(vs(w, lv, sp, mine(w), sword)))])
  out.push('## 前期差距的另一組解法（只放模擬，還沒套用）', '', '只動學習等級和門檻，不動任何傷害。單手劍 Lv1 仍有重斬，任務 01 的教學不受影響；已經學會的玩家不會失去招式。', '',
    table(['招式', '現在', '試算'], Object.keys(EARLY).map(id => [SKILL[id].name + '（' + R.WEAPON[SKILL[id].wp] + '）', need(SKILL[id]), when(id)])),
    '和單手劍相比，現在：', '', table(['武器', ...lowHead], rows(() => ({}), {})), '只套用這組學習條件：', '', table(['武器', ...lowHead], rows(() => ({ early: EARLY }), { early: EARLY })),
    '這組學習條件＋上面的建議值：', '', table(['武器', ...lowHead], rows(both, { early: EARLY })),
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
