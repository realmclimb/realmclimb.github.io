// 12-21 新數值系統 v2（?stats=v2）：公式、上下限、僵直條、掉落，以及「沒有參數時遊戲行為完全不變」。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as base from '../../../js/core.js'
import * as old from './act_stats.mjs'
import * as V from './stats_v2.mjs'
import { V2, applyMobs } from './stats_v2_table.mjs'
import { startTrial } from './balance_trial.mjs'
import { nowKill, v2Kill, hitTaken, README, NOW, BAND, CAL, fight, monsterTable, bestOffense } from './stats_v2_sim.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const st = patch => ({ ...base.baseStats(), ...patch })
const der = (patch, lv = 5) => V.derive(st(patch), lv)

test('六項能力：百分比從第 6 點起算，生命、體力、魔力、耗體懲罰沿用原公式', () => {
  const d = der({ str: 25, agi: 35, acc: 25, int: 25, luk: 25, end: 15 })
  close(d.dmgMul, 1.2) // 力量 +1%／點
  close(d.spellMul, 1.2) // 智力 +1%／點
  close(d.throwMul, 1.2) // 命中：遠程 +1%／點
  close(d.crit, 0.07) // 命中：暴擊率 5%＋0.1%／點
  close(d.armorPen, 0.02) // 命中：破甲 0.1%／點
  close(d.critDmg, 1.6) // 幸運：暴擊傷害 1.5 倍＋0.5%／點
  close(d.cooldownCut, 0.1) // 智力：冷卻 −0.5%／點
  close(d.dodgeAdd, 0.03) // 敏捷 35：第 6 點起 30 點 → +0.03 秒
  close(der({ agi: 24 }).dodgeAdd, 0.01) // 每滿 10 點才加
  assert.equal(der({}).dodgeAdd, 0)
  assert.equal(d.def, 15) // 耐力＝防禦 +1／點（含起始 5 點）
  close(d.poiseMul, 1.125) // 僵直累積 1＋力量總值×0.5%
  assert.equal(d.luckCrit, 0) // 舊制幸運加暴擊率取消
  const o = old.derive(st({ str: 25, agi: 35, acc: 25, int: 25, luk: 25, end: 15 }), 5)
  for (const k of ['maxHp', 'maxSt', 'maxMp', 'mpRegen', 'stCost', 'speedMul', 'atkSpeed', 'castMul', 'aimMul'])
    assert.equal(d[k], o[k], k)
  // 力量超過耐力支撐的多耗體力懲罰保留
  assert.ok(der({ str: 25, end: 5 }).stCost > 1)
  close(der({ str: 25, end: 5 }).stCost, old.derive(st({ str: 25, end: 5 }), 5).stCost)
})

test('上下限：暴擊率 75%、暴擊傷害 2.5 倍、冷卻 20%、失手 30%、破甲 100%', () => {
  close(der({ acc: 705 }).crit, 0.75, 1e-12)
  close(der({ acc: 706 }).crit, 0.75)
  close(der({ acc: 5000 }).crit, 0.75)
  close(der({ acc: 600 }).crit, 0.645)
  close(V.critChance(0.4 * 2.5), 0.75) // 裝備與招式倍率算完再封頂
  close(V.critChance(0.3), 0.3)
  close(der({ luk: 205 }).critDmg, 2.5)
  close(der({ luk: 999 }).critDmg, 2.5)
  close(der({ luk: 105 }).critDmg, 2.0)
  close(der({ int: 45 }).cooldownCut, 0.2)
  close(der({ int: 200 }).cooldownCut, 0.2)
  close(old.cooldown({ cd: 6 }, der({ int: 45 }).cooldownCut), 4.8)
  close(der({ agi: 35 }).miss, 12.5 * 0.005) // 敏捷缺命中支撐：0.5%／點
  close(der({ agi: 200 }).miss, 0.3)
  assert.equal(der({ agi: 35, acc: 18 }).miss, 0)
  close(der({ acc: 3000 }).armorPen, 1)
})

test('防禦公式：B÷(B＋防禦×(1−破甲))，B＝50＋2×屬性，最少 10%，不跟等級算', () => {
  close(V.remain(5, 25), 60 / 85)
  close(V.remain(10, 10), 70 / 80)
  close(V.remain(5, 25, 0.2), 60 / 80)
  close(V.remain(0, 10000), 0.1)
  close(V.remain(5, 0), 1)
  const v = der({ str: 15, int: 25, acc: 35 }).v2
  close(V.dealRatio({ armor: 30 }, v, 'phys'), 80 / (80 + 30 * 0.97))
  close(V.dealRatio({ armor: 30 }, v, 'magic'), 100 / (100 + 30 * 0.97))
  close(V.dealRatio({ armor: 30 }, v, 'ranged'), 120 / (120 + 30 * 0.97))
  assert.equal(V.kindOf('missile'), 'magic')
  assert.equal(V.kindOf('blade'), 'ranged')
  assert.equal(V.kindOf('cleave'), 'phys')
  assert.equal(V.kindOf(undefined), 'phys')
  // 怪物打玩家：攻勢代入同一式，玩家防禦＝耐力總值；等級不影響
  close(V.hurtRatio({ offense: 9 }, der({ end: 15 }).v2), 68 / 83)
  close(V.hurtRatio({ offense: 9 }, der({ end: 15 }, 9).v2), 68 / 83)
  close(V.hurtRatio({}, der({ end: 15 }).v2), 66 / 81)
  // README 單次承傷表：現行 → 新制（各招等權、每招 1,000 個等距亂數）
  close(hitTaken('deer', 1, false), 11.08, 0.005)
  close(hitTaken('deer', 1, true), 11.08, 0.005)
  close(hitTaken('boar', 2, true), 17.36, 0.005)
  close(hitTaken('wolf', 2, true), 27.56, 0.005)
  close(hitTaken('lynx', 3, false), 77.94, 0.005)
  close(hitTaken('lynx', 3, true), 77.79, 0.005)
})

test('幸運倍率＝min(1.5, 1＋幸運×0.1%)，用總幸運、不受智力限制', () => {
  assert.equal(V2.luck.per, 0.001)
  assert.equal(V2.luck.cap, 1.5)
  close(V.luckMul(5), 1.005)
  close(V.luckMul(50), 1.05)
  close(V.luckMul(499), 1.499)
  close(V.luckMul(500), 1.5)
  close(V.luckMul(5000), 1.5)
  close(der({ luk: 50, int: 5 }).luck, 1.05)
  assert.equal(der({ luk: 50, int: 5 }).deficit.luk, 0)
})

test('怪物設定表：製作人確定的生命、防禦、攻勢與僵直值，只覆蓋表內欄位', () => {
  // 12-21 全表重算：野豬照製作人定案；灰狼 310→292、野鹿 178→160（按主要遭遇等級置中）；加沼背獸、岩羊
  const want = { boar: [192, 25, 9, 10], wolf: [292, 10, 8, 20], deer: [160, 5, 8, 8], lynx: [3000, 30, 8, 60], marsh: [3280, 40, 8, 90], ibex: [157, 15, 8, 8] }
  const mobs = { boar: { hp: 280, dmg: 23 }, wolf: { hp: 332, dmg: 31 }, deer: { hp: 160, dmg: 11 }, lynx: { hp: 4144, dmg: 108 }, marsh: { hp: 5600, dmg: 64 }, ibex: { hp: 180, dmg: 15 } }
  applyMobs(mobs)
  for (const k in want) assert.deepEqual([mobs[k].hp, mobs[k].armor, mobs[k].offense, mobs[k].poise], want[k], k)
  assert.equal(mobs.wolf.dmg, 31) // 攻擊力不動
  assert.equal(mobs.marsh.dmg, 64)
  assert.equal(V2.mobs.swamp, undefined) // 物種代號照第二幕的 MOBCB.marsh
  const only = { boar: { hp: 280 } }
  applyMobs(only)
  assert.deepEqual(Object.keys(only), ['boar']) // 地圖上沒有的物種不會被加進去
})

test('僵直條：累積到滿 → 僵直 1 秒不加條 → 歸零，之後 8 秒累積減半', () => {
  const s = V.poiseNew('boar')
  assert.deepEqual(s, { v: 0, max: 10, idle: 0, stun: 0, half: 0 })
  assert.equal(V.poiseHit(s, 6), false)
  assert.equal(s.v, 6)
  assert.equal(V.poiseHit(s, 6), true) // 打滿
  assert.equal(s.v, 10)
  assert.equal(s.stun, 1)
  assert.equal(V.poiseHit(s, 6), false) // 僵直中不加條
  assert.equal(s.v, 10)
  V.poiseTick(s, 0.5)
  assert.equal(s.v, 10)
  assert.equal(s.stun, 0.5)
  V.poiseTick(s, 0.5)
  assert.equal(s.stun, 0)
  assert.equal(s.v, 0) // 結束後歸零
  assert.equal(s.half, 8)
  V.poiseHit(s, 4)
  assert.equal(s.v, 2) // 8 秒內減半
  for (let i = 0; i < 70; i++) { V.poiseTick(s, 0.1); V.poiseHit(s, 0) } // 一直被打（不加條）讓回落不啟動
  close(s.half, 1, 1e-6)
  V.poiseHit(s, 2)
  assert.equal(s.v, 3)
  for (let i = 0; i < 12; i++) { V.poiseTick(s, 0.1); V.poiseHit(s, 0) }
  assert.equal(s.half, 0)
  V.poiseHit(s, 2)
  assert.equal(s.v, 5) // 8 秒過後恢復全額
  assert.equal(V.poiseNew('nope'), null)
})

test('僵直條回落：停打 3 秒後每秒減少僵直值的 15%，命中會中止回落', () => {
  const s = V.poiseNew('wolf') // 僵直值 20
  V.poiseHit(s, 10)
  for (let i = 0; i < 30; i++) V.poiseTick(s, 0.1)
  close(s.v, 10, 1e-9) // 剛好 3 秒還沒開始掉
  V.poiseTick(s, 1)
  close(s.v, 7) // 1 秒掉 20×15%＝3
  V.poiseTick(s, 0.5)
  close(s.v, 5.5)
  V.poiseHit(s, 0) // 未列招式：不加條，但中止回落
  close(s.v, 5.5)
  V.poiseTick(s, 2.9)
  close(s.v, 5.5)
  V.poiseTick(s, 0.2) // 跨過 3 秒，只算超過的 0.1 秒
  close(s.v, 5.2)
  V.poiseTick(s, 10)
  assert.equal(s.v, 0)
})

test('配點比例案：一半以下 ×0.1、全投各怪倍率、中間線性、Lv1 一律 0.1，可整個替換', () => {
  const r = V.allocRatioRule
  for (const sp of ['boar', 'wolf', 'deer', 'lynx']) {
    assert.equal(r(sp, 1, 1), 0.1)
    assert.equal(r(sp, 0.5, 3), 0.1)
    assert.equal(r(sp, 0.2, 3), 0.1)
  }
  close(r('boar', 1, 2), 1.2)
  close(r('wolf', 1, 2), 1.5)
  close(r('deer', 1, 2), 1.5)
  close(r('lynx', 1, 3), 0.85)
  close(r('boar', 0.75, 2), 0.65)
  close(r('lynx', 0.6, 3), 0.1 + 0.75 * 0.2)
  // 升級點數中投力量的比例：不含起始 5 點，未分配的點數也算分母
  close(V.strShare(st({ str: 15 }), 2), 1)
  close(V.strShare(st({ str: 10, end: 10 }), 2), 0.5)
  close(V.strShare(st({ str: 6 }), 2), 0.1)
  assert.equal(V.strShare(st({}), 1), 0)
  close(V.strShare(st({ str: 25, end: 5 }), 3), 1)
  close(der({ str: 15 }, 2).v2.share, 1)
  // 每刀累積＝招式僵直力×（1＋力量×0.5%）×配點倍率
  const v = der({ str: 15 }, 2).v2
  close(V.poiseGain(2, v, 'boar', 2), 2 * 1.075 * 1.2)
  close(V.poiseGain(2, v, 'boar', 1), 2 * 1.075 * 0.1)
  assert.equal(V.poiseGain(0, v, 'boar', 2), 0)
  const keep = V.rules.alloc
  try {
    V.rules.alloc = () => 7
    close(V.poiseGain(2, v, 'boar', 2), 2 * 1.075 * 7)
  } finally {
    V.rules.alloc = keep
  }
})

test('招式僵直力：輕擊 1、第三刀 2、重擊 3～滿蓄 5、技能照草稿，未列招式 0', () => {
  assert.equal(V.attackForce(0), 1)
  assert.equal(V.attackForce(1), 1)
  assert.equal(V.attackForce(2), 2)
  assert.equal(V.attackForce(8, 0), 3)
  assert.equal(V.attackForce(8, 1), 5)
  assert.equal(V.attackForce(8, 0.5), 4)
  assert.equal(V.attackForce(8, 3), 5)
  for (const c of [9, 10, 11, 12, 14]) assert.equal(V.attackForce(c, 1), 0)
  const want = { kick: 4, cleave: 4, judge: 4, quake: 6, flurry: 0.5, missile: 0.5, dash: 0, pierce: 0, reap: 0 }
  for (const k in want) assert.equal(V.skillForce(k), want[k], k)
  assert.equal(V.skillForce(undefined), 0)
})

test('天賦球：基礎 5%／15%、稀有 1%／3%，各擲一次乘幸運倍率，最多 100%', () => {
  const seq = list => { let i = 0; return () => list[i++] }
  assert.deepEqual(V.rollOrbs(false, 1, seq([0.0499, 0.0099])), { basic: 1, rare: 1 })
  assert.deepEqual(V.rollOrbs(false, 1, seq([0.05, 0.01])), { basic: 0, rare: 0 })
  assert.deepEqual(V.rollOrbs(true, 1, seq([0.1499, 0.0299])), { basic: 1, rare: 1 })
  assert.deepEqual(V.rollOrbs(true, 1, seq([0.15, 0.03])), { basic: 0, rare: 0 })
  assert.deepEqual(V.rollOrbs(false, 1.5, seq([0.0749, 0.0149])), { basic: 1, rare: 1 })
  assert.deepEqual(V.rollOrbs(false, 1.5, seq([0.0751, 0.0151])), { basic: 0, rare: 0 })
  assert.deepEqual(V.rollOrbs(true, 100, seq([0.9999, 0.9999])), { basic: 1, rare: 1 })
  // 大量擲骰：期望值吻合（固定種子）
  let x = 12345 // mulberry32
  const rand = () => {
    x = (x + 0x6d2b79f5) | 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  let b = 0, r = 0
  for (let i = 0; i < 200000; i++) { const o = V.rollOrbs(false, V.luckMul(5), rand); b += o.basic; r += o.rare }
  close(b / 200000, 0.05 * 1.005, 0.002)
  close(r / 200000, 0.01 * 1.005, 0.001)
})

test('能力面板預覽：以防禦 10 的目標、新暴擊倍率估算', () => {
  const d = der({}, 5)
  const k = 60 / 70
  const hit = (raw, p = 0.05) => Math.round(raw) * (1 - p) + Math.round(raw * 1.5) * p
  close(V.expected('cleave', { dmg: 54 }, d, 5, { dmg: 1, crit: 0 }), hit(54 * k))
  close(V.expected('dash', { dmg: 40 }, d, 5, { dmg: 1, crit: 0 }), Math.round(40 * k * 1.5))
  assert.equal(V.expected('heal', { heal: 40 }, d, 5, { dmg: 1, crit: 0 }), 40)
})

test('模擬對照：逐刀法重現 README 三連表的「現行」與「建議」兩欄（±0.5%）', () => {
  for (const r of README.combo) {
    close(nowKill(r.sp, r.lv) / r.now, 1, 0.005)
    close(v2Kill(r.sp, r.lv, { ...V2.mobs[r.sp], ...README.plan[r.sp] }) / r.plan, 1, 0.005)
  }
})

test('怪物全表：主要遭遇等級內擊殺時間與承傷都在現行 ±10%，例外只有已說明的幾格', () => {
  const rows = monsterTable()
  assert.deepEqual([...new Set(rows.map(r => r.sp))], ['deer', 'boar', 'wolf', 'lynx', 'marsh', 'ibex'])
  assert.equal(rows.length, 30) // 六種 × 五個等級（沼背獸列 Lv5～9）
  // 實戰校正點重現 README 主表「現行」欄（瀏覽器 200 場）
  for (const sp in CAL) if (Array.isArray(CAL[sp])) for (const [lv, t, dmg] of CAL[sp]) {
    const f = fight(sp, lv, false)
    close(f.time / t, 1, 1e-9)
    close(f.dmg / dmg, 1, 1e-9)
  }
  // 超過 ±10% 的格子：野豬 Lv3～5（製作人定案 192，降到能涵蓋 Lv3～5 會讓 Lv1 快 10% 以上）、岩羊 Lv1（Lv2 怪的整段折衷）
  const over = rows.filter(r => r.inBand && (Math.abs(r.dk) > 0.1 || Math.abs(r.dd) > 0.1)).map(r => r.sp + r.lv)
  assert.deepEqual(over, ['boar3', 'boar4', 'boar5', 'ibex1'])
  for (const r of rows.filter(r => r.inBand)) assert.ok(Math.abs(r.dk) < 0.2 && Math.abs(r.dd) < 0.2, r.sp + r.lv)
  // 夜鉤猞維持現狀：單次承傷不低於現行 99%，Lv4～5 不會更快打完；Lv3 的 README 瀏覽器實戰熟手 77.19→77.14 秒、勝率 76%→76.5%
  for (const r of rows.filter(r => r.sp === 'lynx' && r.inBand)) {
    assert.ok(r.v2.hit >= r.now.hit * 0.99, 'lynx' + r.lv)
    assert.ok(r.dk > -0.03, 'lynx' + r.lv)
    if (r.lv >= 4) assert.ok(r.v2.kill >= r.now.kill, 'lynx' + r.lv)
  }
  // 岩羊（現行系統建議值）在野鹿與野豬之間：Lv1～4 擊殺時間、單次承傷、整場承傷都比鹿多、比豬少
  for (const lv of [1, 2, 3, 4]) {
    const d = fight('deer', lv, false), i = fight('ibex', lv, false), b = fight('boar', lv, false)
    for (const k of ['kill', 'hit', 'dmg']) assert.ok(d[k] < i[k] && i[k] < b[k], k + lv)
  }
  assert.deepEqual(NOW.ibex, { name: '岩羊', hp: 180, defK: 1.25, lv: 2, dmg: 15, moves: [1.1, 0.7] })
  assert.deepEqual(BAND, { deer: [1, 3], boar: [1, 5], wolf: [2, 5], lynx: [3, 5], ibex: [1, 4], marsh: [6, 9] })
})

test('攻勢：照 README 單次承傷法挑（重現野鹿 8、野豬 9、灰狼 8、夜鉤猞 8），沼背獸、岩羊同法', () => {
  const want = { deer: [8, 0.0237], boar: [9, 0.0038], wolf: [8, 0.0047], lynx: [8, 0.0036] }
  for (const sp in want) {
    const b = bestOffense(sp)
    assert.equal(b.offense, want[sp][0], sp)
    assert.ok(b.err < want[sp][1], sp + ' ' + b.err)
  }
  for (const sp of Object.keys(NOW)) assert.equal(V2.mobs[sp].offense, bestOffense(sp).offense, sp)
  // 沼背獸在高等玩家（耐力到 50）也不偏
  assert.ok(bestOffense('marsh', [5, 10, 15, 20, 25, 35, 40, 45, 50]).err < 0.01)
})

// ---------- 沒有 ?stats=v2 時遊戲行為完全不變 ----------
function page(search) {
  const store = new Map([['rc_name', '旅人']])
  return {
    location: { search, href: 'https://example.org/' + search },
    localStorage: { get length() { return store.size }, key: i => [...store.keys()][i], getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) },
    document: { createElement: () => ({ style: {} }), body: { append(el) { this.badge = el.textContent } } },
  }
}

test('無參數：不建立試玩副本、不設 RC_STATS_V2；只有 stats=v2 才開', () => {
  for (const search of ['', '?stats', '?stats=', '?stats=v1', '?stats=V2', '?bal=pot2']) {
    const p = page(search), trial = startTrial(p)
    assert.equal(p.RC_STATS_V2, undefined, search)
    assert.ok(!trial || !trial.statsV2, search)
  }
  const p = page('?stats=v2'), trial = startTrial(p)
  assert.equal(p.RC_STATS_V2, true)
  assert.equal(p.RC_BAL_TRIAL, true) // 單人、不連線、不存檔
  assert.match(p.document.body.badge, /新數值系統 v2.*\n.*不存檔/)
  const mobs = { boar: { hp: 280 }, lynx: { hp: 4144 } }
  trial.apply(mobs)
  assert.equal(mobs.boar.hp, 192)
  assert.equal(mobs.lynx.hp, 3000)
  for (const suffix of ['&mp=1', '&code=x']) {
    const q = page('?stats=v2' + suffix)
    assert.equal(startTrial(q), null)
    assert.equal(q.RC_STATS_V2, undefined)
  }
  // 其他試玩方案不受影響：沒有 stats=v2 時怪物表照舊
  const m2 = { boar: { hp: 280 }, lynx: { hp: 4144 } }
  startTrial(page('?bal=lynxA')).apply(m2)
  assert.deepEqual(m2, { boar: { hp: 280 }, lynx: { hp: 3300, dmg: 15 } })
})

const combat = read('../combat/combat.js')
const html = read('../../index.html')

test('地圖：沒有 RC_STATS_V2 時照舊載入 act_stats.mjs；只有 stats=v2 才載入試玩隔離與新模組', () => {
  const load = "(window.RC_STATS_V2===true?import('./dev/game/stats_v2.mjs'):import('./dev/game/act_stats.mjs'))"
  assert.equal(combat.split(load).length, 2)
  assert.equal(combat.split("import('./dev/game/stats_v2.mjs')").length, 2)
  assert.ok(html.includes("trial=tq.has('bal')||tq.get('stats')==='v2'?(await import('./dev/game/balance_trial.mjs')).startTrial(window):null"))
  // RC_STATS_V2 只在試玩隔離成功後才設定
  assert.ok(!/RC_STATS_V2\s*=(?!=)/.test(combat + html))
})

test('戰鬥掛鉤：SV2 為 null 時每個函式都回傳原本的值，不改任何狀態', () => {
  const start = combat.indexOf('/* ===== 12-21 新數值系統 v2 掛鉤')
  const end = combat.indexOf('// 給任務系統、介面用', start)
  assert.ok(start > 0 && end > start)
  const calls = []
  const ctx = {
    D: { defMul: 0.8, crit: 0.05 },
    GROW: { orb: 2, lv: 3, st: { luk: 5 } },
    GMON: { boar: ['boar', 0] },
    mobDef: c => 1 / (c && c.def || 1),
    mobStagger: () => calls.push('stagger'),
    growSave: () => { calls.push('save'); return true },
    toast: () => calls.push('toast'),
  }
  const H = runInNewContext(combat.slice(start, end) + '\n({SV2,v2Def,v2CritK,v2CritP,v2Stun,v2Hurt,v2Dodge,v2Poise,v2Orbs})', ctx)
  assert.equal(H.SV2, null)
  const c = { def: 1.25, pz: { v: 9, max: 10, stun: 0.5 } }
  assert.equal(H.v2Def(c), 0.8)
  assert.equal(H.v2Def({ def: 1 }, 'missile'), 1)
  assert.equal(H.v2CritK(), 1.6)
  assert.equal(H.v2CritP(0.9), 0.9)
  assert.equal(H.v2Stun(c), false)
  assert.equal(H.v2Hurt({ cb: c }), 0.8)
  assert.equal(H.v2Dodge(), 0)
  const m = { sp: 'boar', cb: { hp: 5 } }
  assert.equal(H.v2Poise(m, 5, 'hit'), false)
  assert.equal(m.cb.pz, undefined)
  H.v2Orbs(m)
  assert.deepEqual(ctx.GROW, { orb: 2, lv: 3, st: { luk: 5 } })
  assert.deepEqual(calls, [])
})

test('戰鬥掛鉤：掛鉤區以外每個 SV2 用法都先檢查 SV2，原式只換成掛鉤函式', () => {
  const start = combat.indexOf('/* ===== 12-21 新數值系統 v2 掛鉤')
  const end = combat.indexOf('// 給任務系統、介面用', start)
  const outside = combat.slice(0, start) + combat.slice(end)
  for (const m of outside.matchAll(/SV2\./g)) {
    const before = outside.slice(Math.max(0, m.index - 90), m.index)
    assert.match(before, /SV2(&&|\?)/, '沒有先檢查 SV2：' + outside.slice(m.index - 60, m.index + 30))
  }
  // 已知的掛鉤點（拿掉任何一個，新數值就少一部分）
  for (const s of [
    'if(SV2&&v2Poise(m,SV2.attackForce(a.code,a.k),res))return;',
    'if(SV2&&v2Poise(m,SV2.skillForce(o.kind||CB.cast?.id),res))return;',
    'function cbMobBody(m,dt){if(SV2&&m.cb?.pz)SV2.poiseTick(m.cb.pz,dt);',
    'if(SV2)v2Orbs(m)',
    'if(SV2)v2Bar(t.cb)',
    'CB.dodgeI=G.iframe+v2Dodge();',
    'dmg*v2Hurt(m)*(1-GEAR.dr)',
    'growLvDeal(c)*v2Def(c)*(crit?v2CritK():1)',
    'growLvDeal(c)*v2Def(c,o.kind||CB.cast?.id)*(crit?v2CritK():1)',
    'crit=counter||v2Stun(c)||Math.random()<v2CritP((D.crit+GEAR.crit)*(A.crit||1))',
    'crit=counter||!!o.critSure||v2Stun(c)||Math.random()<v2CritP((D.crit+GEAR.crit)*(o.crit2?2:1))',
    'if(d.v2)D.v2=d.v2;',
  ]) assert.ok(combat.includes(s), s)
  // 原本寫死的 1.6 倍暴擊與 mobDef 不再直接出現在傷害式裡
  assert.ok(!combat.includes('mobDef(c)*(crit?1.6:1)'))
})

test('戰鬥掛鉤：SV2 開啟時接上新公式（全投力量 Lv2 打野豬：第二組輕三連打滿、僵直必暴、致死刀清條）', () => {
  const start = combat.indexOf('/* ===== 12-21 新數值系統 v2 掛鉤')
  const end = combat.indexOf('// 給任務系統、介面用', start)
  const calls = []
  const st2 = st({ str: 15 })
  const ctx = {
    __mod: V,
    D: { defMul: 0.8, v2: V.derive(st2, 2).v2 },
    GROW: { orb: 2, lv: 2, st: st2 },
    GMON: { boar: ['boar', 0], lynx: ['tiger', 1] },
    mobDef: () => 1,
    mobStagger: (m, dur) => calls.push(['stagger', dur]),
    growSave: () => { calls.push(['save']); return true },
    toast: t => calls.push(['toast', t]),
  }
  const H = runInNewContext(combat.slice(start, end) + '\nSV2=__mod;\n({v2Def,v2CritK,v2CritP,v2Stun,v2Hurt,v2Dodge,v2Poise,v2Orbs})', ctx)
  const c = { def: 1, armor: 25, offense: 9, hp: 100 }, m = { sp: 'boar', cb: c }
  close(H.v2Def(c), 80 / 105)
  close(H.v2Def(c, 'missile'), 60 / 85)
  assert.equal(H.v2CritK(), 1.5)
  close(H.v2CritP(2), 0.75)
  close(H.v2Hurt(m), 68 / 73)
  assert.equal(H.v2Dodge(), 0)
  for (const f of [1, 1, 2]) assert.equal(H.v2Poise(m, f, 'hit'), false)
  close(c.pz.v, 4 * 1.075 * 1.2)
  assert.equal(H.v2Poise(m, 1, 'hit'), false)
  assert.equal(H.v2Poise(m, 1, 'hit'), false)
  assert.equal(H.v2Poise(m, 2, 'hit'), true) // 第二組第三刀打滿（5.16×2＞10）
  assert.deepEqual(calls, [['stagger', 1]])
  assert.equal(H.v2Stun(c), true)
  assert.equal(H.v2Poise(m, 2, 'hit'), false) // 僵直中不加條
  assert.equal(H.v2Poise(m, 2, 'kill'), false)
  assert.equal(c.pz, null) // 致死刀不算僵直，清掉條
  assert.equal(H.v2Poise({ sp: 'boar', cb: {}, net: {} }, 5, 'hit'), false) // 多人同步的野獸不在這裡判定
  const r = Math.random
  try {
    Math.random = () => 0.02 // 一般怪：基礎 5.0x% 中、稀有 1.0x% 不中
    H.v2Orbs({ sp: 'boar', cb: {} })
    Math.random = () => 0.0299 // 菁英夜鉤猞：基礎、稀有都中
    H.v2Orbs({ sp: 'lynx', cb: {} })
    Math.random = () => 0.5
    H.v2Orbs({ sp: 'boar', cb: {} })
  } finally {
    Math.random = r
  }
  assert.equal(ctx.GROW.orb, 4)
  assert.equal(ctx.GROW.orbR, 1)
  assert.deepEqual(calls.slice(1), [['save'], ['toast', '獲得天賦球 ×1'], ['save'], ['toast', '獲得天賦球 ×1、稀有天賦球 ×1']])
})
