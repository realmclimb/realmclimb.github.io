import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as R from './skill_rules.mjs'
import { derive, dealRatio, staggerMul, G } from './stats_v2.mjs'
import { settleStrikes, sharedPoise } from '../../mp/stagger_sync.mjs'

const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const section = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && i < j, a); return src.slice(i, j) }
const five = { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }
const D = (st = {}, lv = 1) => derive({ ...five, ...st }, lv)
const gear = { dmg: 1, crit: 0 }
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`)

// ---------------- 小世界：不碰畫面，跑完整施放流程 ----------------
const mob = (X, Y, o = {}) => ({ X, Y, head: Math.PI, sp: 'wolf', cb: { hp: 1000, max: 1000, armor: 0, body: 0.6, mass: 1, st: 'chase', ...o } })
function world(mobs, o = {}) {
  const W = {
    me: { X: 0, Y: 0, head: 0 }, shots: [], zones: [], log: [], t: 0,
    enemies: () => mobs.filter(m => m.cb.st !== 'dead'),
    hit(m, hit) {
      const r = R.resolve(hit, m, { d: o.d || D(), gear, now: W.t, rand: () => 0.99, lvDeal: 1 })
      m.cb.hp -= r.value; if (r.fx) r.fx.gen = 1
      W.log.push({ m, t: W.t, ...hit, ...r })
      if (m.cb.hp <= 0) { m.cb.st = 'dead'; R.clearFx(m.cb) } else if (r.fx) R.fxHit(m.cb, 1, r.fx, W.t)
    },
    move(ds, dir) { W.me.X += Math.sin(dir) * ds; W.me.Y += Math.cos(dir) * ds },
    place(x, y) { if (o.noPlace) return false; W.me.X = x; W.me.Y = y; return true },
    wall: o.wall,
  }
  return W
}
function step(c, W, dt) {
  W.t += dt
  if (c) R.stepCast(c, dt, W)
  W.shots = W.shots.filter(q => R.stepShot(q, dt, W))
  W.zones = W.zones.filter(z => R.stepZone(z, dt, W))
}
let serial = 0
function run(id, mobs, o = {}) {
  const W = world(mobs, o), c = R.startCast(id, { tier: o.tier, d: o.d || D(), me: W.me, target: o.target ?? mobs[0], by: 'amy', cast: ++serial })
  if (o.hold == null) R.release(c)
  for (let n = 0; W.t < (o.sec || 6); n++) {
    if (o.hold != null && W.t >= o.hold) R.release(c)
    o.each?.(c, W, n)
    step(c, W, o.dt || 1 / 60)
  }
  return { W, c, log: W.log }
}

// ============================== 資料表 ==============================
test('二十七招齊全：製作人分的一般、稀有一個都不少', () => {
  const by = (wp, rare) => R.IDS.filter(id => R.NEW[id].wp === wp && !!R.NEW[id].rare === rare).map(id => R.NEW[id].name).sort()
  const want = (s) => s.split('、').sort()
  assert.deepEqual(by('gs', false), want('迴身橫掃、崩山斬、貫虹突')); assert.deepEqual(by('gs', true), want('鐵壁迎擊、斷岳斬、破空巨刃、裂天劍'))
  assert.deepEqual(by('tw', false), want('交叉斬、流影步、旋刃')); assert.deepEqual(by('tw', true), want('裂甲、亂舞、背襲'))
  assert.deepEqual(by('bo', false), want('快射、蓄力射、穿甲箭、後躍射擊')); assert.deepEqual(by('bo', true), want('箭雨、三重箭、縛影箭、穿雲鷹擊'))
  assert.deepEqual(by('st', false), want('冰槍、雷擊、震退波')); assert.deepEqual(by('st', true), want('霜華綻放、連鎖閃電、隕火'))   // 火球術、魔法飛彈是現有技能
  assert.equal(R.IDS.length, 27); assert.equal(R.weaponOf('fire'), 'st'); assert.equal(R.weaponOf('missile'), 'st')
})
test('製作人定案的數字逐項比對；第三輪改過的，was 要留著他原定的值', () => {
  const pick = (id, ...ks) => ks.map(k => { const S = R.NEW[id]; assert.ok(!R.proposed(id, k), id + '.' + k); return S.was?.[k] ?? S[k] ?? S.shape[k] ?? S.move?.[k] })
  assert.deepEqual(pick('gsSweep', 'lv', 'req', 'r', 'x', 'cd'), [3, { str: 16 }, 3.2, 1.5, 6])
  assert.deepEqual(pick('gsCrag', 'lv', 'req', 'len', 'x', 'cd'), [6, { str: 22, end: 14 }, 5, 2.4, 9])
  assert.deepEqual(pick('gsLunge', 'dist', 'x', 'cd', 'brk'), [7, 1.7, 8, 1])
  assert.deepEqual(pick('gsGuard', 'lv', 'req', 'x', 'cd'), [8, { str: 24, end: 18 }, 1.8, 12]); assert.equal(R.NEW.gsGuard.guard.win, 0.8)
  assert.deepEqual(pick('gsSever', 'range', 'ignore', 'x', 'cd'), [6, 0.4, 2, 13])
  assert.deepEqual(pick('gsWave', 'lv', 'req', 'charge', 'range', 'pierce', 'x', 'cd'), [10, { str: 30 }, 1, 9, Infinity, 3, 16])
  assert.deepEqual(pick('gsSky', 'dist', 'r', 'x', 'cd'), [10, 4, 2.6, 18])
  assert.deepEqual(pick('twCross', 'lv', 'req', 'x', 'n', 'cd'), [3, { agi: 14 }, 0.8, 2, 4])
  assert.deepEqual(pick('twFlow', 'lv', 'req', 'dist', 'x', 'cd'), [5, { agi: 20 }, 4, 1.3, 7])
  assert.deepEqual(R.NEW.twSunder.sunder, { k: 0.5, dur: 5 })
  assert.deepEqual(pick('twFlurry', 'lv', 'req', 'x', 'n', 'cd', 'cancel'), [8, { agi: 26, acc: 14 }, 0.45, 6, 11, 'dodge'])
  assert.deepEqual(pick('twBack', 'lv', 'req', 'x', 'back', 'cd'), [10, { agi: 32, acc: 18 }, 2, 0.5, 14])
  assert.deepEqual(R.RARE_DROP, [0.01, 0.03]); assert.equal(R.UNIT, 22)
  for (const id of R.IDS) if (id !== 'gsCrag') assert.ok(R.NEW[id].force < R.NEW.gsCrag.force, '崩山斬僵直最多：' + id)
})
test('第三輪定案值逐招比對（astra/skills-round3 的實作總表）：學習等級、倍率、段數、冷卻、魔力', () => {
  const T = { gsSweep: [3, 1.9, 1, 5, 9], gsCrag: [6, 2.4, 1, 9, 13], gsLunge: [5, 1.7, 1, 8, 10], gsGuard: [8, 2, 1, 11, 10], gsSever: [9, 2.7, 1, 11, 11], gsWave: [10, 3, 1, 14, 16], gsSky: [10, 2.9, 1, 16, 14],
    twCross: [3, 0.8, 2, 4, 7], twFlow: [5, 1.5, 1, 7, 7], twWhirl: [6, 0.55, 4, 9, 11], twSunder: [7, 2.2, 1, 10, 7], twFlurry: [8, 0.42, 6, 11, 13], twBack: [10, 1.8, 1, 14, 13],
    bowQuick: [2, 0.6, 2, 4, 7], bowCharge: [3, 2.5, 1, 8, 12], bowPierce: [6, 1.7, 1, 8, 12], bowHop: [4, 1.4, 1, 7, 10], bowRain: [9, 0.5, 6, 16, 22], bowTriple: [6, 1, 3, 16, 12], bowBind: [8, 2.2, 1, 15, 9], bowEagle: [10, 3, 1, 16, 18],
    iceSpear: [4, 1.5, 1, 5, 10], thunder: [7, 1.9, 1, 8, 15], nova: [5, 1.2, 1, 8, 14], frostBloom: [8, 2.3, 1, 14, 22], chainBolt: [9, 2.25, 1, 10, 18], meteor: [10, 2.35, 1, 18, 23] }
  assert.deepEqual(Object.keys(T).sort(), [...R.IDS].sort()); for (const id in T) { const S = R.NEW[id]; assert.deepEqual([S.lv, S.x, S.n, S.cd, S.mp], T[id], id) }
  assert.deepEqual([R.NEW.gsGuard.shape.arc, R.NEW.gsGuard.guard.arc, R.NEW.twFlurry.shape.arc], [2.15, 1.25, 2.15]); assert.deepEqual([0, 3, 7].map(c => R.lightCost('tw', c)), [0, 1.5, 3.5]); assert.equal(R.lightCost('bo', 7), 7)
})
test('既有招的調整預設不生效；打開後回傳新物件，不改正式版共用的資料；火球從 8 級起變貴；法術成長在 44 點轉折', () => {
  const S = { mp: 16, dmg: 34 }; assert.equal(R.RULE.tune, false); assert.equal(R.tuned('fire', S, 10), S)
  const hit = int => R.strike({ id: 'iceSpear' }, {}, { d: D({ int }), rand: () => 0.99 }).normal; assert.equal(hit(64), Math.round(33 * 1.7375))
  R.RULE.tune = true
  try {
    assert.deepEqual([7, 8].map(lv => R.tuned('fire', S, lv).mp), [16, 22]); assert.deepEqual(S, { mp: 16, dmg: 34 }); assert.equal(R.tuned('missile', { dmg: 12, n: 3 }, 9).dmg, 10); assert.equal(R.tuned('reap', { arc: 2.356 }, 9).arc, 1.92); assert.equal(R.tuned('cleave', S, 9), S)
    for (const [v, k] of [[5, 1], [38, 1.4125], [43, 1.475], [44, 1.4875], [45, 1.4885], [51, 1.4945], [64, 1.5075]]) near(R.spellGrowth(v), k)
    assert.equal(hit(64), Math.round(33 * 1.5075)); assert.equal(R.strike({ id: 'gsSweep' }, {}, { d: D({ int: 64 }), rand: () => 0.99 }).normal, 42)
  } finally { R.RULE.tune = false }
})
test('每一招的欄位完整、時間合理、能力門檻在學習等級配得出來', () => {
  const allow = { gs: ['str', 'agi', 'end'], tw: ['agi', 'str', 'acc'], bo: ['acc', 'agi'], st: ['int'] }
  for (const id of R.IDS) {
    const S = R.NEW[id]
    for (const k of ['name', 'wp', 'lv', 'x', 'cd', 'mp', 'cast', 'at', 'force', 'desc']) assert.ok(S[k], id + '.' + k)
    assert.ok(S.lv <= 10 && S.force <= 6 && S.at + (S.n - 1) * (S.stay ? 0 : S.gap || 0) <= S.cast + EPS, id)
    assert.ok(Object.entries(S.req).reduce((a, [, v]) => a + v - 5, 0) <= (S.lv - 1) * 10, id + ' 門檻配不出來')
    for (const k in S.req) assert.ok(allow[S.wp].includes(k), id + ' ' + k)
    assert.doesNotMatch(R.describe(id), /undefined|NaN|\{|倍/, id)
    assert.ok(!Object.hasOwn(R.KEEP, id))
  }
})
const EPS = 1e-9
test('現有技能的學習等級和正式版相同；獨門來源的招式不在表上', () => {
  const live = Object.fromEntries([...section('const SK_UNLOCK={', '}').matchAll(/(\w+):(\d+)/g)].map(m => [m[1], +m[2]]))
  for (const id in live) if (R.KEEP[id]) assert.equal(R.KEEP[id].lv, live[id], id)
  const extra = Object.keys(live).filter(id => !R.KEEP[id])
  assert.equal(extra.length, 1); assert.equal(R.infoOf(extra[0]), null); assert.equal(R.lacks(extra[0], 'gs'), '')
  assert.ok(!JSON.stringify([0, 1, 2, 3].map(R.pageOf)).includes(extra[0]))
})
test('技能視窗分類：四頁、每招只出現一次、基礎與稀有分開', () => {
  const pages = [0, 1, 2, 3].map(R.pageOf), all = pages.flat().flatMap(s => [...s.basic, ...s.rare])
  assert.deepEqual(R.TABS.map(t => t.name), ['劍技', '弓術', '魔法', '輔助'])
  assert.deepEqual(pages.map(p => p.map(s => s.name)), [['單手劍', '雙手劍', '雙刀'], [''], ['火', '冰', '雷', '無屬性'], ['防禦', '治療', '增益', '附魔']])
  assert.equal(new Set(all).size, all.length); assert.deepEqual([...all].sort(), [...R.IDS, ...Object.keys(R.KEEP)].sort())
  for (const s of pages.flat()) for (const id of s.rare) assert.ok(R.isRare(id))
  assert.deepEqual([...pages[0][0].rare].sort(), ['blade', 'judge', 'reap'])
})

// ============================== 學習與升階 ==============================
const G0 = (o = {}) => R.growView({ lv: 10, sk: [], orb: 0, ...o })
const rich = { str: 50, agi: 50, acc: 50, int: 50, luk: 5, end: 50 }
const ok = () => true
test('一般技能：等級和能力夠就能學，不用球；第 2、3 階各要一顆基礎天賦球', () => {
  let r = R.advance(G0(), rich, 'gsSweep', ok); assert.ok(r.ok); assert.deepEqual([r.g.sk, r.g.orb, R.tierOf(r.g, 'gsSweep')], [['gsSweep'], 0, 1])
  const no = R.advance(r.g, rich, 'gsSweep', ok); assert.equal(no.ok, false); assert.deepEqual(no.lack.map(q => q.text), ['基礎天賦球 ×1'])
  r = R.advance({ ...r.g, orb: 2 }, rich, 'gsSweep', ok); assert.deepEqual([r.tier, r.g.orb], [2, 1])
  r = R.advance(r.g, rich, 'gsSweep', ok); assert.deepEqual([r.tier, r.g.orb, r.g.skT], [3, 0, { gsSweep: 3 }])
  assert.equal(R.nextStep(r.g, 'gsSweep'), null); assert.equal(R.advance({ ...r.g, orb: 9 }, rich, 'gsSweep', ok).ok, false)
})
test('升階只要天賦球：學會之後能力降低（例如換下外觀）也能升', () => assert.ok(R.advance(G0({ lv: 1, sk: ['gsCrag'], orb: 1 }), five, 'gsCrag', ok).ok))
test('等級或能力不夠：逐項列出缺什麼，不能學', () => {
  const c = R.check(G0({ lv: 5 }), { ...five, str: 22, end: 13 }, 'gsCrag')
  assert.equal(c.ok, false); assert.deepEqual(c.lack.map(q => [q.text, q.have]), [['等級 6', 5], ['耐力 14', 13]])
  assert.ok(R.check(G0({ lv: 6 }), { ...five, str: 22, end: 14 }, 'gsCrag').ok)
})
test('稀有技能：學會和升階都要自己那一招的稀有球；基礎球、別招的稀有球都不能代替', () => {
  const g = G0({ orb: 9, orbS: { twFlurry: 5 } })
  assert.deepEqual(R.advance(g, rich, 'gsWave', ok).lack.map(q => q.text), ['稀有天賦球「破空巨刃」 ×1'])
  let r = R.advance({ ...g, orbS: { gsWave: 3 } }, rich, 'gsWave', ok); assert.deepEqual([r.tier, r.g.orbS, r.g.orb], [1, { gsWave: 2 }, 9])
  r = R.advance(r.g, rich, 'gsWave', ok); r = R.advance(r.g, rich, 'gsWave', ok)
  assert.deepEqual([r.tier, r.g.orbS, r.g.orb], [3, {}, 9])
})
test('現有技能照正式版：學會要 1 顆基礎球、不看能力；附魔不能升階', () => {
  assert.equal(R.advance(G0({ lv: 1 }), five, 'cleave', ok).ok, false)
  const r = R.advance(G0({ lv: 1, orb: 1 }), five, 'cleave', ok); assert.ok(r.ok); assert.equal(r.g.orb, 0)
  assert.equal(R.nextStep(G0({ sk: ['enFire'], orb: 9 }), 'enFire'), null)
})
test('還沒定案的三件事：改 RULE 一個地方，學習條件、拿錯武器、分類排序一起變', () => {
  const was = { ...R.RULE, firstOrb: [...R.RULE.firstOrb] }
  try {
    R.RULE.firstOrb = [1, 1]; assert.equal(R.check(G0(), rich, 'gsSweep').ok, false); assert.equal(R.check(G0({ orb: 1 }), rich, 'gsSweep').step.n, 1); assert.equal(R.nextStep(G0(), 'gsWave').orb, 'rare')
    R.RULE.firstOrb = [0, 0]; assert.ok(R.check(G0(), rich, 'cleave').ok)
    R.RULE.staffMagic = false; assert.equal(R.lacks('fire', 'sw'), ''); assert.equal(R.subOf('fire'), 'fire'); R.RULE.staffMagic = true; assert.equal(R.lacks('missile', 'sw'), '需要法杖')
    R.RULE.missileLv = 2; assert.equal(R.nextStep(G0(), 'missile').lv, 2); assert.equal(R.pageOf(2)[3].basic[0], 'missile')
  } finally { Object.assign(R.RULE, was) }
})
test('存檔寫不進去：沒學會、球還在、原本的資料一個欄位都沒動', () => {
  const g = G0({ orb: 1, sk: ['gsSweep'], orbS: { gsWave: 1 } }), before = JSON.stringify(g)
  for (const id of ['gsSweep', 'gsWave']) for (const save of [() => false, () => undefined]) {
    const r = R.advance(g, rich, id, save); assert.deepEqual([r.ok, r.failed], [false, true]); assert.equal(r.g, g); assert.equal(JSON.stringify(g), before)
  }
  let saved = null; R.advance(g, rich, 'gsWave', n => { saved = n; return true }); assert.deepEqual([saved.sk, saved.orbS], [['gsSweep', 'gsWave'], {}]); assert.equal(JSON.stringify(g), before)
})
test('舊存檔：缺新欄位、有不認得的欄位和招式都照留；沒學新東西就不多寫欄位', () => {
  const old = { lv: 5, exp: 3, st: { ...five }, pts: 40, kc: { wolf: 2 }, sk: ['cleave', '以後的招式'], orb: 2, orbR: 1, rcpt: ['a'], 未來欄位: 7 }
  const g = R.growView(old); assert.deepEqual([g.sk, g.orb, R.tierOf(g, 'cleave'), g.skT, g.orbS], [old.sk, 2, 1, {}, {}])
  assert.deepEqual(R.growPatch(old, g), old)
  const r = R.advance(g, rich, 'cleave', ok), out = R.growPatch(old, r.g)
  assert.deepEqual(out, { ...old, orb: 1, skT: { cleave: 2 } }); assert.deepEqual(R.growView(JSON.parse(JSON.stringify(out))), r.g)
  // 正式版的存檔檢查也要收得下新欄位，並原樣留住
  const check = Function(section('const GROW_KEYS=', 'function growLoad(') + 'return {growCheck,GROW_KEYS}')()
  assert.equal(check.growCheck(out, 20), ''); assert.ok(!check.GROW_KEYS.includes('skT'))   // 不認得＝放進 GROW.xtra 寫回
})
test('壞掉的欄位不會變成免費的階級或球', () => {
  for (const bad of [null, [], 'x', 3, { sk: 'cleave', orb: -1, skT: [3], orbS: 'x' }, { sk: [1, null, 'cleave', 'cleave'], orb: 1.5, skT: { cleave: 9, a: '3' }, orbS: { gsWave: -2, twBack: 0.5, bowEagle: '4' } }]) {
    const g = R.growView(bad); assert.equal(g.orb, 0); assert.deepEqual([g.skT, g.orbS], [{}, {}]); assert.ok(g.sk.length <= 1)
  }
  assert.equal(R.check(G0(), rich, '__proto__').ok, false); assert.equal(R.check(G0(), rich, 'constructor').ok, false)
})
test('單手劍原有的稀有技：改吃自己的稀有球，基礎球不能代替；已經學會的照樣能用', () => {
  assert.deepEqual(R.check(G0({ orb: 9 }), five, 'judge').lack.map(q => q.text), ['稀有天賦球「審判之劍」 ×1']); assert.ok(R.advance(G0({ orbS: { judge: 1 } }), five, 'judge', ok).ok)
  assert.equal(R.tierOf(G0({ sk: ['judge'] }), 'judge'), 1)
  for (const id in R.KEEP) if (!id.startsWith('en')) assert.match(src, new RegExp('\\b' + id + ":\\{name:'" + R.KEEP[id].name + "'"))
})
test('稀有球掉落：一般 1%、菁英 3%，乘幸運；只給手上武器還用得到的，都集滿才放寬，全部集滿就不掉', () => {
  const at = v => { let n = 0; return () => (n++ ? 0 : v) }
  assert.equal(R.rollRare(false, 1, 'gs', G0(), at(0.01)), ''); assert.ok(R.rollRare(false, 1, 'gs', G0(), at(0.0099)))
  assert.equal(R.rollRare(true, 1, 'gs', G0(), at(0.03)), ''); assert.ok(R.rollRare(true, 1.5, 'gs', G0(), at(0.0449)))
  const seq = (...a) => () => a.shift(), of = (hand, g, u) => R.rollRare(true, 1, hand, g, seq(0, u)), all = (hand, g) => new Set(Array.from({ length: 40 }, (_, i) => of(hand, g, i / 40)))
  const full = ids => Object.fromEntries(ids.map(id => [id, 3]))
  for (const hand in R.WEAPON) { const mine = R.rares().filter(id => R.weaponOf(id) === hand); assert.ok(mine.length); assert.deepEqual([...all(hand, G0())].sort(), [...mine].sort(), hand) }   // 單手劍也只掉單手劍的
  const g = G0({ sk: ['twSunder', 'twFlurry'], skT: full(['twSunder', 'twFlurry']), orbS: { twBack: 1 } }); assert.deepEqual([...all('tw', g)], ['twBack'])
  const wide = all('tw', { ...g, orbS: { twBack: 3 } }); assert.ok(wide.size && ![...wide].some(id => R.weaponOf(id) === 'tw'))
  assert.deepEqual([...all('gs', G0({ orbS: full(R.rares()) }))], [''])
  assert.ok(of('sw', G0(), 0.999999))
})

// ============================== 傷害 ==============================
test('1 倍＝22：物理攻擊 100 打沒有防禦的目標；力量、智力、命中各走自己的攻擊力', () => {
  const c = { hp: 1, armor: 0 }, hit = (id, st) => R.strike({ id }, c, { d: D(st), gear, rand: () => 0.99 }).normal
  assert.equal(hit('gsCrag'), 53); assert.equal(hit('gsWave'), 66); assert.equal(hit('gsWave', { str: 45 }), 99)   // 物理攻擊 150
  assert.equal(hit('iceSpear', { int: 45 }), 50); assert.equal(hit('iceSpear', { str: 45 }), 33)
  assert.equal(hit('bowPierce', { str: 45, acc: 45 }), Math.round(1.7 * 22 * 1.5 * 1.4))
  assert.deepEqual(R.shown('twFlurry', 1, D()), { one: 9, n: 6, all: 54, back: 9, min: 9 })
})
test('和正式版技能走同一條算式：同樣的基礎傷害，算出來一模一樣', () => {
  const code = section('function skillHit(m,dmg,o){', '\n const acting=') + '\n return {d,forced:Math.max(1,Math.round(power*v2CritK()*boost*war)),crit}}\nreturn skillHit'
  for (const st of [{}, { str: 33, acc: 17, luk: 20 }, { str: 50, end: 50 }]) for (const armor of [0, 10, 30]) for (const u of [0, 0.99]) {
    const d = D(st, 10), c = { armor, hp: 9e9, max: 9e9 }, CB = { counter: 0, cast: { id: 'reap' }, buff: { warcry: 1, wcMul: 1.25 } }
    const live = Function('townBlock', 'CB', 'v2Stun', 'Math', 'v2CritP', 'D', 'GEAR', 'GROW', 'wearBonus', 'growLvDeal', 'v2Def', 'PERFECT', 'SK', 'v2CritK', code)(
      () => false, CB, () => false, Object.assign(Object.create(Math), { random: () => u, max: Math.max, round: Math.round }), p => p, d, { dmg: 1.18, crit: 0.02 }, { st, core: null }, {}, () => 0.9, () => dealRatio(c, d.v2, 'phys'), { mul: 1.5 }, {}, () => d.critDmg)
    const a = live({ cb: c }, 2.4 * 22, {}), b = R.strike({ id: 'gsCrag' }, c, { d, gear: { dmg: 1.18, crit: 0.02 }, lvDeal: 0.9, war: 1.25, rand: () => u })
    assert.deepEqual([b.value, b.forced, b.rolled], [a.d, a.forced, a.crit])
  }
})
test('升階：傷害 ×1.15、×1.3，第 3 階冷卻 ×0.9', () => {
  const v = t => R.strike({ id: 'gsWave', tier: t }, {}, { d: D(), rand: () => 0.99 }).normal
  assert.deepEqual([v(1), v(2), v(3)], [66, 76, 86]); near(R.cdOf('gsWave', 3), 12.6); assert.equal(R.cdOf('gsWave', 2), 14)
})
test('無視防禦：斷岳斬 40%、穿甲箭 50%，和破甲、命中的破甲率相乘，不會變成負的', () => {
  const d = D({ str: 25, acc: 25 }), c = { armor: 100 }, o = { d, gear, now: 0, rand: () => 0.99 }
  const want = (attr, x, k, mul) => Math.round(x * 22 * mul * (50 + 2 * attr) / (50 + 2 * attr + 100 * k * (1 - d.armorPen)))
  assert.equal(R.strike({ id: 'gsSever' }, c, o).normal, want(25, 2.7, 0.6, d.dmgMul)); assert.equal(R.strike({ id: 'bowPierce' }, c, o).normal, want(25, 1.7, 0.5, d.dmgMul * d.throwMul))
  R.fxSolo(c, 'twSunder', 0); assert.equal(R.strike({ id: 'gsSever' }, c, o).normal, want(25, 2.7, 0.3, d.dmgMul))
})

// ============================== 施放流程與範圍 ==============================
test('迴身橫掃打一圈；崩山斬只打前方 5 公尺直線；斷岳斬前方 6 公尺', () => {
  const ring = [mob(0, 3), mob(3, 0), mob(0, -3), mob(-3.7, 0), mob(0, 4.2)], hitBy = (id, ms) => { const { log } = run(id, ms); return ms.map(m => log.filter(q => q.m === m).length) }
  assert.deepEqual(hitBy('gsSweep', ring), [1, 1, 1, 1, 0])
  assert.deepEqual(hitBy('gsCrag', [mob(0, 5.4), mob(0, 5.8), mob(1.8, 3), mob(2.1, 3), mob(0, -2)]), [1, 0, 1, 0, 0])
  assert.deepEqual(hitBy('gsSever', [mob(0, 6.5), mob(0, 6.7), mob(4, 1.8), mob(0, -3)]), [1, 0, 1, 0])
})
test('命中時間：交叉斬兩刀、亂舞六刀，最後一刀才必暴；卡頓一大格也不會少刀', () => {
  for (const dt of [1 / 240, 1 / 60, 1 / 12, 3]) {
    const a = run('twCross', [mob(0, 2)], { dt }).log, b = run('twFlurry', [mob(0, 2)], { dt }).log
    assert.equal(a.length, 2, 'dt ' + dt); assert.deepEqual(b.map(q => q.rolled), [false, false, false, false, false, true])
    assert.equal(b[5].value, b[5].forced)
  }
  const t = run('twCross', [mob(0, 2)], { dt: 1 / 240 }).log.map(q => q.t); near(t[0], R.NEW.twCross.at, 0.005); near(t[1] - t[0], 0.14, 0.005)
})
test('攻速只縮短揮擊：格擋的 0.8 秒、蓄力的 1 秒不變；法術不看攻速', () => {
  const quick = D({ agi: 55 }, 10), slow = D()
  assert.ok(R.timing('twCross', quick).at < R.timing('twCross', slow).at)
  assert.ok(R.timing('gsGuard', quick).at > 0.8 && R.timing('gsWave', quick).at > 1); assert.ok(R.timing('gsWave', quick).at < R.timing('gsWave', slow).at)
  assert.equal(R.timing('bowRain', quick).gap, 0.5); near(R.timing('meteor', quick).at, R.NEW.meteor.at * quick.castMul)
})
test('貫虹突 7 公尺、流影步 4 公尺：打到沿途每一隻一次；只有流影步、只有小型野獸可以穿過', () => {
  const ms = [mob(0, 3), mob(0.8, 5), mob(3, 5), mob(0, -2)], a = run('gsLunge', ms)
  near(a.W.me.Y, 7, 1e-6); assert.deepEqual(ms.map(m => a.log.filter(q => q.m === m).length), [1, 1, 0, 0])
  near(run('twFlow', [mob(0, 2)]).W.me.Y, 4, 1e-6)
  const pass = id => { let p = null; const W = world([mob(0, 2)]); W.move = (d, a, q) => { p = q }; R.stepCast(R.startCast(id, { d: D(), me: W.me }), 0.1, W); return p }
  assert.equal(pass('twFlow'), true); assert.equal(pass('gsLunge'), false)
  assert.ok(R.canPass(mob(0, 0, { mass: 1.2 }))); assert.ok(!R.canPass(mob(0, 0, { mass: 2.2 }))); assert.ok(!R.canPass(mob(0, 0, { mass: 1, elite: 1 })))
})
test('鐵壁迎擊：只擋正面、只擋 0.8 秒；擋下的傷害加進反砍一次；背後照樣受傷，中斷就清掉', () => {
  const plain = run('gsGuard', [mob(0, 2)]).log[0].value
  const { log, c } = run('gsGuard', [mob(0, 2)], { each(c, W, n) { if (n === 10) assert.ok(R.guardHit(c, 20, 0, 0, 1)); if (n === 20) assert.ok(R.guardHit(c, 10, 1.2, 0, 2)); if (n === 24) assert.ok(!R.guardHit(c, 99, Math.PI, 0, 3)); if (n === 25) assert.ok(!R.guardHit(c, 99, 1.3, 0, 4)); if (n === 50) assert.ok(!R.guardHit(c, 99, 0, 0, 5)) } })
  assert.equal(plain, 44); assert.equal(log.length, 1); assert.equal(log[0].value, 74); assert.equal(c.stored, 0, '反砍後清掉'); assert.ok(log[0].t >= 0.9)
  const cut = run('gsGuard', [mob(0, 2)], { each(c, W, n) { if (n === 10) R.guardHit(c, 30, 0, 0, 1); if (n === 20) { assert.equal(R.interrupt(c), true); assert.equal(c.stored, 0) } } })
  assert.equal(cut.log.length, 0); assert.ok(!R.guarding(cut.c)); assert.equal(run('gsGuard', [mob(0, 2)]).log[0].value, plain, '下一次施放從零開始')
})
test('鐵壁迎擊累積：三階上限 32／37／42，是加在自己攻擊力之後的固定值；同一下攻擊只算一次；滿了照樣擋；反砍掃到側後方', () => {
  const v = (list, o = {}) => run('gsGuard', [mob(0, 2)], { ...o, each(c, W, n) { const q = list[n - 6]; if (q) assert.ok(R.guardHit(c, q[0], 0, 0, q[1])) } }).log[0].value, own = t => 44 * R.tierK(t), tiers = f => [1, 2, 3].map(t => f({ tier: t }))
  assert.deepEqual(tiers(o => v([[20, 1], [20, 2]], o)), [32, 37, 40].map((a, i) => Math.round(own(i + 1) + a))); assert.deepEqual(tiers(o => v([[30, 1], [30, 2]], o)), [32, 37, 42].map((a, i) => Math.round(own(i + 1) + a)))
  assert.equal(v([[20, 7], [20, 7], [20, 7]]), 64); assert.equal(v(Array.from({ length: 40 }, (_, i) => [56, i])), 76); assert.equal(v([[56, 1]], { d: D({ str: 45 }) }), Math.round(66 + 32))
  const ms = [mob(0, 2), mob(2 * Math.sin(2.1), 2 * Math.cos(2.1)), mob(-2 * Math.sin(2.1), 2 * Math.cos(2.1)), mob(0, -2.4)], { log } = run('gsGuard', ms, { each(c, W, n) { if (n >= 6 && n < 15) R.guardHit(c, 25, 0, 0, n) } })
  assert.deepEqual(ms.map(m => log.filter(q => q.m === m).map(q => q.value)), [[76], [76], [76], []])   // 被三隻圍打：一刀反砍三隻，每隻都是同一個上限
})
test('旋刃：在空中時地面攻擊打不到，飛撲打得到；起跳前、落地後照樣會中', () => {
  const live = Function(section('const MOBCB=', 'const MOB_K_SKIP').replace(/const MOB_K=[^\n]*/, '') + '\nreturn MOBCB')()
  const moves = [...Object.values(live.wolf.moves), ...Object.values(live.boar.moves), ...Object.values(live.lynx.moves), ...Object.values(live.deer.moves)]
  const seen = { up: 0, down: 0 }
  const { log } = run('twWhirl', [mob(0, 2)], { sec: 1.6, each(c, W) { for (const M of moves) { const e = R.evades(c, M), up = R.flying(c); assert.equal(e, up && M.shape !== 'leap'); seen[up ? 'up' : 'down']++ } } })
  assert.ok(seen.up && seen.down); assert.equal(log.length, 4); assert.ok(moves.some(M => M.shape === 'leap'))
})
test('後躍射擊：往後 5 公尺、躍起時無敵、射中前方目標', () => {
  let safe = 0; const { W, log } = run('bowHop', [mob(0, 6)], { each(c) { if (R.untouchable(c)) safe++ } })
  near(W.me.Y, -5, 1e-6); assert.ok(safe >= 17 && safe <= 19); assert.equal(log.length, 1); assert.ok(log[0].brk)
})
const ev = (by, cast, o = {}) => ({ id: 'twSunder', by, cast, i: 0, gen: 1, ...o })
test('裂甲多人：防禦 25。甲、乙同時命中仍是 12.5；4.9 秒有效刷新到 9.9；5.1 秒重送不延長；9.9 秒恢復；甲乙換序結果一樣', () => {
  for (const [a, b] of [['amy', 'bob'], ['bob', 'amy']]) {
    const c = { armor: 25, st: 'chase' }, at = t => R.armorNow(c, t)
    assert.ok(R.fxHit(c, 1, ev(a, 1), 0)); assert.equal(at(0), 12.5); assert.ok(R.fxHit(c, 1, ev(b, 1), 0)); assert.equal(at(0), 12.5); assert.equal(at(4.99), 12.5); assert.equal(R.sunderBy(c, 1), b); assert.equal(at(5), 25)
    const d = { armor: 25, st: 'chase' }; R.fxHit(d, 1, ev(a, 1), 0); const row = R.fxHit(d, 1, ev(b, 1), 4.9); assert.deepEqual(row, ['twSunder', b, 1, 2])
    assert.equal(R.fxHit(d, 1, ev(b, 1), 5.1), null); assert.equal(R.armorNow(d, 9.89), 12.5); assert.equal(R.armorNow(d, 9.9), 25); assert.equal(R.sunderBy(d, 9.8), b); assert.equal(R.sunderBy(d, 9.9), '')
  }
})
test('裂甲多人：其他人照廣播套用，亂序、重送的舊號碼不能覆寫；路上的時間要扣掉；兩邊同一刻恢復', () => {
  const host = { armor: 25 }, amy = { armor: 25 }, late = { armor: 25 }, r1 = R.fxHit(host, 1, ev('amy', 1), 0), r2 = R.fxHit(host, 1, ev('bob', 1), 4.9), wire = JSON.parse(JSON.stringify([r1, r2]))
  assert.ok(R.fxSync(amy, 1, wire[0], 100.1, 0.1)); assert.ok(R.fxSync(amy, 1, wire[1], 105.1, 0.2)); for (const t of [0, 3, 4.95, 9.89, 9.9]) assert.equal(R.armorNow(amy, 100 + t), R.armorNow(host, t), t)
  assert.ok(R.fxSync(late, 1, wire[1], 5)); assert.equal(R.fxSync(late, 1, wire[0], 8), false); assert.equal(R.armorNow(late, 9.99), 12.5); assert.equal(R.armorNow(late, 10), 25)
  assert.equal(R.fxSync(amy, 1, wire[1], 109), false); assert.equal(R.armorNow(amy, 110), 25)
  assert.ok(R.fxSync({ armor: 25 }, 1, wire[0], 60, 9) && true); const old = { armor: 25 }; R.fxSync(old, 1, wire[0], 60, 9); assert.equal(R.armorNow(old, 60), 25)   // 到的時候早就過期
})
test('裂甲多人：倒下、重生、回家回滿血都清掉，舊事件不能又掛回來；換人掌管只帶剩餘秒數，也記得收過哪些', () => {
  const c = { armor: 25, st: 'chase' }; R.fxHit(c, 1, ev('amy', 1), 0); R.clearFx(c); assert.equal(R.armorNow(c, 1), 25); assert.equal(R.fxHit(c, 1, ev('amy', 1), 1), null)
  assert.equal(R.fxHit(c, 2, ev('amy', 2), 1), null, '上一代的'); assert.ok(R.fxHit(c, 2, ev('amy', 2, { gen: 2 }), 1)); c.st = 'dead'; assert.equal(R.fxHit(c, 2, ev('amy', 3, { gen: 2 }), 2), null)
  const a = { armor: 25 }; R.fxHit(a, 1, ev('amy', 7), 10); const b = { armor: 25 }, pack = JSON.parse(JSON.stringify(R.fxPack(a, 12))); assert.ok(R.fxRestore(b, pack, 500)); assert.equal(R.armorNow(b, 502.9), 12.5); assert.equal(R.armorNow(b, 503), 25)
  assert.equal(R.fxHit(b, 1, ev('amy', 7), 501), null); assert.equal(R.fxHit(b, 1, ev('bob', 1), 501)[3], 2); assert.equal(R.sunderBy(b, 501), 'bob')
  for (const bad of [null, 'x', [1], [-1, [], []], [1, [['gsCrag', 'a', 3]], []], [1, [['twSunder', 'a', 9999]], []]]) { const q = { armor: 25 }; R.fxRestore(q, bad, 0); assert.equal(R.armorNow(q, 5), 25) }   // 亂寫的秒數最多就是表上的 5 秒
})
test('命中事件：不認得的招式、沒有效果的招式、缺欄位、別代、太舊的施放都不收；同一招的不同段各算一次', () => {
  for (const bad of [null, {}, 'x', ev('', 1), ev('amy', -1), ev('amy', 1.5), ev('amy', 1, { i: 99 }), ev('amy', 1, { gen: 9 }), ev('amy', 1, { id: 'gsCrag' }), ev('amy', 1, { id: 'cleave' }), ev('amy', 1, { id: '__proto__' }), ev('amy', 1, { id: ['twSunder'] })]) { const c = { armor: 10 }; assert.equal(R.fxHit(c, 1, bad, 0), null); assert.equal(R.armorNow(c, 0), 10) }
  const c = { armor: 10 }; assert.ok(R.fxHit(c, 1, ev('amy', 40), 0)); assert.equal(R.fxHit(c, 1, ev('amy', 3), 1), null); assert.ok(R.fxHit(c, 1, ev('amy', 39), 1)); assert.ok(R.fxHit(c, 1, ev('amy', 40, { i: 1 }), 1))
})
test('破甲先照原防禦算自己這一刀；還沒到期時補刀，吃得到已經掛著的破甲', () => {
  const m = mob(0, 2, { armor: 60 }), first = run('twSunder', [m]).log[0].value, o = { d: D(), rand: () => 0.99 }
  assert.equal(first, R.strike({ id: 'twSunder' }, { armor: 60 }, o).normal); const c = { armor: 60 }; R.fxSolo(c, 'twSunder', 0); assert.ok(R.strike({ id: 'twSunder' }, c, { ...o, now: 3 }).normal > first)
})
test('減速與定身：時間到恢復，菁英減半', () => {
  const m = mob(0, 2), e = mob(0, 2, { elite: 1 })
  for (const [q, dur] of [[m, 2], [e, 1]]) { assert.ok(R.fxSolo(q.cb, 'bowBind', 0)); assert.equal(R.moveMul(q.cb, dur - 0.01), 0); assert.equal(R.moveMul(q.cb, dur), 1) }
})
test('霜華綻放的緩速不會被冰槍的弱緩速蓋掉；強的先結束，還沒到期的弱的接手；不會把強度和時間各取最大', () => {
  const at = (first, second, gap) => { const c = {}; R.fxHit(c, 1, ev('amy', 1, { id: first }), 0); R.fxHit(c, 1, ev('bob', 1, { id: second }), gap); return t => +R.moveMul(c, t).toFixed(2) }
  let v = at('frostBloom', 'iceSpear', 2)   // 霜華 50%、0～4 秒；冰槍 30%、2～5 秒
  assert.deepEqual([v(2.5), v(3.9), v(4.1), v(4.9), v(5.1)], [0.5, 0.5, 0.7, 0.7, 1])
  v = at('iceSpear', 'frostBloom', 1); assert.deepEqual([v(1.1), v(4.9), v(5.1)], [0.5, 0.5, 1])
  v = at('frostBloom', 'iceSpear', 0.5); assert.deepEqual([v(3.9), v(4.1)], [0.5, 1])
})
test('破空巨刃：蓄滿 1 秒才出手，9 公尺內全部貫穿，一隻只中一次；蓄力時被打中就沒有', () => {
  const ms = [mob(0, 2), mob(0.5, 5), mob(0, 9.8), mob(0, 12), mob(4, 5)], { log } = run('gsWave', ms)
  assert.deepEqual(ms.map(m => log.filter(q => q.m === m).length), [1, 1, 1, 0, 0]); assert.ok(log[0].t > 1.1)
  const cut = run('gsWave', [mob(0, 2)], { each(c, W, n) { if (n === 50) assert.equal(R.interrupt(c), true) } }); assert.equal(cut.log.length, 0)
})
test('蓄力射：按多久差多少，點一下最弱、拉滿最強、一直按 3 秒自己放；穿過第一隻再中一隻', () => {
  const hit = hold => run('bowCharge', [mob(0, 6)], { hold }).log[0]
  assert.deepEqual([hit(0).x, hit(1.25).x, hit(9).x], [1, 2.5, 2.5]); const mid = hit(0.7).x; assert.ok(mid > 1.5 && mid < 2); near(hit(9).t, 3.15, 0.15)
  const ms = [mob(0, 4), mob(0, 7), mob(0, 10)], { log } = run('bowCharge', ms, { hold: 1.3 }); assert.deepEqual(ms.map(m => log.filter(q => q.m === m).length), [1, 1, 0])
  for (const hold of [0, 0.7, 1.1]) assert.equal(run('bowCharge', ms.map(m => mob(m.X, m.Y)), { hold }).log.length, 1, '沒拉滿不貫穿 ' + hold)
  const cut = run('bowCharge', [mob(0, 6)], { hold: 1.3, each(c, W, n) { if (n === 40) { assert.ok(R.holding(c)); R.interrupt(c) } } }); assert.equal(cut.log.length, 0)
})
test('飛行物：一般箭只中第一隻；撞牆就停；快到一格跨過目標也不會漏', () => {
  const ms = [mob(0, 10), mob(0, 14)], n = o => { const { log } = run('bowPierce', ms.map(m => mob(m.X, m.Y)), o); return log.length }
  assert.equal(n(), 1); assert.equal(n({ dt: 0.5 }), 1); assert.equal(n({ wall: (x, y) => y > 5 }), 0)
  assert.equal(run('bowPierce', [mob(0, 27)]).log.length, 0)
})
test('裂天劍、隕火、箭雨：落在目標腳下；沒目標就落在前方最遠處', () => {
  const t = mob(3, 8), by = mob(6, 9), far = mob(-9, 0), a = run('gsSky', [t, by, far]); assert.deepEqual([t, by, far].map(m => a.log.filter(q => q.m === m).length), [1, 1, 0])
  const lone = mob(0, 10.5); assert.equal(run('gsSky', [lone], { target: null }).log.length, 1)
  assert.equal(run('bowRain', [mob(0, 9)]).log.length, 6); const m = run('meteor', [mob(0, 9)]).log; assert.equal(m.length, 1); near(m[0].t, 1.4, 0.05)
})
test('背襲：閃到背後、背擊 +50%；背後站不了人就正面砍，沒有加成', () => {
  const m = mob(0, 5), a = run('twBack', [m]); assert.ok(a.W.me.Y > 5); assert.equal(a.log[0].back, true); assert.equal(a.log[0].value, Math.round(1.8 * 22 * 1.5))
  const b = run('twBack', [mob(0, 2)], { noPlace: true }).log[0]; assert.equal(b.back, false); assert.equal(b.value, 40)
  assert.ok(R.isBehind({ X: 0, Y: 0, head: 0 }, 0, -2)); assert.ok(!R.isBehind({ X: 0, Y: 0, head: 0 }, 2, 0)); assert.ok(!R.isBehind({ X: 0, Y: 0, head: 0 }, 0, 2))
})
test('連鎖閃電：最多再跳 3 隻、每跳一次 ×0.75、不回頭、死掉的不接、太遠就斷', () => {
  const line = [mob(0, 5), mob(0, 9), mob(0, 13), mob(0, 17), mob(0, 21)], { log } = run('chainBolt', line)
  assert.deepEqual(log.map(q => line.indexOf(q.m)), [0, 1, 2, 3]); log.forEach((q, i) => near(q.x, 2.25 * 0.75 ** i))
  const gap = [mob(0, 5), mob(0, 9, { st: 'dead' }), mob(0, 14)]; assert.equal(run('chainBolt', gap).log.length, 1)
})
test('目標中途死亡：多段技能不打屍體、改打旁邊還活著的；單體法術換最近的；都沒有就揮空，不出錯', () => {
  const a = mob(0, 2, { hp: 15, max: 15 }), b = mob(1, 2), { log } = run('twFlurry', [a, b]); assert.equal(log.filter(q => q.m === a).length, 2); assert.equal(log.filter(q => q.m === b).length, 6)
  const kill = m => ({ each(c, W, n) { if (n === 5) m.cb.st = 'dead' } })
  const x = mob(0, 5), y = mob(1, 6); assert.deepEqual(run('chainBolt', [x, y], kill(x)).log.map(q => q.m), [y])
  for (const id of R.IDS) { const m = mob(0, 2); const r = run(id, [m], { ...kill(m), dt: 1 / 60 }); assert.ok(r.log.every(q => q.t < 5 / 60 + 0.001), id); assert.ok(r.c.over, id) }
})
test('被打斷：命中前任何時刻中斷都沒有傷害、不會卡住；已經放出去的箭雨與隕石照樣落下', () => {
  for (const id of R.IDS) {
    const { log, c } = run(id, [mob(0, 2.2)], { each(c, W) { if (!c.over && W.t >= c.time.at * 0.8) assert.equal(R.interrupt(c), true) } })
    assert.equal(log.length, 0, id); assert.ok(c.over, id); assert.equal(R.interrupt(c), false)
  }
  for (const [id, n] of [['bowRain', 6], ['meteor', 1]]) assert.equal(run(id, [mob(0, 9)], { each(c, W) { if (c.hits && !c.over) assert.equal(R.interrupt(c), false) } }).log.length, n)
  const c = R.startCast('twFlurry', { d: D(), me: { X: 0, Y: 0, head: 0 } }); assert.ok(R.canCancel(c, 'dodge')); assert.ok(!R.canCancel(R.startCast('gsCrag', { d: D(), me: {} }), 'dodge')); assert.ok(R.canCancel(null, 'dodge'))
})

// ============================== 多人 ==============================
test('多人：出手端算好的兩個值送給主控，扣血、每個人的跳字完全相同；僵直用同一份招式力', () => {
  for (const id of R.IDS) for (const stun of [0, 0.5]) for (const u of [0, 0.99]) {
    const d = D({ str: 30, acc: 20, int: 30 }, 6), me = { cb: { armor: 25 } }, r = R.resolve({ id, tier: 2 }, me, { d, gear, now: 0, rand: () => u })
    const host = { sp: 'wolf', cb: { hp: 5000, max: 5000, st: 'chase', immune: 0, vx: 0, vy: 0, pz: { sp: 'wolf', v: stun ? 20 : 0, max: 20, idle: 0, stun, half: 0, D: 0.6 } }, net: { gen: 1, accepted: new Map(), book: new Map(), senba: new Map() } }
    const seen = [], row = [0, 1, 0, 0, [[r.normal, r.forced, r.force, d.v2.P, d.v2.T, r.brk ? -0.6 : 0.4, 0, 0, 2, +r.rolled]]]
    settleStrikes(host, 'amy', row, { stagger() {} }, (m, who, v) => { m.cb.hp -= v }, (m, who, v, grade, crit) => seen.push([v, crit]))
    const crit = r.rolled || stun > 0; assert.deepEqual(seen, [[crit ? r.forced : r.normal, crit]], id); assert.equal(5000 - host.cb.hp, seen[0][0])
    if (!stun && r.force && !crit) near(host.cb.pz.v, Math.min(20, r.force * staggerMul('wolf', d.v2.P, d.v2.T)), 1e-9)
  }
  assert.ok(sharedPoise && G.species.wolf)
})
// ============================== 武器、快捷列、冷卻 ==============================
test('拿錯武器：每一招都只認自己那把，說明寫清楚要哪一把；輔助不限', () => {
  for (const id of R.IDS) for (const hand in R.WEAPON) assert.equal(R.lacks(id, hand), hand === R.NEW[id].wp ? '' : '需要' + R.WEAPON[R.NEW[id].wp])
  for (const id of ['wall', 'heal', 'warcry', 'blink', 'enFire', 'enIce']) for (const hand in R.WEAPON) assert.equal(R.lacks(id, hand), '')
  assert.equal(R.lacks('以後的招式', 'gs'), '')
  const cds = R.createCooldowns(), g = G0({ sk: ['gsSweep'] })
  const why = o => R.blockedBy('gsSweep', { g, hand: 'gs', cds, mp: 99, ...o })
  assert.equal(why(), ''); assert.equal(why({ hand: 'tw' }), '需要雙手劍'); assert.equal(why({ g: G0() }), '尚未學會'); assert.equal(why({ mp: 1 }), '魔力不足')
  assert.equal(R.blockedBy('以後的招式', { g, hand: 'gs', cds, mp: 99 }), '這個版本沒有這招')
})
test('冷卻：每招自己算；1 秒間隔只管出招那把，換手馬上能放；換手不會重置冷卻', () => {
  const cds = R.createCooldowns(), g = G0({ sk: ['gsSweep', 'gsCrag', 'twCross', 'heal'] }), can = (id, hand) => R.blockedBy(id, { g, hand, cds, mp: 99 })
  cds.use('gsSweep', 'gs', 6)
  assert.equal(can('gsCrag', 'gs'), 'gap'); assert.equal(can('twCross', 'tw'), ''); assert.equal(can('heal', 'tw'), ''); assert.equal(can('gsSweep', 'gs'), '冷卻中')
  cds.use('heal', 'tw', 16); for (let i = 0; i < 60; i++) cds.step(1 / 60)
  assert.equal(can('gsCrag', 'gs'), ''); assert.equal(can('heal', 'gs'), '冷卻中'); near(cds.left('gsSweep'), 5, 1e-6); assert.equal(cds.total('gsSweep'), 6)
  cds.step(5.1); assert.equal(can('gsSweep', 'gs'), ''); assert.equal(cds.left('gsSweep'), 0)
})
test('學會後放進裝著那把武器的快捷列；沒裝就不亂放；滿了不擠掉別人；兩套互不影響', () => {
  const SK = id => ({ t: 'sk', id }), bars = [[SK('cleave'), null, null], [{ t: 'it', id: 'potion' }, SK('gsSweep'), null]], kinds = ['sw', 'gs']
  assert.deepEqual(R.placeFor(bars, kinds, 0, 'gsCrag'), { bar: 1, i: 2 }); assert.deepEqual(R.placeFor(bars, kinds, 0, 'gsSweep'), { bar: 1, i: 1 }); assert.deepEqual(R.placeFor(bars, kinds, 0, 'twCross'), { bar: -1, i: -1 })
  assert.deepEqual([0, 1].map(on => R.placeFor(bars, kinds, on, 'heal').bar), [0, 1]); assert.deepEqual(R.placeFor([[SK('a')], []], kinds, 0, 'cleave'), { bar: 0, i: -1 })
})
test('換武器模組併入後：提示文字和這裡相同（還沒併就跳過）', async t => {
  let ws; try { ws = await import('./weapon_swap.mjs') } catch { return t.skip('weapon_swap.mjs 還沒併入') }
  for (const id of Object.keys(ws.NEED)) for (const hand in R.WEAPON) assert.equal(ws.lacks(id, hand), R.lacks(id, hand))
  assert.deepEqual(Object.fromEntries(Object.entries(ws.KINDS).map(([k, v]) => [k, v.name])), R.WEAPON)
})
