// 12-21 第一幕僵直條規範 G／IU（dev/docs/stagger/README.md）驗收：
//   一、數值表與 stagger.json 逐項一致；二、cases.json 每筆倍率案例一項（誤差 ≤ 1e−9）；
//   三、README 第 5 節「命中與狀態」表格每列一項（走 combat.js 的 v2 掛鉤區，接線一起驗）；四、畫面狀態（補間、淡出、閃爍、減少動態）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as base from '../../../js/core.js'
import * as V from './stats_v2.mjs'
import * as K from './stagger.mjs'
import * as S from './senba.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const JSON_TABLE = JSON.parse(read('../docs/stagger/stagger.json'))
const CASES = JSON.parse(read('../docs/stagger/cases.json'))
const TOL = CASES.absTolerance
const close = (a, b, msg = '', eps = TOL) => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≠ ${b}`)

// 角色資料：起始能力＋已分配點數；未分配點數放在 pts，外觀力量只加在面板（不能進倍率）
function character({ level, spent, appearanceStr }) {
  const st = base.baseStats()
  CASES.inputOrder.forEach((k, i) => (st[k] += spent[i]))
  const used = spent.reduce((a, b) => a + b, 0)
  const pts = (level - 1) * 10 - used
  assert.ok(pts >= 0, '案例點數超過等級可得')
  const panel = { ...st, str: st.str + appearanceStr }
  return { lv: level, st, pts, panel }
}
// 全力配點：實投 P＝T＝n
const allStr = n => ({ ...base.baseStats(), str: 5 + n })
const mul = (sp, n) => {
  const v = V.derive(allStr(n), 3).v2
  return V.staggerMul(sp, v.P, v.T)
}

// combat.js 的 v2 掛鉤區放進沙盒，SV2＝真的 stats_v2.mjs，D.v2＝真的 derive
const combat = read('../combat/combat.js')
function hooks(strN) {
  const start = combat.indexOf('/* ===== 12-21 新數值系統 v2 掛鉤')
  const end = combat.indexOf('// 給任務系統、介面用', start)
  const calls = []
  const ctx = {
    __mod: V,
    D: { v2: V.derive(allStr(strN), 3).v2 },
    GROW: { lv: 3, st: allStr(strN) },
    P: { X: 0, Y: 0 },
    SK: {}, SK_FX: {}, SKW_TABS: [], THREE: {}, scene: {}, window: {}, cbEnemies: () => [], bodyR: () => 0.5,
    // 怪物僵直：照 combat.js 的 mobStagger 記下狀態（stag、計時歸零、免疫＝D＋0.9）
    mobStagger: (m, dur) => { calls.push(dur); Object.assign(m.cb, { st: 'stag', t: 0, stagD: dur, immune: dur + 0.9 }) },
  }
  const H = runInNewContext(
    combat.slice(combat.indexOf('const LEASH='), combat.indexOf('// ---------- 小工具')) + combat.slice(start, end) + '\nSV2=__mod;v2Setup();\n({v2Poise,v2Push,v2Stun,get SW(){return SW}})',
    ctx,
  )
  return { H, calls }
}
const beast = (sp, patch = {}, pz = {}) => {
  const m = { sp, X: 0, Y: 0, cb: { st: 'chase', t: 0, stagD: 0, immune: 0, hp: 100, ...patch } }
  m.cb.pz = Object.assign(V.poiseNew(sp), pz)
  return m
}

// ---------- 一、數值表 ----------
test('數值表與 dev/docs/stagger/stagger.json 逐項一致（含畫面建議值）', () => {
  assert.deepEqual(K.G, JSON_TABLE)
  assert.equal(V.G, K.G) // stats_v2.mjs 轉出同一份
})

test('曲線查值：節點間直線內插、兩端取端點、節點直接回表值', () => {
  const boar = K.G.species.boar.curve
  assert.equal(K.lin(boar, 0.666), 0.889)
  assert.equal(K.lin(boar, 0.727), 0.9)
  assert.equal(K.lin(boar, -1), 0.2)
  assert.equal(K.lin(boar, 2), 0.969)
  close(K.lin(boar, 0.625), 0.876875)
  // 野鹿 x ≤ 0.5 時 0.2＋1.1x，之後 0.25＋x；夜鉤猞 0.9＋0.5x
  for (let i = 0; i <= 100; i++) {
    const x = i / 100
    close(K.lin(K.G.species.deer.curve, x), x <= 0.5 ? 0.2 + 1.1 * x : 0.25 + x, 'deer ' + x)
    close(K.lin(K.G.species.lynx.curve, x), 0.9 + 0.5 * x, 'lynx ' + x)
  }
})

// ---------- 二、cases.json 倍率案例 ----------
for (const c of CASES.cases) {
  test(`倍率案例 ${c.id}：Lv${c.level} 實投 ${c.spent.join('/')}、外觀力量 +${c.appearanceStr}`, () => {
    const ch = character(c)
    // 從已分配的永久能力讀（GROW.st → derive），不從含外觀的面板、也不含未使用點數
    const v = V.derive(ch.st, ch.lv).v2
    assert.deepEqual([v.P, v.T], [c.spent[0], c.spent.reduce((a, b) => a + b, 0)])
    close(K.specX(v.P, v.T), c.x, 'x')
    close(K.specR(v.P, v.T), c.r, 'r')
    CASES.expectedOrder.forEach((sp, i) => close(V.staggerMul(sp, v.P, v.T), c.expected[i], sp))
    // 外觀力量、未分配點數改變都不影響倍率
    const v2 = V.derive(ch.st, ch.lv + 5).v2
    assert.deepEqual([v2.P, v2.T], [v.P, v.T])
    if (c.appearanceStr) {
      const wrong = K.spentPoints(ch.panel, base.baseStats())
      assert.equal(wrong.P - v.P, c.appearanceStr) // 面板反推會多算外觀，所以倍率只吃 GROW.st
    }
  })
}

test('倍率已含完整配點效果：一刀增量＝F×M×h，不再乘舊的 1＋0.005×力量、配點比例或怪物 full', () => {
  const s = V.poiseNew('boar')
  const v = V.derive(allStr(20), 3).v2
  close(V.poiseGain(1, V.staggerMul('boar', v.P, v.T), s), 1.505)
  assert.equal(V.derive(allStr(20), 3).poiseMul, undefined)
  // 分配點數後下一刀照新倍率，既有條量不追溯
  s.v = 3
  const before = s.v
  const v10 = V.derive(allStr(10), 2).v2
  V.poiseHit(s, V.poiseGain(1, V.staggerMul('boar', v10.P, v10.T), s))
  close(s.v - before, 0.969)
})

// ---------- 三、命中與狀態（README 第 5 節表格，每列獨立、命中間無額外回落） ----------
test('野豬無追擊折扣：10/10 全力，空條，震地踏後立即輕擊 → 先 3.876，再 4.845', () => {
  const { H, calls } = hooks(10), m = beast('boar')
  H.v2Poise(m, V.skillForce('quake', 'boar'), 'hit')
  close(m.cb.pz.v, 3.876)
  H.v2Poise(m, V.attackForce(0), 'hit')
  close(m.cb.pz.v, 4.845)
  assert.deepEqual(calls, [])
})

test('溢出：野豬 20/20，v=9，輕擊 → raw=10.505，D=0.4005 秒，當刀不補暴', () => {
  const { H, calls } = hooks(20), m = beast('boar', {}, { v: 9 })
  close(m.cb.pz.v + V.poiseGain(1, mul('boar', 20), m.cb.pz), 10.505)
  assert.equal(H.v2Stun(m.cb), false) // 當刀的暴擊在推條之前就擲完
  assert.equal(H.v2Poise(m, 1, 'hit'), true)
  assert.equal(calls.length, 1)
  close(calls[0], 0.4005)
  close(m.cb.pz.stun, 0.4005)
  assert.equal(m.cb.pz.v, 10)
  // 普攻與技能都先擲暴擊（含 v2Stun）再推條，當刀不回補
  for (const [fn, poise] of [['function hitMob(', 'v2Poise(m,SV2.attackForce'], ['function skillHit(', 'v2Poise(m,SV2.skillForce']]) {
    const body = combat.slice(combat.indexOf(fn), combat.indexOf('\nfunction ', combat.indexOf(fn) + 10))
    assert.ok(body.indexOf('v2Stun(c)') > 0 && body.indexOf('v2Stun(c)') < body.indexOf(poise), fn)
  }
})

test('滿條等號：野豬 v=9，g=1，輕擊 → D=0.35 秒，超量為零', () => {
  const s = Object.assign(V.poiseNew('boar'), { v: 9 })
  close(V.poiseHit(s, 1, 'chase', 0, 0, 1), 0.35)
  assert.equal(s.v, 10)
  assert.equal(V.breakSeconds('boar', 0), 0.35)
})

test('上限與續接：野豬 v=9，g=5，原有 stag 還剩 0.72 秒 → 基礎 0.65，實際 0.72 秒', () => {
  const { H, calls } = hooks(20), m = beast('boar', { st: 'stag', stagD: 1, t: 0.28, immune: 1.62 }, { v: 9 })
  close(V.breakSeconds('boar', (9 + 5 - 10) / 10), 0.65) // 0.35＋0.4 封頂 0.65
  assert.equal(H.v2Push(m, m.cb.pz, 5, 1), true)
  close(calls[0], 0.72)
  close(m.cb.pz.stun, 0.72)
})

test('打斷下限：野豬 v=6，g=4，原始招式力 4 → wind 0.60 秒、普通可打斷 0.40 秒、strike 0.35 秒', () => {
  for (const [st, want] of [['wind', 0.6], ['chase', 0.4], ['recover', 0.4], ['strike', 0.35]]) {
    const { H, calls } = hooks(20), m = beast('boar', { st }, { v: 6 })
    assert.equal(H.v2Push(m, m.cb.pz, 4, 4), true, st)
    close(calls[0], want, st)
  }
  // 免疫中（剛被打斷過）不給 0.40；原始招式力未滿 4 不給下限
  close(V.breakSeconds('boar', 0, 'chase', 0, 0.5, 4), 0.35)
  close(V.breakSeconds('boar', 0, 'wind', 0, 0, 3.9), 0.35)
  // 灰狼同樣保留打斷；野鹿、夜鉤猞直接用 1 秒
  close(V.breakSeconds('wolf', 0, 'wind', 0, 0, 4), 0.6)
  close(V.breakSeconds('wolf', 0, 'chase', 0.9, 1, 1), 0.9)
  for (const sp of ['deer', 'lynx']) assert.equal(V.breakSeconds(sp, 5, 'wind', 3, 0, 6), 1)
})

test('固定抗性：兩隻灰狼，10/10 全力，各中一次震地踏 → 兩者 C=20，v 各 6.476，沒有個體差', () => {
  const { H } = hooks(10)
  // 血量、等級、菁英、防禦都不同：條長不抽亂數、不乘等差、防禦、剩餘血量或隊伍人數
  const a = beast('wolf', { hp: 310, lv: 4 }), b = beast('wolf', { hp: 37, lv: 6, elite: true, armor: 40 })
  a.cb.pz = null // 生成時沒有狀態，第一次命中才建
  b.cb.pz = null
  for (const m of [a, b]) H.v2Poise(m, V.skillForce('quake', 'wolf'), 'hit')
  for (const m of [a, b]) {
    assert.equal(m.cb.pz.max, 20)
    close(m.cb.pz.v, 6.476)
  }
})

test('短戰獵物：野鹿 10/10 全力，震地踏、輕擊、輕擊 → 5 → 6.25 → 7.5，未達 8', () => {
  const { H, calls } = hooks(10), m = beast('deer')
  const seen = []
  for (const f of [V.skillForce('quake', 'deer'), 1, 1]) {
    H.v2Poise(m, f, 'hit')
    seen.push(m.cb.pz.v)
  }
  seen.forEach((v, i) => close(v, [5, 6.25, 7.5][i]))
  assert.deepEqual(calls, [])
  assert.equal(m.cb.pz.stun, 0)
})

test('頭目：夜鉤猞 20/20，v=52，震地踏 → 加 8.4，滿條 1 秒；若該擊致死則清條，不閃', () => {
  const { H, calls } = hooks(20), m = beast('lynx', {}, { v: 52 })
  close(V.poiseGain(V.skillForce('quake', 'lynx'), mul('lynx', 20), m.cb.pz), 8.4)
  assert.equal(H.v2Poise(m, V.skillForce('quake', 'lynx'), 'hit'), true)
  assert.deepEqual(calls, [1])
  assert.equal(K.barLook(m.cb.pz), K.BAR.BREAK)
  const k = beast('lynx', {}, { v: 52 })
  assert.equal(H.v2Poise(k, V.skillForce('quake', 'lynx'), 'kill'), false)
  assert.equal(k.cb.pz, null) // 清狀態
  assert.deepEqual(calls, [1]) // 沒有第二次僵直
  assert.notEqual(K.barLook(k.cb.pz), K.BAR.BREAK) // 不閃
  // 致死時目標欄整個收起（死亡就不顯示），所有死亡途徑都清條
  assert.ok(combat.includes("c.st='dead';c.t=0;c.hp=0;c.pz=null;"))
})

test('破綻與恢復：灰狼剛破條，0.3 秒後再輕擊、走完剩餘破綻 → 追擊必暴不推條；結束 v=0、half=8；全力輕擊加 0.8095，恢復後加 1.619', () => {
  const { H } = hooks(10), m = beast('wolf', {}, { v: 19 })
  assert.equal(H.v2Poise(m, 1, 'hit'), true)
  const s = m.cb.pz
  close(s.stun, 0.6)
  V.poiseTick(s, 0.3, 0)
  assert.equal(H.v2Stun(m.cb), true) // 追擊必暴
  assert.equal(H.v2Poise(m, 1, 'hit'), false)
  assert.equal(s.v, 20) // 不推條、維持滿
  V.poiseTick(s, 0.3, 0)
  assert.deepEqual([s.v, s.idle, s.stun, s.half], [0, 0, 0, 8])
  assert.equal(H.v2Stun(m.cb), false)
  H.v2Poise(m, 1, 'hit')
  close(s.v, 0.8095)
  for (let i = 0; i < 80; i++) V.poiseTick(s, 0.1, 0)
  assert.equal(s.half, 0)
  const v0 = s.v
  H.v2Poise(m, 1, 'hit')
  close(s.v - v0, 1.619)
  // 恢復期內再次滿條照常開破綻，結束再給完整 8 秒
  const r = Object.assign(V.poiseNew('wolf'), { v: 19.9, half: 2 })
  assert.ok(V.poiseHit(r, 1) > 0)
  V.poiseTick(r, 1, 0)
  assert.equal(r.half, 8)
})

test('恢復溢出：野豬 v=9、half=1，全力 20/20，第三刀 → 加 2×1.505×0.5，D=0.4005 秒', () => {
  const { H, calls } = hooks(20), m = beast('boar', {}, { v: 9, half: 1 })
  close(V.poiseGain(V.attackForce(2), mul('boar', 20), m.cb.pz), 2 * 1.505 * 0.5)
  assert.equal(H.v2Poise(m, V.attackForce(2), 'hit'), true)
  close(calls[0], 0.4005)
})

test('比例事件：夜鉤猞 v=0，千羽迴信中心爆裂 → 平時加 24，恢復期加 12，非中心加 0', () => {
  const { H, calls } = hooks(0) // 不乘 M：未配點也一樣
  const a = beast('lynx'), b = beast('lynx', {}, { half: 3 })
  H.SW.poise(a, V.V2.senba.burstPoise)
  H.SW.poise(b, V.V2.senba.burstPoise)
  close(a.cb.pz.v, 24)
  close(b.cb.pz.v, 12)
  assert.deepEqual(calls, [])
  // 固定比例事件不具重擊打斷下限，但灰狼、野豬仍保留原有打斷；中心爆裂打滿只呼叫一次僵直
  const w = beast('boar', { st: 'wind' }, { v: 7 })
  H.SW.poise(w, 0.4)
  close(calls[0], 0.45) // 0.35＋溢出 0.1，沒有 wind 的 0.60
  const dead = beast('lynx', { st: 'dead' })
  H.SW.poise(dead, 0.4)
  assert.equal(dead.cb.pz.v, 0)
  // 規則層：爆裂只對中心給比例，波及者沒有；紙鶴單發不推條
  const mobs = [{ id: 'a', d: 5, hp: 1e9, pz: V.poiseNew('lynx') }, { id: 'b', d: 6, hp: 1e9, pz: V.poiseNew('lynx') }]
  const st = S.senbaStart()
  const world = {
    lock: mobs[0], enemies: () => mobs, alive: m => m.hp > 0, dist: m => m.d, distTo: (p, q) => Math.abs(p.d - q.d),
    damage: () => 10, launch() {}, hit: m => V.poiseHit(m.pz, 0), burst() {}, poise: (m, f) => V.poiseHit(m.pz, V.poiseFixed(f, m.pz)),
  }
  for (let t = 0; t < 0.6 * 3 + V.V2.senba.fly + 0.01; t += 1 / 30) S.senbaStep(st, 1 / 30, world)
  assert.equal(mobs[0].pz.v, 0) // 三隻紙鶴命中：單發不推條
  for (let t = 0; t < 0.61; t += 1 / 30) S.senbaStep(st, 1 / 30, world)
  close(mobs[0].pz.v, 24)
  assert.equal(mobs[1].pz.v, 0)
})

test('跨過三秒：灰狼 v=12、idle=2.5、d=3.5，走 1 秒 → 前半秒退 3，後半秒退 1.5，剩 7.5', () => {
  const s = Object.assign(V.poiseNew('wolf'), { v: 12, idle: 2.5 })
  V.poiseTick(s, 1, 3.5)
  close(s.v, 7.5)
  close(s.idle, 3.5)
  const t = Object.assign(V.poiseNew('wolf'), { v: 12, idle: 2.5 })
  V.poiseTick(t, 0.5, 3.5)
  close(t.v, 9)
  V.poiseTick(t, 0.5, 3.5)
  close(t.v, 7.5)
})

test('距離端點：野豬 v=8、idle=0，在 d=1.5、2.5、3.5 走 1 秒 → 剩 8、6.5、5；頭目相同條件前三秒維持 8', () => {
  ;[[1.5, 8], [2.5, 6.5], [3.5, 5], [0, 8], [9, 5]].forEach(([d, want]) => {
    const s = Object.assign(V.poiseNew('boar'), { v: 8 })
    V.poiseTick(s, 1, d)
    close(s.v, want, 'd=' + d)
  })
  const L = Object.assign(V.poiseNew('lynx'), { v: 8 })
  for (let i = 0; i < 90; i++) V.poiseTick(L, 1 / 30, 3.5)
  close(L.v, 8)
  const L2 = Object.assign(V.poiseNew('lynx'), { v: 30 })
  V.poiseTick(L2, 3, 3.5)
  close(L2.v, 30)
  V.poiseTick(L2, 1, 0.5)
  close(L2.v, 30 - 60 * 0.15) // 三秒後與普通怪相同：每秒 15% 條長，不看距離
  // 回落不會低於零；空條時 idle 照常遞增
  const e = V.poiseNew('boar')
  V.poiseTick(e, 5, 9)
  assert.deepEqual([e.v, e.idle], [0, 5])
})

test('未列招式：v=4、idle=4 時 F=0 非致死命中 → v 仍為 4，idle=0；失手則兩者不變', () => {
  const { H } = hooks(20), m = beast('boar', {}, { v: 4, idle: 4 })
  assert.equal(V.attackForce(12), 0)
  assert.equal(H.v2Poise(m, V.attackForce(12), 'hit'), false)
  assert.deepEqual([m.cb.pz.v, m.cb.pz.idle], [4, 0])
  // 失手：hitMob 擲失手後直接 return，在任何條狀態之前
  const body = combat.slice(combat.indexOf('function hitMob('))
  const miss = body.indexOf("'失手','warn');return}")
  assert.ok(miss > 0 && miss < body.indexOf('v2Poise('))
})

test('快滿遲滯：進度 79%、80%、75%、74% → 青綠、琥珀、琥珀、青綠；恢復中只變菱角，破條一律白金滿寬', () => {
  const seq = (half, stun = 0) => {
    const s = Object.assign(V.poiseNew('boar'), { half, stun }), out = []
    let m = K.BAR.HIDE
    for (const p of [0.79, 0.8, 0.75, 0.74]) {
      s.v = p * s.max
      m = K.barLook(s, m)
      out.push(m)
    }
    return out
  }
  const { NORMAL, NEAR, RECOVER, RECOVER_NEAR, BREAK } = K.BAR
  assert.deepEqual(seq(0), [NORMAL, NEAR, NEAR, NORMAL])
  assert.deepEqual(seq(4), [RECOVER, RECOVER_NEAR, RECOVER_NEAR, RECOVER])
  assert.deepEqual(seq(0, 0.3), [BREAK, BREAK, BREAK, BREAK])
  const u = K.barUi(), s = Object.assign(V.poiseNew('boar'), { v: 2, stun: 0.3, D: 0.6 })
  K.barReset(u, s)
  assert.equal(u.w, 1)
  // 破條清掉快滿記憶：之後 76% 不算快滿
  s.stun = 0
  s.v = 7.6
  K.barStep(u, s, 1 / 60)
  assert.equal(u.m, NORMAL)
})

// ---------- 四、畫面 ----------
test('畫面：命中當格起動補間，75 ms 內補到實值，連擊從目前寬度接續；回落直接追隨', () => {
  const u = K.barUi(), s = V.poiseNew('wolf')
  K.barReset(u, s)
  assert.deepEqual([u.w, u.o], [0, 0]) // 空條、沒有恢復期：不顯示
  s.v = 8 // 40%
  K.barStep(u, s, 0.025)
  close(u.w, 0.4 / 3, 'w', 1e-12)
  assert.equal(u.o, 1)
  K.barStep(u, s, 0.025)
  s.v = 12 // 連擊：從目前顯示寬度（約 26.7%）接續到 60%
  const from = u.w
  K.barStep(u, s, 0.025)
  close(u.w, from + (0.6 - from) / 3, 'w2', 1e-12)
  K.barStep(u, s, 0.05)
  assert.equal(u.w, 0.6)
  s.v = 10 // 回落
  K.barStep(u, s, 1 / 60)
  assert.equal(u.w, 0.5)
})

test('畫面：空條且無恢復期 150 ms 淡出；恢復期空條仍顯示；破條當格滿寬、到期當格清空', () => {
  const u = K.barUi(), s = Object.assign(V.poiseNew('boar'), { v: 1 })
  K.barReset(u, s)
  s.v = 0
  K.barStep(u, s, 0.075)
  close(u.o, 0.5)
  K.barStep(u, s, 0.075)
  assert.equal(u.o, 0)
  s.half = 8
  K.barStep(u, s, 1 / 60)
  assert.deepEqual([u.m, u.o, u.w], [K.BAR.RECOVER, 1, 0])
  s.v = 9.5
  s.half = 0
  K.barStep(u, s, 0.01) // 補間中
  assert.ok(u.w < 0.95)
  V.poiseHit(s, 2)
  K.barStep(u, s, 1 / 60)
  assert.deepEqual([u.m, u.w], [K.BAR.BREAK, 1])
  V.poiseTick(s, 1, 0)
  K.barStep(u, s, 1 / 60)
  assert.deepEqual([u.m, u.w, u.o], [K.BAR.RECOVER, 0, 1])
})

test('畫面：破條整條亮暗閃爍，從亮相開始、每秒兩週期、100%↔65%；快滿每秒呼吸一次；減少動態一律不閃', () => {
  const u = K.barUi(), s = Object.assign(V.poiseNew('wolf'), { v: 20, stun: 0.6, D: 0.6 })
  K.barReset(u, s)
  const lit = t => {
    s.stun = 0.6 - t
    K.barStep(u, s, 0)
    return u.lit
  }
  close(lit(0), 1)
  close(lit(0.125), 0.825)
  close(lit(0.25), 0.65)
  close(lit(0.5), 1)
  s.stun = 0.35
  K.barStep(u, s, 0, true)
  assert.equal(u.lit, 1)
  assert.equal(u.m, K.BAR.BREAK)
  const n = K.barUi(), q = Object.assign(V.poiseNew('wolf'), { v: 17 })
  K.barReset(n, q)
  K.barStep(n, q, 0)
  close(n.lit, 1)
  K.barStep(n, q, 0.5)
  close(n.lit, K.NEAR_DIM)
  K.barStep(n, q, 0.5, true)
  assert.equal(n.lit, 1)
})

test('畫面接線：沒有數字、只讀戰鬥狀態；跟隨目標血條、換目標重讀、收起時重置', () => {
  const start = combat.indexOf('// ---- 僵直條畫面')
  const ui = combat.slice(start, combat.indexOf('function v2BarOff', start) + 60)
  const step = ui.slice(ui.indexOf('function v2Bar(c,dt)'), ui.indexOf('function v2BarOff'))
  assert.ok(start > 0 && step.length > 0)
  assert.ok(!/textContent|innerText|innerHTML/.test(step)) // 每格只寫寬度、透明度、亮度與外觀類別，不寫任何文字
  assert.ok(!/[0-9]/.test(ui.slice(ui.indexOf("e.innerHTML='"), ui.indexOf('<svg')))) // 條內標記沒有數字
  assert.ok(ui.includes('tgE.appendChild(e)'))
  assert.ok(ui.includes('if(SB.c!==c){SB.c=c;SV2.barReset(u,s)}'))
  assert.ok(!/poiseHit|poiseTick|mobStagger/.test(ui)) // UI 不觸發破條
  assert.ok(combat.includes("if(SV2)v2Bar(c,dt)"))
  assert.ok(combat.includes("tgE.style.display='none';v2BarOff()"))
  assert.equal(K.G.bar.showNumbers, false)
})

test('野鹿倍率 0.8：滿蓄接五刀，浮點尾差不漏快滿或破條', () => {
  const s = V.poiseNew('deer'), M = V.staggerMul('deer', 11, 20)
  for (const f of [5, 1, 1, 1]) V.poiseHit(s, f * M)
  assert.equal(V.barLook(s), V.BAR.NEAR)
  assert.equal(V.poiseHit(s, M), 0)
  assert.equal(V.poiseHit(s, M), 1)
  assert.equal(V.barLook(s), V.BAR.BREAK)
})

test('實際 growApply 穿脫外觀，留十點仍是 10/10，物傷才吃外觀力量', async () => {
  const { bonuses } = await import('./cosmetics.mjs')
  const ctx = { GROW: { st: allStr(10), lv: 3, core: V }, CB: {hp: 10, mp: 10}, D: {}, growHud(){} }
  const wear = runInNewContext(combat.slice(combat.indexOf('let wearBonus='),combat.indexOf('/* 12-16 製作人：升等')) +
    ';(bonus)=>{wearBonus=bonus;growApply()}', ctx)
  for (const slots of [{}, {head:'ferry_hat'}, {back:'mail_bag'}, {head:'ferry_hat',back:'mail_bag'}, {waist:'tide_lamp'}, {}]) {
    const b = bonuses(slots)
    wear(b)
    const { P, T } = ctx.D.v2
    assert.deepEqual([P,T],[10,10])
    close(ctx.D.dmgMul, 1.125 + b.str * .0125)
    close(V.staggerMul('wolf',P,T), 1.619)
    close(V.staggerMul('boar',P,T), .969)
  }
})

test('頭頂名牌只跟一隻，依頭骨與距離投影；遮擋淡出，死亡、缺快照、換代立即收起', () => {
  const CB = {}, tgE = {style:{}, dataset:{}}, tgI = {style:{}}, tgN = {}, tgLv = {}
  const ctx = {
    CB, tgE, tgI, tgN, tgLv, LOCK:{lose:32}, P:{X:0,Y:0}, SV2:V, camera:{position:{x:0,y:0,z:0}},
    numV:{project(){this.x /= -this.z; this.y /= -this.z; this.z = 0}},
    innerWidth:1200, innerHeight:800, CL:(v,a,b)=>Math.min(b,Math.max(a,v)),
    solidAt:()=>ctx.wall, v2Bar:c=>{ctx.bar=c}, v2BarOff:()=>{ctx.bar=null}
  }
  const {step, hit, u} = runInNewContext(
    combat.slice(combat.indexOf('function v2TargetVisible'),combat.indexOf('// 天賦球掉落')) +
    combat.slice(combat.indexOf('function markPlate'),combat.indexOf('function v2SenbaFx')) +
    combat.slice(combat.indexOf('const PLATE='),combat.indexOf('const hpI=hud')) +
    ';({step:stepTargetPlate,hit:markPlate,u:PLATE})',ctx)
  const mob = (sp,name) => ({
    sp, g:{visible:true,position:{y:0}}, cb:{st:'idle',hp:34,max:50,name,lv:4},
    X:0,Y:4, net:{gen:1,follow:true,seen:true},
    look:{head:{getWorldPosition(v){v.x=0;v.y=this.h??1;v.z=-(this.d??5)}}}
  })
  const a = mob('wolf','狼'), b = mob('lynx','夜鉤猞')
  const off = () => {step(.016);assert.equal(tgE.style.display,'none');assert.equal(ctx.bar,null)}
  CB.target=a
  hit(a)
  step(.02)
  assert.equal(tgI.style.width,'68%')
  assert.equal(tgLv.textContent,'Lv.4')
  const y=u.y, scale=u.scale
  a.look.head.h=1.5
  step(.02)
  assert.ok(u.y<y)
  a.look.head.d=18
  step(.02)
  assert.ok(u.scale<scale)
  CB.lock=b
  hit(a)
  step(.02)
  assert.equal(tgN.textContent,'夜鉤猞')
  assert.equal(tgE.dataset.kind,'boss')
  assert.equal(ctx.bar,b.cb)
  ctx.wall=true
  step(.08)
  assert.ok(u.alpha>0 && u.alpha<1)
  step(.08)
  off()
  ctx.wall=false
  step(.16)
  assert.equal(tgE.style.display,'flex')
  assert.equal(u.alpha,1)
  CB.lock=null
  step(.02)
  assert.equal(tgN.textContent,'狼')
  step(2.7)
  off() // 舊 CB.target 留給招式瞄準，不能把名牌釘住
  hit(a)
  step(.01)
  a.net.gen++
  off()
  hit(a)
  for(const [obj,k,v] of [[a,'hide',true],[a.g,'visible',false],[a.net,'seen',false],[a.look.head,'h',40],[a.cb,'st','dead']]){
    const old=obj[k]
    step(.01)
    assert.equal(ctx.bar,a.cb)
    obj[k]=v
    off()
    obj[k]=old
  }
})
