/* 世界端用來檢查攻擊的規則表。數值全部抄自遊戲本體，不是新規則：
     招式傷害、範圍、冷卻：map/dev/combat/combat.js 的 M1H、CMOVE、SK、MHT；能力與防禦：map/dev/game/stats_v2_table.mjs；
     等差：js/core.js 的 LVK；劍與整備：map/dev/game/sword_styles.mjs、js/data06.js、js/data08.js。
   遊戲改了數值，這裡要一起改；test/rules.test.mjs 會逐項比對，忘了改就會失敗。
   這裡只算「合法角色最多能打多少、最快多快」，不重算每一刀，所以玩家正常打出的數字不會被改。註解只用區塊註解。 */
export const LV_CAP = 20
/* 生命、防禦、等級、體型半徑、跑動與衝刺的最快速度、僵直條長、配點能給的最大僵直倍率 */
export const SPECIES = {
  boar: { hp: 192, def: 25, lv: 3, body: 0.935, dash: 11, poise: 10, mul: 1.505 },
  wolf: { hp: 310, def: 10, lv: 4, body: 0.92, dash: 17.2, poise: 20, mul: 1.619 },
  deer: { hp: 178, def: 5, lv: 1, body: 0.9, dash: 17.5, poise: 8, mul: 1.25 },
  ibex: { hp: 180, def: 5, lv: 2, body: 0.6, dash: 18, poise: 8, mul: 1.25 },
}
export const RESPAWN_S = 18, RESPAWN_R = 25, SHARE_R = 40, HOME = [470, 243] /* 倒下後重生的位置（西門外） */
export const SENBA = { cranes: 12, every: 0.6, dur: 8, range: 15, fly: 0.3, dmg: 28, ignoreDef: 0.3, burstEvery: 4, burstMax: 3, burstR: 4, burstDmg: 80, burstPoise: 0.4, cd: 60 }

/* 招式：dmg 傷害（heavy 兩格＝蓄力 0～1）、reach 從玩家到野獸中心的最遠距離（不含體型）、n 同一次出手最多打同一隻幾下、
   t 佔用的秒數（出招總長）、cd 同一招最短間隔、kind 看哪一項能力、skill＝吃升段、shot＝飛行物（出手到命中之間玩家可能已經走開） */
const basic = (dmg, reach, t, cd, o) => ({ dmg: [dmg, dmg], reach, t, cd, n: 1, kind: 'phys', force: 0, ...o })
const skill = (dmg, reach, t, cd, o) => ({ dmg: [dmg, dmg], reach, t, cd: Math.max(1.5, cd * 0.8 * 0.9), n: 1, kind: 'phys', skill: 1, force: 0, ...o })
export const MOVES = {
  a0: basic(12, 3, 0.38, 0, { force: 1 }), a1: basic(12, 3, 0.38, 0, { force: 1 }), a2: basic(22, 3.5, 0.52, 0.65, { force: 2 }),
  a8: basic(0, 3.8, 0.56, 0.5, { dmg: [22, 46], force: 5, heavy: 1, hold: 0.9 }), a9: basic(15, 3.3, 0.34, 0.45), a10: basic(9, 2.8, 0.46, 0.45, { heavy: 1 }),
  a11: basic(27, 3.6, 0.6, 0.7, { heavy: 1 }), a12: basic(24, 3.6, 0.62, 0.6), a14: basic(20, 3.9, 0.5, 0.45),
  cleave: skill(54, 8, 0.56, 6, { force: 4 }), dash: skill(40, 9, 0.34, 5), quake: skill(46, 5.6, 0.6, 9, { kind: 'end', force: 4 }), flurry: skill(12, 3.6, 0.68, 6, { n: 4, last: 1.6, force: 0.5 }),
  pierce: skill(32, 6.2, 0.46, 4), kick: skill(8, 2.9, 0.46, 6, { force: 4 }), judge: skill(60, 3.5, 1, 10, { force: 4 }), reap: skill(38, 4, 0.9, 7),
  blade: skill(27, 18, 0.44, 3, { kind: 'ranged', shot: 1 }), fire: skill(34, 25.2, 0.5, 2.5, { kind: 'magic', shot: 1 }), missile: skill(12, 21, 0.56, 4, { kind: 'magic', n: 3, all: 3, shot: 1, force: 0.5 }),
}
export const TIER = 1.3, FIRE = 1.15, WARCRY = 1.35, COUNTER = 1.5, GEAR = 1.36 * 1.18, GEAR_HEAVY = 1.1, ATK_SPEED = 1.4
export const WEAR = 4 /* 外觀能給單項能力的最多點數 */
/* 每點能力加多少（stats_v2_table.mjs 的 V2.per）。v0.19 定案力量、智力改 0.0125，合併時這裡要一起改，不然正常的刀會被當成超過上限 */
export const PER = { str: 0.01, int: 0.01, ranged: 0.01 }
/* 城牆內的範圍 [X0, Y0, X1, Y1]：人在牆內不能打牆外的怪。目前正式版沒有這條規則；v0.19 之後的 combat.js 有 LEASH.town，合併時照抄過來 */
export const TOWN = []
export const inTown = (x, y) => TOWN.some(([a, b, c, d]) => x > a && x < c && y > b && y < d)
/* 這個等級最快的出招速度（敏捷全點），法術用智力、同一條封頂 */
export const speedOf = lv => Math.min(ATK_SPEED, 1 + (10 * Math.min(LV_CAP, lv | 0) + WEAR) * 0.006)
export const CANCEL = 0.85 /* 出招總長的寬限：收招會被閃避、技能接掉 */

const lvDeal = d => Math.min(1.15, Math.max(0.7, 1 - 0.05 * d))
export const remain = (attr, def, pen) => Math.max(0.1, (50 + 2 * attr) / (50 + 2 * attr + def * (1 - pen)))
const memo = new Map()
/* 這個等級把點數怎麼分都不會超過的傷害倍率：力量（或智力、命中、耐力）× 防禦 × 暴擊傷害 */
function best(kind, lv, sp, crit) {
  const key = kind + lv + sp + crit; let v = memo.get(key); if (v) return v; v = 0
  const pts = 10 * (lv - 1), S = SPECIES[sp], up = p => p + WEAR
  for (let a = 0; a <= pts; a += 10) for (let l = 0; a + l <= pts; l += 10) for (let s = 0; a + l + s <= pts; s += 10) {
    const rest = pts - a - l - s /* a＝主屬性、l＝幸運、s＝力量（主屬性不是力量時才有用）、其餘投命中換破甲 */
    if (s && kind !== 'end') break
    const acc = kind === 'ranged' ? up(a) : up(rest), pen = Math.min(1, acc * 0.001), attr = 5 + (kind === 'end' ? up(s) : up(a))
    const mul = 1 + up(a) * (kind === 'end' ? 0.03 : kind === 'magic' ? PER.int : kind === 'ranged' ? PER.ranged : PER.str), ck = crit ? Math.min(2.5, 1.5 + up(l) * 0.005) : 1
    v = Math.max(v, mul * remain(attr, S.def, pen) * ck)
  }
  memo.set(key, v); return v
}
/* 一下最多打多少（已含整備、戰吼、火焰附魔、升段、連斬最後一刀）。k＝蓄力比例；crit＝暴擊（含反擊 1.5 倍） */
export function capOf(move, lv, sp, crit, k = 1) {
  const M = MOVES[move], S = SPECIES[sp]; lv = Math.min(LV_CAP, Math.max(1, lv | 0) + 1) /* 剛升級、等級還沒送到：放寬一級 */
  const base = M.dmg[0] + (M.dmg[1] - M.dmg[0]) * k
  return Math.ceil(base * (M.last || 1) * (M.skill ? TIER : FIRE) * GEAR * (M.heavy ? GEAR_HEAVY : 1) * WARCRY * best(M.kind, lv, sp, crit) * (crit ? COUNTER : 1) * lvDeal(S.lv - lv) * 1.01) + 1
}
export function craneCap(lv, sp) {
  lv = Math.min(LV_CAP, Math.max(1, lv | 0) + 1); const attr = 5 + WEAR + 10 * (lv - 1), S = SPECIES[sp]
  return Math.ceil(SENBA.dmg * (1 + attr * Math.max(PER.str, PER.int)) * lvDeal(S.lv - lv) * remain(attr, S.def * (1 - SENBA.ignoreDef), 0) * 1.05) + 1
}
