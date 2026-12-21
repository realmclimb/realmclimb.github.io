// 12-21 新數值 v2 模擬對照（node 執行：node dev/game/stats_v2_sim.mjs）。
// 照 dev/docs/stats_v2/README.md「怎麼重算」第三點的逐刀法：原劍輕三連打站著不動的目標，
//   三刀基傷 12／12／22，命中在起手後 0.22／0.20／0.30 秒，起手間隔 0.39／0.38／0.64 秒；
//   體力 0／3／7 乘力量缺口耗體倍率，下一組不足就等滿，花體後 0.7 秒才每秒回 11，第一刀不延後恢復；
//   按等差、物攻、防禦、暴擊逐刀四捨五入，按剩餘生命分配機率，死亡時間加權。無失手、無受擊、無僵直。
// 承傷另算：單次承傷照 README「防禦與攻勢」表（各招等權、每招 1,000 個等距亂數、未格擋、無防具）。
import { derive as derive0, lvDeal, lvHurt } from './act_stats.mjs'
import { QUICK } from './inventory.mjs'
import { derive as derive2, remain, hurtRatio, rules, poiseGain } from './stats_v2.mjs'
import { V2 } from './stats_v2_table.mjs'

// 現行（combat.js 套完 12-18 全域倍率後）：生命、防禦倍率（傷害 ÷def）、等級、攻擊力、各招倍率
export const NOW = {
  deer: { name: '野鹿', hp: 160, defK: 1.25, lv: 1, dmg: 11, moves: [1, 1.2] },
  boar: { name: '野豬', hp: 280, defK: 1, lv: 3, dmg: 23, moves: [1, 0.8, 0.75] },
  wolf: { name: '灰狼', hp: 332, defK: 1.25, lv: 4, dmg: 31, moves: [1, 0.7, 1.25] },
  lynx: { name: '夜鉤猞', hp: 4144, defK: 1.25, lv: 5, dmg: 108, moves: [0.85, 1, 0.7] },
  // 第二幕主線 09 首領（claude-act2 index.html 的 MOBCB.marsh：Lv.9 菁英，生命 5,600、攻擊 64、防禦 ÷1.25，招式照野豬，出招 pace 0.95）
  marsh: { name: '沼背獸', hp: 5600, defK: 1.25, lv: 9, dmg: 64, moves: [1, 0.8, 0.75] },
  // 岩羊（野外怪，還沒上線）：這裡是「現行系統」的建議值（12-21 Claude 算，見 monster_table.md）。
  //   定位比野鹿難一點、比野豬簡單：Lv.2、生命 180、攻擊 15、防禦 ÷1.25；招式照 js/beastai08b.js（下坡衝撞 1.1、連頂 0.7）
  ibex: { name: '岩羊', hp: 180, defK: 1.25, lv: 2, dmg: 15, moves: [1.1, 0.7] },
}

// 力耐均分：每級力量、耐力各加 5，其餘維持 5
export const even = lv => ({ str: 5 + 5 * (lv - 1), agi: 5, acc: 5, int: 5, luk: 5, end: 5 + 5 * (lv - 1) })

const COMBO = [
  { dmg: 12, hit: 0.22, next: 0.39, cost: 0 },
  { dmg: 12, hit: 0.2, next: 0.38, cost: 3 },
  { dmg: 22, hit: 0.3, next: 0.64, cost: 7 },
]

// 逐刀時間表（與機率無關）：回傳 [{t, base}]，直到 n 刀
function timeline(d, n) {
  const out = []
  let t = 0, st = d.maxSt, last = -1e9 // last＝最後一次花體力的時間
  const regen = (to) => {
    const from = Math.max(t, last + 0.7)
    if (to > from) st = Math.min(d.maxSt, st + 11 * (to - from))
  }
  const comboCost = COMBO.reduce((s, a) => s + a.cost, 0) * d.stCost
  while (out.length < n) {
    if (st < comboCost - 1e-9) {
      // 下一組不足就等滿
      const wait = Math.max(t, last + 0.7) + (d.maxSt - st) / 11
      regen(wait)
      t = wait
      st = d.maxSt
    }
    for (const a of COMBO) {
      const cost = a.cost * d.stCost
      st -= cost
      if (cost > 0) last = t
      out.push({ t: t + a.hit, base: a.dmg })
      const nt = t + a.next
      regen(nt)
      t = nt
      if (out.length >= n) break
    }
  }
  return out
}

// 期望擊殺秒數：hitFn(base) → [一般傷害, 暴擊傷害]，p＝暴擊率
export function killTime(d, hp, p, hitFn) {
  let alive = new Map([[hp, 1]]), sum = 0, n = 0
  const T = timeline(d, 20000)
  for (const { t, base } of T) {
    const [a, b] = hitFn(base)
    const next = new Map()
    for (const [h, q] of alive) {
      for (const [dmg, w] of [[a, 1 - p], [b, p]]) {
        if (!(w > 0)) continue
        const left = h - dmg
        if (left <= 0) sum += q * w * t
        else next.set(left, (next.get(left) || 0) + q * w)
      }
    }
    alive = next
    n++
    let mass = 0
    for (const q of alive.values()) mass += q
    if (mass < 1e-12) break
  }
  return sum
}

const round1 = x => Math.max(1, Math.round(x))

// 現行公式的擊殺秒數
export function nowKill(sp, plv) {
  const m = NOW[sp], st = even(plv), d = derive0(st, plv)
  const k = d.dmgMul * lvDeal(m.lv - plv) / m.defK
  return killTime(d, m.hp, d.crit, b => [round1(b * k), round1(b * k * 1.6)])
}

// 新數值的擊殺秒數
export function v2Kill(sp, plv, t = V2.mobs[sp]) {
  const m = NOW[sp], st = even(plv), d = derive2(st, plv)
  const k = d.dmgMul * lvDeal(m.lv - plv) * remain(st.str, t.def, d.armorPen)
  return killTime(d, t.hp, d.crit, b => [round1(b * k), round1(b * k * d.critDmg)])
}

// 單次承傷平均：各招等權、每招 1,000 個等距亂數（0.9～1.1），先取整原始傷害再乘減傷取整
export function hitTaken(sp, plv, v2, t = V2.mobs[sp]) {
  const m = NOW[sp], st = even(plv)
  const ratio = v2 ? hurtRatio({ offense: t.offense }, derive2(st, plv).v2) : derive0(st, plv).defMul
  const lh = lvHurt(m.lv - plv)
  let sum = 0, n = 0
  for (const mv of m.moves) for (let i = 0; i < 1000; i++) {
    const raw = Math.round(m.dmg * mv * (0.9 + (0.2 * (i + 0.5)) / 1000))
    sum += Math.max(1, Math.round(raw * ratio * lh))
    n++
  }
  return sum / n
}

// README 主表（200 場實戰，勝場秒數／整場承傷）與三連交叉檢查表
export const README = {
  fight: [
    { sp: 'deer', lv: 1, now: [4.94, 2.98], plan: [4.89, 2.9] },
    { sp: 'boar', lv: 1, now: [12.1, 27.22], plan: [11.89, 26.81] },
    { sp: 'boar', lv: 2, now: [6.92, 12.54], plan: [7.19, 13.15] },
    { sp: 'wolf', lv: 2, now: [8.84, 17.14], plan: [8.76, 16.94] },
    { sp: 'lynx', lv: 3, now: [77.19, 193.26], plan: [77.14, 191.84] },
  ],
  combo: [
    { sp: 'boar', lv: 1, now: 9.15, plan: 8.88 },
    { sp: 'boar', lv: 2, now: 7.5, plan: 7.82 },
    { sp: 'deer', lv: 1, now: 5.73, plan: 5.73 },
    { sp: 'wolf', lv: 2, now: 11.63, plan: 11.23 },
    { sp: 'lynx', lv: 3, now: 177.22, plan: 172.47 },
    { sp: 'lynx', lv: 5, now: 125.62, plan: 132.32 },
  ],
  // README 當時建議的生命與防禦（「建議」欄用這組算；12-21 之後野鹿、灰狼改成按等級範圍置中，見 monster_table.md）
  plan: { deer: { hp: 178, def: 5 }, boar: { hp: 192, def: 25 }, wolf: { hp: 310, def: 10 }, lynx: { hp: 3000, def: 30 } },
}

// ---------- 12-21 怪物新數值全表（Lv1～Lv5 力耐均分，各打每種怪）----------
// 主要遭遇範圍（玩家等級）：怪物等級 ±2、限 Lv1～5；夜鉤猞照主線 04（Lv3 起打）；沼背獸照第二幕主線 09（只解主線約 Lv6，設計 Lv8～9）。
// 範圍內擊殺時間、承傷都要在現行 ±10%；範圍外（回頭打低等怪、越級打王）列出來並說明原因。
export const BAND = { deer: [1, 3], boar: [1, 5], wolf: [2, 5], lynx: [3, 5], ibex: [1, 4], marsh: [6, 9] }
// 列表要算的玩家等級：製作人要 Lv1～5；沼背獸另外列到 Lv9（牠是 Lv.9 首領）
export const LEVELS = sp => (sp === 'marsh' ? [5, 6, 7, 8, 9] : [1, 2, 3, 4, 5])
// 算攻勢時的玩家等級（等差 lvHurt 會影響取整）：README 用初遇等級（鹿 Lv1、豬與狼 Lv2、夜鉤猞 Lv3）
export const FIRST = { deer: 1, boar: 2, wolf: 2, lynx: 3, ibex: 1, marsh: 7 }

// 單次承傷的攻勢挑法（README「防禦與攻勢」）：各招等權、每招 1,000 個等距亂數、未格擋、無防具，
// 依序測耐力 ends，枚舉攻勢 0～50，取「最差相對誤差」最小的整數。回傳 {offense, err}
export function bestOffense(sp, ends = [5, 10, 15, 20, 25, 35], plv = FIRST[sp]) {
  const m = NOW[sp], lh = lvHurt(m.lv - plv)
  const avg = ratio => {
    let sum = 0, n = 0
    for (const mv of m.moves) for (let i = 0; i < 1000; i++) {
      sum += Math.max(1, Math.round(Math.round(m.dmg * mv * (0.9 + (0.2 * (i + 0.5)) / 1000)) * ratio * lh))
      n++
    }
    return sum / n
  }
  const now = ends.map(e => avg(100 / (100 + 1.5 * e)))
  let best = null
  for (let o = 0; o <= 50; o++) {
    const err = Math.max(...ends.map((e, i) => Math.abs(avg(remain(o, e)) / now[i] - 1)))
    if (!best || err < best.err - 1e-12) best = { offense: o, err }
  }
  return best
}

// 實戰校正：README 主表「現行」欄（瀏覽器 200 場，普通怪一般操作、夜鉤猞熟手）[玩家等級, 勝場秒數, 整場承傷]。
//   實戰係數 f＝實戰秒數 ÷ 本機三連秒數；每秒有效受擊 rate＝承傷 ÷（單次承傷 × 實戰秒數）。有兩點的（野豬）用等級最近的那一點。
//   岩羊沒有實戰資料，借野豬（同樣是被打才反擊、招式也是衝撞＋近身）；沼背獸借夜鉤猞熟手（同樣是個人首領戰）。只當量級參考。
export const CAL = {
  deer: [[1, 4.94, 2.98]],
  boar: [[1, 12.1, 27.22], [2, 6.92, 12.54]],
  wolf: [[2, 8.84, 17.14]],
  lynx: [[3, 77.19, 193.26]],
  ibex: 'boar',
  marsh: 'lynx',
}
export function calib(sp, plv = 1) {
  const src = typeof CAL[sp] === 'string' ? CAL[sp] : sp
  let p = CAL[src][0]
  for (const q of CAL[src]) if (Math.abs(q[0] - plv) < Math.abs(p[0] - plv)) p = q
  const [lv, t, dmg] = p
  return { f: t / nowKill(src, lv), rate: dmg / (hitTaken(src, lv, false) * t), from: src, lv }
}

// 一場的估計：kill 三連秒數、time 實戰秒數（三連×f）、hit 單次承傷、dmg 整場承傷（rate×實戰秒數×單次承傷）、
// pct 承傷占生命上限、pots 補回這些血要幾瓶速效藥（每瓶回生命上限 25%）
export function fight(sp, plv, v2, t = V2.mobs[sp], c = calib(sp, plv)) {
  const kill = v2 ? v2Kill(sp, plv, t) : nowKill(sp, plv)
  const time = kill * c.f, hit = hitTaken(sp, plv, v2, t), dmg = c.rate * time * hit
  const maxHp = derive0(even(plv), plv).maxHp
  return { kill, time, hit, dmg, maxHp, pct: dmg / maxHp, pots: dmg / (maxHp * QUICK.heal) }
}

// 全表：每種怪 × 每個等級，現行與新數值並列，dk／dd＝擊殺時間、承傷相對現行的變化，inBand＝在主要遭遇範圍內
export function monsterTable(list = Object.keys(NOW)) {
  const out = []
  for (const sp of list) {
    for (const lv of LEVELS(sp)) {
      const a = fight(sp, lv, false), b = fight(sp, lv, true)
      out.push({ sp, name: NOW[sp].name, lv, now: a, v2: b, dk: b.kill / a.kill - 1, dd: b.dmg / a.dmg - 1, inBand: lv >= BAND[sp][0] && lv <= BAND[sp][1] })
    }
  }
  return out
}

const pct = (a, b) => ((a / b - 1) * 100)
const fmtPct = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%'

export function report() {
  const rows = []
  rows.push('## 一、原劍三連擊殺秒數（逐刀法，站著不動的目標）')
  rows.push('| 遭遇 | README 現行 | 本機算現行 | README 建議 | 本機算新數值 | 新數值相對現行（本機） | 新數值相對 README 建議 |')
  rows.push('|---|---:|---:|---:|---:|---:|---:|')
  for (const r of README.combo) {
    const a = nowKill(r.sp, r.lv), b = v2Kill(r.sp, r.lv)
    const dNow = pct(b, a), dPlan = pct(b, r.plan)
    const flag = Math.abs(dNow) > 10 ? '（超過 10%）' : ''
    rows.push(`| Lv${r.lv} ${NOW[r.sp].name} | ${r.now} | ${a.toFixed(2)} | ${r.plan} | ${b.toFixed(2)} | ${fmtPct(dNow)}${flag} | ${fmtPct(dPlan)} |`)
  }
  rows.push('')
  rows.push('## 二、五個實戰情境：擊殺時間與整場承傷（現行 → 新數值）')
  rows.push('實戰秒數與承傷需要瀏覽器的完整戰鬥模擬（AI、走位、格擋、喝藥），node 只能估算：')
  rows.push('時間＝README 現行實戰秒數 ×（本機新數值三連秒數 ÷ 本機現行三連秒數）；承傷＝README 現行承傷 × 時間比 × 單次承傷比（假設每秒挨打次數不變）。')
  rows.push('| 遭遇 | 現行 秒／承傷（README） | 新數值估算 秒／承傷 | 相對現行 時間／承傷 | README 建議 秒／承傷 | 單次承傷 現行 → 新數值 |')
  rows.push('|---|---:|---:|---:|---:|---:|')
  for (const r of README.fight) {
    const tk = v2Kill(r.sp, r.lv) / nowKill(r.sp, r.lv)
    const h0 = hitTaken(r.sp, r.lv, false), h1 = hitTaken(r.sp, r.lv, true)
    const t = r.now[0] * tk, dmg = r.now[1] * tk * (h1 / h0)
    const dt = pct(t, r.now[0]), dd = pct(dmg, r.now[1])
    const flag = Math.abs(dt) > 10 || Math.abs(dd) > 10 ? '（超過 10%）' : ''
    rows.push(`| Lv${r.lv} ${NOW[r.sp].name} | ${r.now[0]}／${r.now[1]} | ${t.toFixed(2)}／${dmg.toFixed(2)} | ${fmtPct(dt)}／${fmtPct(dd)}${flag} | ${r.plan[0]}／${r.plan[1]} | ${h0.toFixed(2)} → ${h1.toFixed(2)} |`)
  }
  rows.push('')
  rows.push('## 三、僵直條：每組輕三連（1＋1＋2）的累積量，與不計回落時幾組打滿')
  rows.push('| 遭遇 | 配點 | 力量 | 配點倍率 | 每組累積 | 僵直值 | 幾組打滿 |')
  rows.push('|---|---|---:|---:|---:|---:|---:|')
  for (const [sp, lv] of [['deer', 1], ['boar', 1], ['boar', 2], ['wolf', 2], ['lynx', 3]]) {
    for (const [tag, st] of [['均分', even(lv)], ['全力', { ...even(lv), str: 5 + 10 * (lv - 1), end: 5 }]]) {
      if (lv === 1 && tag === '全力') continue
      const v = derive2(st, lv).v2, mul = rules.alloc(sp, v.share, lv)
      const per = poiseGain(1, v, sp, lv) * 2 + poiseGain(2, v, sp, lv), max = V2.mobs[sp].poise
      rows.push(`| Lv${lv} ${NOW[sp].name} | ${tag} | ${st.str} | ${mul.toFixed(3)} | ${per.toFixed(3)} | ${max} | ${Math.ceil(max / per - 1e-9)} |`)
    }
  }
  rows.push('')
  rows.push('## 四、怪物新數值全表（力耐均分；實戰秒數與承傷是校正估算，見 CAL）')
  rows.push('| 怪物 | 玩家 | 三連秒數 現行 → 新 | 實戰秒數 現行 → 新 | 擊殺時間 | 單次承傷 | 整場承傷（占生命） 現行 → 新 | 承傷 | 速效藥 現行 → 新 |')
  rows.push('|---|---|---:|---:|---:|---:|---:|---:|---:|')
  for (const r of monsterTable()) {
    const a = r.now, b = r.v2, flag = x => fmtPct(x * 100) + (r.inBand && Math.abs(x) > 0.1 ? '（超過）' : r.inBand ? '' : '（範圍外）')
    rows.push(`| ${r.name} | Lv${r.lv} | ${a.kill.toFixed(2)} → ${b.kill.toFixed(2)} | ${a.time.toFixed(1)} → ${b.time.toFixed(1)} | ${flag(r.dk)} | ${a.hit.toFixed(1)} → ${b.hit.toFixed(1)} | ${a.dmg.toFixed(1)}（${(a.pct * 100).toFixed(0)}%） → ${b.dmg.toFixed(1)}（${(b.pct * 100).toFixed(0)}%） | ${flag(r.dd)} | ${a.pots.toFixed(1)} → ${b.pots.toFixed(1)} |`)
  }
  rows.push('')
  rows.push('攻勢（照 README 單次承傷法重挑）：' + Object.keys(NOW).map(sp => NOW[sp].name + ' ' + bestOffense(sp).offense + '（最差 ' + (bestOffense(sp).err * 100).toFixed(2) + '%）').join('、'))
  return rows.join('\n')
}

if (import.meta.url === 'file://' + process.argv[1]) console.log(report())
