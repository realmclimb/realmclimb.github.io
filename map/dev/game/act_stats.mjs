// 登界專用。萬獸原野仍用共用 core 的原公式和同一份存檔欄位。
import { derive as base, STATS as stats } from '../../../js/core.js'
// 快捷列從這裡讀取 ITEMS。先讓背包登記地圖專屬道具，避免冷啟時只畫出 qpot、tpscroll 的代號。
import './inventory.mjs'
export * from '../../../js/core.js'
export {effective} from './cosmetics.mjs'
export {tabBar,wardrobe} from './character_tabs.mjs'

export const STATS = {
  ...stats,
  agi: { ...stats.agi, side: '每缺 1 點普攻失手 +0.6%（上限 30%，技能除外）' },
  acc: { ...stats.acc, eff: '暴擊率與飛刃威力' },
  int: { ...stats.int, eff: '法術、魔力與技能冷卻' },
  luk: { ...stats.luk, eff: '暴擊率、掉寶與金幣', side: '只限制掉落加成，不影響暴擊' },
}

export function derive(st, lv) {
  const d = base(st, lv)
  d.miss = Math.min(.30, d.deficit.agi * .006)
  d.cooldownCut = Math.min(.30, Math.max(0, st.int - 5) * .01)
  d.luckCrit = Math.min(.50 - d.crit, .15, Math.max(0, st.luk - 5) * .004)
  d.crit = Math.min(.50, d.crit + d.luckCrit)
  return d
}

// S 已包含技能段數。持續效果結束後至少留一秒，避免常駐。
export function cooldown(S, cut = 0) {
  return Math.max(1.5, S.dur ? S.dur + 1 : 0, S.cd * (1 - cut))
}

export function skillPower(id, d, end) {
  if (id === 'quake') return 1 + (end - 5) * .03
  if (id === 'blade') return d.throwMul
  if (id === 'fire' || id === 'missile') return d.spellMul
  return d.dmgMul
}

// 12-18 製作人：生物防禦 ×1.25（主角打牠的傷害 ÷1.25，見 combat.js MOB_K）。預覽照實際傷害算
export const MOB_DEF = 1.25

// 同級單一主目標、全段命中。每段各自取整，突進斬鎖定目標必暴擊。
export function expected(id, S, d, end, gear) {
  if (!S.dmg) return S.heal ?? null
  const p = id === 'dash' ? 1 : Math.min(1, (d.crit + gear.crit) * (id === 'blade' ? 2 : 1))
  const mul = (skillPower(id, d, end) * gear.dmg) / MOB_DEF
  const n = S.n || 1
  let sum = 0
  for (let i = 1; i <= n; i++) {
    const hit = S.dmg * (id === 'flurry' && i === n ? 1.6 : 1) * mul
    sum += (1 - p) * Math.max(1, Math.round(hit)) + p * Math.max(1, Math.round(hit * 1.6))
  }
  return sum
}
