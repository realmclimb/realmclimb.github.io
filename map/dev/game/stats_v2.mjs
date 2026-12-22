// 12-21 新數值系統 v2（0.17 起正式規則，取代 act_stats.mjs 當 combat.js 的 GROW.core；由 stats_v2_table.mjs 的 V2_RELEASE 決定，不看網址參數）。
// 能力派生、防禦公式、暴擊、天賦球掉落都在這裡；數值在 stats_v2_table.mjs。
// 僵直條改照第一幕規範 G／IU（dev/docs/stagger/README.md），規則與數值在 stagger.mjs，這裡只轉出、並在 derive 算好實投點數 P、T。
import { derive as derive0, STATS as STATS0, baseStats } from './act_stats.mjs'
import { V2, ATTACK as A, attackOf, gearAttack } from './stats_v2_table.mjs'
import { spentPoints } from './stagger.mjs'
export * from './act_stats.mjs'
export { V2, ATTACK, MOVES, SKILL_POWER, attackOf, gearAttack, applyMobs, scaleMobs } from './stats_v2_table.mjs'
export {
  G, lin, spentPoints, specX, specR, staggerMul, attackForce, skillForce, poiseNew, poiseGain, poiseFixed,
  breakSeconds, poiseHit, poiseImpact, poiseTick, BAR, NEAR_DIM, barLook, barUi, barReset, barStep,
} from './stagger.mjs'
export * from './senba.mjs' // 〈千羽迴信〉（senba.mjs 也從這裡拿 remain，循環引用只在函式裡用到，載入順序無關）

// combat.js 用這個判斷是否接上新數值的掛鉤
export const V2_ON = true

const up = (st, k) => Math.max(0, (st[k] ?? 5) - 5)

export const STATS = {
  ...STATS0,
  str: { ...STATS0.str, eff: '物理攻擊與僵直累積' },
  agi: { ...STATS0.agi, eff: '攻擊、移動速度與完美閃避', side: '每缺 1 點普攻失手 +0.5%（上限 30%，技能除外）' },
  acc: { ...STATS0.acc, eff: '暴擊率與破甲' },
  int: { ...STATS0.int, eff: '魔法攻擊、魔力與技能冷卻' },
  luk: { ...STATS0.luk, eff: '暴擊傷害與掉落', side: '沒有副作用' },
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

// 招式用哪一種攻擊力：只有物理、魔法兩種
export const SPELL_KINDS = new Set(['fire', 'missile', 'nova'])
export const kindOf = id => (SPELL_KINDS.has(id) ? 'magic' : 'phys')

// 含裝備的攻擊力：d＝derive 結果，id＝招式（不給＝普攻、重擊）
export const attack = (d, id, gear = 1) => (kindOf(id) === 'magic' ? d.matk : d.patk) + gearAttack(gear)

// 玩家打怪的防禦：分母固定，跟力量、智力無關。v＝derive 回傳的 v2 欄位，mob＝野獸的 cb（armor＝防禦）
export function dealRatio(mob, v) {
  const eff = Math.max(0, (mob && mob.armor) || 0) * (1 - Math.min(1, Math.max(0, v.armorPen || 0)))
  return Math.max(V2.def.floor, A.def / (A.def + eff))
}

// 怪物打玩家：攻勢代入同一式，玩家防禦＝耐力總值。裝備減傷與等差在 combat.js 另外乘。
export function hurtRatio(mob, v) {
  return remain((mob && mob.offense) ?? V2.offense, v.def, 0)
}

// 暴擊率：先算裝備與招式倍率，再封頂 75%
export const critChance = p => Math.min(V2.crit.cap, p)

// st＝有效能力（已分配＋外觀加成，combat.js 的 growStats()），base＝已分配的永久能力（GROW.st，只給僵直倍率的實投點數用）。
// 只傳一個參數時兩者相同。
export function derive(st, lv, base = st) {
  const d = derive0(st, lv)
  d.patk = attackOf(st.str)
  d.matk = attackOf(st.int)
  // 舊制的三個傷害倍率不再使用，刪掉免得有人誤用
  delete d.dmgMul, delete d.spellMul, delete d.throwMul
  d.maxHp *= A.scale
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
  // 面板「受到的傷害」：對攻勢 8 的怪（實際戰鬥依各怪攻勢）
  d.defMul = remain(V2.preview.offense, st.end, 0)
  // 僵直倍率用的實投點數：base 是已分配的永久能力（GROW.st，不含外觀、裝備、暫時增益、未使用點數），逐項扣起始值。
  // 分配或重置能力後 growApply 會重算 derive，下一刀就用新倍率，既有條量不追溯。
  const { P, T } = spentPoints(base, baseStats())
  d.v2 = {
    patk: d.patk, matk: d.matk, int: st.int, def: st.end, armorPen: d.armorPen,
    critDmg: d.critDmg, dodgeAdd: d.dodgeAdd, luck: d.luck, P, T,
  }
  return d
}

// 能力面板的技能預覽：同級、以防禦 10 的目標估算，全段命中、含裝備與暴擊
export function expected(id, S, d, end, gear) {
  if (!S.pow) return S.heal ?? null
  const p = id === 'dash' ? 1 : critChance((d.crit + gear.crit) * (id === 'blade' ? 2 : 1))
  const v = d.v2
  const mul = attack(d, id, gear.dmg) * dealRatio({ armor: V2.preview.def }, v)
  const n = S.n || 1
  let sum = 0
  for (let i = 1; i <= n; i++) {
    const hit = S.pow * (id === 'flurry' && i === n ? 1.6 : 1) * mul
    sum += (1 - p) * Math.max(1, Math.round(hit)) + p * Math.max(1, Math.round(hit * d.critDmg))
  }
  return sum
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
const perPoint = +(A.per * A.scale).toFixed(2)
export const PANEL = {
  eff: {
    str: '物理攻擊每點 +' + perPoint + '；升級點數投在力量的比例越高，僵直累積越多',
    agi: '攻速、移速；每 10 點完美閃避 +0.01 秒',
    acc: '暴擊率 +0.1%、破甲 +0.1%',
    int: '魔法攻擊每點 +' + perPoint + '、魔力 +4，冷卻 −0.5%（最多 20%）',
    luk: '暴擊傷害每點 +0.5%、掉落倍率每點 +' + +(V2.luck.per * 100).toFixed(2) + '%（最多 ' + V2.luck.cap + ' 倍）',
    end: '生命、體力，防禦每點 +1',
  },
  note: {
    acc: '不需要其他能力支撐；敏捷靠它支撐，不足時普攻會失手。',
    luk: '不需要其他能力支撐，單獨配點就有完整效果。',
  },
  preview: '以防禦 ' + V2.preview.def + ' 的目標（灰狼）估算全中時的平均傷害，含裝備與暴擊，不計臨時增益。',
  rules:
    '支撐缺口＝能力值的一半減去支撐值，最低 0。攻擊力加成從第 6 點起算；防禦、掉落用總點數。' +
    '僵直累積只看已分配的升級點數中力量占多少（不含起始值、外觀、裝備與未分配點數）。' +
    '打野獸：傷害＝攻擊力×招式倍率×' + A.def + '÷(' + A.def + '＋野獸防禦)。被打：剩下 B÷(B＋物理防禦)，B＝50＋野獸攻勢×2，最少 10%；面板以攻勢 8 估算。' +
    '暴擊率最高 75%（含裝備與招式），暴擊傷害最高 2.5 倍。<br>技能先套用段數再縮短冷卻，最短 1.5 秒，持續增益至少為效果時間加 1 秒。共用冷卻仍為 1 秒，進行中的冷卻不變。',
}
