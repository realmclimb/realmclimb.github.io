// 12-21 新數值系統 v2（?stats=v2 才載入，取代 act_stats.mjs 當 combat.js 的 GROW.core）。
// 沒有參數時遊戲照舊載入 act_stats.mjs，這個檔案完全不會執行。
// 能力派生、防禦公式、暴擊、僵直條、天賦球掉落都在這裡；數值在 stats_v2_table.mjs。
import { derive as derive0, STATS as STATS0, skillPower } from './act_stats.mjs'
import { V2 } from './stats_v2_table.mjs'
export * from './act_stats.mjs'
export { V2, applyMobs } from './stats_v2_table.mjs'

// combat.js 用這個判斷是否接上新數值的掛鉤
export const V2_ON = true

const up = (st, k) => Math.max(0, (st[k] ?? 5) - 5)

export const STATS = {
  ...STATS0,
  str: { ...STATS0.str, eff: '物理攻擊與僵直累積' },
  agi: { ...STATS0.agi, eff: '攻擊、移動速度與完美閃避', side: '每缺 1 點普攻失手 +0.5%（上限 30%，技能除外）' },
  acc: { ...STATS0.acc, eff: '暴擊率、遠程傷害與破甲' },
  int: { ...STATS0.int, eff: '魔法攻擊、魔力與技能冷卻' },
  luk: { ...STATS0.luk, eff: '暴擊傷害與掉落', side: '新數值試驗中沒有副作用' },
  end: { ...STATS0.end, eff: '生命、體力、防禦' },
}

// 幸運掉落倍率（天賦球、素材、金幣共用）。用總幸運，不再受智力兩倍限制。
export function luckMul(luk) {
  return Math.min(V2.luck.cap, 1 + Math.max(0, luk) * V2.luck.per)
}

// 剩餘傷害比例＝max(下限, B ÷ (B＋防禦×(1−破甲)))，B＝50＋2×攻擊方屬性
export function remain(attr, def, pen = 0) {
  const B = V2.def.base + V2.def.k * Math.max(0, attr)
  const eff = Math.max(0, def || 0) * (1 - Math.min(1, Math.max(0, pen)))
  return Math.max(V2.def.floor, B / (B + eff))
}

// 招式種類 → 看哪一項能力算防禦分母
export const SPELL_KINDS = new Set(['fire', 'missile', 'nova'])
export const kindOf = id => (SPELL_KINDS.has(id) ? 'magic' : id === 'blade' ? 'ranged' : 'phys')

// 玩家打怪：v＝derive 回傳的 v2 欄位（combat.js 的 D.v2），mob＝野獸的 cb（armor＝v2 防禦）
export function dealRatio(mob, v, kind = 'phys') {
  const attr = kind === 'magic' ? v.int : kind === 'ranged' ? v.acc : v.str
  return remain(attr, mob && mob.armor, v.armorPen)
}

// 怪物打玩家：攻勢代入同一式，玩家防禦＝耐力總值。裝備減傷與等差在 combat.js 另外乘。
export function hurtRatio(mob, v) {
  return remain((mob && mob.offense) ?? V2.offense, v.def, 0)
}

// 暴擊率：先算裝備與招式倍率，再封頂 75%
export const critChance = p => Math.min(V2.crit.cap, p)

// 升級獲得的點數中投力量的比例（不含起始 5 點、不含外觀）。未分配的點數也算在分母，避免留點不配拿全額倍率。
export function strShare(st, lv) {
  let spent = 0
  for (const k in st) spent += up(st, k)
  const earned = Math.max((lv - 1) * V2.alloc.perLevel, spent)
  return earned > 0 ? up(st, 'str') / earned : 0
}

// 配點比例案。主程式或 Astra 定案別的算法時，整個換掉 rules.alloc 就好（參數相同：物種、力量比例、等級）。
export function allocRatioRule(sp, share, lv) {
  const A = V2.alloc
  if (lv <= 1 || !(share > A.ratio)) return A.mul
  const full = V2.mobs[sp]?.full ?? 1
  return A.mul + (full - A.mul) * Math.min(1, (share - A.ratio) / (1 - A.ratio))
}
export const rules = { alloc: allocRatioRule }

export function derive(st, lv) {
  const d = derive0(st, lv)
  d.dmgMul = 1 + up(st, 'str') * V2.per.str
  d.spellMul = 1 + up(st, 'int') * V2.per.int
  d.throwMul = 1 + up(st, 'acc') * V2.per.ranged
  d.luckCrit = 0 // 舊制「幸運加暴擊率」取消，不雙算
  d.crit = critChance(V2.crit.base + up(st, 'acc') * V2.per.crit)
  d.critDmg = Math.min(V2.crit.dmgCap, V2.crit.dmg + up(st, 'luk') * V2.per.critDmg)
  d.armorPen = Math.min(1, up(st, 'acc') * V2.per.pen)
  d.miss = Math.min(V2.miss.cap, d.deficit.agi * V2.miss.slope)
  d.cooldownCut = Math.min(V2.cdCap, up(st, 'int') * V2.per.cd)
  d.dodgeAdd = Math.floor(up(st, 'agi') / V2.dodge.every) * V2.dodge.add
  d.def = st.end
  d.luck = luckMul(st.luk)
  d.lukEff = st.luk
  d.deficit.luk = 0 // 幸運不再受智力兩倍限制，面板不標支撐缺口
  d.poiseMul = 1 + st.str * V2.per.poise
  // 面板「受到的傷害」：對攻勢 8 的怪（實際戰鬥依各怪攻勢）
  d.defMul = remain(V2.preview.offense, st.end, 0)
  d.v2 = {
    str: st.str, int: st.int, acc: st.acc, def: st.end, armorPen: d.armorPen,
    critDmg: d.critDmg, dodgeAdd: d.dodgeAdd, poiseMul: d.poiseMul, luck: d.luck, share: strShare(st, lv),
  }
  return d
}

// 能力面板的技能預覽：同級、以防禦 10 的目標估算，全段命中、含裝備與暴擊
export function expected(id, S, d, end, gear) {
  if (!S.dmg) return S.heal ?? null
  const p = id === 'dash' ? 1 : critChance((d.crit + gear.crit) * (id === 'blade' ? 2 : 1))
  const v = d.v2
  const mul = skillPower(id, d, end) * gear.dmg * dealRatio({ armor: V2.preview.def }, v, kindOf(id))
  const n = S.n || 1
  let sum = 0
  for (let i = 1; i <= n; i++) {
    const hit = S.dmg * (id === 'flurry' && i === n ? 1.6 : 1) * mul
    sum += (1 - p) * Math.max(1, Math.round(hit)) + p * Math.max(1, Math.round(hit * d.critDmg))
  }
  return sum
}

// ---------- 僵直條 ----------
// 狀態放在野獸的 cb.pz：v 目前累積、max 僵直值、idle 距上次被打秒數、stun 剩餘僵直秒數、half 累積減半剩餘秒數。
export function poiseNew(sp) {
  const t = V2.mobs[sp]
  return t && t.poise > 0 ? { v: 0, max: t.poise, idle: 0, stun: 0, half: 0 } : null
}

// 普通攻擊的招式僵直力：code 0、1＝輕擊，2＝輕三連第三刀，8＝蓄力重劈（k＝蓄力比例 0～1）
export function attackForce(code, k = 0) {
  const F = V2.force
  if (code === 0 || code === 1) return F.light
  if (code === 2) return F.light3
  if (code === 8) return F.heavy + (F.heavyFull - F.heavy) * Math.min(1, Math.max(0, k))
  return 0
}
export const skillForce = id => V2.force[id] || 0

// 一刀的累積量＝招式僵直力×（1＋力量×0.5%）×配點倍率
export function poiseGain(force, v, sp, lv) {
  return force > 0 ? force * v.poiseMul * rules.alloc(sp, v.share, lv) : 0
}

// 命中：中止回落；僵直中不加條；滿條回傳 true（呼叫端讓野獸僵直）
export function poiseHit(s, gain) {
  s.idle = 0
  if (s.stun > 0 || !(gain > 0)) return false
  s.v += gain * (s.half > 0 ? V2.poise.halfK : 1)
  if (s.v < s.max) return false
  s.v = s.max
  s.stun = V2.poise.stun
  return true
}

// 每幀：僵直倒數，結束後歸零並開始減半期；停打滿 idle 秒後每秒回落僵直值的 decay。不建立新物件。
export function poiseTick(s, dt) {
  if (s.stun > 0) {
    s.stun -= dt
    if (s.stun <= 0) {
      s.stun = 0
      s.v = 0
      s.idle = 0
      s.half = V2.poise.half
    }
    return
  }
  if (s.half > 0) s.half = Math.max(0, s.half - dt)
  const before = s.idle
  s.idle += dt
  if (s.v > 0 && s.idle > V2.poise.idle) {
    const t = s.idle - Math.max(before, V2.poise.idle)
    s.v = Math.max(0, s.v - s.max * V2.poise.decay * t)
  }
}

// ---------- 天賦球 ----------
// 基礎、稀有各擲一次：機率＝基本掉率×幸運倍率（最多 100%）
export function rollOrbs(elite, luck, rand = Math.random) {
  const i = elite ? 1 : 0, O = V2.orbs
  return {
    basic: rand() < Math.min(1, O.basic[i] * luck) ? 1 : 0,
    rare: rand() < Math.min(1, O.rare[i] * luck) ? 1 : 0,
  }
}

// ---------- 能力面板文字 ----------
export const PANEL = {
  eff: {
    str: '物理攻擊每點 +1%，僵直累積每點 +0.5%',
    agi: '攻速、移速；每 10 點完美閃避 +0.01 秒',
    acc: '暴擊率 +0.1%、遠程 +1%、破甲 +0.1%',
    int: '魔法攻擊 +1%、魔力，冷卻 −0.5%（最多 20%）',
    luk: '暴擊傷害每點 +0.5%、掉落倍率每點 +' + +(V2.luck.per * 100).toFixed(2) + '%（最多 ' + V2.luck.cap + ' 倍）',
    end: '生命、體力，防禦每點 +1',
  },
  note: { acc: '每點暴擊率 +0.1%、遠程 +1%、破甲 +0.1%，也能支撐敏捷。' },
  preview: '以防禦 ' + V2.preview.def + ' 的目標（灰狼）估算全中時的平均傷害，含裝備與暴擊，不計臨時增益。',
  rules:
    '新數值試驗（?stats=v2）。支撐缺口＝能力值的一半減去支撐值，最低 0。百分比加成從第 6 點起算；防禦、僵直、掉落用總點數。' +
    '受到的傷害＝B÷(B＋防禦)，B＝50＋攻擊方屬性×2，最少 10%；面板以攻勢 8 估算。' +
    '暴擊率最高 75%（含裝備與招式），暴擊傷害最高 2.5 倍。<br>技能先套用段數再縮短冷卻，最短 1.5 秒，持續增益至少為效果時間加 1 秒。共用冷卻仍為 1 秒，進行中的冷卻不變。',
}

// ---------- 技能學習條件（12-21 製作人定案，規則與數值在 skill_req_v2.mjs）----------
// 技能視窗的接點：GROW.core.skillLearn?.(id, ctx)。沒開 v2 時 GROW.core 是 act_stats.mjs，沒有這些函式，照原本規則。
export { skillLearn, skillReq, learnStats, wearBonus, learnText, LEARN } from './skill_req_v2.mjs'
