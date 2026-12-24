// 讀正式頁面地形、戰鬥與同步模組。略去場景障礙、音效與特效，傷害結算記錄到 hurtHero 入口。
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createMobSync } from '../../../mp/mobsync.mjs'
import { createRequire } from 'node:module'
import { bites } from '../../game/croc_motion.mjs'
const map = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8')
const page = map('index.html')
function part(a, b) {
  const i = page.indexOf(a),
    j = page.indexOf(b, i + 1)
  assert(i >= 0 && j > i, a)
  return page.slice(i, j)
}
const terrain = Function(
  part('const SS=(a,b,x)', 'const noise=') +
    part('const noise=', '\nconst E=(X,Y,h=0)') +
    part('const CLIFF=', 'const REG=') +
    part('const RIV=[', 'function slopeAt(') +
    `
for(let y=470;y<=560;y+=R)for(let x=660;x<=750;x+=R)G[gk(x,y)]=H(x,y)
return {slopeAt:(x,y)=>{const k=gk(x,y);return Math.hypot(G[k+1]-G[k-1],G[k+NX]-G[k-NX])/(2*R)},banksAt,RIV,near,waterNear,TIDE,tf,get tide(){return tide},gridH,waterAt,ROUTES,depth:(x,y,t)=>{tide=t;return waterAt(x,y)-gridH(x,y)}}
`,
)()
const THREE = createRequire(import.meta.url)('three')
globalThis.window = {}
const spawns = Function(part('const SPAWN=[', '/* 12-21 岩羊改成野外') + ';return SPAWN')()
const banks = spawns.filter((s) => s[0] === 'croc')
assert.deepEqual(
  banks.map((s) => [s[3], s[5], s[7]]),
  [
    [1, 168, 8],
    [1, 169, 9],
  ],
)
const { gridH, waterAt, near, ROUTES } = terrain
const targets = [1, 2].flatMap((i) =>
  Object.values(JSON.parse(map('dev/game/quests_act' + i + '.json')).targets),
)
for (const [, x, y] of banks) {
  const depth = terrain.depth(x, y, 'mid')
  const road = Math.min(...Object.values(ROUTES).map((r) => near(r.P, x, y).d - r.w / 2))
  const goal = Math.min(...targets.map((t) => Math.hypot(x - t.x, y - t.y) - (t.radius || 0)))
  console.log(x, y, '中潮水深、至路緣、任務區緣', depth.toFixed(2), road.toFixed(2), goal.toFixed(2))
  assert(depth > -0.6 && depth < 0.31)
  assert(Math.min(road, goal) > 8 + 4)
}
const code = [
  part('function warningMesh(', 'function makeTel2('),
  part('const SW_D=', '\n'),
  part('const AI={', '\n'),
  part('const WHIFF=', '// ---------- 小工具'),
  part('const ang=a=>', '\n'),
  part('let PACK=null', 'function sharedAdopt('),
  part('const bodyCap=', 'function cbMobBody('),
  part('function cbMobBody(', '// 12-14 Codex #4'),
  part('function tryMove(nx,ny,near)', '\n}\n') + '\n}',
  'function tick(dt){PACK_T-=dt;packPick();navTick()}',
  'return {crocBackStep,cbMobBody,tryMove,mobInit,cbMob,sharedStrike,fitWarning,crocBiteHit,crocBank,mobFree,tick,MOBCB,chooseMove}',
].join('\n')
function world(s) {
  const [sp, X, Y, , rad, extraId, , lv] = s
  const P = { X, Y: Y - 30, y: 0 },
    CB = { hp: 1e6 },
    MOBS = [],
    hits = []
  const none = () => {}
  const tel = () => ({
    visible: false,
    position: new THREE.Vector3(),
    rotation: {},
    userData: {},
    material: { uniforms: { uF: {}, uA: {} } },
  })
  const env = {
    ...terrain,
    get tide() {
      return terrain.tide
    },
    scene: new THREE.Scene(),
    THREE,
    P,
    CB,
    MOBS,
    hits,
    PR: 0.35,
    MAXRISE: 1,
    BODY: 1.8,
    deckCeiling: () => Infinity,
    heroFloor: gridH,
    STEP: 0.6,
    CELL: 8,
    COLS: new Map(),
    WALKERS: [],
    motion: null,
    SV2: null,
    WOLFMOD: { R: { brushBlocked: () => false } },
    CL: (v, a, b) => Math.max(a, Math.min(b, v)),
    L: (a, b, t) => a + (b - a) * t,
    E: (x, y, z) => new THREE.Vector3(x - 600, z, 550 - y),
    window: {},
    hurtHero: (damage, m) => {
      assert(damage > 0)
      hits.push(m.cb.mv)
    },
    blocked: () => false,
    walkTop: gridH,
    OLD_FX: true,
    makeTel: tel,
    makeTel2: tel,
    skillFX: null,
  }
  const scope = new Proxy(env, {
    has: () => true,
    get: (o, k) =>
      k === Symbol.unscopables ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : none,
  })
  const api = Function('env', 'with(env){return (function(){' + code + '})()}')(scope)
  const m = {
    sp,
    X,
    Y,
    hx: X,
    hy: Y,
    rad,
    extraId,
    y: gridH(X, Y),
    head: 0,
    spec: { len: 3.4 },
    r: 1.02,
    v: 0.43,
    acts: {},
    g: new THREE.Group(),
    croc: {},
    crocStats: {
      lv,
      hp: Math.round(260 * (1 + 0.13 * (lv - 4))),
      dmg: Math.round(20 * (1 + 0.13 * (lv - 4))),
    },
  }
  MOBS.push(m)
  api.mobInit(m)
  const c = m.cb
  Object.assign(c, { cd: 0.5, capW: 0.4, capF: 1.1, capB: 0.8, capT: 1e9 })
  assert.deepEqual([c.lv, c.hp, c.dmg], lv === 8 ? [8, 790, 38] : [9, 858, 41])
  for (const [k, v] of Object.entries(bites)) for (const key in v) assert.equal(c.moves[k][key], v[key])
  function run(n) {
    for (let i = 0; i < n; i++) {
      P.y = gridH(P.X, P.Y)
      api.cbMob(m, 1 / 60)
      api.tick(1 / 60)
      m.y = gridH(m.X, m.Y)
      m.va = m.v1 || 0
      assert(api.crocBank(m, m.X, m.Y) <= 5)
    }
  }
  return { m, c, hits, P, run, env, ...api }
}
for (const s of banks) {
  const { m, c, P, run, crocBank } = world(s)
  run(30)
  assert.equal(c.st, 'roam')
  P.X = m.X + 7
  P.Y = m.Y
  run(2)
  assert.equal(c.st, 'chase')
  run(120)
  assert(m.X > m.hx + 1)
  const sign = s[5] === 168 ? -1 : 1
  P.X = m.X
  P.Y = m.hy + sign * 17
  assert(crocBank(m, P.X, P.Y) > 12)
  run(1)
  assert(!c.agg && c.returning)
  P.X = m.X + 5
  P.Y = m.Y
  Object.assign(c, { st: 'stag', stagD: 0.2, t: 0, agg: true })
  run(15)
  assert(c.returning && !c.agg)
  P.Y = m.hy + sign * 17
  run(900)
  assert(!c.returning && c.st === 'roam')
  assert(Math.hypot(m.X - m.hx, m.Y - m.hy) < 0.81)
}
for (const [d, key] of [
  [2.5, 'croc_snap'],
  [4, 'croc_lunge'],
]) {
  const { m, c, P, run, hits } = world(banks[0])
  m.head = Math.PI / 2
  P.X = m.X + d
  P.Y = m.Y
  c.hp = 10
  run(119)
  console.log(key, c.st, c.mv, hits, m.X, m.Y)
  assert.deepEqual(hits, [key])
  assert.equal(c.wind, bites[key].wind)
  assert.equal(c.rec, bites[key].recover)
}
// 兩岸三段潮位共用同一條河岸線。追擊中在 12 m 內仍鎖定，超過立即解除。
for (const tide of ['low', 'mid', 'high'])
  for (const s of banks) {
    const { m, c, P, run, crocBank, mobFree } = world(s)
    terrain.depth(m.X, m.Y, tide)
    const sign = s[5] === 168 ? -1 : 1
    P.X = m.X
    P.Y = m.Y + sign * 2
    run(10)
    assert(c.agg)
    for (const limit of [11.9, 12.1]) {
      let y = m.hy
      while (crocBank(m, m.X, y) < limit) {
        y += sign * 0.02
        assert(Math.abs(y - m.hy) < 20)
      }
      assert(!mobFree(m.X, y, m))
      P.Y = y
      run(1)
      assert.equal(!!c.agg, limit < 12)
    }
  }
// 使用正式註冊與快照封包，檢查舊物種區段與普通鱷魚，不建立網路連線。
const MOBS = []
for (const [sp, X, Y, n, , id] of spawns)
  for (let i = 0; i < n; i++) {
    if (sp === 'croc') MOBS.push(world(banks.find((s) => s[5] === id)).m)
    else
      MOBS.push({
        sp,
        X,
        Y,
        head: 0,
        extraId: id === undefined ? null : id + i,
        cb: { hp: 100, max: 100, st: 'roam', moves: {}, mcd: {} },
      })
  }
const room = {
  peerId: 'aa',
  connected: () => true,
  peers: () => [],
  presence(p) {
    this.pr = p
  },
}
const sync = createMobSync(room, { MOBS, P: { X: 700, Y: 510 }, CB: {}, statsV2: true })
sync.tick(1)
room.peers = () => [{ peer: 'zz', presence: { g: 'm1', mv: room.pr.mv, b72: [1, 0, 0, 0], s: [700, 510] } }]
sync.tick(1)
for (const [sp, start, count] of [
  ['boar', 0, 21],
  ['wolf', 100, 19],
  ['deer', 150, 8],
  ['ibex', 160, 8],
  ['croc', 168, 2],
]) {
  const ids = MOBS.filter((m) => m.sp === sp).map((m) => m.net.id)
  assert.deepEqual(
    ids,
    Array.from({ length: count }, (_, i) => start + i),
  )
}
assert.deepEqual(
  room.pr.w72.map((row) => row[0]),
  MOBS.filter((m) => m.net)
    .map((m) => m.net.id)
    .sort((a, b) => a - b),
)
console.log('多人快照', room.pr.mv, room.pr.w72.length)
// 多人重整後，巡走轉頭會掃到遠方的共享鱷魚。先驗遠距篩選，再驗近距膠囊。
{
  const nearby = []
  const { pairReach, bodyGap, mobBodyBlock } = Function(
    'MOBS',
    'CL',
    part('const SEGP=', 'function mobTurn(') + '\nreturn {pairReach, bodyGap, mobBodyBlock}',
  )(nearby, (x, a, b) => Math.max(a, Math.min(b, x)))
  const shared = MOBS.filter((m) => m.net)
  const croc = shared.find((m) => m.net.id === 168)
  const wolf = shared.find((m) => m.sp === 'wolf')
  const a = { ...wolf, X: 0, Y: 0, head: 0, g: { visible: true } }
  const b = { ...croc, X: 80, Y: 0, head: 0, g: { visible: true } }
  nearby.push(a, b)
  assert.equal(mobBodyBlock(a, 0, 0, 0.1), false)
  for (const m of shared) {
    assert.ok(Number.isFinite(pairReach(m)), m.sp)
    assert.ok(Number.isFinite(bodyGap(m, m.X, m.Y, m.head, croc)), m.sp)
  }
  b.X = 1.25
  assert.equal(mobBodyBlock(a, 0.1, 0, 0), true)
  assert.equal(mobBodyBlock(b, 1.15, 0, 0), true)
  b.X = 1.1
  assert.equal(mobBodyBlock(b, 1.15, 0, 0), false)
}
// 從對岸回巢，途中實際經過深水，再死亡、在玩家離開後回到原本編號的出生點。
for (const s of banks) {
  const { m, c, P, run } = world(s)
  terrain.depth(m.X, m.Y, 'mid')
  m.Y += s[5] === 168 ? 6 : -6
  m.y = gridH(m.X, m.Y)
  c.st = 'chase'
  c.agg = true
  let maxDepth = 0
  for (let i = 0; i < 900; i++) {
    run(1)
    maxDepth = Math.max(maxDepth, waterAt(m.X, m.Y) - m.y)
  }
  console.log('涉水回巢', s[5], maxDepth.toFixed(2), Math.hypot(m.X - m.hx, m.Y - m.hy).toFixed(2))
  assert(maxDepth > 0.5 && !c.returning && Math.hypot(m.X - m.hx, m.Y - m.hy) <= 0.81)
  Object.assign(c, { st: 'dead', hp: 0, t: 18 })
  run(1)
  assert.deepEqual([m.X, m.Y, c.hp, c.st], [m.hx, m.hy, c.max, 'roam'])
}
// 僅替換物品字典，實跑掉落分支，確認 50% 邊界、普通金幣與首領倍率。
const loot = map('dev/game/loot.mjs')
const roll = Function(
  'ITEMS',
  loot
    .slice(loot.indexOf('export const SPECIES'), loot.indexOf('export function grant'))
    .replaceAll('export ', '') + ';return rollKill',
)({ meat: 1, pelt_croc: 1 })
for (const lv of [8, 9]) {
  const ordinary = roll('croc', lv, false, 1, () => 0.49)
  assert.deepEqual(ordinary.items, [['pelt_croc', 1]])
  assert.deepEqual(roll('croc', lv, false, 1, () => 0.5).items, [])
  assert.equal(ordinary.gold, Math.round((5 + 7 * 0.49) * (1 + (lv - 1) * 0.15) * 1.5))
  assert(roll('marsh', lv, false, 1, () => 0.49).gold > 5 * ordinary.gold)
}
// 固定姿勢跨潮位，沿岸檢查正式預警網格。嘴尖前方、側邊和舊保底圓都要對上。
{
  const { m, c, fitWarning, crocBiteHit, crocBank } = world(banks[0])
  crocBank(m, m.X, m.Y)
  m.head = 0
  const M = c.moves.croc_snap,
    T = c.tel.croc_snap
  for (const level of ['mid', 'low', 'high']) {
    terrain.depth(m.X, m.Y, level)
    fitWarning(m, T, M)
    T.updateMatrixWorld()
    const pos = T.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(T.matrixWorld)
      const x = p.x + 600,
        y = 550 - p.z
      assert(p.y >= Math.max(gridH(x, y), waterAt(x, y)) + 0.0649)
    }
  }
  const u = T.material.uniforms
  assert.equal(u.shape.value, 3)
  for (const h of [0, 1.7, -2.4]) {
    m.head = h
    fitWarning(m, T, M)
    T.updateMatrixWorld()
    for (let i = -40; i <= 40; i++)
      for (let j = -10; j < 45; j++) {
        const dx = i / 10,
          dy = j / 10
        const p = T.worldToLocal(new THREE.Vector3(m.X + dx - 600, 0, 550 - m.Y - dy))
        const inside = Math.hypot(p.x, p.z) < u.radius.value && Math.atan2(Math.abs(p.x), p.z) < u.arc.value
        assert.equal(crocBiteHit(m, M, dx, dy), inside)
      }
  }
}
// 高潮玩家在深水、滯後區仍游泳、預備途中入水、遠端命中回放。
for (const s of banks) {
  const { m, c, P, run, hits, mobFree, sharedStrike } = world(s)
  const side = s[5] === 168 ? 1 : -1
  P.X = m.X
  P.Y = m.Y + side * 2.6
  assert(terrain.depth(P.X, P.Y, 'high') > 1.108)
  assert(!mobFree(P.X, P.Y, m))
  run(120)
  assert(!c.agg && !hits.length)
  P.X = m.X + 2.5
  P.Y = m.Y
  m.head = Math.PI / 2
  P.swim = true
  run(60)
  assert(!c.agg)
  P.swim = false
  for (let f = 0; f < 120 && c.st !== 'wind'; f++) run(1)
  assert.equal(c.st, 'wind')
  P.X = m.X
  P.Y = m.Y + side * 2.6
  run(1)
  assert(!c.agg && !c.tel.croc_snap.visible)
  m.net = { tested: 0, attack: 1 }
  m.head = side > 0 ? 0 : Math.PI
  c.t = 0.12
  sharedStrike(m, c.moves.croc_snap, m.X, m.Y, true)
  assert.equal(hits.length, 0)
  assert.equal(m.net.tested, 1)
}

// 每格用玩家正式移動與野獸身體校正，持續往中心擠，包含尾側起始重疊。
const results = []
for (const s of banks)
  for (const side of [-1, 1, 0]) {
    const { m, P, c, hits, tick, tryMove, cbMobBody } = world(s)
    terrain.depth(m.X, m.Y, 'mid')
    m.o = true
    // 正式待機骨架非尾骨界線 F=1.484、W=.493、B=.118，依 capMeasure 換算。
    Object.assign(c, { capW: 0.543, capF: 1.021, capB: 0.083 })
    Object.assign(P, { X: m.X + side, Y: m.Y - (side ? 0 : 1), onG: true })
    let attacks = 0
    for (let i = 0; i < 900; i++) {
      const dx = m.X - P.X,
        dy = m.Y - P.Y,
        d = Math.hypot(dx, dy)
      P.y = gridH(P.X, P.Y)
      if (d > 0.9) tryMove(P.X + (dx * 0.06) / d, P.Y + (dy * 0.06) / d)
      const prev = c.st
      cbMobBody(m, 1 / 30)
      tick(1 / 30)
      m.y = gridH(m.X, m.Y)
      m.va = m.v1 || 0
      if (prev !== 'wind' && c.st === 'wind' && c.mv === 'croc_snap') attacks++
    }
    console.log(s[5], ['左', '右', '後'][side === 0 ? 2 : side < 0 ? 0 : 1], attacks, hits.length, c.st)
    results.push(attacks >= 5 && hits.includes('croc_snap'))
  }
assert(results.every(Boolean))
// 右側被貼，正左方設岩壁或深水。直退必須被拒，仍能沿邊側移。
for (const wall of ['rock', 'deep']) {
  const { m, c, P, env, crocBackStep } = world(banks[0])
  terrain.depth(m.X, m.Y, 'mid')
  c.agg = true
  c.st = 'chase'
  c.closeT = 0.6
  P.X = m.X + 1
  P.Y = m.Y
  const limit = m.X - 0.01
  let blocked = 0
  const barrier = (x) => x < limit && ++blocked > 0
  if (wall === 'rock') env.blocked = barrier
  else env.waterAt = (x, y) => (barrier(x) ? gridH(x, y) + 2 : waterAt(x, y))
  crocBackStep(m, 1, Math.PI / 2, 1 / 30)
  assert(blocked > 0 && m.X >= limit && Math.abs(m.Y - m.hy) > 0.04, wall)
}
