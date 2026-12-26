// 能力值面板的數字＝戰鬥實際用的數字（12-22 Astra 第二輪退件：出招消耗漏算鹿角飾）。
// 面板與戰鬥的函式都是 combat.js 原文抽出來執行；裝備加成由真的背包（inventory.mjs）算，能力由真的 stats_v2.mjs 算。
// 做法：每一種裝備、外觀、能力組合都真的出招、閃避、奔跑、打一刀、挨一下，再和面板文字比對。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInventory } from './inventory.mjs'
import * as V from './stats_v2.mjs'
import { bonuses } from './cosmetics.mjs'
import { MANA } from '../../../js/core.js'

const SRC = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const close = (a, b, msg, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, msg + '：' + a + ' ≠ ' + b)

// 依大括號配對抽出函式原文（略過字串與註解）
function fn(name) {
  const i = SRC.indexOf('function ' + name + '(')
  assert.ok(i >= 0, '找不到 ' + name)
  let depth = 0, q = null
  // 參數可能有預設值物件，從參數括號結束後的第一個大括號開始
  let p = 0, j = SRC.indexOf('(', i)
  for (; j < SRC.length; j++) if (SRC[j] === '(') p++; else if (SRC[j] === ')' && --p === 0) break
  for (j = SRC.indexOf('{', j); j < SRC.length; j++) {
    const c = SRC[j]
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue }
    if (c === '/' && SRC[j + 1] === '*') { j = SRC.indexOf('*/', j) + 1; continue }
    if (c === '/' && SRC[j + 1] === '/') { j = SRC.indexOf('\n', j); continue }
    if (c === "'" || c === '"' || c === '`') q = c
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return SRC.slice(i, j + 1)
  }
  throw Error('沒配對到 ' + name)
}
const from = (start) => { const i = SRC.indexOf('\n' + start) + 1; assert.ok(i > 0, '找不到 ' + start); return i }
const line = (start) => { const i = from(start); return SRC.slice(i, SRC.indexOf('\n', i)) }
const between = (a, b) => { const i = from(a); return SRC.slice(i, SRC.indexOf(b, i)) }

const CODE = [
  line('const at='), between('const M1H={', '\nconst GUARD'), 'const val=(v,k)=>Array.isArray(v)?v[0]+(v[1]-v[0])*k:v;', line('const RUN_ST='),
  ...['const v2Def=', 'const v2CritK=', 'const v2CritP=', 'const v2Stun=', 'const v2Hurt=', 'const v2Dodge=', 'const chNum=', 'const chInt=', 'const CH_V2='].map(line),
  line('const actCost='), line('const canAct='),
  between('const CH_D=', '\n//'),
  ...['v2TargetArmor', 'startAttack', 'tryDodge', 'runStamina', 'growStats', 'growLvDeal', 'growLvHurt', 'hitMob', 'skillHit', 'hurtHero', 'chChange', 'chPreview', 'chKey', 'chMain'].map(fn),
].join('\n')

// 畫面、音效物件：取什麼、呼叫什麼都回自己（沒列在 env 的名稱會直接報錯，不會悄悄略過）
const anything = () => { const p = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : p), apply: () => p, construct: () => p }); return p }

const GEARS = {
  沒有裝備: { w: [0, 0, 0] }, 鹿角飾: { w: [0, 2, 2] }, 獠牙飾: { w: [0, 2, 1] }, 利齒飾: { w: [0, 2, 3] },
  '赤銅滿階＋鹿角飾＋披肩': { w: [2, 5, 2], style: 'copper', cloak: 1 }, '赤銅滿階＋利齒飾＋披肩': { w: [2, 5, 3], style: 'copper', cloak: 1 },
}
const WEAR = bonuses({ head: 'ferry_hat', back: 'mail_bag', waist: 'tide_lamp' })
const NONE = { str: 0, agi: 0, acc: 0, int: 0, luk: 0, end: 0 }
const BUILDS = {
  起始: { lv: 1, st: {} }, '力量超過耐力支撐（消耗 150%）': { lv: 14, st: { str: 35 } }, 退件重現: { lv: 14, st: { end: 100 } },
  混合: { lv: 37, st: { str: 123, agi: 57, acc: 88, luk: 48, int: 22, end: 31 } }, 等級一百: { lv: 100, st: { str: 300, agi: 180, acc: 160, int: 160, luk: 105, end: 115 } },
  單項頂滿: { lv: 100, st: { acc: 995 } },
}

function gearOf(o) {
  const G = { dmg: 1, heavy: 1, crit: 0, act: 1, dr: 0 }
  const raw = JSON.stringify({ v: 2, gold: 0, inv: { cloak_wolf: 1 }, swords: ['copper'], style: o.style || 'plain', h6: { w: [[...o.w, 0, 0]], ck: o.cloak || 0 } })
  createInventory({ store: { getItem: () => raw, setItem() {} }, gear: G })
  return G
}

function page({ lv, st }, gear = gearOf(GEARS.沒有裝備), wear = NONE, sk = []) {
  const nums = []
  const GROW = { lv, st: { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5, ...st }, core: V, sk }
  const eff = Object.fromEntries(Object.keys(GROW.st).map(k => [k, GROW.st[k] + wear[k]]))
  const D = V.derive(eff, lv, GROW.st)
  const X = anything()
  const CB = { stun:0, st: 1e6, hp: 1e6, mp: 0, stats: { hits: 0, broken: 0, blocked: 0 }, counter: 0, hs: 0, shake: 0, engagedT: 0, stDelay: 0, dodgeI: 0, iframe: 0, buff: null, cast: null, kx: 0, ky: 0, move: 0, lock: null }
  const env = {
    GEAR: gear, GROW, D, CB, STRIKE: null, SV2: V, SEN: null, wearBonus: wear, P: { X: 0, Y: 0, y: 0, head: 0 }, SK: { cleave: { name: '重斬', cd: 6, dmg: 54 }, blade: { name: '飛刃', cd: 6, dmg: 27 }, fire: { name: '火球術', cd: 6, dmg: 40 }, quake: { name: '震地踏', cd: 9, dmg: 46 } },
    THREE: X, hero: X, camera: X, window: {}, skillFX: null, contactFX: null, _hp: X, AI: { big: .2 }, FEEL: X, GUARD: { arc: 1 }, HOT: {}, DRINK: { u: 0 }, heroActs: {}, HCLIP: {},
    dmgNum: (p, t) => nums.push(t), mobDef: () => 1, tiered: S => S, tierOf: () => 0, moveDir: () => CB.move, lockOk: v => !!v, aimAt: () => 0, pickTarget: () => null, tgSurf: () => 1, bodyR: () => .5,
    ang: a => a, CL: (v, a, b) => Math.min(b, Math.max(a, v)), hitPoint: () => X, v2Poise: () => true, FX: X,
    ...Object.fromEntries(['headPos', 'startSkillFX', 'sfx', 'hHold', 'hPlay', 'cancelBlade', 'toast', 'markPlate', 'impact', 'burst', 'flash', 'ringFx', 'mobDie', 'mobStagger', 'camKick', 'drinkStop', 'enchVisual', 'heroOuch', 'vignette', 'showMove', 'cbLog'].map(k => [k, () => X])),
    RCA: null, E: () => X, dust: () => {}, townBlock: () => false,   // 城牆擋不擋另有 leash.test.mjs
  }
  const api = new Function(...Object.keys(env), 'return (()=>{' + CODE + `\nreturn {M1H,DODGES,RUN_ST,CH_D,CH_V2,startAttack,tryDodge,runStamina,hitMob,skillHit,hurtHero,v2CritP,v2Dodge,growStats,chKey,chMain,chPreview,chPct}})()`)(...Object.values(env))
  const spend = f => { CB.st = 1e6; CB.dodge = null; CB.tired = false; f(); return 1e6 - CB.st }
  const rnd = (v, f) => { const r = Math.random; Math.random = () => v; try { return f() } finally { Math.random = r } }
  const mob = () => ({ sp: 'wolf', X: 0, Y: 1, y: 0, g: X, cb: { hp: 1e9, max: 1e9, armor: 0, offense: 8, lv, st: 'chase', vx: 0, vy: 0, immune: 0 } })
  const dealt = (f) => { const m = mob(); f(m); return 1e9 - m.cb.hp }
  const cards = () => {
    const h = api.chMain(D, D, eff, eff), out = {}
    for (const m of h.matchAll(/<div class="kv[^"]*"><span>(.*?)<\/span><b>(.*?)<\/b>(?:<small>(.*?)<\/small>)?/g)) { out[m[1]] = m[2]; if (m[3]) out[m[1] + '小字'] = m[3] }
    return out
  }
  const rows = () => Object.fromEntries(api.CH_D.concat(api.CH_V2).map(([n, f, fmt]) => [n, { v: f(D), t: String(fmt(f(D))) }]))
  return { ...api, D, CB, eff, nums, spend, rnd, dealt, mob, cards, rows, gear }
}
const pct = s => +s.replace('%', '') / 100
const every = f => { for (const g in GEARS) for (const b in BUILDS) for (const w of [NONE, WEAR]) f(page(BUILDS[b], gearOf(GEARS[g]), w), g + '／' + b + (w === WEAR ? '／全部外觀' : ''), GEARS[g]) }

test('背包真的把裝備加成算進戰鬥用的那一份：鹿角飾 0.9、獠牙飾 1.1、利齒飾 +5%、赤銅滿階與披肩', () => {
  close(gearOf(GEARS.鹿角飾).act, .9, '鹿角飾')
  close(gearOf(GEARS.獠牙飾).heavy, 1.1, '獠牙飾')
  close(gearOf(GEARS.利齒飾).crit, .05, '利齒飾')
  const g = gearOf(GEARS['赤銅滿階＋鹿角飾＋披肩'])
  assert.ok(g.dmg > 1.5 && g.act === .9 && g.dr === .04, JSON.stringify(g))
  assert.deepEqual(WEAR, { str: 3, agi: 3, end: 6, int: 0, luk: 0, acc: 2 })
})

test('退件：裝上鹿角飾，體力格的出招消耗由 100%／150% 變成 90%／135%', () => {
  const card = (st, g) => page({ lv: 14, st }, gearOf(g)).cards()['體力小字']
  assert.equal(card({}, GEARS.沒有裝備), '出招消耗 100%')
  assert.equal(card({}, GEARS.鹿角飾), '出招消耗 90%')
  assert.equal(card({ str: 35 }, GEARS.沒有裝備), '出招消耗 150%')
  assert.equal(card({ str: 35 }, GEARS.鹿角飾), '出招消耗 135%')
})

test('體力：三連擊、重擊、三種閃避扣的體力＝基準×面板出招消耗；奔跑不吃鹿角飾，另列一行', () => {
  every((p, tag) => {
    const shown = pct(p.cards()['體力小字'].replace('出招消耗 ', '')), rows = p.rows()
    const real = p.spend(() => p.startAttack(p.M1H.heavy, 8, 1)) / p.M1H.heavy.cost[1] // 蓄滿重擊
    close(shown, real, tag + ' 主要數值', 5.1e-5)
    close(rows['攻擊與閃避耗體（含裝備）'].v, real, tag + ' 詳細數據', 1e-6)
    for (const A of [...p.M1H.light, p.M1H.a2, p.M1H.b, p.M1H.sprint, p.M1H.dodge, p.M1H.back]) close(p.spend(() => p.startAttack(A, 0)), A.cost * real, tag + ' ' + A.name, 1e-6)
    for (const [kind, move, lock] of [['roll', 0, null], ['back', null, null], ['step', 1.5, { X: 0, Y: 1 }]]) {
      Object.assign(p.CB, { move, lock })
      close(p.spend(() => p.tryDodge()), p.DODGES[kind].cost * real, tag + ' ' + p.DODGES[kind].name, 1e-6)
    }
    close(p.spend(() => p.runStamina(1, true)) / p.RUN_ST, rows['奔跑耗體'].v, tag + ' 奔跑', 1e-6)
    close(rows['奔跑耗體'].v, p.D.stCost, tag + ' 奔跑維持原公式')
    const triple = p.chPreview(V, p.D, p.D, p.eff).match(/輕三連耗體<\/dt><dd>([\d.]+)/)[1]
    close(+triple, p.M1H.light.reduce((s, A, i) => s + p.spend(() => p.startAttack(A, i)), 0), tag + ' 輕三連耗體', .0051)
  })
})

test('體力剛好夠面板寫的量就能出招、差一點就不行', () => {
  const p = page({ lv: 14, st: { str: 35 } }, gearOf(GEARS.鹿角飾)), A = p.M1H.heavy, need = A.cost[1] * 1.35
  p.CB.st = need + 1e-6
  assert.notEqual(p.startAttack(A, 8, 1), false)
  p.CB.st = need - 1e-6
  assert.equal(p.startAttack(A, 8, 1), false)
  assert.ok(p.nums.includes('體力不足'))
})

test('攻擊：物理／魔法攻擊、飛刃、重擊、暴擊傷害＝真的打一刀的倍率（含武器階級、劍款、獠牙飾、外觀）', () => {
  every((p, tag) => {
    const c = p.cards(), r = p.rows(), BIG = 1e6, no = f => p.rnd(.999999, f)
    const hit = (code) => p.dealt(m => p.hitMob(m, { A: {}, code, dmg: BIG, k: 0 }, 0, 1)) / BIG
    const skill = (kind) => p.dealt(m => { p.CB.cast = { id: kind }; p.skillHit(m, BIG, { kind }) }) / BIG
    assert.equal(c.物理攻擊, String(Math.round((100 * no(() => hit(0)) + 1e-9) * 100) / 100), tag + ' 物理攻擊')
    assert.equal(c.魔法攻擊, String(Math.round((100 * no(() => skill('fire')) + 1e-9) * 100) / 100), tag + ' 魔法攻擊')
    close(r['近戰傷害（含裝備）'].v, no(() => hit(0)), tag + ' 近戰', 1e-5)
    close(r['重擊傷害（含裝備）'].v, no(() => hit(8)), tag + ' 重擊', 1e-5)
    close(r['法術傷害（含裝備）'].v, no(() => skill('fire')), tag + ' 法術', 1e-5)
    close(r['飛刃傷害（含裝備）'].v, no(() => skill('blade')), tag + ' 飛刃', 1e-5)
    // 暴擊率：亂數在面板數字兩側各試一次（失手歸零，只驗暴擊）
    const miss = p.D.miss, crit = r['暴擊率（含裝備）'].v
    p.D.miss = 0
    assert.equal(c.暴擊率, p.chPct(crit), tag + ' 主要與詳細一致')
    const base = no(() => hit(0)), at = x => p.rnd(x, () => hit(0))
    close(at(crit - 1e-6) / base, pct(c.暴擊傷害), tag + ' 暴擊傷害', 1e-4)
    close(at(crit + 1e-6), base, tag + ' 超過暴擊率就不暴擊')
    p.D.miss = miss
    if (miss > 0) { assert.equal(p.rnd(miss - 1e-6, () => hit(0)), 0, tag + ' 失手'); assert.equal(r.普攻失手率.v, miss) }
  })
})

test('暴擊率超過 75% 上限時，利齒飾不會讓面板寫超過', () => {
  assert.equal(page(BUILDS.單項頂滿, gearOf(GEARS.利齒飾)).cards().暴擊率, '75%')
  assert.equal(page(BUILDS.起始, gearOf(GEARS.利齒飾)).cards().暴擊率, '10%')
})

test('受傷：被攻勢 8 的同級野獸打一下＝面板受傷比例（含披肩）；防禦、智力、三項上限與外觀加成一致', () => {
  every((p, tag) => {
    const c = p.cards(), r = p.rows(), BIG = 1e5
    p.CB.hp = 1e6
    p.rnd(.999999, () => p.hurtHero(BIG, p.mob(), false))
    const real = (1e6 - p.CB.hp) / BIG
    close(pct(c.物理防禦小字.match(/[\d.]+%/)[0]), real, tag + ' 受傷', 7e-5)
    close(r['受到的傷害（含裝備減傷）'].v, real, tag + ' 詳細', 2e-5)
    assert.equal(c.物理防禦, String(p.D.v2.def), tag)
    assert.equal(c.魔法防禦, String(p.D.v2.int), tag)
    assert.equal(c.生命, String(p.D.maxHp), tag)
    assert.equal(c.體力, String(p.D.maxSt), tag)
    assert.equal(c.魔力, String(p.D.maxMp), tag)
    assert.equal(c.攻擊速度, p.chPct(p.D.atkSpeed), tag)
    assert.equal(c.移動速度, p.chPct(p.D.speedMul), tag)
    assert.equal(r.完美閃避加時.v, p.v2Dodge(), tag)
    assert.equal(r.掉寶與金幣.v, V.luckMul(p.growStats().luk), tag)
    close(r.魔力回復.v, p.D.maxMp / 75, tag + ' 魔力回復')
  })
})

test('戰鬥用的派生欄位都由 growApply 從同一份 derive 抄過去；速度、魔力回復、掉落用的正是面板那一欄', () => {
  const apply = line('function growApply()') + '\n' + line(' D.maxHp=d.maxHp')
  for (const k of ['maxHp', 'maxSt', 'maxMp', 'crit', 'cooldownCut', 'dmgMul', 'defMul', 'spellMul', 'throwMul', 'speedMul', 'atkSpeed', 'stCost', 'miss']) assert.ok(apply.includes('D.' + k + '=d.' + k), k)
  assert.equal(MANA.full, 75)
  assert.ok(SRC.includes('CB.mp+D.maxMp/75*dt'))
  assert.ok(SRC.includes('a.t+=dt*(D.atkSpeed||1)'))
  assert.ok(HTML.includes('*(D.speedMul||1)'))
  assert.ok(HTML.includes('g.derived.luck'))
})

test('技能預估平均傷害＝真的 skillHit（含裝備、外觀耐力、暴擊上限）', () => {
  every((p, tag) => {
    for (const [k, S] of [['cleave', 54], ['fire', 40], ['quake', 46], ['blade', 27]]) {
      const real = x => p.rnd(x, () => p.dealt(m => { m.cb.armor = V.V2.preview.def; p.CB.cast = { id: k }; p.skillHit(m, S, { kind: k === 'fire' || k === 'blade' ? k : undefined, crit2: k === 'blade' }) }))
      const q = p.v2CritP((p.D.crit + p.gear.crit) * (k === 'blade' ? 2 : 1))
      close(V.expected(k, { dmg: S }, p.D, p.eff.end, p.gear), q * real(q - 1e-9) + (1 - q) * real(q + 1e-9), tag + ' ' + k, 1e-6)
    }
  })
})
test('出招與閃避的體力照原本的乘法順序扣：連續閃避次數和 v0.18 相同', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  assert.match(src, /const cost=val\(A\.cost,k\)\*\(D\.stCost\|\|1\)\*GEAR\.act;if\(CB\.st<cost\)/)
  assert.match(src, /if\(CB\.st<G\.cost\*\(D\.stCost\|\|1\)\*GEAR\.act\)/)
  assert.match(src, /CB\.st-=G\.cost\*\(D\.stCost\|\|1\)\*GEAR\.act;/)
  // 先把兩個倍率乘好再乘基礎值，浮點結果真的會不同，所以順序不能動
  let differs = 0
  for (let i = 100; i < 160; i++) for (const c of [16, 20, 24, 30]) if (c * (i / 100) * .9 !== c * (i / 100 * .9)) differs++
  assert.ok(differs > 0)
})

test('正式 skillHit：破甲、單擊穿防、角色穿防相乘，格擋蓄傷不乘裝備，魔法同享破甲',async t=>{
  const {staffSlow}=await import('./staff_slow.mjs')
  const R=await import('./skill_rules.mjs')
  globalThis.__cast20={slow:staffSlow}
  t.after(()=>{delete globalThis.__cast20})
  const p=page({lv:10,st:{str:40,int:40,acc:25}},gearOf(GEARS['赤銅滿階＋鹿角飾＋披肩']))
  const {D,gear}=p
  assert.ok(gear.dmg>1&&D.v2.armorPen>0)
  for(const id of ['gsGuard','gsSever','bowPierce','iceSpear']){
    const S=R.NEW[id],kind=S.kind==='magic'?'missile':S.kind==='ranged'?'blade':'cleave'
    for(const tier of [1,2,3])for(const debuff of [false,true])for(const crit of [false,true]){
      const m=p.mob(),c=m.cb
      c.armor=80
      if(debuff)staffSlow.hit(m,'twSunder','ally',1)
      const raw=S.x*R.UNIT*R.tierK(tier)
      const guardAdd=S.guard?.cap[tier]||0
      const armor=(debuff?40:80)*(1-(S.ignore||0))
      const expected=(raw*V.skillPower(kind,D,p.eff.end)*gear.dmg+guardAdd)*V.dealRatio({armor},D.v2,S.kind)
      const hp=c.hp
      p.rnd(.999,()=>p.skillHit(m,raw,{kind,critSure:crit,guardAdd,ignore:S.ignore}))
      assert.equal(hp-c.hp,Math.round(expected*(crit?D.v2.critDmg:1)),id+' '+tier)
      assert.equal(c.armor,80)
    }
  }
})

test('只有可取消的招式才准翻滾，體力不足不能吞掉後段',async()=>{
  const {NEW}=await import('./skill_rules.mjs')
  for(const [id,st,ok] of [['twFlurry',100,true],['twFlurry',0,false],['twWhirl',100,false]]){
    const p=page({lv:10,st:{}})
    const cast={id,r20:{S:NEW[id]}}
    Object.assign(p.CB,{cast,st,move:0})
    p.tryDodge()
    assert.equal(p.CB.cast,ok?null:cast)
    assert.equal(p.CB.dodge?.kind,ok?'roll':undefined)
  }
})
