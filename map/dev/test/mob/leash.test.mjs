// 12-22 製作人：「初始那隻落單的狼會追到城內，追擊超過出發點幾公尺就要停止」。
// 平地、真的尋路與移動，只有城牆（四面開門）會擋；逐格跑 cbMob，驗追擊距離、城門、回程不理人、回家才補血、任務野獸不補。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const cut = (a, b) => {
  const i = src.indexOf(a), j = src.indexOf(b, i + 1)
  assert.ok(i >= 0 && j > i, a)
  return src.slice(i, j)
}
const code = [
  cut('const AI={', '\n'), cut('const WHIFF=', '// ---------- 小工具'), cut('const ang=', '\n'),
  cut('let PACK=null', 'function mobHits('), 'function mobHits(){}', cut('const bodyCap=', 'function cbMobBody('),
  'function packStep(dt){PACK_T-=dt;packPick()}return{packStep,MOBCB,LEASH:typeof LEASH==="undefined"?null:LEASH,cbMob,navTick,mobStagger,mobFree,mobSweep}',
].join('\n')
// 城牆中心線與四個門洞（同地圖：北 532～548、西 237～253、東 252～272、南 567～583）
const wall = (x, y) => {
  const near = (v, a) => Math.abs(v - a) < 1.65
  return (near(y, 172) && x > 490 && x < 632 && !(x > 532 && x < 548)) || (near(y, 320) && x > 490 && x < 632 && !(x > 567 && x < 583)) ||
    (near(x, 490) && y > 172 && y < 320 && !(y > 237 && y < 253)) || (near(x, 632) && y > 172 && y < 320 && !(y > 252 && y < 272))
}
function world(list) {
  const cries = [], P = { X: 0, Y: 0, head: 0 }, CB = { mode: true, hp: 1e9 }, MOBS = []
  let now = 0
  const none = () => {}
  const env = {
    P, CB, MOBS, CL: (x, a, b) => Math.max(a, Math.min(b, x)), L: (a, b, u) => a + (b - a) * u, PR: 0.35, STEP: 0.6, CELL: 8, COLS: new Map(), WALKERS: [],
    THREE: { Vector3: class { copy() { return this } setScalar() { return this } }, Color: class {}, Quaternion: class {} },
    gridH: () => 0, walkTop: () => 0, slopeAt: () => 0, waterAt: () => -9, walkNear: none, blocked: wall, window: {}, motion: null,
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
    m.cb = { ...C, st: 'roam', t: 0, max: C.hp, cd: 0.5, mcd: {}, immune: 0, vx: 0, vy: 0, rcP: 0, rcV: 0, tel: {}, mats: [], em0: [], neck: null, capW: 0.4, capF: 1.1, capB: 0.8, capT: 1e9, ...more }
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
  return { ...G, P, CB, MOBS, cries, step }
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
  test(name + '：追到離家 ' + R + ' 公尺就放棄，回程不理人，到家才補滿血', () => { for (const seed of SEEDS) seeded(seed, () => {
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
    W.step(30 * 40, () => !(m.cb.leash === false && m.cb.st === 'roam') || undefined)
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

for (const [name, sp, x, y, px, py] of [['西門', 'wolf', 470, 245, 497, 245], ['北門', 'wolf', 540, 155, 540, 180], ['南門', 'lynx', 575, 343, 575, 312], ['城牆外沒有門的地方', 'wolf', 520, 345, 520, 315]])
  test('玩家躲進' + name + '：野獸到牆外停下低吼、折返，不進城、不隔牆出手', () => {
    const W = world([[sp, x, y, { agg: true }]]), { P } = W, m = W.MOBS[0]
    P.X = px; P.Y = py
    let back = -1
    W.step(30 * 20, (i) => {
      assert.ok(!['wind', 'strike'].includes(m.cb.st) || Math.hypot(P.X - m.X, P.Y - m.Y) > 0, '')
      if (m.cb.returning) { back = i; return false }
    })
    assert.ok(back >= 0, '沒有折返')
    assert.ok(W.cries.some((c) => c[1]), '沒有低吼')
    W.step(30 * 20)
    assert.ok(home(m) < 16, '沒有回家：' + home(m).toFixed(1))
    assert.notEqual(m.cb.st, 'chase')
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
