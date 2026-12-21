// 0.17 火焰附魔、冰霜附魔（開關技能）：combat.js 的 ENCHANT 區塊原文放進沙盒，配上假的戰鬥環境執行，測的是真正的程式碼。
// 涵蓋：開關、互斥切換、每秒扣魔、魔力剛好不足的邊界、倒下／換劍款式／拿礦鎬／忘掉技能、重新登入預設關閉、
//   火的增傷範圍、冰的疊霜凍結（失手、間隔、鎖定、菁英、連線跟隨端）、特效入口缺席時安全略過、快捷列與技能視窗的開啟狀態。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const SRC = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const BLOCK = SRC.slice(SRC.indexOf('// ===== ENCHANT BEGIN ====='), SRC.indexOf('// ===== ENCHANT END ====='))
assert.ok(BLOCK.length > 1000, '找不到 ENCHANT 區塊')

class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z } clone() { return new V3(this.x, this.y, this.z) } add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this } copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this } }
function el() {
  const cls = new Set()
  return { cls, dataset: {}, classList: { toggle(k, on) { if (on ?? !cls.has(k)) cls.add(k); else cls.delete(k) }, contains: k => cls.has(k) } }
}

// fx：'astra'＝有 setEnchantFX、'contact'＝只有 contactFX.setEnchant、'none'＝特效模組不存在
function load({ fx = 'astra', learned = ['enFire', 'enIce'], maxMp = 100, mp = 100, v2 = false } = {}) {
  const T = { fx: [], warn: [], moves: [], events: [], stag: [], netFreeze: [], hits: [], skillHits: [], baseTry: [], rendered: 0 }
  const D = { maxMp }
  const CB = { mp, dead: false, skCd: {}, stats: { hits: 0 }, cast: null, sword: { userData: {} } }
  const GROW = { lv: 10, sk: [...learned] }
  const SK = { cleave: { name: '重斬', mp: 14 }, kick: { name: '破勢踢', mp: 6 }, fire: { name: '火球術', mp: 16 } }
  const SK_B = ['wall', 'fire']
  const SKW_TABS = v2 ? [['劍技', ['cleave']], ['弓術', []], ['魔法', ['fire']], ['輔助', ['wall']], ['道具', null]] : [['劍技', ['cleave']], ['魔法', SK_B], ['道具', null]]
  const SKW2_META = { cleave: { t: '物理', lv: 1, req: {} } }
  const SKW2_PLAN = [[1, '快射'], [3, '火焰附魔'], [3, '冰霜附魔'], [3, '守護之光']]
  const win = { __mine: { MN: { on: false } } }
  const skw = { hidden: true, rows: {}, querySelector(q) { const k = /data-k="(\w+)"/.exec(q)?.[1]; return k ? (this.rows[k] ||= Object.assign(el(), { b: { html: '', querySelector: () => null, insertAdjacentHTML(_, h) { this.html += h } }, querySelector() { return this.b } })) : null } }
  const ctx = {
    D, CB, GROW, SK, SK_B, SKW_TABS, SK_UNLOCK: { cleave: 1 }, SK_KEYS: ['cleave', 'dash', 'kick', 'judge'], castCooldown: {}, CCMODE: false,
    skLocked: id => !GROW.sk.includes(id), skLvOk: id => GROW.lv >= (ctx.SK_UNLOCK[id] || 1), skillOpenHint: () => '按 K',
    dmgNum: (p, t, c) => T.warn.push(t), headPos: () => new V3(), showMove: n => T.moves.push(n), THREE: { Vector3: V3 },
    mobStagger: (m, s) => T.stag.push([m.id, s]),
    contactFX: fx === 'contact' ? { setEnchant: e => T.fx.push(e) } : null,
    window: win, skw, skEls: [],
    document: { createElement: () => ({}), head: { appendChild() {} } },
    dispatchEvent: e => T.events.push(e.detail), CustomEvent: class { constructor(n, o) { this.detail = { name: n, ...o.detail } } },
    trySkill: id => (T.baseTry.push(id), true),
    hitMob: (m, a) => { if (!a.miss) CB.stats.hits++; T.hits.push(a.dmg) },
    skillHit: (m, d, o) => T.skillHits.push(d),
    stepBuffs: () => {}, stepSkBar: () => {}, skwRender: () => { T.rendered++ }, skwDesc: k => 'base:' + k,
    console,
  }
  if (v2) Object.assign(ctx, { SKW2_META, SKW2_PLAN })
  if (fx === 'astra') ctx.setEnchantFX = e => T.fx.push(e)
  const names = Object.keys(ctx)
  const api = new Function('ctx', `let {${names.join(',')}}=ctx;\n${BLOCK}\nreturn {
    trySkill:(...a)=>trySkill(...a), hitMob:(...a)=>hitMob(...a), skillHit:(...a)=>skillHit(...a), stepBuffs:(...a)=>stepBuffs(...a),
    stepSkBar:(...a)=>stepSkBar(...a), skwRender:(...a)=>skwRender(...a), skwDesc:(...a)=>skwDesc(...a), EN, ENCH, drain:enchDrain }`)(ctx)
  const step = (sec, dt = 0.1) => { for (let t = 0; t < sec - 1e-9; t += dt) api.stepBuffs(Math.min(dt, sec - t)) }
  return { ...api, T, D, CB, GROW, SK, SK_B, SKW_TABS, SKW2_META, SKW2_PLAN, win, skw, ctx, step }
}

test('技能表：兩招登記為開關技能、解鎖等級 5／8，不進 SK_B（施放分流），舊版放在魔法頁', () => {
  const g = load()
  assert.equal(g.SK.enFire.toggle, 'fire')
  assert.equal(g.SK.enIce.toggle, 'ice')
  assert.equal(g.SK.enIce.rare, 1)
  assert.equal(g.ctx.SK_UNLOCK.enFire, 5)
  assert.equal(g.ctx.SK_UNLOCK.enIce, 8)
  assert.deepEqual(g.SK_B, ['wall', 'fire'])
  assert.deepEqual(g.SKW_TABS[1][1], ['wall', 'fire', 'enFire', 'enIce'])
  assert.equal(g.SK.enFire.mp, 3)
})

test('新版技能視窗（SKW2）：放在輔助頁、補上條件，移除提案中的同名兩列', () => {
  const g = load({ v2: true })
  assert.deepEqual(g.SKW_TABS[3][1], ['wall', 'enFire', 'enIce'])
  assert.deepEqual(g.SKW_TABS[2][1], ['fire'])
  assert.deepEqual(g.SKW2_META.enFire, { t: '附魔', el: '火', lv: 5, req: { int: 14, str: 10 } })
  assert.deepEqual(g.SKW2_META.enIce, { t: '附魔', el: '冰', lv: 8, req: { int: 20, str: 14 }, rare: 1 })
  assert.deepEqual(g.SKW2_PLAN.map(r => r[1]), ['快射', '守護之光'])
})

test('按一次開、再按一次關；開啟先扣第一秒，關閉不扣、不受冷卻限制', () => {
  const g = load({ mp: 50 })
  assert.equal(g.trySkill('enFire'), true)
  assert.equal(g.EN.on, 'fire')
  assert.equal(g.CB.mp, 47)
  assert.deepEqual(g.T.fx, ['fire'])
  assert.deepEqual(g.T.moves, ['火焰附魔'])
  assert.equal(g.T.events.at(-1).element, 'fire')
  assert.equal(g.trySkill('enFire'), true) // 冷卻中也能關
  assert.equal(g.EN.on, null)
  assert.equal(g.CB.mp, 47)
  assert.deepEqual(g.T.fx, ['fire', null])
  assert.equal(g.T.events.at(-1).why, 'manual')
  assert.deepEqual(g.T.baseTry, [], '開關技能不走一般施放')
  assert.equal(g.trySkill('cleave'), true)
  assert.deepEqual(g.T.baseTry, ['cleave'], '其他技能照舊')
})

test('開啟後 1 秒內不能再開（冷卻提示與一般技能相同），過了冷卻可以再開', () => {
  const g = load()
  g.trySkill('enFire'); g.trySkill('enFire')
  assert.equal(g.trySkill('enFire'), false)
  assert.equal(g.T.warn.at(-1), '冷卻中')
  assert.equal(g.ctx.castCooldown.enFire, 1)
  g.CB.skCd.enFire = 0
  assert.equal(g.trySkill('enFire'), true)
})

test('互斥：火開著時開冰＝直接換成冰（特效端做熄滅轉場），扣冰的第一秒；兩種不會同時開', () => {
  const g = load({ mp: 60 })
  g.trySkill('enFire')
  g.trySkill('enIce')
  assert.equal(g.EN.on, 'ice')
  assert.equal(g.CB.mp, 60 - 3 - 4)
  assert.deepEqual(g.T.fx, ['fire', 'ice'], '中間不先送 null，轉場交給特效端一次完成')
  assert.equal(g.T.events.at(-1).from, 'fire')
  assert.equal(g.T.events.at(-1).why, 'swap')
  g.trySkill('enFire') // 冰開著時開火：冷卻已過（火的冷卻在 1 秒後）
  assert.equal(g.EN.on, 'ice', '火還在冷卻')
  g.CB.skCd.enFire = 0
  g.trySkill('enFire')
  assert.equal(g.EN.on, 'fire')
})

test('每秒扣魔：之後每滿 1 秒扣一次，扣的是魔力上限的 3%／4%（至少 3／4 點，取整）', () => {
  const g = load({ maxMp: 100, mp: 50 })
  g.trySkill('enFire')
  g.step(0.95)
  assert.equal(g.CB.mp, 47)
  g.step(0.1)
  assert.equal(g.CB.mp, 44)
  g.step(2)
  assert.equal(g.CB.mp, 38)
  g.D.maxMp = 200 // 升級或加智力：下一秒起照新上限
  g.step(1)
  assert.equal(g.CB.mp, 32)
  assert.equal(g.drain('fire'), 6)
  assert.equal(g.drain('ice'), 8)
  g.D.maxMp = 60
  assert.equal(g.drain('fire'), 3)
  assert.equal(g.drain('ice'), 4)
  const h = load({ maxMp: 100, mp: 100 })
  h.trySkill('enFire')
  h.stepBuffs(3.5) // 背景分頁一次跳 3.5 秒：補扣 3 次
  assert.equal(h.CB.mp, 100 - 3 - 9)
})

test('自然回魔追不上：任何魔力上限下每秒淨減（回魔＝上限 ÷ 75）', () => {
  const g = load()
  for (const maxMp of [80, 128, 161, 227, 400, 900]) {
    g.D.maxMp = maxMp
    for (const el of ['fire', 'ice']) assert.ok(g.drain(el) > maxMp / 75 + 0.5, el + ' ' + maxMp)
  }
})

test('魔力剛好不足的邊界：剛好等於一秒的量可以開、少一點不行；剛好扣到 0 仍開著，下一秒扣不起才解除並提示', () => {
  const g = load({ mp: 2.99 })
  assert.equal(g.trySkill('enFire'), false)
  assert.equal(g.T.warn.at(-1), '魔力不足')
  assert.equal(g.EN.on, null)
  assert.deepEqual(g.T.fx, [])
  g.CB.mp = 3
  assert.equal(g.trySkill('enFire'), true)
  assert.equal(g.CB.mp, 0)
  g.CB.mp = 3 // 這一秒剛好回到 3
  g.step(1)
  assert.equal(g.EN.on, 'fire')
  assert.equal(g.CB.mp, 0)
  g.CB.mp = 2.999
  g.step(1)
  assert.equal(g.EN.on, null)
  assert.equal(g.CB.mp, 2.999, '扣不起就不扣')
  assert.equal(g.T.warn.at(-1), '魔力不足，附魔已解除')
  assert.equal(g.T.events.at(-1).why, 'mp')
  assert.deepEqual(g.T.fx, ['fire', null])
})

test('倒下：自動解除（不提示），倒下時按不開', () => {
  const g = load()
  g.trySkill('enIce')
  g.CB.dead = true
  g.step(0.1)
  assert.equal(g.EN.on, null)
  assert.equal(g.T.events.at(-1).why, 'dead')
  assert.ok(!g.T.warn.includes('魔力不足，附魔已解除'))
  assert.equal(g.trySkill('enIce'), false)
})

test('換劍款式（同為單手劍）不解除；拿出礦鎬或開始敲礦時解除並提示，敲礦中按不開', () => {
  const g = load()
  g.trySkill('enFire')
  g.CB.sword = { userData: {} } // 換款式：劍的物件換新
  g.step(0.5)
  assert.equal(g.EN.on, 'fire')
  assert.deepEqual(g.T.fx, ['fire'], '換款式不重送特效，特效端每幀照 cb.sword 重新取樣')
  g.win.__mine.MN.on = true
  g.step(0.1)
  assert.equal(g.EN.on, null)
  assert.equal(g.T.warn.at(-1), '拿出礦鎬，附魔已解除')
  g.CB.skCd = {}
  assert.equal(g.trySkill('enFire'), false)
  assert.equal(g.T.warn.at(-1), '敲礦中不能附魔')
  g.win.__mine.MN.on = false
  g.CB.sword.userData.pick = 1 // 敲完礦鎬還拿在手上
  assert.equal(g.trySkill('enFire'), false)
  g.CB.sword.userData.pick = 0
  assert.equal(g.trySkill('enFire'), true)
})

test('技能被移除（換角、重設）時解除；未學會按下去提示學習方式，Lv 不夠提示等級', () => {
  const g = load()
  g.trySkill('enIce')
  g.GROW.sk = ['enFire']
  g.step(0.1)
  assert.equal(g.EN.on, null)
  assert.equal(g.T.events.at(-1).why, 'lost')
  assert.equal(g.trySkill('enIce'), false)
  assert.equal(g.T.warn.at(-1), '尚未學會（按 K）')
  g.GROW.lv = 3
  g.trySkill('enIce')
  assert.equal(g.T.warn.at(-1), 'Lv.8 才能學')
})

test('重新登入預設關閉：區塊不寫存檔，新開的遊戲一律關閉', () => {
  assert.doesNotMatch(BLOCK, /localStorage|growSave|growWrite|progressStore/)
  const g = load()
  g.trySkill('enFire')
  const again = load()
  assert.equal(again.EN.on, null)
})

test('火：普攻與劍技（破勢踢、法術、飛刃除外）傷害 ×1.15，關閉時不變', () => {
  const g = load()
  const m = { cb: { st: 'roam' } }
  g.hitMob(m, { dmg: 20, A: {} })
  g.trySkill('enFire')
  g.hitMob(m, { dmg: 20, A: {} })
  g.CB.cast = { id: 'cleave' }
  g.skillHit(m, 54, {})
  g.skillHit(m, 34, { kind: 'fire', magic: {} })
  g.CB.cast = { id: 'kick' }
  g.skillHit(m, 8, {})
  g.CB.cast = null
  g.skillHit(m, 27, { kind: 'blade' })
  assert.deepEqual(g.T.hits, [20, 23])
  assert.deepEqual(g.T.skillHits.map(x => +x.toFixed(2)), [62.1, 34, 8, 27])
})

test('冰：普攻命中疊霜，4 秒內累積 4 層凍結 1 秒；之後 8 秒不疊；失手不算；隔太久從頭算', () => {
  const g = load()
  g.trySkill('enIce')
  const m = { id: 'boar', g: { position: new V3() }, cb: { st: 'roam' } }
  const hit = (miss = false) => g.hitMob(m, { dmg: 10, A: {}, miss })
  hit(); hit(); hit(true); hit()
  assert.deepEqual(g.T.stag, [])
  assert.equal(m.cb.enchFrost.n, 3)
  g.step(1); hit()
  assert.deepEqual(g.T.stag, [['boar', 1]])
  assert.ok(g.T.warn.includes('凍結'))
  assert.deepEqual(g.T.hits, [10, 10, 10, 10, 10], '冰不加傷害')
  for (let i = 0; i < 4; i++) hit()
  assert.equal(g.T.stag.length, 1, '8 秒內不再疊')
  g.step(8.1)
  hit(); hit()
  g.step(4.2) // 超過 4 秒沒打中：重來
  hit(); hit(); hit()
  assert.equal(g.T.stag.length, 1)
  hit()
  assert.equal(g.T.stag.length, 2)
  g.CB.cast = { id: 'cleave' }
  g.skillHit(m, 54, {})
  assert.equal(m.cb.enchFrost.n, 0, '劍技不疊霜（原設計「普攻帶冰屬性」）')
})

test('冰：菁英凍結 0.5 秒；別人主控的野獸改送 freeze 事件，本機不直接僵直；死掉的不凍', () => {
  const g = load()
  g.trySkill('enIce')
  const boss = { id: 'lynx', g: { position: new V3() }, cb: { st: 'roam', elite: 1 } }
  for (let i = 0; i < 4; i++) g.hitMob(boss, { dmg: 10, A: {} })
  assert.deepEqual(g.T.stag, [['lynx', 0.5]])
  const wolf = { id: 'w', g: { position: new V3() }, cb: { st: 'roam' }, net: { follow: true, freeze: s => g.T.netFreeze.push(s) } }
  for (let i = 0; i < 4; i++) g.hitMob(wolf, { dmg: 10, A: {} })
  assert.deepEqual(g.T.netFreeze, [1])
  assert.equal(g.T.stag.length, 1)
  const dead = { id: 'd', g: { position: new V3() }, cb: { st: 'dead' } }
  for (let i = 0; i < 4; i++) g.hitMob(dead, { dmg: 10, A: {} })
  assert.equal(g.T.stag.length, 1)
})

test('特效入口：有 setEnchantFX 就用；沒有就退回 contactFX.setEnchant；兩個都沒有也照常運作', () => {
  for (const fx of ['astra', 'contact', 'none']) {
    const g = load({ fx })
    assert.equal(g.trySkill('enFire'), true)
    g.trySkill('enIce')
    g.CB.mp = 0
    g.step(1.1)
    assert.equal(g.EN.on, null, fx)
    assert.deepEqual(g.T.fx, fx === 'none' ? [] : ['fire', 'ice', null], fx)
  }
})

test('快捷列：開啟中的格子亮框（ench-on＋元素），開啟中不因魔力低變暗；關閉時魔力不夠一秒才變暗', () => {
  const g = load({ mp: 10 })
  const fire = { el: el(), k: 'enFire' }, ice = { el: el(), k: 'enIce' }, cleave = { el: el(), k: 'cleave' }
  g.ctx.skEls.push(fire, ice, cleave)
  g.trySkill('enFire')
  g.CB.mp = 1
  g.stepSkBar()
  assert.ok(fire.el.cls.has('ench-on'))
  assert.equal(fire.el.dataset.ench, 'fire')
  assert.ok(!fire.el.cls.has('nomp'))
  assert.ok(!ice.el.cls.has('ench-on'))
  assert.ok(ice.el.cls.has('nomp'))
  assert.equal(cleave.el.cls.size, 0)
  g.trySkill('enFire')
  g.stepSkBar()
  assert.ok(!fire.el.cls.has('ench-on'))
  assert.ok(fire.el.cls.has('nomp'))
})

test('技能視窗：開啟中的那列加框與「開啟中」標籤，狀態一變就重畫；說明寫出每秒魔力', () => {
  const g = load()
  g.skw.hidden = false
  g.trySkill('enIce')
  assert.ok(g.T.rendered >= 1)
  g.skwRender()
  assert.ok(g.skw.rows.enIce.cls.has('ench-on'))
  assert.match(g.skw.rows.enIce.b.html, /開啟中/)
  assert.ok(!g.skw.rows.enFire.cls.has('ench-on'))
  assert.match(g.skwDesc('enIce'), /每秒魔力 4（魔力上限 4%）/)
  assert.match(g.skwDesc('enFire'), /傷害 \+15%/)
  assert.equal(g.skwDesc('cleave'), 'base:cleave')
})
