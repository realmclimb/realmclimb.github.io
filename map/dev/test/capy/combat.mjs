// 單隻已受擊的水豚，在平坦無障礙場地跑正式戰鬥、玩家移動、膠囊及命中入口。
import { capyMoves } from '../../game/capy_motion.mjs'
import { g } from './fixture.mjs'
g.scale.multiplyScalar(1.7 / 1.15)
g.rotation.y = Math.PI
import { THREE } from '../mob/stage.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const map = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8')
const page = map('index.html')
function part(a, b) {
  const i = page.indexOf(a),
    j = page.indexOf(b, i + 1)
  assert(i >= 0 && j > i, a)
  return page.slice(i, j)
}

const gridH = () => 0,
  waterAt = () => -1e9
const terrain = {
  gridH,
  waterAt,
  slopeAt: () => 0,
  heroFloor: gridH,
  deckCeiling: () => Infinity,
  BODY: 1.8,
  MAXRISE: 1,
}
const code = [
  part('function warningMesh(', 'function makeTel2('),
  part('const SW_D=', '\n'),
  part('const AI={', '\n'),
  part('const WHIFF=', '// ---------- 小工具'),
  part('const ang=a=>', '\n'),
  part('let PACK=null', 'function sharedAdopt('),
  part('const bodyCap=', 'function cbMobBody('),
  part('function cbMobBody(', '\n'),
  part('function tryMove(nx,ny,near)', '\n}\n') + '\n}',
  'function tick(dt){PACK_T-=dt;packPick();navTick()}',
  'return {capMeasure,tryMove,cbMobBody,capySweepHit,mobInit,cbMob,sharedStrike,fitWarning,crocBiteHit,crocBank,mobFree,tick,MOBCB,chooseMove}',
].join('\n')
function world() {
  const X = 696,
    Y = 522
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

  // 僅測試替身使用野豬的非動作欄位，不登記正式物種資料。
  api.MOBCB.capy = {
    ...api.MOBCB.boar,
    body: 0.85,
    speed: 5.5,
    moves: Object.fromEntries(Object.entries(capyMoves).map(([k, v]) => [k, { ...v, dmg: 1 }])),
  }
  const m = {
    sp: 'capy',
    X,
    Y,
    hx: X,
    hy: Y,
    head: 0,
    y: 0,
    o: true,
    rad: 5,
    r: 0.51,
    v: 0.55,
    spec: { len: 1.7 },
    acts: {},
    capy: {},
    g,
  }
  MOBS.push(m)
  api.mobInit(m)
  const c = m.cb
  Object.assign(c, { st: 'chase', agg: true, cd: 0, capT: 1e9 })
  api.capMeasure(m, c)
  Object.assign(P, { onG: true, X, Y })
  return { m, c, P, hits, ...api }
}
for (const [name, x, y] of [
  ['左', -1, 0],
  ['右', 1, 0],
  ['後', 0, -1],
  ['直線', 0, 4],
]) {
  const { P, m, c, hits, tryMove, cbMobBody, tick } = world()
  P.X += x
  P.Y += y
  let attacks = 0
  for (let i = 0; i < (y === 4 ? 65 : 900); i++) {
    const dx = m.X - P.X,
      dy = m.Y - P.Y,
      d = Math.hypot(dx, dy)
    if (d > 0.9 && y !== 4) tryMove(P.X + (0.06 * dx) / d, P.Y + (0.06 * dy) / d)
    const prev = c.st
    cbMobBody(m, 1 / 30)
    tick(1 / 30)
    m.va = m.v1 || 0
    if (c.st === 'wind' && prev !== 'wind' && c.mv === 'capy_bite') attacks++
  }
  console.log(name, attacks, hits.length, c.st)
  if (y === 4) assert.deepEqual(hits, ['capy_charge'])
  else assert(attacks >= 5 && hits.includes('capy_bite'))
}
// 預警使用正式網格的局部座標，取完整衝撞掃掠和嘴尖圓弧逐點比對。
for (const h of [0, 1.2, -2.3])
  for (const [id, M] of Object.entries(capyMoves)) {
    const { m, c, fitWarning, capySweepHit, crocBiteHit } = world()
    const T = c.tel[id],
      u = T.material.uniforms,
      x = m.X,
      y = m.Y
    m.head = h
    fitWarning(m, T, M)
    T.updateMatrixWorld(true)
    const line = M.shape === 'line'
    assert.equal(u.shape.value, line ? 0 : 3)
    if (line) {
      assert.equal(u.extra.value, 0)
      m.X += Math.sin(h) * M.dash
      m.Y += Math.cos(h) * M.dash
    }
    for (let i = -99; i <= 99; i++)
      for (let j = -99; j <= 99; j++) {
        const A = { X: x + i * 0.061, Y: y + j * 0.061 }
        const p = T.worldToLocal(new THREE.Vector3(A.X - 600, 0, 550 - A.Y))
        const shown = line
          ? Math.abs(p.x) < u.radius.value && p.z > u.startZ.value && p.z < u.endZ.value
          : Math.hypot(p.x, p.z) < u.radius.value && Math.atan2(Math.abs(p.x), p.z) < u.arc.value
        const hit = line ? capySweepHit(m, M, A, x, y) : crocBiteHit(m, M, A.X - x, A.Y - y)
        assert.equal(hit, shown, id + ' ' + [h, i, j])
      }
  }
