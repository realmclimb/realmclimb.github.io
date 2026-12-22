// 12-21 〈千羽迴信〉（0.17 起正式規則）：每條規則一項，拿掉對應實作會失敗（突變檢查見回報）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as S from './senba.mjs'
import * as V from './stats_v2.mjs'
import { V2 } from './stats_v2_table.mjs'
import { cooldown } from './act_stats.mjs'
import { startTrial } from './balance_trial.mjs'

const C = V2.senba
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const v2 = patch => V.derive({ str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5, ...patch }, 3).v2

// 假世界：敵人只看距離。記錄每次飛出、命中、爆裂、僵直。
function world(mobs, { lock = null } = {}) {
  const log = { launch: [], hit: [], burst: [], poise: [] }
  const w = {
    lock,
    enemies: () => mobs,
    alive: m => !!m && m.hp > 0,
    dist: m => m.d,
    distTo: (a, b) => Math.abs(a.d - b.d),
    damage: m => 10,
    launch: k => log.launch.push([+k.t.toFixed(3), k.m.id]),
    hit: (m, dmg) => { m.hp -= dmg; log.hit.push([m.id, dmg]) },
    burst: (m, victims, dmg) => { log.burst.push([m.id, victims.map(v => v.id).sort(), dmg]); for (const v of victims) v.hp -= dmg },
    poise: (m, f) => log.poise.push([m.id, f]),
  }
  return { w, log }
}
const mob = (id, d, hp = 1e9) => ({ id, d, hp })
function run(s, w, secs, dt = 1 / 30) {
  for (let t = 0; t < secs - 1e-9; t += dt) S.senbaStep(s, dt, w)
}

V.ATTACK.scale = 1 // 驗規則用未放大的數字

test('魔力 40、冷卻 60 秒（智力冷卻縮減照常），不能升階，要〈千羽迴信〉天賦球才能學', () => {
  const K = S.SENBA_SKILL
  assert.equal(K.mp, 40)
  assert.equal(K.cd, 60)
  assert.equal(cooldown(K, 0), 60)
  close(cooldown(K, 0.2), 48)
  assert.equal(K.noTier, 1)
  assert.equal(K.orbItem, 'orb_thousand_cranes')
  assert.equal(S.SENBA_ID, 'thousand_cranes')
})

test('12 隻：敵人一直在射程內，8 秒內剛好飛出 12 隻', () => {
  const s = S.senbaStart(), { w, log } = world([mob('a', 5)])
  run(s, w, 10)
  assert.equal(log.launch.length, 12)
  assert.equal(log.hit.length, 12)
  assert.equal(s.left, 0)
})

test('每 0.6 秒飛一隻：0.6、1.2 … 7.2 秒，0.6 秒前一隻都沒有', () => {
  const s = S.senbaStart(), { w, log } = world([mob('a', 5)])
  run(s, w, 0.55)
  assert.equal(log.launch.length, 0)
  run(s, w, 8)
  assert.deepEqual(log.launch.map(x => x[0]), [0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2, 4.8, 5.4, 6, 6.6, 7.2])
})

test('15 公尺：剛好 15 m 會飛，15.01 m 不飛；射程外的時間不消耗紙鶴', () => {
  const far = mob('far', 15.01), { w, log } = world([far])
  const s = S.senbaStart()
  run(s, w, 2)
  assert.equal(log.launch.length, 0)
  assert.equal(s.left, 12)
  far.d = 15
  run(s, w, 0.61)
  assert.equal(log.launch.length, 1)
})

test('鎖定目標優先：比別隻遠也打牠；鎖定目標在射程外或死掉就打最近的', () => {
  const near = mob('near', 2), locked = mob('lock', 12)
  assert.equal(S.pickTarget([near, locked], locked, m => m.d, m => m.hp > 0), locked)
  locked.d = 15.5
  assert.equal(S.pickTarget([near, locked], locked, m => m.d, m => m.hp > 0), near)
  locked.d = 12
  locked.hp = 0
  assert.equal(S.pickTarget([near, locked], locked, m => m.d, m => m.hp > 0), near)
  const other = mob('other', 1)
  assert.equal(S.pickTarget([near, other], null, m => m.d, m => m.hp > 0), other)
  const s = S.senbaStart(), m2 = mob('lock2', 14), { w, log } = world([mob('n', 1), m2], { lock: m2 })
  run(s, w, 3)
  assert.ok(log.launch.every(x => x[1] === 'lock2'))
})

test('必中：追蹤命中、不擲骰；目標在飛行途中死掉就消失、不算命中', () => {
  const a = mob('a', 5), { w, log } = world([a])
  const s = S.senbaStart()
  run(s, w, 0.61)
  assert.equal(log.launch.length, 1)
  assert.equal(log.hit.length, 0) // 還在飛
  run(s, w, C.fly)
  assert.equal(log.hit.length, 1)
  run(s, w, 0.3) // 下一隻在 1.2 秒飛出
  assert.equal(log.launch.length, 2)
  a.hp = 0 // 途中死掉
  run(s, w, C.fly + 0.05)
  assert.equal(log.hit.length, 1)
  // 傷害固定（不暴擊）：同樣條件算兩次一樣
  const v = v2({ str: 25 })
  assert.equal(S.craneDamage(v, { armor: 30 }, 0.9), S.craneDamage(v, { armor: 30 }, 0.9))
})

test('傷害＝物理、魔法攻擊較高者×245%×等差，走固定分母的防禦公式並無視 30% 防禦', () => {
  const A = V.ATTACK, k = (s) => 2.45 * V.attackOf(s)
  // 打防禦 30：分母固定 60，折後防禦 21
  close(S.craneDamage(v2({ str: 25 }), { armor: 30 }, 0.9), Math.round(k(25) * 0.9 * A.def / (A.def + 21)))
  // 智力較高時改看魔法攻擊
  close(S.craneDamage(v2({ str: 10, int: 35 }), { armor: 30 }, 1), Math.round(k(35) * A.def / (A.def + 21)))
  // 沒防禦就是原值；命中破甲再相乘
  assert.equal(S.craneDamage(v2({ str: 5 }), { armor: 0 }), Math.round(k(5)))
  close(S.craneDamage(v2({ str: 5, acc: 105 }), { armor: 100 }), Math.round(k(5) * 60 / (60 + 100 * 0.7 * 0.9)))
  // 沒有無視防禦會比較低
  assert.ok(S.craneDamage(v2({ str: 25 }), { armor: 30 }) > Math.round(k(25) * 60 / 90))
})

test('同一隻被 4 隻打中就爆裂：4 m 內每隻 80、第 3 隻還不爆', () => {
  const a = mob('a', 5), b = mob('b', 8), c = mob('c', 9.5), { w, log } = world([a, b, c], { lock: a })
  const s = S.senbaStart()
  run(s, w, 0.6 * 3 + C.fly + 0.01)
  assert.equal(log.hit.length, 3)
  assert.equal(log.burst.length, 0)
  run(s, w, 0.6)
  assert.equal(log.hit.length, 4)
  assert.deepEqual(log.burst, [['a', ['a', 'b'], 80]]) // b 距 a 3 m、c 距 a 4.5 m
  assert.equal(S.burstDamage(), 80)
})

test('每次施放最多爆 3 次：12 隻全打同一隻，爆在第 4、8、12 隻', () => {
  const a = mob('a', 5), { w, log } = world([a])
  const s = S.senbaStart()
  const at = []
  for (let t = 0; t < 9; t += 1 / 30) {
    const n = log.burst.length
    S.senbaStep(s, 1 / 30, w)
    if (log.burst.length > n) at.push(log.hit.length)
  }
  assert.deepEqual(at, [4, 8, 12])
  assert.equal(s.bursts, 3)
  // 爆裂上限：把門檻降到每 2 隻也只爆 3 次
  const keep = C.burstEvery
  try {
    C.burstEvery = 2
    const s2 = S.senbaStart(), r = world([mob('x', 3)])
    run(s2, r.w, 9)
    assert.equal(r.log.burst.length, 3)
  } finally {
    C.burstEvery = keep
  }
})

test('爆裂讓中心那隻的僵直條 +40%（只有中心，不乘倍率 M，恢復期照樣減半）', () => {
  const a = mob('a', 5), b = mob('b', 6), { w, log } = world([a, b], { lock: a })
  const s = S.senbaStart()
  run(s, w, 0.6 * 4 + C.fly + 0.01)
  assert.deepEqual(log.poise, [['a', 0.4]])
  // 套到真的僵直條（規範 G／IU：g＝0.4×C×h，不乘 M）：野豬 10 → +4；恢復期內 +2
  assert.equal(C.burstPoise, V.G.fixedFraction.senbaCenterBurst)
  const p = V.poiseNew('boar')
  V.poiseHit(p, V.poiseFixed(C.burstPoise, p))
  assert.equal(p.v, 4)
  p.half = 3
  V.poiseHit(p, V.poiseFixed(C.burstPoise, p))
  assert.equal(p.v, 6)
})

test('環繞期間受到的傷害 −20%，8 秒後恢復', () => {
  const s = S.senbaStart(), { w } = world([mob('a', 5)])
  close(S.senbaGuard(s), 0.8)
  run(s, w, 7.9)
  close(S.senbaGuard(s), 0.8)
  run(s, w, 0.2)
  assert.equal(S.senbaGuard(s), 1)
  assert.equal(S.senbaGuard(null), 1)
})

test('8 秒後停止發射，飛行中的仍命中一次', () => {
  const far = mob('far', 20), { w, log } = world([far])
  const s = S.senbaStart()
  run(s, w, 7.5) // 一直沒有目標
  far.d = 3
  run(s, w, 0.4) // 7.8 秒：只剩這一次檢查
  assert.equal(log.launch.length, 1)
  assert.equal(log.hit.length, 0)
  run(s, w, 0.2)
  assert.equal(s.active, false)
  assert.ok(s.cranes.every(k => k.done))
  run(s, w, 5)
  assert.equal(log.launch.length, 1)
  assert.equal(log.hit.length, 1)
  assert.equal(S.senbaStep(s, 1, w), false)
  // 卡頓一整秒跨過 8 秒（7.9 → 8.9）：8.4 秒那次檢查也不能飛
  const s2 = S.senbaStart(), far2 = mob('f2', 20), r = world([far2])
  run(s2, r.w, 7.5)
  far2.d = 3
  run(s2, r.w, 0.4)
  S.senbaStep(s2, 1, r.w)
  assert.equal(r.log.launch.length, 1)
  assert.equal(r.log.hit.length, 1)
})

for (const fps of [30, 60]) test('晚入場第 12 隻在 8.1 秒命中，護身不延長 ' + fps + ' fps', () => {
  const a = mob('a', 20), { w, log } = world([a]), s = S.senbaStart()
  for (let i = 0; i < fps * 9; i++) {
    if (i === fps * 0.8) a.d = 1
    S.senbaStep(s, 1 / fps, w)
    if (i + 1 === fps * 8) {
      assert.equal(S.senbaGuard(s), 1)
      assert.equal(log.hit.length, 11)
      assert.equal(s.active, true)
    }
  }
  assert.deepEqual([log.launch.length, log.hit.length, log.burst.length, s.active], [12, 12, 3, false])
})

test('測試開關：只有 ?senba=learn 在預覽站的試玩隔離裡設 RC_SENBA_LEARN；正式網域一律無效', () => {
  const page = (search, hostname = 'preview.realmclimb.pages.dev') => {
    const store = new Map()
    return {
      location: { search, hostname, href: 'https://' + hostname + '/' + search },
      localStorage: { get length() { return store.size }, key: i => [...store.keys()][i], getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) },
      document: { createElement: () => ({ style: {} }), body: { append() {} } },
    }
  }
  for (const q of ['?stats=v2', '?stats=v2&senba=1', '?senba=learn&mp=1', '?bal=pot2', '']) {
    const p = page(q)
    startTrial(p)
    assert.equal(p.RC_SENBA_LEARN, undefined, q)
  }
  for (const host of ['realmclimb.pages.dev', 'realmclimb.github.io']) {
    const p = page('?senba=learn&bal=pot2', host)
    assert.equal(startTrial(p), null, host)
    assert.equal(p.RC_SENBA_LEARN, undefined, host)
    assert.equal(p.RC_BAL_TRIAL, undefined, host)
  }
  for (const q of ['?senba=learn', '?stats=v2&senba=learn']) {
    const p = page(q)
    const t = startTrial(p)
    assert.equal(p.RC_SENBA_LEARN, true, q)
    assert.equal(p.RC_BAL_TRIAL, true) // 一定在隔離副本裡
    assert.ok(t.senbaLearn)
  }
})

// ---------- combat.js 掛鉤 ----------
const combat = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const block = combat.slice(combat.indexOf('/* ===== 12-21 新數值系統 v2 掛鉤'), combat.indexOf('// 給任務系統、介面用'))

// 學習交易的完整驗收（逐步中斷、讀檔補完或回復）在 stats_v2_017.test.mjs
test('學習：沒有專屬球不能學；學會時扣 1 顆；存檔或扣道具失敗整筆還原', () => {
  const make = (count, saveOk = true, tradeOk = true) => {
    const calls = []
    const ctx = {
      __mod: V, GROW: { sk: [], lv: 1, core: {} }, SK: { thousand_cranes: { orbItem: 'orb_thousand_cranes' } },
      skLocked: id => !ctx.GROW.sk.includes(id), skLvOk: () => true, skillReadOnly: () => false, toast: () => {},
      growSave: () => { calls.push(['save', [...ctx.GROW.sk], ctx.GROW.lrn ? 'lrn' : '']); return saveOk },
      window: { __inv: { INV: { count: id => (id === 'orb_thousand_cranes' ? count : 0), trade: o => { calls.push(['trade', o.remove, !!o.receipt]); return { ok: tradeOk } } } } },
    }
    const learn = runInNewContext(block + '\nSV2=__mod;\nv2Learn', ctx)
    return { learn, ctx, calls }
  }
  let r = make(0)
  assert.equal(r.learn('thousand_cranes'), false)
  const J = x => JSON.stringify(x)
  assert.equal(J(r.ctx.GROW.sk), '[]')
  assert.equal(J(r.calls), '[]')
  r = make(1)
  assert.equal(r.learn('thousand_cranes'), true)
  assert.equal(J(r.ctx.GROW.sk), J(['thousand_cranes']))
  assert.equal(J(r.calls), J([['save', [], 'lrn'], ['trade', [['orb_thousand_cranes', 1]], true], ['save', ['thousand_cranes'], '']]))
  assert.equal(r.learn('thousand_cranes'), false) // 學過了
  r = make(1, false)
  assert.equal(r.learn('thousand_cranes'), false)
  assert.equal(J(r.ctx.GROW.sk), '[]')
  assert.equal(r.ctx.GROW.lrn, null)
  r = make(1, true, false)
  assert.equal(r.learn('thousand_cranes'), false)
  assert.equal(J(r.ctx.GROW.sk), '[]')
  assert.equal(J(r.calls.at(-1)), J(['save', [], ''])) // 道具扣不成，準備中的紀錄清掉
})

test('掛鉤：環繞中受傷 ×0.8 與攻勢公式相乘；沒有 ?stats=v2 時不登記技能、不推進', () => {
  const ctx = { __mod: V, D: { defMul: 0.8, v2: V.derive({ str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 15 }, 3).v2 } }
  const H = runInNewContext(block + '\nSV2=__mod;SEN=__mod.senbaStart();\n({v2Hurt,v2SenbaStep})', ctx)
  close(H.v2Hurt({ cb: { offense: 8 } }), (66 / 81) * 0.8)
  const off = runInNewContext(block + '\n({v2Hurt,v2SenbaStep,SEN})', { D: { defMul: 0.7 } })
  assert.equal(off.v2Hurt({ cb: { offense: 8 } }), 0.7)
  assert.equal(off.v2SenbaStep(1), undefined)
  for (const s of [
    'if(SV2)v2SenbaStep(gdt);',
    'else if(S.senba&&SV2)v2SenbaCast(c,pose);',
    'if(SV2)v2Setup();',
    'const tierOf=id=>SK[id]?.noTier?1:CB.skTier[id]||1;',
    "if(window.RC_SENBA_LEARN===true&&window.RC_BAL_TRIAL===true&&skLocked(id))",
  ]) assert.ok(combat.includes(s), s)
})

// 技能窗學習路徑（行為測試，不比對原文）：learnSkill 遇專屬球技能只走 v2Learn。
// 專用球可學、普通球不可抵、試穿與唯讀擋下、存檔失敗回退。逐步中斷的交易驗收在 stats_v2_017.test.mjs
test('學習路徑：專用天賦球可學；只有普通天賦球不可抵；試穿、唯讀分頁擋下；存檔失敗回退', () => {
  const fnSrc = (name) => {
    const i = combat.indexOf('function ' + name + '(')
    let d = 0
    for (let j = combat.indexOf('{', i); ; j++) {
      if (combat[j] === '{') d++
      else if (combat[j] === '}' && --d === 0) return combat.slice(i, j + 1)
    }
  }
  const make = ({ orb = 0, special = 0, fitting = false, writable = true, saveOk = true } = {}) => {
    const inv = { [S.SENBA_ORB]: special }
    const ctx = {
      GROW: { sk: [], lv: 1, orb, core: {}, bad: '' },
      SK: { [S.SENBA_ID]: S.SENBA_SKILL, cleave: { name: '重斬' } },
      SK_UNLOCK: { cleave: 1, [S.SENBA_ID]: 1 },
      SKW2: false, toast: () => {}, growSave: () => saveOk,
      window: { RCMP: { writable }, __inv: { INV: {
        cosmeticDemo: fitting,
        count: (id) => inv[id] || 0,
        trade: ({ remove }) => { for (const [id, n] of remove) inv[id] -= n; return { ok: true } },
      } } },
    }
    const f = runInNewContext(
      'const skLocked=id=>!GROW.sk.includes(id);const skLvOk=id=>(GROW.lv||1)>=(SK_UNLOCK[id]||1);\n' +
      fnSrc('skillReadOnly') + fnSrc('learnSkill') + block + '\nSV2=__mod;\nlearnSkill', { ...ctx, __mod: V })
    return { learn: () => f(S.SENBA_ID), ctx, inv }
  }
  let r = make({ special: 1 })
  assert.equal(r.learn(), true)
  assert.deepEqual([r.ctx.GROW.sk, r.inv[S.SENBA_ORB]], [[S.SENBA_ID], 0])
  r = make({ orb: 3 })
  assert.equal(r.learn(), false)
  assert.deepEqual([r.ctx.GROW.sk, r.ctx.GROW.orb], [[], 3]) // 普通球沒被拿去抵
  for (const o of [{ fitting: true }, { writable: false }]) {
    r = make({ special: 1, ...o })
    assert.equal(r.learn(), false, JSON.stringify(o))
    assert.deepEqual([r.ctx.GROW.sk, r.inv[S.SENBA_ORB]], [[], 1])
  }
  r = make({ special: 1, saveOk: false })
  assert.equal(r.learn(), false)
  assert.deepEqual([r.ctx.GROW.sk, r.ctx.GROW.lrn, r.inv[S.SENBA_ORB]], [[], null, 1])
})
