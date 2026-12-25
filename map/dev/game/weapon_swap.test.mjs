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
/* 真的戰鬥程式：換手、出招判斷、每格倒數三段接起來跑，畫面與動作換成假的 */
function duel() {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8'), part = (a, b) => { const i = src.indexOf(a); assert.ok(i >= 0, a); return src.slice(i, src.indexOf(b, i)) }
  const said = [], cast = []; let kind = 0, wait = ''
  const CB = { mp: 99, st: 99, engagedT: 9, stun: 0, skCd: {} }, slot = ['gs', 'tw']
  const LO = { kind: () => slot[kind], other: () => slot[1 - kind], toggle: () => { kind = 1 - kind }, get on() { return kind } }
  const f = Function('CB', 'WS', 'LOx', 'dmgNum', 'said', 'cast', 'weaponTrial', 'SK', `const window={},P={},DRINK={u:0},CINE={t:1,dur:0},QUI={busy:false},DRAW_GRIP=.4,GCD=1,CL=Math.max;let bladeState={p:1,dir:0,request:''},LO=LOx,swapBuf=0,swapWant='',swapEl={classList:{toggle:(k,v)=>{lit=v}}},lit=false,SWP2=WS.createSwap(()=>LO.toggle());
    const headPos=()=>0,rca=()=>{},endAttack=()=>{CB.atk=null},afterAction=()=>{},skLocked=()=>false,waitBlade=()=>false,tryAttack=()=>{},tryHeavy=()=>{};
    ${part('const handKind=', '// nextKind')}
    ${part('CB.gcdOf={}', '\n')}
    ${part('const canAct=', '\n')}
    ${part('const canSwapNow=', '/* 開著技能窗')}
    ${part('function stepSwap(', 'function waitBlade(')}
    ${part('function bladeGo(', 'function stepBlade(')}
    ${part('function trySkill(', ' CB.atk=null;')} cast.push(id);CB.gcdOf[handKind()]=GCD;return true}
    return{env:{window,P,CINE,QUI},lit:()=>lit,modal:v=>{window.RC_MODAL=v},press:()=>swapWeapon({}),skill:trySkill,hand:handKind,busy:swapping,buf:()=>swapBuf,step(n,dt=1/60){while(n-->0){stepSwap(dt);${part('for(const k in CB.gcdOf)', 'for(const k in CB.skCd)')}if(CB.hurt&&(CB.hurt.t+=dt)>=CB.hurt.lock)CB.hurt=null;if(CB.cast&&(CB.cast-=dt)<=0)CB.cast=null}}}`)(CB, { createSwap, recovering, lacks: () => '', KINDS }, LO, (a, t) => said.push(t), said, cast, { waits: (k) => k === wait }, { fire: { mp: 1 }, heal: { mp: 1 } })
  return { ...f, CB, said, cast, slow: (k) => { wait = k }, other: (k) => { slot[1 - kind] = k } }
}
test('出招間隔每把武器各自倒數：甲→乙→甲，甲剩下的還在，乙出招不會蓋掉；同一把要等一秒', () => {
  const g = duel(); assert.equal(g.skill('fire'), true); assert.equal(g.skill('heal'), false)          // 甲剛出招
  g.step(6); g.press(); g.step(24); assert.equal(g.hand(), 'tw'); assert.equal(g.skill('heal'), true); assert.equal(g.skill('fire'), false)      // 0.5 秒，乙不受甲影響
  g.press(); g.step(23); assert.equal(g.hand(), 'gs'); assert.ok(g.CB.gcd > 0 && g.CB.gcd < .2, '甲剩下的不能被乙蓋掉 ' + g.CB.gcd); assert.equal(g.skill('fire'), false)
  g.step(10); assert.equal(g.skill('fire'), true); assert.deepEqual(g.cast, ['fire', 'heal', 'fire'])                                              // 甲滿一秒就能出，不用等乙
  g.press(); g.step(23); assert.equal(g.hand(), 'tw'); g.CB.gcd = 0; assert.equal(g.skill('heal'), true)                                            // 設成 0＝全部清掉（測試工具用）
  g.CB.skCd.fire = 3; g.CB.gcd = 0; assert.equal(g.skill('fire'), false); assert.equal(g.said.at(-1), '冷卻中')
})
test('施法中按換手再受擊：預約作廢，恢復後不會自己換；暈眩、倒下、游泳、攀繩也一樣；沒被打斷就一結束換過去', () => {
  for (const hit of [(C) => { C.cast = null; C.hurt = { t: 0, lock: .3 } }, (C) => { C.cast = null; C.stun = .1 }, (C) => { C.cast = null; C.dead = true }]) {
    const g = duel(); g.CB.cast = 1; g.press(); assert.ok(g.buf() > 0); g.step(2); hit(g.CB); g.step(1); g.CB.stun = 0; g.CB.dead = false; g.step(60)
    assert.equal(g.hand(), 'gs'); assert.equal(g.buf(), 0)
  }
  const g = duel(); g.CB.cast = .2; g.press(); g.step(40); assert.equal(g.hand(), 'tw')
})
test('收招前先按的換手：開視窗、改裝備、對話、過場、敲礦、游泳、攀繩、倒下都作廢，關掉後不會自己換；沒發生這些就照常收完自動換', () => {
  const env = {
    開視窗: (g) => g.modal(true), 改另一把: (g) => g.other('bo'), 對話: (g) => { g.env.QUI.busy = true }, 過場: (g) => { g.env.CINE.dur = 9 },
    敲礦: (g) => { g.env.window.__mine = { MN: { on: true } } }, 游泳: (g) => { g.env.P.swim = true }, 攀繩: (g) => { g.env.P.climb = {} }, 倒下: (g) => { g.CB.dead = true } }
  const back = (g) => { g.modal(false); g.other('tw'); g.env.QUI.busy = false; g.env.CINE.dur = 0; g.env.window.__mine = null; g.env.P.swim = false; g.env.P.climb = null; g.CB.dead = false }
  for (const kind of ['出招', '施法']) {
    const start = () => { const g = duel(); if (kind === '施法') g.CB.cast = .2; else g.CB.atk = { t: .1, hit: .2, dur: .6, done: false }; g.press(); assert.ok(g.buf() > 0); return g }
    const over = (g) => { g.CB.cast = null; g.CB.atk = null }
    for (const name in env) { const g = start(); g.step(1); env[name](g); g.step(3); back(g); over(g); g.step(60); assert.equal(g.hand(), 'gs', kind + '：' + name + '之後自己換了') }
    const blink = start(); blink.modal(true); blink.modal(false); over(blink); blink.step(60); assert.equal(blink.hand(), 'gs', kind + '：同一格裡開了又關')
    const calm = start(); calm.step(3); over(calm); calm.step(30); assert.equal(calm.hand(), 'tw', kind + '：正常收完要自己換')
  }
  const g = duel(); g.slow('tw'); g.press(); g.modal(true); g.modal(false); g.slow(''); g.step(60); assert.equal(g.hand(), 'gs'); assert.equal(g.lit(), false)      // 等模型的那種也一樣
})
test('傳送會取消預約的換手；瞬身是招式，收完照樣換', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  const f = Function('let gone=0,CB={};const swapDrop=()=>{gone++},afterAction=()=>{};' + html.match(/function teleport\(X,Y[^{]*\{(?=if\(!same\))[\s\S]*?(?=\/\*)/)[0] + '}teleport(1,2);const a=gone;teleport(1,2,1);return[a,gone]')
  assert.deepEqual(f(), [1, 1]); const at = src.indexOf("id==='blink'){const tg="), cast = src.slice(at, at + 1200); assert.ok(at > 0); assert.match(cast, /teleport\(bx,by,1\)/); assert.match(cast, /teleport\(P\.X\+fx\*6,P\.Y\+fy\*6,1\)/)
})
test('另一把還沒備妥：手上那把不收下去，照常能出招；按一次就記住，備妥立刻換；受擊、開視窗、改裝備就作廢', () => {
  const g = duel(); g.slow('tw'); g.press(); assert.equal(g.busy(), false); assert.equal(g.lit(), true); g.press(); g.step(5); assert.equal(g.lit(), true); assert.deepEqual(g.said, [])      // 按下當格就閃，不出文字
  assert.equal(g.skill('fire'), true); g.step(60); assert.equal(g.hand(), 'gs'); assert.equal(g.busy(), false)
  g.slow(''); g.step(1); assert.equal(g.busy(), true); assert.equal(g.lit(), false); g.step(23); assert.equal(g.hand(), 'tw'); g.step(60); assert.equal(g.hand(), 'tw')      // 備妥那一格就開始換，只換一次
  g.slow('gs'); g.press(); g.step(6); g.CB.cast = .3; g.slow(''); g.step(5); assert.equal(g.hand(), 'tw'); g.step(40); assert.equal(g.hand(), 'gs')      // 備妥時正在施法：放完才換
  for (const stop of [(C) => { C.hurt = { t: 0, lock: .1 } }, (C) => { C.stun = .1 }, (C) => { C.dead = true }, () => { g.modal(true) }, () => { g.other('bo') }]) {
    g.slow('tw'); g.press(); g.step(3); stop(g.CB); g.step(1); g.CB.stun = 0; g.CB.dead = false; g.modal(false); g.other('tw'); assert.equal(g.lit(), false); g.slow(''); g.step(60); assert.equal(g.hand(), 'gs')
  }
})
/* 假的角色、模型與載入，跑真的 trial：每格照遊戲順序 restore → 戰鬥 → hold → body → tick，記下看得到的武器 */
async function wardrobe(wait, chunks) {
  globalThis.document ??= { createElement: () => ({ style: {}, dataset: {}, append() {}, setAttribute() {} }) }; globalThis.window ??= globalThis
  if (!globalThis.dispatchEvent) globalThis.dispatchEvent = () => true
  const { trial } = await import('../animation/weapon_trial.mjs'), jobs = {}, told = [], log = []
  const actor = { sword: { visible: true, shown: true } }, mesh = { geometry: {} }
  // chunks：手形要分幾格解。身體換成真的走得完 work() 的樣子，解法換成每段吃掉一格的預算
  const flesh = () => { const m = { geometry: { dispose() {} }, skeleton: {} }, q = { clone: () => q, copy() {} }, bones = ['Spine2', 'RightHandIndex1'].map((name) => ({ isBone: true, name, quaternion: q })); return { getObjectByName: () => m, traverse: (f) => [m, ...bones].forEach(f) } }
  const root = chunks ? flesh() : { getObjectByName: () => mesh }
  const person = (id) => ({ id, sex: 'm', size: 512, anim: { n: 'Idle' }, root: flesh(), sword: { visible: true }, log: [] })
  const kit = {
    assets: (T, k, sex, style) => new Promise((ok, no) => { (jobs[k] ??= []).push({ ok: () => ok({ k, style }), no: () => no(Error('x')) }) }),
    attach: (T, a, r, sex, k) => { let on = false; const out = a.log || log; return { busy: () => false, restore() { if (on) { on = false; a.sword.visible = true } }, dispose() { this.restore() }, body() { if (!a.log) out.push('站姿' + k) }, step() { on = true; a.sword.visible = false; out.push(k) } } },
    hands: chunks && function* (T, r, b, sex, k, body) { body.geometry = { dispose() {} }; for (let i = 0; i < chunks; i++) { const end = performance.now() + 1; while (performance.now() < end); yield } return k },
  }
  const t = trial(null, actor, (m) => told.push(m), wait, kit), calm = () => new Promise((r) => setTimeout(r, 0))
  const frame = (sex = 'm') => { log.length = 0; t.restore(actor); t.hold(root, sex); t.body(1 / 60, 1, 'Idle', null, false); t.tick(root, sex, 1 / 60, 1, 'Idle', null, false, false); const seen = log.filter((x) => !x.startsWith('站姿')); if (actor.sword.visible) seen.push('單手劍'); return seen.join('+') + (log.some((x) => x.startsWith('站姿') && x !== '站姿' + seen[0]) ? '（站姿不同把）' : '') }
  const done = async (k) => { for (const j of jobs[k].splice(0)) j.ok(); await calm() }, lose = async (k) => { for (const j of jobs[k].splice(0)) j.no(); await calm() }
  return { t, frame, done, lose, told, jobs, calm, person }
}
test('換手當格：站姿、手形、武器同一格換成新的；慢載 12 格都是原本那把，不會閃出單手劍；載好的那格直接換上', async () => {
  const { t, frame, done, jobs } = await wardrobe()
  t.preload('gs', 'm'); await done('gs'); t.use('gs'); assert.equal(frame(), 'gs')
  t.preload('tw', 'm'); await done('tw'); t.use('tw'); assert.equal(frame(), 'tw')                       // 載好的：按下去那一格就是
  t.use('bo'); for (let i = 0; i < 12; i++) assert.equal(frame(), 'tw'); assert.equal(jobs.bo.length, 1)      // 慢載：只要求一次
  await done('bo'); assert.equal(frame(), 'bo'); t.use(''); assert.equal(frame(), '單手劍')
  t.use('gs'); assert.equal(frame('m'), 'gs'); for (let i = 0; i < 3; i++) assert.equal(frame('f'), 'gs'); await done('gs'); assert.equal(frame('f'), 'gs')      // 換性別要重載，期間不空手
  t.use('st'); await calmAll(done, 'st'); assert.equal(frame('f'), 'st'); t.staff(1); assert.equal(frame('f'), 'st'); await done('st'); assert.equal(frame('f'), 'st')      // 法杖換階
  async function calmAll(d, k) { frame('f'); await d(k) }
})
test('載不到才用原本的劍頂著，並且說一聲；一直沒回應也算載不到，不會永遠換不了手；之後載好了還能用', async () => {
  const { t, frame, done, lose, told, calm } = await wardrobe(20)
  t.preload('gs', 'm'); await done('gs'); t.use('gs'); frame()
  assert.equal(t.waits('tw'), true); assert.equal(t.waits('tw'), true); await lose('tw'); assert.equal(t.waits('tw'), false)
  t.use('tw'); assert.equal(frame(), '單手劍'); assert.equal(told.length, 1); assert.equal(frame(), '單手劍')
  t.use('gs'); assert.equal(frame(), 'gs')
  assert.equal(t.waits('bo'), true); await new Promise((r) => setTimeout(r, 40)); assert.equal(t.waits('bo'), false)
  await done('bo'); await calm(); t.use('bo'); assert.equal(frame(), 'bo')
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
test('頁面接線：武器選擇在 cbMove（換手發生處）之後、站姿與武器姿勢之前，同一格就換上', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), body = html.slice(html.indexOf('\nfunction step(dt){'))
  const at = ['weaponTrial?.restore(CB)', 'const cbs=cbMove(dt);', "weaponTrial.use(k==='sw'?'':k)", 'weaponTrial.hold(', 'heroMix.update(dt)', 'weaponTrial?.body(dt', 'weaponTrial.tick('].map((x) => body.indexOf(x))
  assert.ok(at.every((x, i) => x > (at[i - 1] ?? 0)), at.join())
})
test('另一把武器先載好：換了武器或換了性別都要重載，換手那一格才不會先閃出單手劍', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), at = html.indexOf("sx=CCH?.api.S?.sex==='f'"), line = 'const ' + html.slice(at, html.indexOf('}}', at) + 1)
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
test('手形分好幾格解：每段之間身上穿的、手指骨都沒動過；急著要就一次補完；中途換人或作廢不留垃圾；一次只留兩把', async () => {
  const { gripStore } = await import('../animation/weapon_trial.mjs')
  let live = 0, begun = 0
  const geo = () => ({ dispose() { assert.ok(!this.gone); this.gone = true; live-- } }), quat = () => ({ v: 0, clone() { return { v: this.v } }, copy(q) { this.v = q.v } })
  const person = () => { const bones = ['Spine2', 'RightHandIndex1'].map((n) => ({ isBone: true, name: 'mixamorig' + n, quaternion: quat() })), mesh = { name: 'Mesh_0', skeleton: {}, geometry: geo() }; return { mesh, bones, traverse: (f) => [mesh, ...bones].forEach(f), getObjectByName: () => mesh } }
  const g = gripStore(function* (T, root, b, sex, kind, body) { begun++; const own = body.geometry = geo(); live++; for (let i = 0; i < 9; i++) { b.RightHandIndex1.quaternion.v = 9; yield; assert.equal(body.geometry, own); assert.equal(b.RightHandIndex1.quaternion.v, 5) } if (kind === 'bad') throw Error('x'); return kind + 9 })
  const a = person(), base = a.mesh.geometry, finger = a.bones[1].quaternion; finger.v = 5      // 動作正擺著的手指
  const calm = (worn) => { assert.equal(a.mesh.geometry, worn); assert.equal(finger.v, 5) }
  let n = 0; while (!g.work(null, a, 'm', 'gs', 0)) { calm(base); assert.ok(++n < 30) } assert.equal(n, 9); calm(base); assert.equal(g.get(null, a, 'm', 'gs').palms, 'gs9'); assert.equal(begun, 1)
  a.mesh.geometry = g.get(null, a, 'm', 'gs').geometry; const worn = a.mesh.geometry
  for (let i = 0; i < 4; i++) { assert.equal(g.work(null, a, 'm', 'tw', 0), false); calm(worn) }
  assert.equal(g.get(null, a, 'm', 'tw').palms, 'tw9'); calm(worn); assert.equal(begun, 2)      // 接著做完，不從頭來
  g.work(null, a, 'm', 'bo', 0); g.work(null, a, 'm', 'st', 0); assert.equal(live, 3); g.get(null, a, 'm', 'st'); assert.equal(live, 2); assert.ok(g.has('gs') && g.has('st') && !worn.gone)      // 改解別把，前一把做到一半的丟掉
  g.work(null, a, 'm', 'bad', 0); assert.throws(() => g.get(null, a, 'm', 'bad')); calm(worn); assert.equal(live, 2)
  g.work(null, a, 'm', 'tw', 0); a.mesh.geometry = base; g.dispose(); assert.equal(live, 0); assert.ok(!base.gone)
  const b = person(); b.bones[1].quaternion.v = 5; g.work(null, b, 'f', 'gs', 0); const c = person(); c.bones[1].quaternion.v = 5; g.get(null, c, 'f', 'gs'); assert.equal(live, 1)
})
test('自己的另一把：檔案到了、手形還沒解完也算還沒好，手上照拿原本那把；解完就能換。別人的收到就先解，換到畫面那一格一定是新的', async () => {
  const { t, frame, done, person } = await wardrobe(15000, 12)
  t.preload('gs', 'm'); await done('gs'); frame(); for (let i = 0; t.waits('gs'); i++) { frame(); await gap(); assert.ok(i < 60) } t.use('gs'); assert.equal(frame(), 'gs')
  t.preload('tw', 'm'); assert.equal(t.waits('tw'), true); await done('tw'); assert.equal(t.waits('tw'), true)
  let n = 0; while (t.waits('tw')) { assert.equal(frame(), 'gs'); await gap(); assert.ok(++n < 60) } assert.ok(n >= 2, '一格就解完 ' + n); t.use('tw'); assert.equal(frame(), 'tw')
  const far = person('乙'), look = (k) => { far.trialWeapon = k; t.restore(far); far.log.length = 0; t.remote(far, 1, 1 / 60); return far.sword.visible ? '單手劍' : far.log.join('+') }
  assert.equal(look('tw'), '單手劍'); let m = 0; while (look('tw') === '單手劍') { await gap(); assert.ok(++m < 60) } assert.ok(m >= 2); assert.equal(look('tw'), 'tw')
  assert.equal(t.hot(far), false); far.armIn = 'gs'; assert.equal(t.hot(far), true); m = 0; while (t.hot(far)) { assert.equal(look('tw'), 'tw'); await gap(); assert.ok(++m < 60) }      // 收到了還沒換到畫面：先解手形
  assert.ok(m >= 2); assert.equal(look('gs'), 'gs'); far.armIn = 'tw'; look('gs'); assert.equal(look('tw'), 'tw')      // 換到畫面那一格就是新的；來不及解完的當格補完
  function gap() { return new Promise((r) => setTimeout(r, 9)) }
})
test('別人的武器等太久先用劍頂著，後來載到了要自己換上，不用等他再換一次', async () => {
  const { t, done, person } = await wardrobe(20), far = person('乙'); far.trialWeapon = 'tw'
  const seen = () => { t.restore(far); far.log.length = 0; t.remote(far, 1, 1 / 60); return far.sword.visible ? '單手劍' : far.log.join('+') }
  seen(); await new Promise((r) => setTimeout(r, 40)); far.trialWeapon = 'bo'; seen(); await new Promise((r) => setTimeout(r, 40)); far.trialWeapon = 'tw'; assert.equal(seen(), '單手劍')
  await done('tw'); assert.equal(seen(), 'tw')
})
test('換手的姿勢：收到武器一離手就停，換過去停一下再拔；連續、單向，換的那一刻兩把都還在背上；收在背上換不動手', async () => {
  const { BACK, REST } = await import('./weapon_swap.mjs')
  for (const [a, b] of [[24 / 54, 10 / 36], [.36, 24 / 54], [.407, .377], [.278, .36]]) for (const fps of [60, 30, 144]) {
    let done = false, was = 1, low = 1, n = 0; const w = createSwap(() => { done = true }); w.start(true); assert.equal(w.look(a), 1)
    while (w.on) {
      const before = done, s = w.step(1 / fps), v = w.look(done ? b : a); if (s.end) { assert.equal(v, null); assert.ok(1 - was < 9 / fps, '最後一格 ' + was); break }
      if (!before && done) { assert.ok(was < a + .12 * 60 / fps && v < b, `換的那格 ${was}→${v}`) } else if (!done) assert.ok(v <= was + 1e-9 && v >= a - BACK - 1e-9); else assert.ok(v >= was - 1e-9)
      if (done && ++n <= REST * fps - 1) assert.ok(v < b)
      if (before === done) assert.ok(Math.abs(v - was) < 9 / fps, `${fps} 一格走 ${Math.abs(v - was)}`); was = v; low = Math.min(low, v)
    }
    assert.ok(low >= Math.min(a, b) - BACK - 1e-9)
  }
  const s = createSwap(() => {}); s.start(false); assert.equal(s.look(.4), null); while (s.on) { s.step(.02); assert.equal(s.look(.4), null) }
  const early = createSwap(() => {}); early.start(true, .1); let q = .1; while (!early.done) { early.step(1 / 120); if (early.done) break; const v = early.look(.4); assert.ok(v >= q - 1e-9 && v <= .35 + 1e-9); q = v }      // 才剛伸手就換：接著往背上伸，不先收回來
})
test('握住武器的進度：單手劍和戰鬥程式同一個數字，別種武器和姿勢資料的握住那一格一致', async () => {
  const { grabAt } = await import('../animation/weapon_play.mjs'), { tracks } = await import('../animation/weapon_tracks.mjs'), { trial } = await import('../animation/weapon_trial.mjs')
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8'), [a, b] = src.match(/DRAW_GRIP=(\d+)\/(\d+)/).slice(1).map(Number)
  globalThis.document ??= { createElement: () => ({ style: {}, dataset: {}, append() {}, setAttribute() {} }) }; assert.equal(trial(null, {}, () => {}).grab(''), a / b)
  for (const [k, t] of Object.entries(tracks)) { const at = grabAt(t); assert.ok(at > .25 && at < .45, k + at); assert.ok(at * t.ranges.draw[1] >= t.hold.draw.find(Boolean)[0] - 1e-9) }
})
test('單手劍的換手節奏：頭尾與握住那一刻不變、只往前走，每一步手轉的量差不多', async () => {
  const { swordPace } = await import('./weapon_swap.mjs'), G = 24 / 54
  for (const p of [0, .2, G, 1]) assert.equal(swordPace(p), p)
  let was = G; for (let i = 1; i <= 200; i++) { const v = swordPace(G + (1 - G) * i / 200); assert.ok(v > was && v <= 1 && v - was < .02); was = v }
  assert.equal(was, 1)
})
