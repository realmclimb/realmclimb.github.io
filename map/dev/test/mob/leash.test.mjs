// 12-22 製作人：「初始那隻落單的狼會追到城內，追擊超過出發點幾公尺就要停止」。
// 平地、真的尋路與移動，只有城牆（四面開門）會擋；逐格跑 cbMob，驗追擊距離、城門、回程不理人、回家才補血、任務野獸不補。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMobSync } from '../../../mp/mobsync.mjs'

const src = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const cut = (a, b) => {
  const i = src.indexOf(a), j = src.indexOf(b, i + 1)
  assert.ok(i >= 0 && j > i, a)
  return src.slice(i, j)
}
const code = [
  cut('const AI={', '\n'), cut('const WHIFF=', '// ---------- 小工具'), cut('const ang=', '\n'),
  cut('let PACK=null', 'function mobHits('), 'function mobHits(){}', cut('const bodyCap=', 'function cbMobBody('),
  cut('const _hp=', '\n'), cut('function hitMob(', 'function impact('), 'function impact(){}', cut('function skillHit(', '// 技能列（畫面下方）'), cut('const PROJ=[]', '// 鐵壁的護盾'),
  'function packStep(dt){PACK_T-=dt;packPick()}return{packStep,MOBCB,LEASH:typeof LEASH==="undefined"?null:LEASH,cbMob,navTick,mobStagger,mobFree,mobSweep,hitMob,skillHit,proj,stepProj,explode}',
].join('\n')
// 城牆中心線與四個門洞（同地圖：北 532～548、西 237～253、東 252～272、南 567～583）
const wall = (x, y) => {
  const near = (v, a) => Math.abs(v - a) < 1.65
  return (near(y, 172) && x > 490 && x < 632 && !(x > 532 && x < 548)) || (near(y, 320) && x > 490 && x < 632 && !(x > 567 && x < 583)) ||
    (near(x, 490) && y > 172 && y < 320 && !(y > 237 && y < 253)) || (near(x, 632) && y > 172 && y < 320 && !(y > 252 && y < 272))
}
function world(list) {
  const cries = [], notes = [], P = { X: 0, Y: 0, head: 0 }, CB = { mode: true, hp: 1e9, stats: { hits: 0 } }, MOBS = []
  let now = 0
  const none = () => {}
  const env = {
    P, CB, MOBS, CL: (x, a, b) => Math.max(a, Math.min(b, x)), L: (a, b, u) => a + (b - a) * u, PR: 0.35, STEP: 0.6, CELL: 8, COLS: new Map(), WALKERS: [],
    THREE: { Vector3: class { copy() { return this } setScalar() { return this } set() { return this } clone() { return this } add() { return this } }, Color: class {}, Quaternion: class {} },
    gridH: () => 0, walkTop: () => 0, slopeAt: () => 0, waterAt: () => -9, walkNear: none, blocked: wall, window: {}, motion: null, SV2: null, cbEnemies: () => MOBS.filter((m) => m.cb.st !== 'dead'),
    D: { crit: 0 }, GEAR: { crit: 0, dmg: 1, heavy: 1 }, GROW: { st: {} }, wearBonus: {}, FEEL: {}, SK: {}, bodyR: () => 0.9, v2Def: () => 1, growLvDeal: () => 1, v2CritP: () => 0, v2CritK: () => 1, v2Stun: () => false,
    hitPoint: () => ({ clone() { return this }, add() { return this } }), dmgNum: (at, text) => notes.push(text), skillFX: { magic: { fly() {}, cast() {}, impact() {} }, feedback() {} },
    WOLFMOD: { R: { brushBlocked: () => false } }, performance: { now: () => (now += 0.02) }, console, mobCry: (m, roar) => cries.push([m, roar]),
  }
  const scope = new Proxy(env, {
    has: () => true,
    get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : none),
    set: (o, k, v) => ((o[k] = v), true),
  })
  const G = new Function('__env', 'with(__env){return (function(){' + code.replace(/^const mapBlocked=.*$/m, 'const mapBlocked=null') + '})()}')(scope)
  for (const [sp, X, Y, more] of list) {
    const C = G.MOBCB[sp], m = { sp, X, Y, hx: X, hy: Y, y: 0, rad: 8, head: 0, v: 1.2, r: 0.6, st: 'idle', t: 1, spec: { len: 1.8, clips: [] }, o: true, acts: {}, g: { visible: true, position: { x: 0, y: 0, z: 0 } } }
    m.cb = { ...C, st: 'roam', t: 0, max: C.hp, cd: 0.5, mcd: {}, immune: 0, vx: 0, vy: 0, rcP: 0, rcV: 0, tel: {}, mats: [], em0: [], rim: { set() { return this }, multiplyScalar() { return this } }, neck: null, capW: 0.4, capF: 1.1, capB: 0.8, capT: 1e9, ...more }
    for (const k in C.moves) m.cb.tel[k] = { visible: false, material: { uniforms: { uF: {}, uA: {} } }, position: { copy: none }, rotation: {}, userData: {} }
    MOBS.push(m)
  }
  const step = (n, each, dt = 1 / 30) => {
    for (let i = 0; i < n; i++) {
      for (const m of MOBS) { G.cbMob(m, dt); m.va = m.v1 || 0; assert.ok(!(m.X > 491 && m.X < 631 && m.Y > 173 && m.Y < 319), '野獸進城了 ' + m.X.toFixed(1) + ',' + m.Y.toFixed(1)) }
      G.packStep(dt)
      G.navTick()
      if (each && each(i) === false) return i
    }
    return n
  }
  return { ...G, P, CB, MOBS, cries, notes, step }
}
// 出招挑選有亂數：固定種子，失敗時可以重現
function seeded(seed, run) {
  const old = Math.random
  let s = seed
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647
  try { run() } finally { Math.random = old }
}
const SEEDS = [7, 31337, 7919, 20261222]
const home = (m) => Math.hypot(m.X - m.hx, m.Y - m.hy)
const cases = [['落單灰狼', [['wolf', 300, 262]], 30], ['野豬', [['boar', 300, 262, { agg: true }]], 30], ['狼群', [['wolf', 300, 262], ['wolf', 302, 262], ['wolf', 300, 264]].map((r) => r), 35], ['夜鉤猞', [['lynx', 300, 500]], 45]]

for (const [name, list, R] of cases)
  test(name + '：追到離家 ' + R + ' 公尺就放棄，回程不理人，到家等三秒再慢慢回滿', () => { for (const seed of SEEDS) seeded(seed, () => {
    const W = world(list), { P, MOBS } = W, m = MOBS[0]
    for (const o of MOBS) (o.hx = list[0][1]), (o.hy = list[0][2])
    P.X = m.X + 8; P.Y = m.Y
    // 玩家一直往外跑，保持在前面 7～9 公尺
    let far = 0, gone = -1
    m.cb.hp = m.cb.max * 0.6
    W.step(30 * 60, (i) => {
      const d = Math.hypot(P.X - m.X, P.Y - m.Y)
      if (d < 9) P.X += 0.35
      far = Math.max(far, home(m))
      if (m.cb.returning) { gone = i; return false }
    })
    assert.ok(gone > 0, '一直追，沒有放棄；最遠 ' + far.toFixed(0) + ' 公尺')
    assert.ok(far > R - 9 && far < R + 6, '放棄時離家 ' + far.toFixed(1) + ' 公尺')
    // 玩家貼著牠一路補刀：可以被打，但不停下來、不撲上來，血量不在半路回復
    const hp = m.cb.hp
    let still = 0, worst = 0, x = m.X, y = m.Y
    W.step(30 * 30, (i) => {
      if (home(m) <= R * 0.5 + 0.5) return false
      P.X = m.X + 3; P.Y = m.Y
      if (i % 20 === 0) (m.cb.hp -= 1), (m.cb.agg = true)
      if (i === 40 && m.cb.st !== 'dead') W.mobStagger(m, 0.4)
      assert.ok(!['wind', 'strike'].includes(m.cb.st), '回程又出手')
      still = Math.hypot(m.X - x, m.Y - y) < 0.01 ? still + 1 : 0
      worst = Math.max(worst, still); x = m.X; y = m.Y
    })
    assert.ok(home(m) <= R * 0.5 + 0.5, '沒有往家裡退：離家 ' + home(m).toFixed(1))
    assert.ok(worst < 45, '站著挨打 ' + (worst / 30).toFixed(1) + ' 秒')
    assert.ok(m.cb.hp < hp, '半路就補血')
    P.X = m.X + 300
    W.step(30 * 40, () => m.cb.homeHeal ? false : undefined)
    assert.ok(m.cb.homeHeal)
    const start = m.cb.hp
    W.step(90)
    assert.equal(m.cb.hp, start)
    W.step(30)
    assert.equal(m.cb.hp, start + Math.floor((m.cb.max - start) / 20 + 1e-8))
    W.step(30 * 19)
    assert.equal(m.cb.hp, m.cb.max, '回到家沒有補滿')
    assert.ok(!m.cb.agg)
  }) })

test('任務野獸（不重生的那隻）照樣放棄追擊，但不補血', () => {
  const W = world([['lynx', 300, 500, { noRespawn: 1, hp: 900 }]]), { P } = W, m = W.MOBS[0]
  P.X = 308; P.Y = 500
  W.step(30 * 60, () => { if (Math.hypot(P.X - m.X, P.Y - m.Y) < 9) P.X += 0.35; return m.cb.returning ? false : undefined })
  assert.ok(m.cb.returning)
  P.X = m.X + 300
  W.step(30 * 40)
  assert.ok(home(m) < 25)
  assert.equal(m.cb.hp, 900)
})

// 記下城內的人能不能佔便宜：在城內時野獸新起手幾次、打掉多少血、被重新拉仇恨幾次、多久回到家
function siege(W, m, secs, each) {
  const r = { wind: 0, hurt: 0, pull: 0, back: -1, home: -1 }
  let st = m.cb.st, hp = m.cb.hp, ret = !!m.cb.returning, t = 0
  W.step(secs * 30, (i) => {
    t = i / 30
    each?.(i)
    if (m.cb.st === 'wind' && st !== 'wind') r.wind++
    if (m.cb.hp < hp) r.hurt += hp - m.cb.hp
    if (ret && m.cb.st === 'chase' && st !== 'chase') r.pull++
    if (m.cb.returning && r.back < 0) r.back = t
    if (r.back >= 0 && r.home < 0 && !m.cb.returning) r.home = t
    ;(st = m.cb.st), (hp = m.cb.hp), (ret = !!m.cb.returning)
  })
  return r
}
const hits = {
  普攻: (W, m) => W.hitMob(m, { A: {}, code: 0, k: 1, dmg: 10 }, m.X - W.P.X, m.Y - W.P.Y),
  技能: (W, m) => W.skillHit(m, 10, { strong: 1, kick: 1 }),
  火球爆炸: (W, m) => W.explode(m.X, m.Y, 1, { r: 3, dmg: 10 }, 1, { cast() {}, impact() {} }),
  魔法飛彈: (W, m) => W.proj('missile', W.P.X, W.P.Y, 1, Math.atan2(m.X - W.P.X, m.Y - W.P.Y), { speed: 30, range: 40, dmg: 10 }, { tgt: m }),
}
const gates = [['西門', 'wolf', 470, 245, 497, 245, 480, 245], ['西門，出生點只離城 15 公尺', 'wolf', 475, 245, 497, 245, 482, 246], ['北門', 'wolf', 540, 155, 540, 180, 540, 163], ['南門', 'lynx', 575, 343, 575, 312, 575, 334], ['沒有門的城牆', 'boar', 520, 345, 520, 315, 520, 335]]
for (const [name, sp, x, y, px, py, ox, oy] of gates)
  test('玩家躲進城（' + name + '）繼續打：傷害無效、拉不走仇恨，野獸低吼一次就跑回家', () => {
    for (const [kind, hit] of Object.entries(hits)) seeded(7, () => {
      const W = world([[sp, x, y, { agg: true }]]), { P } = W, m = W.MOBS[0]
      // 先在城外惹牠，再跑進城
      P.X = ox; P.Y = oy
      W.step(20)
      assert.equal(m.cb.agg, true, '城外沒惹到')
      m.cb.cd = 0.3
      P.X = px; P.Y = py
      m.cb.hp = m.cb.max * 0.7
      const r = siege(W, m, 20, (i) => { if (i % 30 === 15) hit(W, m); W.stepProj(1 / 30) }), tag = name + ' ' + kind + ' ' + JSON.stringify(r)
      assert.equal(r.hurt, 0, '城內打得到：' + tag)
      assert.equal(r.pull, 0, '城內拉得走：' + tag)
      assert.ok(r.wind <= 1, '人在城內還一直出手：' + tag) // 跑進城那一刻正在預備的那一招會打完
      assert.ok(r.back >= 0 && r.back < 8 && r.home > 0 && r.home < 16, '沒有好好回家：' + tag)
      assert.equal(W.cries.filter((c) => c[1]).length, 1, '低吼不是一次：' + tag)
      const said = W.notes.filter((n) => n === '城內無法攻擊').length
      assert.ok(said >= 1 && said <= 20, '沒有告訴玩家')
      assert.ok(m.cb.hp < m.cb.max)
      W.step(30 * 20)
      assert.equal(m.cb.hp, m.cb.max)
      // 走出城門就能打，牠也會還手
      P.X = m.X + 2; P.Y = m.Y
      hit(W, m)
      W.stepProj(1 / 30); W.stepProj(1 / 30); W.stepProj(1 / 30)
      assert.ok(m.cb.hp < m.cb.max, '城外打不到：' + tag)
      m.cb.st === 'stag' || assert.ok(m.cb.agg)
      let swung = false
      W.step(150, () => { swung = swung || m.cb.st === 'wind'; return swung ? false : undefined })
      assert.ok(swung, '城外不還手：' + tag)
    })
  })

test('在城內發射、飛行途中才走出城：那一發不算；城外發射的照算', () => {
  for (const inside of [true, false]) {
    const W = world([['wolf', 470, 245]]), { P } = W, m = W.MOBS[0]
    P.X = inside ? 492 : 487; P.Y = 245
    hits.魔法飛彈(W, m)
    P.X = 487
    for (let i = 0; i < 40; i++) W.stepProj(1 / 30)
    assert.equal(m.cb.hp < m.cb.max, !inside)
  }
})

test('打到一半人跑進城：已經撲出來的那一下不隔著牆傷人', () => {
  assert.match(cut('function mobHits(m,M){', '\n'), /townShield\(m\)/)
})

test('撲咬、飛撲、擊退都不能把野獸送進城門', () => {
  const W = world([['wolf', 484, 245]]), m = W.MOBS[0]
  m.head = Math.PI / 2
  W.mobSweep(m, 500, 245)
  assert.ok(m.X < 488, m.X)
  // 已經在門洞裡（舊資料、傳送）只准往外走
  m.X = 489
  assert.equal(W.mobSweep(m, 492, 245), 0)
  assert.ok(W.mobSweep(m, 480, 245) > 8)
})

test('城門口低吼到一半換主控：新主控接著瞪完剩下的時間、跑回家、補滿血，不重新低吼、不撲上來', (t) => {
  let now = 1e5
  t.mock.method(performance, 'now', () => now)
  globalThis.window = {}
  const rooms = []
  const open = (id, W) => {
    const p = { id, online: true, pr: { g: 'm1' }, s: [497, 245] }
    const nop = () => {}
    const world = { hitPoint: () => ({y:0}), burst: nop, dmgNum: nop, MOBS: W.MOBS, CB: W.CB, P: W.P, freePack: nop, hideTel: nop, mobAnim: nop, locoAnim: nop, capMeasure: nop, sfx: nop, mobDie: nop, reward: nop, placeTel: nop, sharedStrike: nop, gridH: () => 0,
      adopt: (m) => Object.assign(m, { st: 'idle', t: 0.3, v1: 0 }), cry: (m) => W.cries.push([m, true]) }
    p.sync = createMobSync({ peerId: id, connected: () => p.online, peers: () => rooms.filter((o) => o !== p && o.online).map((o) => ({ peer: o.id, presence: structuredClone(o.pr) })), presence: (x) => Object.assign(p.pr, structuredClone(x), { s: p.s }) }, world)
    p.W = W
    rooms.push(p)
    return p
  }
  const mk = () => { const W = world([['wolf', 470, 245]]); W.P.X = 497; W.P.Y = 245; return W }
  const a = open('a', mk()), b = open('b', mk())
  const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { now += 1000 / 30; for (const p of rooms) if (p.online) { p.W.step(1); p.sync.tick(1 / 30) } if (each?.(i) === false) return i / 30 } return secs }
  run(5)
  assert.equal(a.sync.host, 'a')
  assert.equal(b.sync.host, 'a')
  const m = a.W.MOBS[0], n = b.W.MOBS[0]
  // 玩家先在城外惹牠再進城
  a.W.P.X = b.W.P.X = 480
  a.s = b.s = [480, 245]
  m.cb.agg = true
  run(1)
  m.cb.hp = m.cb.max * 0.5
  a.W.P.X = b.W.P.X = 497
  a.s = b.s = [497, 245]
  assert.ok(run(10, () => (m.cb.returning && m.cb.warnT < 0.8 ? false : undefined)) < 10, '沒有在城門口停下')
  run(0.2)
  const left = m.cb.warnT, cries = b.W.cries.length
  assert.ok(left > 0.2 && n.cb.leash && n.cb.gated && Math.abs(n.cb.warnT - left) < 0.25, `剩 ${left}，跟隨端 ${n.cb.warnT}`)
  assert.equal(cries, 1)
  a.online = false
  b.W.P.X = 497
  let moved = -1, x = 0
  const back = run(25, (i) => {
    if (b.sync.host !== 'b') return
    if (moved < 0) { moved = i / 30; x = n.X }
    assert.ok(!['wind', 'strike'].includes(n.cb.st) && !(n.cb.st === 'chase'), '換主控後又撲上來')
    if (!n.cb.returning) return false
  })
  assert.ok(moved >= 0 && back < 24, `沒有跑回家 ${moved} ${back}`)
  assert.ok(Math.abs(n.X - 470) < 11, '停在 ' + n.X)
  assert.ok(n.cb.homeHeal)
  const start = n.cb.hp, gen = n.net.gen
  const d = open('d', mk()), q = d.W.MOBS[0]
  run(3)
  assert.equal(n.cb.hp, start)
  run(6)
  assert.equal(n.cb.hp, start + Math.floor((n.cb.max - start) * .3))
  assert.equal(q.cb.homeHeal.start, start)
  assert.ok(Math.abs(q.cb.homeHeal.age - 9) < .2)
  assert.equal(q.net.gen, gen)
  b.online = false
  run(1)
  assert.equal(d.sync.host, 'd')
  assert.ok(q.cb.hp >= n.cb.hp && q.cb.hp < q.cb.max)
  run(14)
  assert.equal(q.cb.hp, q.cb.max)
  assert.equal(q.net.gen, gen + 1)
  // 第二趟是無警戒的普通回巢。從跟隨端出手，測實際傷害帳和快照。
  const e = open('e', mk()), follower = e.W.MOBS[0]
  run(4)
  Object.assign(q.cb, { hp: start, returning: true })
  run(7)
  assert.ok(q.cb.homeHeal && follower.cb.homeHeal)
  follower.net.hit(10, 0, 0, 0, 0, 0, false)
  run(1)
  const after = q.cb.hp
  assert.equal(q.cb.homeHeal, null)
  assert.equal(follower.cb.homeHeal, null)
  assert.equal(follower.cb.hp, after)
  run(23)
  assert.equal(q.cb.hp, after)
  assert.equal(follower.cb.hp, after)
  assert.equal(b.W.cries.length, 1, '換主控後又低吼一次')
})

for (const hz of [30, 60, 144]) test('回巢途中再挨打中止，包含等待中及只差一點血 ' + hz, () => {
  for (const seconds of [2, 8, 22]) {
    const W = world([['boar', 300, 262]]), c = W.MOBS[0].cb
    const start = c.max - (seconds === 22 ? 1 : 100)
    Object.assign(c, { hp: start, returning: true })
    W.step(1 + seconds * hz, null, 1/hz)
    assert.equal(c.hp, start + (seconds === 8 ? 25 : 0))
    const hit = --c.hp
    W.step(25 * hz, null, 1/hz)
    assert.equal(c.hp, hit)
    assert.ok(!c.homeHeal)
  }
})
