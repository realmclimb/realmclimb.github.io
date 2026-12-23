import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KINDS, EXTRA, NEED, PRICE, lacks, canBlock, canShield, barKey, seedBar, createLoadout, createSwap, recovering, SWAP, MID } from './weapon_swap.mjs'
import { createInventory } from './inventory.mjs'
import { accepts, collect, mergeProgress, progressOf } from '../../mp/progress.mjs'
import { createInput } from './input.mjs'
import { swordStyle } from './sword_styles.mjs'

class Store {
  constructor(o = {}) { this.m = new Map(Object.entries(o)) }
  get length() { return this.m.size }
  key(i) { return [...this.m.keys()][i] ?? null }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null }
  setItem(k, v) { if (this.full) throw Error('滿了'); this.m.set(k, String(v)) }
  removeItem(k) { this.m.delete(k) }
}
const pair = (store, own = ['gs', 'tw'], more = {}) => createLoadout({ store, cid: 'a', owns: (k) => own.includes(k), ...more })
const bar = (...a) => JSON.stringify(Array.from({ length: 20 }, (_, i) => a[i] || null))
const SK = (id) => ({ t: 'sk', id }), IT = (id) => ({ t: 'it', id })

test('舊存檔：劍在主武器、副武器空著，什麼都沒寫', () => {
  const s = new Store({ rc_hotbar_a: bar(SK('cleave')) }), l = pair(s)
  assert.deepEqual([l.slot, l.on, l.kind(), l.other()], [['sw', ''], 0, 'sw', '']); assert.equal(s.length, 1)
  assert.equal(l.toggle(), false); assert.equal(l.on, 0)
})
test('兩格不能放同一把：放另一格那把就對調；沒有的、還沒做好的放不進去；主武器不能空', () => {
  const s = new Store(), l = pair(s)
  assert.ok(l.put(1, 'gs')); assert.deepEqual(l.slot, ['sw', 'gs'])
  assert.ok(l.put(0, 'gs')); assert.deepEqual(l.slot, ['gs', 'sw'])
  assert.equal(l.put(0, ''), false); assert.equal(l.put(1, 'bo'), false); assert.equal(l.put(1, '亂寫'), false)
  assert.equal(pair(new Store(), []).put(1, 'gs'), false)
  assert.equal(pair(new Store()).put(1, 'sw'), false)   // 只有一把，對調會變成主武器空著
  assert.ok(l.put(1, 'tw')); assert.deepEqual(l.slot, ['gs', 'tw'])
  assert.deepEqual(pair(s).slot, ['gs', 'tw'])
})
test('手上拿副武器時把它拿下，手上回到主武器', () => {
  const l = pair(new Store()); l.put(1, 'gs'); l.toggle(); assert.equal(l.kind(), 'gs')
  assert.ok(l.put(1, '')); assert.deepEqual([l.kind(), l.on], ['sw', 0])
})
test('壞掉、被改過的裝備紀錄：回到安全的組合，不會手上沒東西', () => {
  for (const v of ['{', '[]', '{"slot":["gs","gs"],"on":1}', '{"slot":["bo","st"],"on":1}', '{"slot":["","gs"],"on":7}', '{"slot":[{},null]}', '{"slot":["constructor","__proto__"],"on":1}']) {
    const l = pair(new Store({ rc_equip_a: v })); assert.ok(KINDS[l.kind()], v); assert.notEqual(l.slot[0], l.slot[1])
  }
  assert.deepEqual(pair(new Store({ rc_equip_a: '{"slot":["sw","gs"],"on":1}' }), []).slot, ['sw', ''])   // 沒有這把了
})
test('第二套快捷列：第一次只抄道具到同樣格子，主武器那套一個字都不動；之後兩套互不影響', () => {
  const main = bar(SK('cleave'), IT('potion'), null, IT('qpot'), SK('fire')), s = new Store({ rc_hotbar_a: main }), l = pair(s)
  l.put(1, 'gs')
  assert.equal(s.getItem('rc_hotbar_a'), main); assert.equal(s.getItem('rc_hotbar2_a'), bar(null, IT('potion'), null, IT('qpot')))
  s.setItem('rc_hotbar2_a', bar(SK('heal'))); l.put(1, 'tw'); l.put(1, ''); l.put(1, 'gs')
  assert.equal(s.getItem('rc_hotbar2_a'), bar(SK('heal')))
  assert.equal(barKey('a', 0), 'rc_hotbar_a'); assert.equal(barKey('a', 1), 'rc_hotbar2_a')
  const odd = new Store({ rc_hotbar_a: '壞的' }); assert.ok(seedBar(odd, 'a')); assert.equal(odd.getItem('rc_hotbar2_a'), bar())
})
test('存不進去：裝備不變；戰鬥中換手照樣換', () => {
  const s = new Store(), l = pair(s); l.put(1, 'gs'); s.full = true
  assert.equal(l.put(1, 'tw'), false); assert.deepEqual(l.slot, ['sw', 'gs'])
  assert.ok(l.toggle()); assert.equal(l.kind(), 'gs')
})

test('換手：中點才換、0.35 秒換完、連按不重來；武器收在背上時只換背上那把', () => {
  let n = 0; const w = createSwap(() => n++)
  assert.ok(w.start(true)); assert.equal(w.start(true), false)
  let last = null, t = 0, lo = 1
  while (w.on) { last = w.step(1 / 60); t += 1 / 60; lo = Math.min(lo, last.p); assert.equal(n, t >= MID - 1e-9 ? 1 : 0); if (w.on) assert.equal(w.start(true), false) }
  assert.deepEqual([n, last.p, last.end], [1, 1, true]); assert.ok(lo < .15 && t < SWAP + .02)
  w.start(false); while (w.on) assert.equal(w.step(1 / 30).p, 0); assert.equal(n, 2)
})
test('換到一半被打斷：武器一定完整在手上或背上，只算換了一次或沒換', () => {
  for (const drawn of [true, false]) for (let stop = 0; stop <= SWAP; stop += .01) {
    let n = 0; const w = createSwap(() => n++); w.start(drawn)
    for (let t = 0; t < stop && w.on; t += .01) w.step(.01)
    if (w.on) assert.equal(w.stop(), drawn ? 1 : 0)
    assert.ok(n <= 1); assert.equal(w.on, false); assert.equal(w.stop(), null); assert.ok(w.start(drawn))
  }
  let n = 0; const w = createSwap(() => n++); w.start(true); assert.deepEqual(w.step(2), { p: 1, end: true }); assert.equal(n, 1)   // 卡住很久的一格
})
test('拔到一半、收到一半時換手：從現在的位置接著收，不會先彈回手上', () => {
  for (const p of [.05, .5, .9]) { const w = createSwap(() => {}); w.start(true, p); let was = p; while (w.on) { const s = w.step(1 / 120); if (w.done) break; assert.ok(s.p <= was + 1e-9, `${p} → ${s.p}`); was = s.p } while (w.on) was = w.step(1 / 120).p; assert.equal(was, 1) }
})
test('出招：命中前不能換，命中後過了收招一半才能換', () => {
  const a = { hit: .2, dur: .6, done: false, t: .5 }
  assert.equal(recovering(a), false); a.done = true; a.t = .3; assert.equal(recovering(a), false); a.t = .41; assert.equal(recovering(a), true); assert.equal(recovering(null), false)
})

test('劍技要單手劍，法術與防身不限；五種武器都能格擋', () => {
  assert.equal(lacks('cleave', 'gs'), '需要單手劍'); assert.equal(lacks('cleave', 'sw'), ''); for (const id of ['fire', 'missile', 'heal', 'wall', 'warcry', 'blink', 'thousand_cranes']) assert.equal(lacks(id, 'gs'), '')
  for (const k in KINDS) assert.ok(canBlock(k), k)
  for (const k in KINDS) assert.equal(canShield(k), k === 'sw', k)   // 盾只能配單手劍
  const src = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'); for (const id in NEED) assert.match(src, new RegExp('\\b' + id + ':\\{t:\'物理\''))
})

const inv = (store, hand = () => 'sw', o = {}) => createInventory({ store, key: 'rc_inv_a', hand, ...o })
test('四種基礎武器同一個價，和青鋼劍一樣；傷害加成是零', () => {
  assert.equal(PRICE, 60); for (const k of EXTRA) { assert.equal(KINDS[k].price, swordStyle('steel').price); assert.equal(KINDS[k].base, 0) }
})
test('買武器：扣錢和拿到在同一次寫入；只能買一把、錢不夠或製作中不能買；重開還在', () => {
  const s = new Store({ rc_inv_a: JSON.stringify({ v: 2, gold: PRICE * 2 + 5, inv: {} }) }); let writes = 0; const set = s.setItem.bind(s); s.setItem = (k, v) => { writes++; set(k, v) }
  const i = inv(s); writes = 0
  assert.ok(i.buyWeapon('gs')); assert.equal(writes, 1); assert.equal(i.P.gold, PRICE + 5); assert.ok(i.ownsKind('gs'))
  assert.equal(i.buyWeapon('gs'), false); assert.equal(i.buyWeapon('bo'), false); assert.ok(i.buyWeapon('tw')); assert.equal(i.buyWeapon('st'), false); assert.equal(i.P.gold, 5)
  const again = inv(s); assert.deepEqual(EXTRA.filter((k) => again.ownsKind(k)), ['gs', 'tw']); assert.deepEqual(again.P.swords, [])
  assert.equal(inv(new Store({ rc_inv_a: JSON.stringify({ v: 2, gold: PRICE - 1, inv: {} }) })).buyWeapon('gs'), false)
})
test('傷害照手上那把：換手就換成那把的整備，換回來還在；劍的款式不變', () => {
  let hand = 'sw'
  const s = new Store({ rc_inv_a: JSON.stringify({ v: 2, gold: 9, inv: {}, swords: ['copper'], style: 'copper', h6: { w: [[0, 0, 0, 0, 0], [2, 2, 0, 0, 0], [8, 0, 0, 0, 0]], td: 0, ck: 0 } }) })
  const i = inv(s, () => hand), sword = i.gear.dmg
  assert.ok(sword > 1.18); hand = 'gs'; i.handChanged(); assert.equal(i.gear.dmg, 1); assert.equal(i.weapon().name, '雙手劍'); assert.equal(i.weapon('copper').t, 2)
  hand = 'sw'; i.handChanged(); assert.equal(i.gear.dmg, sword); assert.equal(i.P.style, 'copper')
})

test('雲端存檔：兩個新鍵都跟著角色走，別的角色的不收；兩台各改各的照原規則', () => {
  for (const k of ['rc_equip_a', 'rc_hotbar2_a']) { assert.ok(accepts(k, 'a')); assert.ok(!accepts(k, 'b')) }
  const s = new Store({ rc_cid: 'a', rc_grow: '1', rc_hotbar_a: 'x', rc_hotbar2_a: 'y', rc_hotbar2_b: '別人的', rc_equip_a: 'z', rc_equip_b: '別人的' }), ls = collect(s)
  assert.deepEqual(Object.keys(ls).filter((k) => /_(a|b)$/.test(k)).sort(), ['rc_equip_a', 'rc_hotbar2_a', 'rc_hotbar_a'])
  assert.deepEqual(progressOf({ cid: 'a', ls: { ...ls, rc_hotbar2_b: '別人的' } }), ls)
  const base = { ...ls, rc_inv_a: '背包' }
  assert.deepEqual(mergeProgress(base, { ...base, rc_hotbar2_a: '新', rc_equip_a: '新' }, { ...base, rc_inv_a: '多十金' }), { ...base, rc_hotbar2_a: '新', rc_equip_a: '新', rc_inv_a: '多十金' })
  assert.equal(mergeProgress(base, { ...base, rc_hotbar2_a: '甲' }, { ...base, rc_hotbar2_a: '乙' }), null)
})
test('切換鍵預設 X；已經把 X 給別的動作的玩家不受影響', () => {
  const store = (v) => ({ getItem: () => v, setItem() {} })
  assert.equal(createInput(store(null)).action('KeyX'), 'swap')
  const first = createInput(store(null)), all = {}
  for (const id of ['forward', 'back', 'left', 'right', 'sprint', 'jump', 'dodge', 'attack', 'heavy', 'guard', 'lock', 'nextTarget', 'interact', 'map', 'journal', 'char', 'bag', 'heal', 'skills', 'equip', 'party', 'view', 'menu']) all[id] = [first.code(id, 0), first.code(id, 1)]
  all.heal = ['KeyX', null]; const mine = createInput(store(JSON.stringify({ ...all, u: 1 })))
  assert.equal(mine.action('KeyX'), 'heal'); assert.equal(mine.code('swap', 0), null)
})
test('驗收角色：五種武器都裝得上，買東西照原本規則；一般玩家裝不了還沒開賣的', () => {
  const save = () => new Store({ rc_inv_qa: JSON.stringify({ v: 2, gold: 999, inv: {}, swords: ['steel', 'copper'], style: 'steel', h6: { w: [0, 1, 2, 8, 9, 10, 11].map((n) => [n, 0, 0, 0, 0]), td: 0, ck: 0 } }), rc_equip_qa: JSON.stringify({ v: 1, slot: ['st', 'bo'], on: 0 }) })
  const open = (s) => { const i = createInventory({ store: s, key: 'rc_inv_qa' }); return { i, arms: createLoadout({ store: s, cid: 'qa', owns: (k) => i.ownsKind(k) }) } }
  const plain = open(save()); assert.deepEqual(plain.arms.slot, ['sw', '']); assert.equal(plain.arms.put(1, 'bo'), false)
  globalThis.RC_QA = true
  try {
    const { i, arms } = open(save()); assert.deepEqual(EXTRA.filter((k) => i.ownsKind(k)), EXTRA); assert.deepEqual(arms.slot, ['st', 'bo'])
    for (const k of ['gs', 'tw', 'bo', 'st', 'sw']) { assert.ok(arms.put(0, k)); assert.equal(arms.kind(), k) }
    assert.equal(i.buyWeapon('bo'), false)
  } finally { delete globalThis.RC_QA }
})
test('出招間隔只算在出招那把：同一把要等一秒，換手或換到一半按另一把的技能不用等；每招自己的冷卻照算', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  const head = src.slice(src.indexOf('function trySkill('), src.indexOf(' CB.atk=null;', src.indexOf('function trySkill(')))
  let next = 'sw'; const CB = { skCd: {}, gcd: 0.6, gcdHand: 'sw', mp: 99 }, went = []
  const tryIt = Function('CB,SK,skLocked,canAct,WS,nextKind,dmgNum,headPos,waitBlade', head + '}\nreturn trySkill')(CB, { fire: { mp: 1 }, heal: { mp: 1 }, cleave: { mp: 1 } }, () => false, () => true, { lacks }, () => next, () => {}, () => 0, (id) => went.push(id))
  assert.equal(tryIt('fire'), false); assert.deepEqual(went, [])
  next = 'gs'; assert.equal(tryIt('fire'), true)                                 // 換到一半：照換完那把算
  CB.skCd.heal = 3; assert.equal(tryIt('heal'), false); assert.equal(tryIt('cleave'), false); assert.deepEqual(went, ['fire'])
  assert.match(src, /CB\.gcd=GCD;CB\.gcdHand=handKind\(\)/)
})
test('驗收存檔（weapon_save.json）：五種武器都有、裝了兩把、一般技能全學會，兩套快捷列只放學會的', () => {
  const d = JSON.parse(readFileSync(new URL('../test/smoke/weapon_save.json', import.meta.url), 'utf8')), s = new Store(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])))
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), all = [...html.match(/const SK_UNLOCK=\{([^}]+)\}/)[1].matchAll(/(\w+):/g)].map((m) => m[1]).filter((k) => k !== 'thousand_cranes')   // 〈千羽迴信〉全服唯一，不放
  assert.deepEqual([...d.rc_grow.sk].sort(), [...all, 'enFire', 'enIce'].sort())
  globalThis.RC_QA = true
  try {
    const i = createInventory({ store: s, key: 'rc_inv_qa' }), arms = createLoadout({ store: s, cid: 'qa', owns: (k) => i.ownsKind(k) })
    assert.deepEqual(EXTRA.filter((k) => i.ownsKind(k)), EXTRA); assert.deepEqual(i.P.swords, ['steel', 'copper']); assert.deepEqual(arms.slot, ['sw', 'gs'])
  } finally { delete globalThis.RC_QA }
  for (const k of ['rc_hotbar_qa', 'rc_hotbar2_qa']) { assert.equal(d[k].length, 20); for (const q of d[k]) if (q?.t === 'sk') assert.ok(d.rc_grow.sk.includes(q.id), q.id) }
  for (const q of d.rc_hotbar2_qa) if (q?.t === 'sk') assert.equal(lacks(q.id, 'gs'), '')
})
test('另一把武器先載好：換了武器或換了性別都要重載，換手那一格才不會先閃出單手劍', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), at = html.indexOf("const sx=CCH?.api.S?.sex==='f'"), line = html.slice(at, html.indexOf('}}', at) + 1)
  const S = { sex: 'm' }, got = [], step = Function('CCH', 'weaponTrial', 'let trialPre="";return o=>{' + line + '}')({ api: { S } }, { preload: (k, s) => got.push(k + s) })
  for (const [o, s] of [['gs', 'm'], ['gs', 'm'], ['gs', 'f'], ['sw', 'f'], ['tw', 'f'], ['', 'f']]) { S.sex = s; step(o) }
  assert.deepEqual(got, ['gsm', 'gsf', 'twf'])
})
test('握拳手形同一把只解一次：換來換去不重解；先解另一把不動身上穿的；最多留兩把；身體換了就作廢', async () => {
  const { gripStore } = await import('../animation/weapon_trial.mjs')
  let live = 0, solved = []
  const geo = () => ({ dispose() { this.gone = true; live-- } }), quat = () => ({ v: 0, clone() { return { v: this.v } }, copy(q) { this.v = q.v } })
  const person = () => {
    const bones = ['Spine2', 'RightHandIndex1'].map((n) => ({ isBone: true, name: 'mixamorig' + n, quaternion: quat() })), mesh = { name: 'Mesh_0', skeleton: {}, geometry: geo() }
    return { mesh, bones, traverse: (f) => [mesh, ...bones].forEach(f), getObjectByName: () => mesh }
  }
  const g = gripStore((T, root, b, sex, kind, body) => { solved.push(kind); body.geometry = geo(); live++; b.RightHandIndex1.quaternion.v = 9; if (kind === 'bad') throw Error('x'); return kind })
  const a = person(), base = a.mesh.geometry, use = (k) => { a.mesh.geometry = base; const m = g.get(null, a, 'm', k); assert.equal(a.mesh.geometry, base); a.mesh.geometry = m.geometry; return m }
  const gs = use('gs'); g.warm(null, a, 'm', 'tw')
  assert.equal(a.mesh.geometry, gs.geometry); assert.equal(a.bones[1].quaternion.v, 0)      // 手上那把照樣穿著，手指骨也還原
  for (const k of ['tw', 'gs', 'tw', 'gs']) use(k)
  assert.deepEqual(solved, ['gs', 'tw']); assert.equal(use('gs'), gs)
  g.warm(null, a, 'm', 'st'); assert.deepEqual([g.has('gs'), g.has('tw'), g.has('st'), live, !!gs.geometry.gone], [true, false, true, 2, false])      // 正穿著的不會被清掉
  a.mesh.geometry = base; assert.throws(() => g.get(null, a, 'm', 'bad')); assert.equal(a.mesh.geometry, base); assert.equal(live, 2)
  const b = person(); g.get(null, b, 'f', 'gs'); assert.equal(live, 1); assert.equal(solved.at(-1), 'gs')
  g.dispose(); assert.equal(live, 0)
})
