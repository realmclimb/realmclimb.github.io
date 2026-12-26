import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as W from './skill_window.mjs'
import * as R from './skill_rules.mjs'
import { cooldown } from './act_stats.mjs'
import { derive as d2 } from './stats_v2.mjs'

const five = { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }, src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const old = (id, t) => ({ name: id, one: 10 * t, n: 1, all: 10 * t, mp: 5, cd: 6, desc: '說明', S: { n: 4, dur: 8, mul: 1.25 } })
const st = (g = {}, stats = {}, o = {}) => { const s = { ...five, ...stats }, v = R.growView({ lv: 1, ...g }); return { g: v, stats: s, d: d2(s, v.lv), gear: { dmg: 1 }, hand: 'gs', old, cooldown: cd => cooldown({ cd }, d2(s, v.lv).cooldownCut), slot: () => '', on: '', ...o } }

test('傷害是自己攻擊力算出來的實際數字；配點、裝備、升階都會跟著變；畫面不出現倍率', () => {
  const v = (g, s, o) => W.card('gsSweep', st(g, s, o)).stats.find(q => q.k === 'dmg').v
  assert.deepEqual([v(), v({}, { str: 45 }), v({}, {}, { gear: { dmg: 1.2 } }), v({ sk: ['gsSweep'], skT: { gsSweep: 3 } })], ['42', '63', '50', '54'])
  for (const id of R.IDS) { const c = W.card(id, st({ lv: 10 }, { str: 50, acc: 40 })); assert.doesNotMatch(JSON.stringify([c.desc, c.stats, c.tags]), /倍|undefined|NaN|×/, id); assert.ok(c.stats[0].v > 0) }
  for (const id of ['flurry', 'warcry']) assert.doesNotMatch(W.card(id, st()).desc, /倍|×/)
})
test('學習條件：每項寫目前多少、要多少、差多少；能學就亮、不能學說清楚缺什麼', () => {
  const c = W.card('gsCrag', st({ lv: 5 }, { str: 17, end: 14 }))
  assert.deepEqual(c.conds.map(q => [q.name, q.have, q.need, q.short]), [['等級', 5, 6, 1], ['力量', 17, 22, 5], ['耐力', 14, 14, 0]])
  assert.deepEqual([c.state, c.action.kind, c.action.why], ['short', 'no', '還差 1 級、力量還差 5'])
  const r = W.card('gsCrag', st({ lv: 6 }, { str: 22, end: 14 })); assert.deepEqual([r.state, r.action.kind, r.action.why], ['ready', 'go', ''])
})
test('稀有技能：沒有球是封印；有球但條件不夠是還差；都到了才亮；升階要自己的球', () => {
  const s = { str: 30 }
  assert.equal(W.card('gsWave', st({ lv: 10 }, s)).state, 'sealed'); assert.match(W.card('gsWave', st({ lv: 10 }, s)).action.why, /^缺「破空巨刃」稀有天賦球 1 顆$/)
  assert.equal(W.card('gsWave', st({ lv: 9, orbS: { gsWave: 1 } }, s)).state, 'short'); assert.equal(W.card('gsWave', st({ lv: 10, orbS: { gsWave: 1 } }, s)).state, 'ready')
  const g = W.card('gsWave', st({ lv: 10, orb: 9, sk: ['gsWave'] }, s)); assert.equal(g.state, 'got'); assert.deepEqual(g.conds.map(q => [q.name, q.rare, q.ok]), [['稀有天賦球', true, false]])
})
test('升階：顯示升上去的傷害與冷卻；到頂寫已達最高階；附魔沒有升階', () => {
  const c = W.card('gsWave', st({ lv: 10, sk: ['gsWave'], skT: { gsWave: 2 }, orbS: { gsWave: 1 } }, { str: 30 }))
  assert.equal(c.action.text, '升到第 Ⅲ 階'); assert.equal(c.stats.find(q => q.k === 'cd').next, '12.6'); assert.ok(+c.stats[0].next > +c.stats[0].v); assert.deepEqual(c.ladder.map(q => q.on), [true, true, false])
  assert.equal(W.card('gsSweep', st({ sk: ['gsSweep'], skT: { gsSweep: 3 } })).action.text, '已達最高階')
  const e = W.card('enFire', st({ sk: ['enFire'] })); assert.deepEqual([e.max, e.action.text, e.ladder.length], [1, '已學會', 0])
})
test('還沒定案的規則，兩種都顯示得對：第一次學要不要球、法術要不要法杖', () => {
  const was = { ...R.RULE }, orbRow = () => W.card('gsSweep', st({ lv: 3 }, { str: 16 }))
  try {
    assert.equal(orbRow().conds.some(q => q.k === 'orb'), false); assert.equal(orbRow().action.n, 0)
    R.RULE.firstOrb = [1, 1]; assert.equal(orbRow().conds.at(-1).name, '基礎天賦球'); assert.equal(orbRow().action.why, '缺基礎天賦球 1 顆'); assert.equal(orbRow().state, 'short')
    assert.equal(W.card('fire', st()).tags[0], '法杖'); R.RULE.staffMagic = false; assert.deepEqual([W.card('fire', st()).tags[0], W.card('fire', st()).need], ['不限武器', ''])
  } finally { Object.assign(R.RULE, was) }
})
test('背襲同時寫正面與背後；鐵壁迎擊寫出加滿的上限；單手劍原有的稀有技放在稀有那層', () => {
  assert.equal(W.card('twBack', st({ lv: 10 })).stats[0].sub, '正面 40，背後 59'); assert.deepEqual([[], ['gsGuard']].map(sk => W.card('gsGuard', st({ lv: 8, sk, skT: { gsGuard: 3 } })).stats[0].sub), ['擋下的傷害另加，最多 32', '擋下的傷害另加，最多 42'])
  const c = W.card('judge', st({ lv: 7, orb: 5 })); assert.deepEqual([c.rare, c.state], [true, 'sealed']); assert.match(c.action.why, /審判|judge/)
})
test('拿錯武器、唯讀、還沒開放：各有說明，而且不能按', () => {
  assert.equal(W.card('twCross', st({ sk: ['twCross'] })).need, '需要雙刀'); assert.equal(W.card('heal', st({ sk: ['heal'] })).need, '')
  const s = [{ lv: 3 }, { str: 16 }]; assert.equal(W.card('gsSweep', st(...s, { readOnly: true })).action.kind, 'no')
  const c = W.card('gsSweep', st(...s, { live: () => false })); assert.deepEqual([c.action.kind, c.action.text, c.action.why], ['no', '即將開放', ''])
  assert.equal(W.firstPick([{ id: 'a', state: 'short', action: { kind: 'no' } }, { id: 'b', state: 'ready', action: { kind: 'go' } }]), 'b')
})
test('每一招都有圖示，新舊圖集的格子不重複；舊圖集順序和快捷列用的一致', () => {
  const pos = [...R.IDS, ...Object.keys(R.KEEP)].map(id => { const q = W.iconOf(id); assert.ok(q, id); return q.cls + q.pos }); assert.equal(new Set(pos).size, pos.length)
  const ids = Function('return ' + /const SK_ICONS=(\[[\s\S]*?\])/.exec(src)[1])(); ids.forEach((id, i) => assert.equal(W.iconOf(id).pos, (i / (ids.length - 1)) * 100 + '% 0', id))
})
test('新版預設啟用，開啟早於模組或模組失敗都只畫新版外框',()=>{
 const window={},skw={hidden:false}
 const open=Function('window','skw','skFrame',src.match(/window\.RC_SK020\?\?=true;/)[0]+src.match(/function skwRender\(\)\{[^}]*}/)[0]+';return skwRender')
 let frames=0
 const render=open(window,skw,()=>frames++)
 assert.equal(window.RC_SK020,true)
 render();render();assert.equal(frames,2)
 skw.hidden=true;render();assert.equal(frames,2)
 assert.equal(src.match(/legacySkillPreview/g).length,1)
 assert.match(src,/if\(!window\.__skw20\).*skFrame\(\)/)
})
test('舊角色兩套八格快捷列、點數、天賦球與已學技能在新版初始化後原樣保留',()=>{
 const before={lv:9,pts:13,orb:4,sk:['dash','fire','cleave'],xtra:{custom:9}},GROW=structuredClone(before),CB={}
 const data={rc_cid:'p',rc_hotbar_p:'[null,{"t":"sk","id":"dash"}]',rc_hotbar2_p:'[{"t":"it","id":"pot"},null,{"t":"sk","id":"fire"}]'}
 const init=Function('localStorage','LO','R','GROW','CB',src.slice(src.indexOf('const HB=[]'),src.indexOf('import(',src.indexOf('const HB=[]')))+src.slice(src.indexOf('function hbLoad'),src.indexOf('function hbSave'))+src.slice(src.indexOf(' const grow=()=>R.growView'),src.indexOf(' const commit=n=>'))+'sync();hbLoad();return HB')
 for(const on of [0,1]){
  const bar=init({getItem:k=>data[k]},{on},R,GROW,CB)
  const old=JSON.parse(on?data.rc_hotbar2_p:data.rc_hotbar_p)
  assert.deepEqual(bar,[...old,...Array(20-old.length).fill(null)])
  assert.deepEqual(GROW,before)
 }
})
// 接線的存檔部分直接拿正式程式跑：寫得進去才算學會，寫不進去整筆還原
test('遊戲接線：學會、升階寫進 rc_grow；存檔失敗時球、技能、階級都不動', () => {
  const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j) }
  const body = cut(' const grow=()=>R.growView(', ' const live=id=>'), GROW = { lv: 10, sk: ['cleave'], orb: 2, xtra: { 未來: 1, orbS: { gsWave: 1 } } }, CB = {}; let ok = true
  const { commit, grow } = Function('R', 'GROW', 'CB', 'growSave', body + 'return{commit,grow}')(R, GROW, CB, () => ok), stats = { ...five, str: 50, end: 50 }
  assert.ok(R.advance(grow(), stats, 'cleave', commit).ok); assert.ok(R.advance(grow(), stats, 'gsWave', commit).ok)
  assert.deepEqual([GROW.sk, GROW.orb, GROW.xtra, CB.skTier], [['cleave', 'gsWave'], 1, { 未來: 1, skT: { cleave: 2 } }, { cleave: 2 }])
  ok = false; const was = JSON.stringify(GROW); assert.equal(R.advance(grow(), stats, 'cleave', commit).failed, true); assert.equal(JSON.stringify(GROW), was); assert.deepEqual(CB.skTier, { cleave: 2 })
})
test('火球術 8 級起耗魔增加：之前先提醒，到了 8 級直接顯示新的數字', () => {
  R.RULE.tune = true
  try {
    const mp = lv => W.card('fire', st({ lv }, {}, { old: (id, t) => { const S = R.tuned(id, { mp: 16 }, lv); return { ...old(id, t), mp: S.mp, S } } })).stats.find(q => q.k === 'mp')
    assert.deepEqual([mp(6).v, mp(6).sub, mp(8).v, mp(8).sub], ['16', 'Lv 8 起 22', '22', ''])
  } finally { R.RULE.tune = false }
})
test('既有招調整的開關接到真的施放：關著一模一樣；開了只有那一次施放用新數字，共用的 SK 沒被改；火球 8 級起實扣 22', () => {
  const i = src.indexOf(' function tuneGrow()'), body = src.slice(i, src.indexOf('\n {const base=hbIcon', i)), fire = { mp: 16 }, reap = { mp: 14, arc: 2.356 }, SK = { fire, reap }, CB = { mp: 20 }, GROW = { lv: 8 }, D = { spellMul: 1.7375, v2: { int: 64 } }, seen = [], el = { classList: { toggle: (k, on) => seen.push(on) } }
  const api = Function('R', 'SK', 'CB', 'GROW', 'D', 'skEls', 'let trySkill=id=>{const S=SK[id];if(CB.mp<S.mp)return false;CB.mp-=S.mp;return S},stepSkBar=()=>{};' + body + ';return{cast:id=>trySkill(id),bar:()=>stepSkBar(),tuneGrow}')(R, SK, CB, GROW, D, [{ k: 'fire', el }])
  api.tuneGrow(); api.bar(); assert.equal(api.cast('fire'), fire); assert.deepEqual([CB.mp, D.spellMul, seen], [4, 1.7375, []])
  R.RULE.tune = true
  try {
    CB.mp = 21; api.bar(); assert.deepEqual(seen, [true]); assert.equal(api.cast('fire'), false); assert.equal(CB.mp, 21); CB.mp = 30; assert.equal(api.cast('fire').mp, 22); assert.equal(CB.mp, 8)
    GROW.lv = 7; CB.mp = 30; assert.equal(api.cast('fire').mp, 16); assert.equal(api.cast('reap').arc, 1.92); api.tuneGrow(); assert.equal(D.spellMul.toFixed(4), '1.5075')
    assert.equal(SK.fire, fire); assert.equal(SK.reap, reap); assert.deepEqual([fire, reap], [{ mp: 16 }, { mp: 14, arc: 2.356 }])
  } finally { R.RULE.tune = false }
})

test('新技能窗沿用實際裝備，兩套快捷列各寫自己的技能，不改手上那套', async () => {
  const { createLoadout } = await import('./weapon_swap.mjs')
  const data = new Map([['rc_cid', 'test'], ['rc_equip_test', JSON.stringify({ slot: ['gs', 'tw'], on: 0 })]])
  const store = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) }
  const loadout = createLoadout({ store, cid: 'test', owns: () => true })
  const links = src.slice(src.indexOf('const SW20='), src.indexOf('if(window.RC_SK020'))
  const put = src.slice(src.indexOf(' const swap=()=>SW20.arms()'), src.indexOf(' function old(id,t)'))
  const active = Array(20).fill(null)
  const api = Function('R', 'localStorage', 'HB', 'swapEdit', `
    let LO = null
    const window = {}, HB_N = HB.length, hbWhere = String
    ${links}
    ${put}
    return { attach(v) { LO = v }, put, swap: SW20.swapBar }
  `)(R, store, active, () => loadout.toggle())
  api.attach(loadout)
  api.put('twCross')
  assert.equal(JSON.parse(data.get('rc_hotbar2_test'))[0].id, 'twCross')
  api.swap()
  assert.equal(loadout.kind(), 'tw')
  api.put('gsSweep')
  assert.equal(JSON.parse(data.get('rc_hotbar_test'))[0].id, 'gsSweep')
  assert.equal(JSON.parse(data.get('rc_hotbar2_test'))[0].id, 'twCross')
  assert.ok(active.every(q => q === null))
})

test('獨特不分組、不顯示取得方式，五種武器看同一招', async t => {
  const {SENBA_ID:id,SENBA_SKILL:skill}=await import('./senba.mjs')
  const before=globalThis.document
  globalThis.document={getElementById:()=>true}
  t.after(()=>{if(before)globalThis.document=before;else delete globalThis.document})
  const root={classList:{add(){}},addEventListener(){},querySelector:()=>({})}
  for(const hand of ['sw','gs','tw','st','bo']){
    const extra=[{id,name:skill.name,desc:skill.desc,unique:true,tier:0,state:'locked',conds:[],tags:[],stats:[],action:{kind:'max',text:'需要專屬獨特天賦球'}}]
    W.createSkillWindow(root,{state:()=>({hand,extra,g:{orb:9}})}).open(id)
    assert.match(root.innerHTML,/data-tab="4">獨特/)
    assert.match(root.innerHTML,/需要專屬獨特天賦球/)
    assert.match(root.innerHTML,/獨特技能。12 隻紙鶴/)
    assert.doesNotMatch(root.innerHTML,/全服唯一|任務|稀有|基礎|等級|data-learn|data-sub/)
  }
})

test('技能圖集先載好：兩張都從樣式表讀網址，載不到下次可再試', async () => {
  const { warmArt } = await import('./skill_window.mjs')
  const kept = [globalThis.document, globalThis.getComputedStyle], got = [], left = []
  globalThis.document = { createElement: () => ({ remove() { left.pop() } }) }
  const root = { append: e => left.push(e) }
  try {
    globalThis.getComputedStyle = () => ({ backgroundImage: 'none' })
    assert.equal(await warmArt(root, async u => got.push(u)), null)
    left.length = 0
    globalThis.getComputedStyle = e => ({ backgroundImage: `url("/ui/${e.className.slice(-2)}.png?v=1")` })
    await warmArt(root, async u => got.push(u))
    assert.deepEqual(got, ['/ui/a1.png?v=1', '/ui/a2.png?v=1'])
    assert.equal(left.length, 0)
  } finally { [globalThis.document, globalThis.getComputedStyle] = kept }
})
