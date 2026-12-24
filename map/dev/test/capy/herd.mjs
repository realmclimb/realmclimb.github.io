import { world } from './world.mjs'
import { capyHerd } from '../../game/capy_herd.mjs'
import { capyMoves } from '../../game/capy_motion.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { THREE } from '../mob/stage.mjs'

const X = 696,
  Y = 522
const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const times = []
function replay(seed, terrain, hz = 30, record = false) {
  const rng = random(seed)
  const api = world(),
    { env, P, m, MOBS, hits } = api
  const rock = terrain === 'rock',
    bridge = terrain === 'bridge',
    steep = terrain === 'steep',
    river = terrain === 'river' || steep
  const y0 = Y + (steep ? 2 : 1.45)
  const ground = (x, y) => (river ? -Math.min(0.95, Math.max(0, (y - y0) * (steep ? 0.53 : 0.36))) : 0)
  const deck = (x, y) => (bridge && Math.abs(x - X) < 6 && Math.abs(y - Y) < 2.5 ? 1.4 : ground(x, y))
  env.walkTop = deck
  env.gridH = ground
  env.waterAt = () => (river ? 0 : -1e9)
  if (rock)
    env.WOLFMOD.R.brushBlocked = (_, __, x, y, fx, fy, half, w) => {
      const dx = X + 1.1 - x,
        dy = Y + 2.7 - y,
        t = Math.max(-half, Math.min(half, dx * fx + dy * fy))
      return Math.hypot(dx - fx * t, dy - fy * t) < 0.68 + w
    }
  const adapter = api.capyWorld(capyMoves)
  const herd = capyHerd(adapter, rng)
  for (let i = 0; i < 4; i++) {
    const n = i === 0 ? m : { ...m, capy: {}, cb: null, g: new THREE.Group() }
    if (i) {
      MOBS.push(n)
      api.mobInit(n)
    }
    Object.assign(n, {
      X: X + (i - 1.5) * 2.25,
      Y: Y + 0.15 * (rng() - 0.5),
      cover: true,
      head: rng() * 6.28,
      st: 'idle',
      rad: 5,
    })
    if (terrain === 'river') {
      n.X += [-0.26, 0.32, 0.08, 0.49][i]
      n.Y += [0.41, -0.76, 0.51, -0.16][i]
    }
    n.y = deck(n.X, n.Y)
    Object.assign(n.cb, {
      st: 'roam',
      agg: false,
      capW: m.cb.capW,
      capF: m.cb.capF,
      capB: m.cb.capB,
      capT: 1e9,
    })
    herd.add(n)
  }
  const frames = [],
    events = []
  let min = Infinity,
    swim = false,
    home = 0,
    wet = false
  const seen = new Set()
  for (let k = 0; k < hz * 60; k++) {
    const t = k / hz
    P.X = X
    P.Y = t < 2 ? Y - 20 : t < 4 ? Y - 3 : Y - 25
    if (t === 20) m.cb.hp--
    if (t === 40) {
      P.X = m.X
      P.Y = m.Y - 1
    }
    if (t > 40 && t < 42) {
      P.X = m.X
      P.Y = m.Y - 1
    }
    if (t >= 2.9 && t < 5 && river) {
      P.X = X + 1.125
      P.Y = Y + 2.55
    }
    const start = performance.now()
    herd.step(1 / hz, P)
    times.push(performance.now() - start)
    for (const [i, n] of MOBS.entries()) {
      const a = n.capy.state
      n.y = deck(n.X, n.Y)
      if (a.last !== a.phase) {
        if (a.phase === 'recover' && a.mv === 'capy_charge') assert(a.traveled > 1, '未跑出一公尺')
        events.push([k, i, a.phase, a.mv, n.head, a.speed])
        a.last = a.phase
      }
      if (a.phase === 'wind' || a.phase === 'strike') {
        const T = n.cb.tel[a.mv]
        assert(T.visible)
        if (a.mv === 'capy_charge') assert(Math.abs(T.material.uniforms.radius.value - 0.93) < 1e-6)
      }
      if (t < 2) assert.equal(a.phase, 'rest')
      if (bridge) assert.equal(n.y, 1.4)
      if (rock) assert(Math.hypot(n.X - X - 1.1, n.Y - Y - 2.7) >= 1.1 - 1e-5)
      if (steep) assert(n.y === 0, '陡岸不應直接下水')
      if (river && -n.y > 0.76) swim = true
      if (river && n.y < 0 && a.phase === 'rest') wet = true
      if (t >= 55) home = Math.max(home, Math.hypot(n.X - X, n.Y - Y))
      for (let j = 0; j < i; j++) {
        const other = MOBS[j]
        min = Math.min(min, Math.hypot(n.X - other.X, n.Y - other.Y))
        assert(
          api.bodyGap(n, n.X, n.Y, n.head, other) >= -1e-6,
          JSON.stringify([k, min, n.cb.capW, n.cb.capF, n.cb.capB, api.bodyGap(n, n.X, n.Y, n.head, other)]),
        )
      }
      seen.add(a.phase)
    }
    if (record && t < 13)
      frames.push({
        t,
        terrain,
        player: [P.X - X, P.Y - Y],
        hits: hits.length,
        mobs: MOBS.map((n) => {
          const a = n.capy.state
          return [n.X - X, n.Y - Y, n.head, a.phase, a.t, a.mv, a.limit]
        }),
      })
  }
  const count = (name, time) =>
    events.filter(([k, i, p]) => p === name && k >= hz * time && k < hz * (time + 4))
  for (const time of [2, 20]) {
    const alert = count('alert', time),
      run = count('strike', time)
    assert.equal(alert.length, 4)
    assert.equal(run.length, 4)
    assert.deepEqual(
      alert.map((a) => a[0] - hz * time),
      [0.1, 0.2, 0.3, 0.4].map((t) => Math.round(t * hz)),
    )
    assert.equal(new Set(run.map((a) => a[0])).size, 4)

    if (river && time === 2) {
      const directions = run
        .map((a) => (Math.atan2(Math.sin(a[4]), Math.cos(a[4])) * 180) / Math.PI)
        .sort((a, b) => a - b)
      const speed = run.map((a) => a[5])
      assert(Math.max(...speed) - Math.min(...speed) > 0.08)
      for (let i = 1; i < 4; i++)
        assert(directions[i] - directions[i - 1] >= 8 && directions[i] - directions[i - 1] <= 15)
      const stops = events.filter(([k, i, p]) => k > hz * 5 && k < hz * 13 && p === 'rest')
      assert.equal(new Set(stops.map((e) => e[1])).size, 4)
      assert(stops.at(-1)[0] - stops[0][0] > hz)
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < i; j++) assert(Math.cos(stops[i][4] - stops[j][4]) < 0.95)
      if (record)
        console.log(
          terrain,
          '方位',
          directions,
          '速度',
          speed.map((x) => x * 5.5),
          '停步',
          stops.map((a) => a[0] / hz),
        )
    }
    for (const a of run) {
      assert.equal(a[3], 'capy_charge')
      assert(Math.cos(a[4] - run[0][4]) > 0.78)
    }
  }
  assert(min >= 1.76 - 1e-6)
  assert(home < 5.01)
  if (river && !steep) {
    assert(swim && wet)
    assert(hits.includes('capy_charge'))
  }
  const bites = events.filter((a) => a[2] === 'strike' && a[3] === 'capy_bite')
  assert(bites.every((a) => a[0] >= 40 * hz))
  assert.equal(new Set(bites.map((a) => a[1])).size, bites.length)
  assert(bites.some((a) => a[1] === 0))
  assert.deepEqual(hits, [...(river ? ['capy_charge'] : []), ...bites.map(() => 'capy_bite')])
  assert(seen.has('return') && seen.has('walk'))
  console.log(seed, terrain, hz, min.toFixed(2), home.toFixed(2), hits, wet)
  if (record) writeFileSync(process.argv[2] + (steep ? '.steep' : ''), JSON.stringify(frames))
  return JSON.stringify([events, hits, min, home])
}

for (const [i, kind] of ['steep', 'rock', 'bridge', 'land', 'river'].entries()) {
  const seed = 107 + 19 * (i % 4)
  const log = replay(seed, kind, 30, !!process.argv[2] && (i === 0 || i === 4))
  assert(log === replay(seed, kind))
}
// 同一片岸線有陡坡與緩坡。直走遇 53% 陡岸，右側為 36% 的入口。
{
  const api = world(),
    { P, m, env } = api
  const ground = (x, y) => -Math.max(0, y - Y - 1.15) * (x - X > 0.31 ? 0.36 : 0.53)
  env.walkTop = env.gridH = ground
  env.waterAt = () => 0
  P.Y = Y - 4
  const herd = capyHerd(api.capyWorld(capyMoves), random(107))
  herd.add(m)
  let deep = false
  for (let i = 0; i < 150; i++) {
    herd.step(1 / 30, P)
    m.y = ground(m.X, m.Y)
    if (m.y < 0) assert(m.X - X > 0.31)
    if (m.y < -0.76) deep = true
  }
  assert(deep, '未轉向緩岸入水')
}
// 退路全封時在頂咬距離內反擊，開發佈景只作預警、不套用數值。
for (const preview of [false, true]) {
  const api = world(),
    { P, m, hits } = api
  const adapter = api.capyWorld(capyMoves)
  const free = adapter.free
  adapter.free = (n, x, y, ...args) => Math.hypot(x - X, y - Y) < 0.3 && free(n, x, y, ...args)
  if (preview) delete m.cb
  const herd = capyHerd(adapter, random(34))
  herd.add(m)
  P.Y = m.Y + 1.8
  let warned = false
  for (let i = 0; i < 90; i++) {
    herd.step(1 / 30, P)
    if (m.cb) api.cbMobBody(m, 1 / 30)
    const a = m.capy.state
    if (a.phase === 'wind') {
      assert.equal(a.mv, 'capy_bite')
      warned ||= (m.cb ?? a.preview.cb).tel[a.mv].visible
    }
  }
  assert(warned)
  assert.deepEqual(hits, preview ? [] : ['capy_bite'])
}
times.sort((a, b) => a - b)
console.log(
  '四隻 AI ms 平均 / P95 / 最大',
  times.reduce((a, b) => a + b) / times.length,
  times[Math.floor(times.length * 0.95)],
  times.at(-1),
)
