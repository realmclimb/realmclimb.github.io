// 由 lynx_suite.mjs 啟動。位置與上輪一致，岸邊固定朝北。
const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a))
import { build, rng, compile, loadMap } from './navsim/world.mjs'

import { stage, probe, THREE as T } from './stage.mjs'
import fs from 'node:fs'
let map = loadMap('map/dev/test/mob/navsim/pins.json.gz'),
  make = compile(fs.readFileSync('map/index.html', 'utf8'))
const sites = [
  [806, 536],
  [813, 532],
  [841, 639],
]
// 固定 6b992683 的測場，後續修改膠囊半徑時不移動牆。
const { W, B, F } = { W: 0.6, B: 1.4417165510647905, F: 2.5657781883917643 }
const box = [
  [0, -B - W - 0.34, 4, 0.2, 0],
  [0, F + 0.7, 4, 0.2, 0],
  [-W - 0.48, 0, 5, 0.2, Math.PI / 2],
]
console.log('三面牆 [相對X,Y,半長,半寬,角度]', box)
console.log(
  '格率 場景 側向(1左/-1右/2後) 首招秒 招數 命中 穿牆格 最大轉角度 最長靜止秒 最長單次踩地滑移cm 掌編號(0起)與起迄格(1起)',
)

for (let hz of [30, 60, 144])
  for (let mode of ['still', 'box', 'orbit', 'shore', 'skin'])
    for (let dir of [1, -1, 2]) {
      if (mode === 'shore' && dir !== 1) continue
      let yaw = 0,
        still = 0,
        water = 0,
        maxStop = 0,
        runs = [[], [], [], []],
        worst = 0,
        old = null,
        tag = '',
        pp,
        n = 0
      let real,
        onWorld,
        before,
        S,
        G = () => 0
      if (mode === 'skin') {
        S = await stage({ fight: true, ground: (x, z) => G(x, z) })
        const q = await S.spawn('lynx')
        real = {
          P: S.P,
          CB: Object.assign(S.CB, { mode: true, hp: 1e9, dead: false, shake: 0, stats: {}, iframe: 0 }),
          motion: S.env.motion,
          THREE: T,
          wolfDrive: S.wolfDrive,
          E: (x, y, z) => new T.Vector3(x - 600, z, 550 - y),
          body: () => ({ g: q.g, rig: q.rig, acts: q.acts, mix: q.mix, la: q.la, pp: 0, pl: 0 }),
        }
        onWorld = (w) => {
          G = (x, z) => w.gridH(x + 600, 550 - z)
          Object.assign(S.env, { walkTop: w.walkTop, walkNear: w.walkNear, slopeAt: w.slopeAt, waterAt: w.waterAt, MOBS: w.MOBS })
          S.env.window.RC_SAFE = false
        }
        before = () => S.env.motion.wildlife.restore()
      }
      for (let pos of mode === 'shore' ? sites : [[381.5, 826]]) {
        old = null
        water = 0
        let giving = 0
        const r = hug(map, make, 'lynx', (dir * Math.PI) / 2, {
          site: pos,
          real,
          onWorld,
          before,
          hz,
          cap: 5.04,
          orbit: mode === 'orbit',
          walls: mode === 'box' ? box : mode === 'shore' ? [[20, 20, 0.2, 0.2, 0]] : [],
          seconds: mode === 'skin' ? 7 : mode === 'shore' ? 5 : 30,
          probe(m, P, w) {
            n++
            const c = m.cb
            if (old) {
              let diff = Math.abs(Math.atan2(Math.sin(m.head - old.h), Math.cos(m.head - old.h))) * 57.296
              yaw = Math.max(yaw, diff)
              if (c.st === 'chase' && diff < 0.01 && Math.hypot(m.X - old.x, m.Y - old.y) < 0.0002) still++
              else still = 0
              maxStop = Math.max(maxStop, still / hz)
            }
            old = { x: m.X, y: m.Y, h: m.head }
            if (c.give) giving++
            if (c.give) water = Math.max(water, w.waterAt(m.X, m.Y) - w.gridH(m.X, m.Y))
            if (S) {
              S.env.motion.wildlife.show(w.MOBS, P, 1 / hz, S.ground, 8)
              m.g.updateMatrixWorld(true)
              pp ??= probe(m, (x, z) => w.walkTop(x + 600, 550 - z, m.y + 0.4))
              const a = pp.read(1 / hz)
              a.feet.forEach((low, i) => {
                let run = runs[i]
                if (c.st === 'chase' && low < 0.03) {
                  run.push([a.slide[i], low, n, !!c.give])
                  return
                }
                let min = Math.min(...run.map((t) => t[1])) + 0.004
                while (run.length && run[0][1] > min) run.shift()
                while (run.length && run.at(-1)[1] > min) run.pop()
                // 沿用 navsim/rig 的踩實區段，僅計入含退讓動作的完整踩地。
                if (run.length >= 5 && run.some((t) => t[3])) {
                  const v = run.slice(1, -1).reduce((s, t) => s + t[0], 0)
                  if (v > worst) {
                    worst = v
                    tag = [i, run[0][2], run.at(-1)[2]].join(',')
                  }
                }
                run.length = 0
              })
            }
          },
        })
        if (mode === 'shore') console.log(hz, '岸邊', pos, '退讓格', giving, '最大水深m', giving ? water : '未觸發')
        else
          console.log(
            hz,
            mode,
            dir,
            r.first.toFixed(2),
            r.attacks,
            r.hits,
            r.clip,
            yaw.toFixed(2),
            maxStop.toFixed(2),
            (100 * worst).toFixed(1),
            tag,
          )
      }
    }

// 6b992683 的 navsim/hug 繞側邏輯，另接指定起點與真骨架。
function hug(
  map,
  make,
  sp,
  side,
  {
    orbit = false,
    seed = 1,
    seconds = 30,
    walls = [],
    n = 1,
    hz = 60,
    cap = 0,
    line = false,
    turnBack = 0,
    probe,
    site,
    real,
    onWorld,
    before,
  } = {},
) {
  const FLAT = site,
    DT = 1 / hz
  const old = Math.random
  Math.random = rng(seed * 7919 + 1)
  try {
    const W = build(make, map, { town: false, steps: 600, real }),
      { P } = W,
      h = walls.length ? 0 : rng(seed)() * 6.283
    P.onG = true
    for (const [x, y, hl, hw, a] of walls)
      W.addCol({ x: FLAT[0] + x, y: FLAT[1] + y, hl, hw, c: Math.cos(a), s: Math.sin(a), top: 1e3 })
    const herd = Array.from({ length: n }, (_, k) => W.spawn(sp, FLAT[0] + (k - (n - 1) / 2) * 2.4, FLAT[1], h)),
      m = herd[(n - 1) >> 1],
      c = m.cb
    onWorld?.(W)
    const free = (x, y) => !W.blocked(x, y, W.walkTop(x, y, P.y + 0.05), true) && !W.mobBlockHero(x, y, P.y)
    const go = (x, y) => (free(x, y) ? ((P.X = x), (P.Y = y), (P.y = W.walkTop(x, y, P.y + 0.05)), true) : false)
    globalThis.heroFloor = (x, y, z) => W.walkTop(x, y, z)
    globalThis.tryMove = go
    const far = Math.max(n > 1 ? 1 : 1.6, (Math.abs(side) > 3 ? c.capB : 0) + c.capW + 0.66)
    P.X = m.X + Math.sin(h + side) * far
    P.Y = m.Y + Math.cos(h + side) * far
    P.y = W.gridH(P.X, P.Y)
    const o = { attacks: 0, hits: 0, first: Infinity, gap: 0, clip: 0, giving: 0, away: 0, each: herd.map(() => 0) },
      was = herd.map(() => '')
    let last = 0,
      way = 1
    for (let i = 0; i < seconds * hz; i++) {
      let left = (cap || 5.04) * DT
      for (const q of herd) ((q.hx = q.X), (q.hy = q.Y))
      const t = herd.reduce((a, b) => (Math.hypot(a.X - P.X, a.Y - P.Y) < Math.hypot(b.X - P.X, b.Y - P.Y) ? a : b))
      if (orbit) {
        const at = Math.atan2(P.X - t.X, P.Y - t.Y),
          back = turnBack && ((c.st === 'wind' && c.t > turnBack) || c.st === 'strike'),
          e = back ? -way * 3 : ang(t.head + side - at),
          s = Math.min(left, Math.abs(e) * Math.hypot(P.X - t.X, P.Y - t.Y)),
          a = at + (Math.sign(e) * Math.PI) / 2
        const x = P.X,
          y = P.Y
        if (!back) way = Math.sign(e)
        if (s > 0.3 * DT && !go(P.X + Math.sin(a) * s, P.Y + Math.cos(a) * s))
          go(P.X + Math.sin(a - Math.sign(e) * 0.6) * s, P.Y + Math.cos(a - Math.sign(e) * 0.6) * s)
        const go_ = Math.hypot(P.X - x, P.Y - y)
        if (cap) left = line ? Math.max(0, left - go_) : Math.sqrt(Math.max(0, left ** 2 - go_ ** 2))
      }
      const dx = t.X - P.X,
        dy = t.Y - P.Y,
        d = Math.hypot(dx, dy) || 1,
        s = Math.min(3.6 * DT, d, cap ? left : 9)
      go(P.X + (dx / d) * s, P.Y + (dy / d) * s)
      P.head = Math.atan2(t.X - P.X, t.Y - P.Y)
      W.log.length = 0
      before?.()
      W.step(DT)
      probe?.(m, P, W)
      o.hits += W.log.length
      o.giving = Math.max(o.giving, herd.filter((q) => q.cb.give > 0).length)
      herd.forEach((q, k) => {
        if (q.cb.st === 'wind' && was[k] !== 'wind')
          (o.attacks++,
            o.each[k]++,
            (o.first = Math.min(o.first, i * DT)),
            (o.gap = Math.max(o.gap, i * DT - last)),
            (last = i * DT))
        was[k] = q.cb.st
        if (!(q.cb.slip > 0) && W.mobClipN(q.X, q.Y, q, q.head)) o.clip++ // 夾死之後滑出來（wedgeOut）本來就准擦到一點邊，不算
        o.away = Math.max(o.away, Math.hypot(q.X - P.X, q.Y - P.Y))
      })
    }
    o.gap = Math.max(o.gap, seconds - last)
    return o
  } finally {
    Math.random = old
  }
}
