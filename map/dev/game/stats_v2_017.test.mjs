// 0.17 上線前 Astra 審查（claude-stats 6a20d2d、a9b70ae，12-21 15:59）歸 Claude 負責的第 1、4、6、7、8、9、10、11、12 項驗收。
// combat.js 是戰鬥區塊原始碼（注入 index.html）：這裡把真正的函式原文抽出來，配上假的畫面函式執行；背包、帳本、數值模組用真的。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInventory } from './inventory.mjs'
import * as V from './stats_v2.mjs'
import * as T from './stats_v2_table.mjs'
import { bonuses } from './cosmetics.mjs'
import { selection, startTrial, PROD_HOSTS } from './balance_trial.mjs'

const SRC = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const ORB = 'orb_thousand_cranes', SENBA = 'thousand_cranes'
const J = (x) => JSON.stringify(x)

// 依大括號配對抽出一個函式的原文（略過字串）
function fn(name) {
  const i = SRC.indexOf('function ' + name + '(')
  assert.ok(i >= 0, '找不到 ' + name)
  let depth = 0, q = null
  for (let j = SRC.indexOf('{', i); j < SRC.length; j++) {
    const c = SRC[j]
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue }
    if (c === "'" || c === '"' || c === '`') q = c
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return SRC.slice(i, j + 1)
  }
  throw Error('沒配對到 ' + name)
}
const line = (start) => { const i = SRC.indexOf('\n' + start) + 1; assert.ok(i > 0, start); return SRC.slice(i, SRC.indexOf('\n', i)) }
const between = (a, b) => { const i = SRC.indexOf(a), j = SRC.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return SRC.slice(i, j) }

const GROW_FNS = ['growWrite', 'growEvent', 'growSave', 'growCheck', 'growCid', 'growLoad', 'growAlloc', 'growStats', 'ledgerKey', 'rcptKeep', 'ledgerDue', 'ledgerRead', 'ledgerWrite', 'ledgerPrep', 'ledgerConfirm', 'ledgerDrop', 'ledgerFix',
  'v2Learn', 'v2LearnFix', 'canLearnOrb', 'v2Orbs', 'learnSkill', 'skillReadOnly', 'skillRequirement', 'chCommit', 'chSum', 'chClear']
const CODE = [
  line('let wearBonus='), line('const GROW_KEYS='), line('const SK_UNLOCK='), line('const skLocked='), line('const SKW2='),
  between('const SKW2_META={', 'const SKW2_PLAN='), line('const chPend='), between('function undiscovered(', '\nfunction hbWhere('),
  ...GROW_FNS.map(fn),
].join('\n')

// 共用的 localStorage：die＝之後的寫入全部丟掉（模擬分頁在第 n 次寫入時被關掉），fail[k]＝這個鍵寫入失敗
function disk(init = {}) {
  const m = new Map(Object.entries({ rc_cid: 't', ...init }))
  const d = {
    m, fail: {}, writes: 0, dieAt: Infinity,
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      if (d.fail[k] > 0) { d.fail[k]--; throw Error('QuotaExceededError') }
      if (++d.writes > d.dieAt) return // 分頁已經死了：寫不進去，但呼叫端不知道
      m.set(k, String(v))
    },
    removeItem: (k) => m.delete(k),
  }
  return d
}
const INVKEY = 'rc_inv_t', LEDGER = 'rc_ledger_t'
const inventory = (store, o = {}) => createInventory({ store, key: INVKEY, ledger: LEDGER, ...o })

// 一個「頁面」：讀 rc_grow、建背包、跑讀檔修補；回傳戰鬥區塊的函式與狀態
function page(store, { search = '', writable = true, cosmeticDemo = false, core = V, sk = null, wear = null } = {}) {
  const toasts = [], fx = []
  const GROW = { lv: 1, exp: 0, st: { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }, pts: 0, kc: {}, core, sk: [], orb: 1, rcpt: [] }
  const SK = sk || { cleave: { name: '重斬', col: 0xffffff }, dash: { name: '突進斬', col: 0xffffff }, [SENBA]: V.SENBA_SKILL }
  const win = { RCMP: { writable }, dispatchEvent: () => {}, __inv: null }
  const stubs = {
    GROW, SK, window: win, localStorage: store, location: { search }, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o?.detail } },
    toast: (t) => toasts.push(t), skw: { hidden: true }, skwRender: () => {}, hbRender: () => fx.push('hb'), growApply: () => fx.push('apply'),
    chRender: () => fx.push('render'), sfx: () => fx.push('sfx'), GMON: { boar: ['boar', 0], lynx: ['tiger', 1] },
    hbName: (q) => (SK[q.id] ? SK[q.id].name : ''), hbIcon: () => '<s></s>', setTimeout: (f) => f(), console: { warn() {} },
  }
  const names = [...GROW_FNS, 'SK_UNLOCK', 'SKW2_META', 'chPend', 'hbSlot']
  const api = new Function(...Object.keys(stubs), 'let WS=null;const handKind=()=>"sw";\n' + CODE + '\nlet SV2=null;\nreturn {setSV2:m=>{SV2=m},wear:b=>{wearBonus=b},' + names.join(',') + '}')(...Object.values(stubs))
  api.setSV2(core === V ? V : null)
  if (wear) api.wear(wear)
  api.growLoad()
  const INV = inventory(store, { cosmeticDemo })
  win.__inv = { INV }
  api.v2LearnFix() // index.html：背包就緒後補完或回復學習交易
  return { ...api, GROW, SK, INV, win, toasts, fx, store }
}
const learned = (p) => p.GROW.sk.includes(SENBA)
const conserve = (g) => Object.values(g.st).reduce((a, v) => a + v - 5, 0) + g.pts === (g.lv - 1) * 10
const grow = (o) => J({ lv: 1, exp: 0, st: { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }, pts: 0, kc: {}, sk: [], orb: 1, ...o })
const invWith = (inv) => J({ v: 2, gold: 0, inv })

// ---------------------------------------------------------------- 第 1 項
// 已領未學、已學已消耗、未領三份舊檔；交換模組載入順序（背包先 or 隱藏任務先）各存讀兩輪
// inv：背包模組先載入、先讀檔第一輪，之後隱藏任務模組才載入（正式站實際的順序），再讀第二輪；hidden：反過來
const ORDER_SCRIPT = `
const [order, json] = process.argv.slice(1)
const files = JSON.parse(json)
const dir = ${J(fileURLToPath(new URL('./', import.meta.url)))}
if (order === 'hidden') await import(dir + 'hidden_game.mjs')
const { createInventory } = await import(dir + 'inventory.mjs')
const stores = {}, out = {}
for (const [name, raw] of Object.entries(files)) {
  const m = new Map([['rc_inv_t', raw]])
  stores[name] = { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
  out[name] = { rounds: [] }
}
for (let r = 0; r < 2; r++) {
  for (const [name, store] of Object.entries(stores)) {
    const I = createInventory({ store, key: 'rc_inv_t' })
    out[name].rounds.push({ orb: I.count('orb_thousand_cranes'), letter: I.count('blank_letter') })
    I.gain(1, []) // 任何一次存檔
    out[name].saved = JSON.parse(store.m.get('rc_inv_t')).inv
  }
  if (order === 'inv' && r === 0) await import(dir + 'hidden_game.mjs')
}
console.log(JSON.stringify(out))`
test('第 1 項：專屬天賦球、空白信紙在背包第一次讀檔前就登記；兩種模組載入順序各存讀兩輪都不消失、也不補回', () => {
  const files = {
    gotNotLearned: invWith({ [ORB]: 1, blank_letter: 2, potion: 1 }),
    learnedUsed: invWith({ potion: 1 }),
    notGot: invWith({}),
  }
  for (const order of ['inv', 'hidden']) {
    const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', ORDER_SCRIPT, order, J(files)], { encoding: 'utf8' }))
    assert.deepEqual(out.gotNotLearned.rounds, [{ orb: 1, letter: 2 }, { orb: 1, letter: 2 }], order)
    assert.equal(out.gotNotLearned.saved[ORB], 1, order)
    assert.deepEqual(out.learnedUsed.rounds, [{ orb: 0, letter: 0 }, { orb: 0, letter: 0 }], order) // 已用掉的不補回
    assert.equal(out.learnedUsed.saved[ORB], undefined, order)
    assert.deepEqual(out.notGot.rounds, [{ orb: 0, letter: 0 }, { orb: 0, letter: 0 }], order)
  }
})

test('第 1 項：搭配成長存檔——已學已消耗的角色重開兩次，技能還在、球不會回來；已領未學的球還在、技能沒學', () => {
  const learnedUsed = disk({ rc_grow: grow({ sk: [SENBA], orb: 0 }), [INVKEY]: invWith({}) })
  const gotNot = disk({ rc_grow: grow({ orb: 0 }), [INVKEY]: invWith({ [ORB]: 1 }) })
  for (let r = 0; r < 2; r++) {
    let p = page(learnedUsed); assert.ok(learned(p)); assert.equal(p.INV.count(ORB), 0); p.growSave('x'); p.INV.gain(0, [])
    p = page(gotNot); assert.ok(!learned(p)); assert.equal(p.INV.count(ORB), 1); p.growSave('x'); p.INV.gain(0, [])
  }
})

// ---------------------------------------------------------------- 第 4 項
test('第 4 項：學習交易逐步中斷（每一次寫入後關頁）再讀檔，只會是「未學＋一球」或「已學＋零球」', () => {
  // 先跑一次完整的學習，數出總共寫入幾次
  const probe = disk({ rc_grow: grow({ orb: 0 }), [INVKEY]: invWith({ [ORB]: 1 }) })
  const p0 = page(probe)
  const w0 = probe.writes
  assert.equal(p0.learnSkill(SENBA), true)
  const total = probe.writes - w0
  assert.ok(total >= 4, '準備、背包帳本、背包、帳本確認、學會：' + total)
  const seen = new Set()
  for (let k = 0; k <= total; k++) {
    const d = disk({ rc_grow: grow({ orb: 0 }), [INVKEY]: invWith({ [ORB]: 1 }) })
    const p = page(d)
    d.dieAt = d.writes + k // 第 k 次寫入之後分頁就死了
    p.learnSkill(SENBA)
    d.dieAt = Infinity
    for (let r = 0; r < 2; r++) { // 重開兩次（第二次要穩定）
      const q = page(d)
      const state = (learned(q) ? '已學' : '未學') + '＋' + q.INV.count(ORB) + '球'
      assert.ok(state === '未學＋1球' || state === '已學＋0球', '第 ' + k + ' 次寫入後中斷：' + state)
      assert.equal(q.GROW.lrn, null, '讀檔後交易已結清')
      seen.add(state)
    }
  }
  assert.deepEqual([...seen].sort(), ['已學＋0球', '未學＋1球']) // 兩種結果都真的出現過
})

test('第 4 項：學習時各步驟寫入失敗，當場就還原，不會出現「已學＋一球」', () => {
  for (const failKey of ['rc_grow', INVKEY, LEDGER]) {
    const d = disk({ rc_grow: grow({ orb: 0 }), [INVKEY]: invWith({ [ORB]: 1 }) })
    const p = page(d)
    d.fail[failKey] = 1
    const ok = p.learnSkill(SENBA)
    assert.equal(ok, false, failKey)
    assert.ok(!learned(p), failKey)
    assert.equal(p.INV.count(ORB), 1, failKey)
    const q = page(d)
    assert.ok(!learned(q) && q.INV.count(ORB) === 1, failKey)
  }
})

// ---------------------------------------------------------------- 第 6 項
test('第 6 項：配點存檔被拒——能力與點數還原、待配點留著、不重算派生值、提示重試；成功才清待配與提示完成', () => {
  const d = disk({ rc_grow: grow({ lv: 3, pts: 20 }) })
  const p = page(d)
  p.chPend.str = 3; p.chPend.end = 2
  d.fail.rc_grow = 1
  p.fx.length = 0
  p.chCommit()
  assert.deepEqual([p.GROW.st.str, p.GROW.st.end, p.GROW.pts], [5, 5, 20])
  assert.deepEqual([p.chPend.str, p.chPend.end], [3, 2])
  assert.ok(!p.fx.includes('apply'))
  assert.match(p.toasts.at(-1), /存檔失敗/)
  assert.equal(JSON.parse(d.getItem('rc_grow')).pts, 20)
  p.chCommit() // 再按一次
  assert.deepEqual([p.GROW.st.str, p.GROW.st.end, p.GROW.pts], [8, 7, 15])
  assert.deepEqual([p.chPend.str, p.chPend.end], [0, 0])
  assert.ok(p.fx.includes('apply'))
  assert.equal(p.toasts.at(-1), '配點完成')
  assert.equal(JSON.parse(d.getItem('rc_grow')).st.str, 8)
  // window.__grow.alloc 同一規則
  d.fail.rc_grow = 1
  assert.equal(p.growAlloc('agi', 5), false)
  assert.deepEqual([p.GROW.st.agi, p.GROW.pts], [5, 15])
  assert.equal(p.growAlloc('agi', 5), true)
  assert.deepEqual([p.GROW.st.agi, p.GROW.pts], [10, 10])
  assert.equal(p.growAlloc('agi', 1.5), false)
})

// ---------------------------------------------------------------- 第 7 項
test('第 7 項：新版→舊版→新版，不認識的欄位、技能 ID、稀有球、快捷格都保留；舊版不認識的快捷格顯示停用不出錯', () => {
  const d = disk({ rc_grow: grow({ lv: 2, pts: 10, sk: [SENBA, 'cleave', 'future_skill'], orb: 2, orbR: 1, future: { a: 1 }, title: 'x' }) })
  const newer = page(d)
  newer.growSave('x')
  // 舊版＝沒有登記千羽迴信、也不認識 future_skill（SK 只有 cleave）
  const old = page(d, { sk: { cleave: { name: '重斬', col: 1 } } })
  const slot = (q) => old.hbSlot(q, 0)
  assert.match(slot({ t: 'sk', id: SENBA }), /class="sk locked off"/)
  assert.match(slot({ t: 'sk', id: 'future_skill' }), /停用/)
  assert.doesNotMatch(slot({ t: 'sk', id: 'cleave' }), /停用/)
  old.GROW.exp = 3
  old.growSave('exp')
  const back = page(d)
  const j = JSON.parse(d.getItem('rc_grow'))
  assert.deepEqual(j.future, { a: 1 })
  assert.equal(j.title, 'x')
  assert.deepEqual(back.GROW.sk, [SENBA, 'cleave', 'future_skill'])
  assert.deepEqual([back.GROW.orb, back.GROW.orbR, back.GROW.exp], [2, 1, 3])
  // 已知欄位以這一版為準，不會被舊的同名欄位蓋掉
  assert.equal(Object.keys(j).filter((k) => k === 'lv').length, 1)
})

// ---------------------------------------------------------------- 第 8 項
test('第 8 項：正式規則由發行版本決定，玩家模組與怪物表共用 V2_RELEASE；全域倍率之後套表，狼／豬／猞／鹿＝310／192／2500／178，夜鉤猞攻擊 66', () => {
  assert.equal(T.V2_RELEASE, true)
  assert.equal(T.RELEASE, '0.17')
  const mob = new Function(between('const MOBCB={', '\nconst mobDef=') + '\nreturn MOBCB')()
  assert.deepEqual(['wolf', 'boar', 'lynx', 'deer'].map((k) => mob[k].hp), [332, 280, 4144, 160]) // 只有全域倍率
  if (T.V2_RELEASE) T.applyMobs(mob)
  assert.deepEqual(['wolf', 'boar', 'lynx', 'deer'].map((k) => mob[k].hp), [310, 192, 2500, 178])
  assert.equal(mob.lynx.dmg, 66)
  assert.deepEqual(['wolf', 'boar', 'lynx', 'deer'].map((k) => [mob[k].armor, mob[k].offense]), [[10, 8], [25, 9], [30, 8], [5, 8]])
  // 同一個決定：combat.js 依 rcRules.V2_RELEASE 載模組，index.html 依同一個值套表；都不看網址
  assert.ok(SRC.includes("(rcRules.V2_RELEASE?import('./dev/game/stats_v2.mjs'):import('./dev/game/act_stats.mjs'))"))
  assert.ok(HTML.includes('if(rcRules.V2_RELEASE)rcRules.applyMobs(MOBCB)\ntrial?.apply(MOBCB)'))
  assert.ok(!/startTrial[^\n]*stats/.test(HTML), '不能走 startTrial（會換存檔、停多人）')
  const boot = HTML.slice(HTML.indexOf("const rcRules=await import('./dev/game/stats_v2_table.mjs')"), HTML.indexOf('function startRealm('))
  assert.ok(boot.includes('startRealm(trial,motion,rcRules)'))
  assert.ok(HTML.indexOf('function startRealm(trial,motion,rcRules){') > 0)
})

test('0.17 岩羊：新數值表與僵直條待平衡（比照野鹿），生命維持岩羊自己的設定', () => {
  assert.deepEqual(T.V2.mobs.ibex, { hp: null, def: 5, offense: 8 })
  assert.deepEqual([T.V2.mobs.ibex.def, T.V2.mobs.ibex.offense], [T.V2.mobs.deer.def, T.V2.mobs.deer.offense])
  assert.deepEqual(V.G.species.ibex, V.G.species.deer) // 曲線、條長 C＝8、距離回穩、破綻秒數都照野鹿
  assert.equal(V.G.species.ibex.max, 8)
  assert.equal(V.G.species.ibex.earlyDistanceDecay, true)
  assert.ok(V.poiseNew('ibex'))
  const mob = new Function(between('const MOBCB={', '\nconst mobDef=') + '\nreturn MOBCB')()
  const hp = mob.ibex.hp
  T.applyMobs(mob)
  assert.deepEqual([mob.ibex.hp, mob.ibex.armor, mob.ibex.offense], [hp, 5, 8])
  assert.match(readFileSync(new URL('./stats_v2_table.mjs', import.meta.url), 'utf8'), /岩羊[^\n]*待平衡（比照野鹿）/)
})

test('第 8 項：沼背獸（marsh）讀表裡 swamp 那一列：攻勢 8、防禦 25（待平衡），12-22 製作人定生命 4400、攻擊 56', () => {
  const sw = T.V2.mobs.swamp
  assert.deepEqual([sw.offense, sw.def, sw.hp, sw.dmg], [8, 25, 4400, 56])
  const mobs = { marsh: { hp: 5600, dmg: 64, offense: 9, armor: 25, def: 1.25 } }
  T.applyMobs(mobs, { marsh: sw })
  assert.deepEqual(mobs.marsh, { hp: 4400, dmg: 56, offense: 8, armor: 25, def: 1.25 })
  const i = HTML.indexOf('MOBCB.marsh=Object.assign({},MOBCB.boar,')
  const j = HTML.indexOf('if(rcRules.V2_RELEASE)rcRules.applyMobs(MOBCB,{marsh:rcRules.V2.mobs.swamp})')
  assert.ok(i > 0 && j > i && !HTML.slice(i, j).includes('a2BossLoad'), '建好 MOBCB.marsh 後、首領載入前就套表')
})

test('12-22 首領攻擊真的打在主角身上：傷害從 cb.dmg 算', () => {
  assert.match(HTML, /function mobHits\(m,M\)\{(?:[^\n]*\n){0,4}?[^\n]*hurtHero\(Math\.round\(m\.cb\.dmg\*M\.dmg\*/)
})

// 把正式程式的收起、登場、每 0.25 秒檢查三個函式抽出來跑
function marsh() {
  const src = HTML.slice(HTML.indexOf('function a2BossHide(){'), HTML.indexOf('function a2Rise(){'))
  const calls = []
  const m = { X: 705, Y: 678, g: {}, cb: { hp: 4400, max: 4400, st: 'roam' } }
  const env = { rcRules: T, CB: {}, A2B: { m, shown: false, deadT: 0 }, A2ARENA: [705, 678], P: { X: 705, Y: 672 } }
  const none = () => {}
  const f = new Function(...Object.keys(env), 'gridH', 'slopeAt', 'waterAt', 'mobFree', 'mobSupport', 'mobAnim', 'a2BossLoad', 'toast', 'hideTel', 'freePack', src + ';return a2Boss')
  const boss = f(...Object.values(env), () => 5, () => 0, () => 0, () => true, () => 5, none, none, (t) => calls.push(t), () => calls.push('收預警'), none)
  return { ...env, m, calls, tick: (n = 1, want = true) => { for (let i = 0; i < n; i++) boss(want, 0.25) } }
}

test('沼背獸保留血量（製作人 12-22 22:07 同意）：倒下停在剩下的血量，再倒一次接著扣', () => {
  assert.equal(T.MARSH_KEEP_HP, true)
  const e = marsh()
  e.tick()
  assert.equal(e.m.cb.hp, 4400)
  for (const left of [2600, 900, 1]) {
    Object.assign(e.m.cb, { hp: left, st: 'wind', t: 0.4, guard: true, lift: 0.5 })
    e.CB.dead = true
    e.tick(8)
    assert.equal(e.m.hide, true)
    assert.ok(e.calls.includes('收預警'))
    e.CB.dead = false
    e.tick()
    assert.deepEqual([e.m.hide, e.m.cb.hp, e.m.cb.st, e.m.cb.t, e.m.cb.agg, e.m.cb.immune], [false, left, 'roam', 0, true, 0])
  }
  assert.ok(e.calls.includes('沼背獸身上還帶著傷'))
})

test('沼背獸：活著逃開也停在當下的血量（和夜鉤猞一樣不回血），不會退回更早的紀錄', () => {
  const e = marsh()
  e.tick()
  e.m.cb.hp = 1200
  e.CB.dead = true
  e.tick()
  e.CB.dead = false
  e.tick()
  e.m.cb.hp = 700
  e.P.Y = 772 // 走到 60 m 外
  e.tick()
  assert.equal(e.m.hide, true)
  e.P.Y = 730 // 還沒回到 35 m 內
  e.tick()
  assert.equal(e.m.hide, true)
  e.P.Y = 672
  e.tick()
  assert.equal(e.m.cb.hp, 700)
  // 夜鉤猞脫戰那一段也沒有回血
  const src = HTML.slice(HTML.indexOf("if(absent||d>45||shy(c)"), HTML.indexOf("c.t+=dt;c.cd-=dt;const face"))
  assert.ok(src.includes('c.returning=true') && !src.includes('c.hp='))
})

test('沼背獸：重新整理網頁從滿血開始（夜鉤猞也是）；打贏後清掉；倒了任務卻沒往下走，六秒後重新登場、照樣打得死', () => {
  const fresh = marsh()
  fresh.tick()
  assert.equal(fresh.m.cb.hp, 4400)
  assert.match(HTML, /QLYNX=true;window\.__demo\.lynx\(true,592,343\)\}lynxSync\(\)\}/) // 讀檔還原走同一個登場，血量設滿
  assert.match(HTML, /const c=m\.cb;if\(c\)\{c\.hp=c\.max;c\.st='roam'/)
  const e = marsh()
  e.tick()
  Object.assign(e.m.cb, { hp: 0, st: 'dead' })
  e.tick(20)
  assert.equal(e.m.hide, false)
  e.tick(8)
  assert.deepEqual([e.m.hide, e.m.cb.hp, e.m.cb.st], [false, 4400, 'roam'])
  // 正常打贏：任務往下走，收起且不留紀錄
  e.m.cb.hp = 500
  e.tick(1, false)
  assert.deepEqual([e.m.hide, e.A2B.keep], [true, 0])
})

test('0.17 正式預設：沒有參數（或只帶 ?stats=v2）不出現「試玩數值」標籤、不換掉存檔、不停用多人', () => {
  for (const search of ['', '?stats=v2', '?stats=v2&senba=1']) {
    for (const hostname of ['realmclimb.pages.dev', 'preview.realmclimb.pages.dev', 'localhost']) {
      const appended = [], store = { getItem: () => null, setItem() {} }
      const p = {
        location: { search, hostname, href: 'https://' + hostname + '/' + search },
        localStorage: store,
        document: { createElement: () => ({ style: {} }), body: { append: (el) => appended.push(el) } },
      }
      assert.equal(startTrial(p), null, hostname + search)
      assert.equal(appended.length, 0, '不出現試玩標籤：' + hostname + search)
      assert.equal(p.localStorage, store, '存檔照常寫正式的 localStorage')
      assert.equal(p.RC_BAL_TRIAL, undefined)
    }
  }
  // index.html：只有 ?bal、?senba=learn 才載入試玩模組；多人只因試玩、mp=0 或自動化瀏覽器停用
  assert.ok(HTML.includes("trial=tq.has('bal')||tq.get('senba')==='learn'?(await import('./dev/game/balance_trial.mjs')).startTrial(window):null"))
  assert.ok(HTML.includes("const localOnly=!!trial||accountQuery.get('mp')==='0'||(navigator.webdriver&&!accountQuery.has('mp'))"))
})

test('0.17 稀有天賦球關閉：掉率 0、技能窗不顯示數量；舊檔的 orbR 欄位照樣保留', () => {
  assert.deepEqual(T.V2.orbs.rare, [0, 0])
  for (const elite of [false, true]) assert.equal(V.rollOrbs(elite, 100, () => 0).rare, 0)
  assert.ok(!SRC.includes("'　稀有 ×'+GROW.orbR"), '技能窗不顯示稀有球數量')
  const d = disk({ rc_grow: grow({ orbR: 2 }) })
  const p = page(d)
  p.growSave('x')
  assert.equal(JSON.parse(d.getItem('rc_grow')).orbR, 2)
})

// ---------------------------------------------------------------- 第 9 項
const gate = HTML.match(/<script id="rcParamGate">([\s\S]*?)<\/script>/)[1]
const runGate = (host, search) => {
  const loc = { hostname: host, search, pathname: '/', hash: '' }
  new Function('location', 'history', gate)(loc, { state: null, replaceState: (_s, _t, u) => { const i = u.indexOf('?'); loc.search = i < 0 ? '' : u.slice(i) } })
  return loc
}
test('第 9 項：正式網域先清參數（只留登入），試玩選擇器也拒絕正式網域；有無參數結果完全一樣', () => {
  assert.equal(HTML.slice(0, HTML.indexOf('</head>')).indexOf('<script'), HTML.indexOf('<script id="rcParamGate">'))
  for (const host of ['realmclimb.pages.dev', 'realmclimb.github.io']) {
    assert.ok(PROD_HOSTS.test(host))
    for (const search of ['', '?stats=v2', '?senba=learn', '?bal=lynxA,pot2', '?stats=v1&senba=learn&skw=v2&mp=0', '?code=abc&state=s&senba=learn']) {
      // 就算閘門沒跑（例如被快取的舊頁），選擇器本身也拒絕
      assert.equal(selection({ hostname: host, search, href: 'https://' + host + '/' + search }), null, host + search)
      const after = runGate(host, search)
      assert.ok(after.search === '' || /^\?(code|state|error)/.test(after.search), after.search)
      assert.equal(selection({ ...after, href: 'https://' + host + '/' + after.search }), null)
      const p = { location: { hostname: host, search, href: 'https://' + host + '/' + search }, document: { createElement: () => ({ style: {} }), body: { append() {} } } }
      assert.equal(startTrial(p), null)
      assert.equal(p.RC_BAL_TRIAL, undefined)
    }
  }
  // 預覽站照常可以試玩
  assert.ok(selection({ hostname: 'preview.realmclimb.pages.dev', search: '?bal=pot2', href: 'https://preview.realmclimb.pages.dev/?bal=pot2' }).pot2)
})

// ---------------------------------------------------------------- 第 10 項
test('千羽只消耗專屬球，等級與能力欄不參與學習判定', () => {
  const p = page(disk({ rc_grow: grow({ lv: 1, orb: 0 }), [INVKEY]: invWith({ [ORB]: 1 }) }))
  p.SK_UNLOCK[SENBA] = 99
  p.SKW2_META[SENBA].req = { str: 99 }
  assert.equal(p.learnSkill(SENBA), true)
  assert.equal(learned(p), true)
  assert.equal(p.learnSkill(SENBA), false)
})

test('第 10 項：千羽迴信有技能資料與解鎖條件；無普通球有專屬球可學，有普通球沒專屬球拒絕', () => {
  const p = page(disk({ rc_grow: grow({ orb: 0 }), [INVKEY]: invWith({ [ORB]: 1 }) }))
  assert.equal(p.canLearnOrb(SENBA), true)
  assert.equal(p.SK_UNLOCK[SENBA], 1)
  assert.deepEqual(p.SKW2_META[SENBA].req, {})
  assert.equal(p.skillRequirement(SENBA).lv, 1)
  assert.equal(p.learnSkill(SENBA), true)
  assert.deepEqual([p.GROW.orb, p.INV.count(ORB)], [0, 0])
  const q = page(disk({ rc_grow: grow({ orb: 3 }), [INVKEY]: invWith({}) }))
  assert.equal(q.learnSkill(SENBA), false)
  assert.ok(!learned(q))
  assert.equal(q.GROW.orb, 3) // 普通球沒被拿去抵
  assert.equal(q.canLearnOrb(SENBA), false)
})

test('第 10 項：唯讀分頁、試穿、技能示範視窗、寫入失敗都不能學，球與技能原封不動', () => {
  for (const [name, o, fail] of [['唯讀', { writable: false }], ['試穿', { cosmeticDemo: true }], ['示範', { search: '?skw=v2' }], ['寫入失敗', {}, true]]) {
    const d = disk({ rc_grow: grow({ orb: 1 }), [INVKEY]: invWith({ [ORB]: 1 }) })
    const p = page(d, o)
    if (fail) d.fail.rc_grow = 1
    assert.equal(p.learnSkill(SENBA), false, name)
    assert.ok(!learned(p), name)
    assert.deepEqual([p.GROW.orb, p.INV.count(ORB)], [1, 1], name)
    if (!fail) assert.equal(p.canLearnOrb(SENBA), false, name)
  }
})

test('第 10 項：外觀加成用有效能力——派生、天賦球幸運都吃外觀；僵直實投點數只看已分配能力', () => {
  // 三件正式外觀（力、敏、耐、命中）；幸運另外假設 +4，確認天賦球用的是有效幸運
  const wear = { ...bonuses({ head: 'ferry_hat', back: 'mail_bag', waist: 'tide_lamp' }), luk: 4 }
  assert.ok(wear.str > 0)
  const p = page(disk({ rc_grow: grow({ lv: 3, st: { str: 15, agi: 5, acc: 5, int: 5, luk: 5, end: 15 }, pts: 0 }) }), { wear })
  const eff = p.growStats()
  assert.equal(eff.luk, 5 + wear.luk)
  // 天賦球：幸運倍率用有效幸運
  let luckArg = null
  p.setSV2({ ...V, rollOrbs: (e, l) => { luckArg = l; return { basic: 0, rare: 0 } } })
  p.v2Orbs({ sp: 'boar', cb: {} })
  assert.equal(luckArg, V.luckMul(5 + wear.luk))
  // 派生：力量、暴擊傷害用有效值；P、T 只看 GROW.st
  const d = V.derive(eff, 3, p.GROW.st), d0 = V.derive(p.GROW.st, 3)
  assert.ok(d.dmgMul > d0.dmgMul && d.critDmg > d0.critDmg)
  assert.deepEqual([d.v2.P, d.v2.T], [d0.v2.P, d0.v2.T])
  assert.ok(SRC.includes('C.derive(growStats(),GROW.lv,GROW.st)'))
  assert.ok(SRC.includes('GROW.core.skillPower(o.kind||CB.cast?.id,D,(GROW.st.end+(wearBonus.end??0)))'))
})

// ---------------------------------------------------------------- 第 11 項
for (const raw of ['', 'null', '  null  ', '"null"', '   ', '{"lv":3,']) {
  test('rc_grow 已存在但內容為 ' + JSON.stringify(raw) + '：重開仍保留原值、提示並拒寫', () => {
    const d = disk({ rc_grow: raw })
    for (let round = 0; round < 2; round++) {
      const p = page(d)
      assert.equal(p.growSave('exp'), false)
      assert.equal(p.growWrite(), false)
      assert.equal(d.getItem('rc_grow'), raw)
      assert.ok(p.GROW.bad)
      assert.match(p.toasts.join(''), /成長存檔異常.*已暫停存檔.*回報問題/)
    }
  })
}

test('rc_grow 缺鍵才建立新角色，首次存檔重開正常', () => {
  const d = disk()
  const p = page(d)
  assert.equal(d.getItem('rc_grow'), null)
  assert.equal(p.growSave('exp'), true)
  assert.equal(JSON.parse(d.getItem('rc_grow')).lv, 1)
  assert.equal(page(d).GROW.bad, '')
  assert.deepEqual(p.toasts, [])
})

test('第 11 項：損壞舊檔保留原始資料、停止覆寫；正常檔（含沒有 sk 的舊檔）照常', () => {
  const ok = { lv: 3, exp: 7, st: { str: 15, agi: 5, acc: 5, int: 5, luk: 5, end: 13 }, pts: 2, kc: { wolf: 3 }, sk: ['cleave'], orb: 2 }
  const bad = {
    小數經驗: { ...ok, exp: 7.5 }, 等級超過上限: { ...ok, lv: 99, pts: 962 }, 等級為零: { ...ok, lv: 0 },
    少一項能力: { ...ok, st: { str: 15, agi: 5, acc: 5, int: 5, end: 15 } }, 多一項能力: { ...ok, st: { ...ok.st, cha: 5 } },
    能力低於起始: { ...ok, st: { ...ok.st, agi: 3 }, pts: 4 }, 點數不守恆: { ...ok, pts: 50 }, 負的天賦球: { ...ok, orb: -1 },
    技能不是字串: { ...ok, sk: ['cleave', 3] }, 字串數字: { ...ok, lv: '3' },
  }
  for (const [name, j] of Object.entries(bad)) {
    const raw = J(j)
    const d = disk({ rc_grow: raw })
    const p = page(d)
    assert.ok(p.GROW.bad, name)
    assert.equal(p.growSave('exp'), false, name)
    assert.equal(p.learnSkill('dash'), false, name)
    assert.equal(d.getItem('rc_grow'), raw, name + '：原始資料不能被覆寫')
    assert.match(p.toasts.join(''), /異常/, name)
  }
  const unparsable = disk({ rc_grow: '{"lv":3,' })
  const u = page(unparsable)
  assert.equal(u.GROW.bad, '無法解析')
  assert.equal(u.growSave('exp'), false)
  assert.equal(unparsable.getItem('rc_grow'), '{"lv":3,')
  for (const j of [ok, { ...ok, sk: undefined, orb: undefined }, { lv: 1, exp: 0, st: { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }, pts: 0 }]) {
    const p = page(disk({ rc_grow: J(j) }))
    assert.equal(p.GROW.bad, '', J(j))
    assert.equal(p.growSave('exp'), true)
  }
  const fresh = page(disk())
  assert.equal(fresh.GROW.bad, '')
  assert.equal(fresh.growSave('exp'), true)
})

// ---------------------------------------------------------------- 第 12 項
test('第 12 項：千羽迴信中間版 28／80 是唯一現行表；冷卻註解改成只在當頁有效', () => {
  assert.deepEqual([T.V2.senba.dmg, T.V2.senba.burstDmg, T.V2.senba.burstPoise, T.V2.senba.guard], [28, 80, 0.4, 0.2])
  const readme = readFileSync(new URL('../docs/stats_v2/README.md', import.meta.url), 'utf8')
  const draft = readFileSync(new URL('../docs/stats_v2/claude_draft.md', import.meta.url), 'utf8')
  assert.match(readme, /0\.17 現行表只有一份[^\n]*每隻 28[^\n]*爆裂 4 公尺 80/)
  assert.match(draft, /唯一現行表是下方「12-21 定案」的中間版 28／80/)
  const senba = readFileSync(new URL('./senba.mjs', import.meta.url), 'utf8')
  assert.match(senba, /冷卻和一般技能一樣只在當頁有效/)
  assert.doesNotMatch(senba, /學會與冷卻跟著角色存檔/)
})

// ---------------------------------------------------------------- 舊存檔遷移
test('舊存檔遷移：Lv1、Lv3 留點、已學千羽、已領未學專屬球，存讀兩輪點數守恆、技能與球不變', () => {
  const chars = {
    Lv1: { g: grow({}), inv: {} },
    Lv3留點: { g: grow({ lv: 3, exp: 40, st: { str: 12, agi: 5, acc: 5, int: 5, luk: 5, end: 9 }, pts: 9, sk: ['cleave'], orb: 2, kc: { wolf: 5 } }), inv: { potion: 2 } },
    已學千羽: { g: grow({ lv: 4, st: { str: 15, agi: 8, acc: 5, int: 5, luk: 5, end: 12 }, pts: 10, sk: ['cleave', SENBA], orb: 1, orbR: 1 }), inv: {} },
    已領未學: { g: grow({ lv: 2, st: { str: 10, agi: 5, acc: 5, int: 5, luk: 5, end: 10 }, pts: 0, sk: ['cleave'], orb: 0 }), inv: { [ORB]: 1 } },
  }
  for (const [name, c] of Object.entries(chars)) {
    const d = disk({ rc_grow: c.g, [INVKEY]: invWith(c.inv) })
    const want = JSON.parse(c.g)
    for (let r = 0; r < 2; r++) {
      const p = page(d)
      assert.equal(p.GROW.bad, '', name)
      assert.ok(conserve(p.GROW), name + ' 第 ' + (r + 1) + ' 輪點數守恆')
      assert.deepEqual([p.GROW.lv, p.GROW.pts, p.GROW.st, p.GROW.sk, p.GROW.orb, p.GROW.orbR ?? 0], [want.lv, want.pts, want.st, want.sk, want.orb, want.orbR ?? 0], name)
      assert.equal(p.INV.count(ORB), c.inv[ORB] || 0, name)
      assert.equal(p.growSave('load'), true)
      p.INV.gain(0, [])
      assert.equal(p.growCheck(JSON.parse(d.getItem('rc_grow')), 20), '', name)
    }
  }
})

// 正式站 4db8c329 的單欄格式。主武器沿用鍛造庫，不預造二套武器或技能升階資料。
import { createLoadout } from './weapon_swap.mjs'
const smoke = JSON.parse(readFileSync(new URL('../test/smoke/weapon_save.json',import.meta.url)))
for (const [lv,n] of [[1,0],[8,4],[15,10],[20,17]]) test('正式舊檔兩次讀寫保留配點、球、技能、快捷列與裝備 Lv.' + lv,()=>{
  const sk=smoke.rc_grow.sk.slice(0,n), left=lv-1
  const grow={lv,exp:0,st:{str:5+9*left,agi:5,end:5,acc:5,int:5,luk:5},pts:left,kc:{},sk,orb:lv-n,orbR:Math.floor(lv/8)}
  const inv=structuredClone(smoke.rc_inv_qa)
  inv.h6.w=inv.h6.w.filter(([id])=>id<8)
  if(lv===1){inv.swords=[];inv.h6.w=inv.h6.w.slice(0,1)}
  else {inv.h6.w[0][1]=1;inv.h6.td=2}
  const bar=Array(20).fill(null)
  sk.forEach((id,i)=>{bar[(i*7)%20]={t:'sk',id}})
  bar[bar.indexOf(null)]={t:'it',id:'potion'}
  if(!grow.orbR)delete grow.orbR
  const store=disk({rc_grow:JSON.stringify(grow),[INVKEY]:JSON.stringify(inv),rc_hotbar_t:JSON.stringify(bar)})
  const controls=[line('const HB=[]'),line('let hbCid='),line('function hbLoad('),line('function hbSave(')].join('\n')
  for(let i=0;i<2;i++){
    const p=page(store)
    assert.equal(p.GROW.bad,'')
    assert.ok(p.growWrite());assert.ok(p.INV.save())
    const saved=JSON.parse(store.getItem('rc_grow')),bag=JSON.parse(store.getItem(INVKEY))
    for(const k of ['lv','pts','sk','orb','orbR','st'])assert.deepEqual(saved[k],grow[k],k)
    for(const k of ['style','swords','h6'])assert.deepEqual(bag[k],inv[k],k)
    const LO=createLoadout({store,cid:'t',owns:()=>false})
    assert.deepEqual(LO.slot,['sw',''])
    const result=Function('LO','window','localStorage',controls+'\nhbLoad();hbSave();return HB')(LO,p.win,store)
    assert.deepEqual(result,bar)
    assert.deepEqual(JSON.parse(store.getItem('rc_hotbar_t')),bar)
    assert.equal(store.getItem('rc_hotbar2_t'),null)
  }
})
