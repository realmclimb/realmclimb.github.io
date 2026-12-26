// 12-21 新數值系統 v2（0.17 起正式規則）：公式、上下限、掉落、正式規則的決定與接線。
// 僵直條改照第一幕規範 G／IU：規則與驗收案例在 stagger.test.mjs，這裡只驗 v2 的接線。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as base from '../../../js/core.js'
import * as old from './act_stats.mjs'
import * as V from './stats_v2.mjs'
import { V2, applyMobs } from './stats_v2_table.mjs'
import { startTrial } from './balance_trial.mjs'
import { nowKill, v2Kill, hitTaken, README } from './stats_v2_sim.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const st = patch => ({ ...base.baseStats(), ...patch })
const der = (patch, lv = 5) => V.derive(st(patch), lv)

test('六項能力：百分比從第 6 點起算，生命、體力、魔力、耗體懲罰沿用原公式', () => {
  const d = der({ str: 25, agi: 35, acc: 25, int: 25, luk: 25, end: 15 })
  close(d.dmgMul, 1.25) // 力量每點物理攻擊 +1.25（製作人 12-23）
  close(d.spellMul, 1.25) // 智力每點魔法攻擊 +1.25
  close(d.throwMul, 1.2) // 命中：遠程 +1%／點
  close(d.crit, 0.07) // 命中：暴擊率 5%＋0.1%／點
  close(d.armorPen, 0.02) // 命中：破甲 0.1%／點
  close(d.critDmg, 1.6) // 幸運：暴擊傷害 1.5 倍＋0.5%／點
  close(d.cooldownCut, 0.1) // 智力：冷卻 −0.5%／點
  close(d.dodgeAdd, 0.03) // 敏捷 35：第 6 點起 30 點 → +0.03 秒
  close(der({ agi: 24 }).dodgeAdd, 0.01) // 每滿 10 點才加
  assert.equal(der({}).dodgeAdd, 0)
  assert.equal(d.def, 15) // 耐力＝防禦 +1／點（含起始 5 點）
  assert.equal(d.poiseMul, undefined) // 舊制「1＋力量×0.5%」已取消（規範 G／IU 不可再乘）
  assert.deepEqual([d.v2.P, d.v2.T], [20, 120]) // 僵直倍率用的實投點數：逐項扣起始 5
  assert.equal(d.v2.share, undefined) // 舊配點比例 share 不足以還原 P、T，已移除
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

test('怪物設定表：製作人確定的生命、防禦、攻勢（夜鉤猞另有攻擊），只覆蓋表內欄位；僵直條長改由規範 G／IU 決定', () => {
  const want = { boar: [192, 25, 9], wolf: [310, 10, 8], deer: [178, 5, 8], lynx: [2500, 30, 8] }
  const mobs = { boar: { hp: 280, dmg: 23 }, wolf: { hp: 332, dmg: 31 }, deer: { hp: 160, dmg: 11 }, lynx: { hp: 4144, dmg: 108 } }
  applyMobs(mobs)
  for (const k in want) {
    assert.deepEqual([mobs[k].hp, mobs[k].armor, mobs[k].offense], want[k], k)
    assert.equal(mobs[k].poise, undefined, k) // 條長在 stagger.mjs，不寫進怪物資料
    assert.equal(V2.mobs[k].full, undefined, k) // 舊配點比例案的全投倍率取消
  }
  // 12-22 製作人 16:30：夜鉤猞攻擊 108 → 66；表裡沒寫攻擊的維持原值
  assert.deepEqual(['boar', 'wolf', 'deer', 'lynx'].map((k) => mobs[k].dmg), [23, 31, 11, 66])
  assert.deepEqual([V.poiseNew('boar').max, V.poiseNew('wolf').max, V.poiseNew('deer').max, V.poiseNew('lynx').max], [10, 20, 8, 60])
  assert.equal(V.poiseNew('swamp'), null) // 第二幕不在 G／IU 範圍，不建條
  assert.equal(mobs.swamp, undefined)
  for (const k of ['poise', 'alloc', 'force']) assert.equal(V2[k], undefined, k) // 舊僵直設定不留在 v2 表裡
  assert.equal(V2.per.poise, undefined)
  for (const k of ['strShare', 'allocRatioRule', 'rules']) assert.equal(V[k], undefined, k)
})

test('招式力 F：輕擊 1、第三刀 2、重擊 3＋2×蓄力、技能照規範（震地踏依物種），未列招式 0', () => {
  assert.equal(V.attackForce(0), 1)
  assert.equal(V.attackForce(1), 1)
  assert.equal(V.attackForce(2), 2)
  assert.equal(V.attackForce(8, 0), 3)
  assert.equal(V.attackForce(8, 1), 5)
  assert.equal(V.attackForce(8, 0.5), 4)
  assert.equal(V.attackForce(8, 3), 5)
  for (const c of [9, 10, 11, 12, 14]) assert.equal(V.attackForce(c, 1), 0)
  const want = { kick: 4, cleave: 4, judge: 4, flurry: 0.5, missile: 0.5, dash: 0, pierce: 0, reap: 0, blade: 0, fire: 0, thousand_cranes: 0 }
  for (const k in want) for (const sp of ['wolf', 'boar', 'deer', 'lynx']) assert.equal(V.skillForce(k, sp), want[k], k + sp)
  assert.deepEqual(['wolf', 'boar', 'deer', 'lynx'].map(sp => V.skillForce('quake', sp)), [4, 4, 4, 6])
  assert.equal(V.skillForce(undefined, 'boar'), 0)
  assert.equal(V.skillForce('light', 'boar'), 0) // 表內的普攻欄位不是技能代號
})

test('天賦球：基礎 5%／15%，乘幸運倍率，最多 100%；稀有天賦球 0.17 關閉（掉率 0）', () => {
  assert.deepEqual(V2.orbs.rare, [0, 0])
  const seq = list => { let i = 0; return () => list[i++] }
  assert.deepEqual(V.rollOrbs(false, 1, seq([0.0499, 0.0099])), { basic: 1, rare: 0 })
  assert.deepEqual(V.rollOrbs(false, 1, seq([0.05, 0.01])), { basic: 0, rare: 0 })
  assert.deepEqual(V.rollOrbs(true, 1, seq([0.1499, 0.0299])), { basic: 1, rare: 0 })
  assert.deepEqual(V.rollOrbs(true, 1, seq([0.15, 0.03])), { basic: 0, rare: 0 })
  assert.deepEqual(V.rollOrbs(false, 1.5, seq([0.0749, 0.0149])), { basic: 1, rare: 0 })
  assert.deepEqual(V.rollOrbs(false, 1.5, seq([0.0751, 0.0151])), { basic: 0, rare: 0 })
  assert.deepEqual(V.rollOrbs(true, 100, seq([0.9999, 0.9999])), { basic: 1, rare: 0 }) // 幸運再高稀有球也不掉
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
  assert.equal(r, 0)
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
  // README 的表是 12-21 用每點 +1 算的；製作人 12-23 改成 +1.25，對照公式時仍用當時的係數
  const per = V2.per.str
  V2.per.str = 0.01
  try { for (const r of README.combo) {
    close(nowKill(r.sp, r.lv) / r.now, 1, 0.005)
    // README 的夜鉤猞是 12-21 的 3000 血；12-22 製作人改 2500，公式對照仍用當時的血量
    close(v2Kill(r.sp, r.lv, r.sp === 'lynx' ? 3000 : undefined) / r.plan, 1, 0.005)
  } } finally { V2.per.str = per }
})

// ---------- 0.17：新數值是正式規則，由發行版本決定（不看網址參數） ----------
function page(search, hostname = 'preview.realmclimb.pages.dev') {
  const store = new Map([['rc_name', '旅人']])
  return {
    location: { search, hostname, href: 'https://' + hostname + '/' + search },
    localStorage: { get length() { return store.size }, key: i => [...store.keys()][i], getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) },
    document: { createElement: () => ({ style: {} }), body: { append(el) { this.badge = el.textContent } } },
  }
}

test('0.17：?stats=v2 不再開試玩隔離、不設 RC_STATS_V2；試玩方案不重複套新怪物表', () => {
  for (const search of ['', '?stats', '?stats=v2', '?stats=v1', '?stats=V2', '?stats=v2&mp=1']) {
    const p = page(search)
    assert.equal(startTrial(p), null, search)
    assert.equal(p.RC_STATS_V2, undefined, search)
    assert.equal(p.RC_BAL_TRIAL, undefined, search)
  }
  // ?bal 試玩只疊自己的方案（新表已由 index.html 統一套過）
  const m2 = { boar: { hp: 192 }, lynx: { hp: 3000 } }
  startTrial(page('?bal=lynxA')).apply(m2)
  assert.deepEqual(m2, { boar: { hp: 192 }, lynx: { hp: 3300, dmg: 15 } })
})

const combat = read('../combat/combat.js')
const html = read('../../index.html')

test('地圖：玩家模組與怪物表共用 V2_RELEASE 一個決定；全域倍率之後、建立野獸前套一次，不走試玩', () => {
  const load = "(rcRules.V2_RELEASE?import('./dev/game/stats_v2.mjs'):import('./dev/game/act_stats.mjs'))"
  assert.equal(combat.split(load).length, 2)
  assert.equal(combat.split("import('./dev/game/stats_v2.mjs')").length, 2)
  assert.ok(html.includes("const rcRules=await import('./dev/game/stats_v2_table.mjs')"))
  assert.ok(html.includes("trial=tq.has('bal')||tq.get('senba')==='learn'?(await import('./dev/game/balance_trial.mjs')).startTrial(window):null"))
  assert.equal(html.split('rcRules.applyMobs(MOBCB)').length, 2)
  const end = html.indexOf('// ===== COMBAT END =====')
  const k = html.indexOf('for(const k in MOBCB){const C=MOBCB[k];if(MOB_K_SKIP.has(k))')
  const ap = html.indexOf('if(rcRules.V2_RELEASE)rcRules.applyMobs(MOBCB)\ntrial?.apply(MOBCB)')
  assert.ok(k > 0 && k < end && end < ap, '全域倍率 → 戰鬥區塊結束 → 套新表 → 試玩方案')
  assert.ok(!/RC_STATS_V2/.test(combat + html))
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
  const H = runInNewContext(combat.slice(start, end) + '\n({SV2,v2Def,v2CritK,v2CritP,v2Stun,v2Hurt,v2Dodge,v2Poise,v2Orbs,v2BarOff})', ctx)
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
  H.v2BarOff() // 沒有新數值時僵直條從沒建立，收起也不做事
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
    'if(SV2&&v2Poise(m,SV2.skillForce(o.kind||CB.cast?.id,m.sp),res))return;',
    'if(c.pz&&SV2&&!m.net?.follow)SV2.poiseTick(c.pz,dt,m.net&&absent?Infinity:d);',
    'if(SV2)v2Orbs(m)',
    'if(SV2)v2Bar(c,dt)',
    'CB.dodgeI=G.iframe+v2Dodge();',
    'dmg*v2Hurt(m)*(1-GEAR.dr)',
    'growLvDeal(c)*v2Def(c),boost=counter?PERFECT.mul:1',
    '(dmg*mk*GEAR.dmg+(o.guardAdd||0))*growLvDeal(c)*v2Def(c,o.kind||CB.cast?.id,o.ignore),boost=counter?PERFECT.mul:1',
    'Math.round(power*(crit?v2CritK():1)*boost*war)',
    'crit=counter||(!m.net?.follow&&v2Stun(c))||Math.random()<v2CritP((D.crit+GEAR.crit)*(A.crit||1))',
    'crit=counter||!!o.critSure||(!m.net?.follow&&v2Stun(c))||Math.random()<v2CritP((D.crit+GEAR.crit)*(o.crit2?2:1))',
    'if(d.v2)D.v2=d.v2;',
  ]) assert.ok(combat.includes(s), s)
  // 原本寫死的 1.6 倍暴擊與 mobDef 不再直接出現在傷害式裡
  assert.ok(!combat.includes('mobDef(c)*(crit?1.6:1)'))
})

test('戰鬥掛鉤：SV2 開啟時接上新公式（Lv2 全投力量打野豬：第三組第三刀破條、破綻必暴不推條、致死刀清條、跟隨端不累積）', () => {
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
    growStats: () => ctx.GROW.st,
    toast: t => calls.push(['toast', t]),
  }
  const H = runInNewContext(combat.slice(start, end) + '\nSV2=__mod;\n({v2Def,v2CritK,v2CritP,v2Stun,v2Hurt,v2Dodge,v2Poise,v2Orbs})', ctx)
  const c = { def: 1, armor: 25, offense: 9, hp: 100, st: 'chase', t: 0, immune: 0 }, m = { sp: 'boar', cb: c }
  close(H.v2Def(c), 80 / 105)
  close(H.v2Def(c, 'missile'), 60 / 85)
  assert.equal(H.v2CritK(), 1.5)
  close(H.v2CritP(2), 0.75)
  close(H.v2Hurt(m), 68 / 73)
  assert.equal(H.v2Dodge(), 0)
  // 力量 15＝實投 P＝T＝10：野豬 IU 倍率 0.969，每組 (1＋1＋2)×0.969＝3.876
  for (const f of [1, 1, 2, 1, 1, 2, 1, 1]) assert.equal(H.v2Poise(m, f, 'hit'), false)
  close(c.pz.v, 9.69)
  assert.deepEqual(calls, [])
  assert.equal(H.v2Poise(m, 2, 'hit'), true) // raw 11.628，溢出 0.1628 → 破綻 0.35＋0.1628
  close(calls[0][1], 0.5128)
  assert.equal(calls.length, 1) // 只呼叫一次怪物僵直
  close(c.pz.stun, 0.5128)
  close(c.pz.D, 0.5128)
  assert.equal(c.pz.v, 10)
  assert.equal(H.v2Stun(c), true) // 破綻中必暴
  assert.equal(H.v2Poise(m, 2, 'hit'), false) // 破綻中不推條
  assert.equal(c.pz.v, 10)
  assert.equal(H.v2Poise(m, 2, 'kill'), false)
  assert.equal(c.pz, null) // 致死刀不算破條，清掉條
  assert.equal(H.v2Stun(c), false)
  const follow = { sp: 'boar', cb: { st: 'chase' }, net: { follow: true } }
  assert.equal(H.v2Poise(follow, 5, 'hit'), false) // 多人跟隨端不累積，交給主控
  assert.equal(follow.cb.pz, undefined)
  const host = { sp: 'boar', cb: { st: 'chase' }, net: { follow: false } }
  H.v2Poise(host, 1, 'hit') // 主控（房主）自己判定
  close(host.cb.pz.v, 0.969)
  assert.equal(H.v2Poise({ sp: 'croc', cb: {} }, 5, 'hit'), false) // 規範外的物種沒有僵直條
  calls.length = 0
  const r = Math.random
  try {
    Math.random = () => 0.02 // 一般怪：基礎 5.0x% 中、稀有 1.0x% 不中
    H.v2Orbs({ sp: 'boar', cb: {} })
    Math.random = () => 0.0299 // 菁英夜鉤猞：基礎中；稀有 0.17 關閉
    H.v2Orbs({ sp: 'lynx', cb: {} })
    Math.random = () => 0.5
    H.v2Orbs({ sp: 'boar', cb: {} })
  } finally {
    Math.random = r
  }
  assert.equal(ctx.GROW.orb, 4)
  assert.equal(ctx.GROW.orbR, 0)
  assert.deepEqual(calls, [['save'], ['toast', '獲得天賦球 ×1'], ['save'], ['toast', '獲得天賦球 ×1']])
})
