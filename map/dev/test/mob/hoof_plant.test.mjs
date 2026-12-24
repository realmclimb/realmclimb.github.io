// 沿用 44 號停轉、換檔、慢走與出招路徑，量正式蒙皮，不讀步態的支撐旗標。
// 同一個頂點兩格都在地面一公分二以內才量滑移。所有腿骨含衝刺統一 35 度。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe, THREE as T } from './stage.mjs'

const D = 180 / Math.PI
async function run(sp, kind) {
  let seed = 44
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const S = await stage(),
    m = await S.spawn(sp),
    c = m.cb,
    p = probe(m),
    P = S.P
  const legs = [
    ['front', 'L'],
    ['front', 'R'],
    ['rear', 'L'],
    ['rear', 'R'],
  ].map(([a, s]) => {
    const re = new RegExp('^' + a + '(Toe|Foot|Horselink)' + s)
    return p.names.flatMap((n, i) => (re.test(n) ? [i] : []))
  })
  const bones = p.bones.filter((b) => /^(front|rear)/.test(b.name) || /^clav/.test(b.name))
  const knees = ['frontHorselinkL', 'frontHorselinkR', 'rearHorselinkL', 'rearHorselinkR'].map((n) => {
    const e = m.g.getObjectByName(n)
    return [e.parent.parent, e.parent, e]
  })
  const at = (o) => new T.Vector3().setFromMatrixPosition(o.matrixWorld),
    side = new T.Vector3()
  const aim = (d) => {
    P.X = m.X + Math.sin(m.head) * d
    P.Y = m.Y + Math.cos(m.head) * d
  }
  let L = null,
    i = 0
  const out = {
    slip: [],
    turn: [],
    flip: [],
    air: [],
    frames: 0,
    fast: 0,
    hits: [],
    support: 0,
    grounded: 0,
    maxV: 0,
  }
  let touched = false
  let tag = ''
  function measure() {
    const f = legs.map((l) => l.map((k) => p.vertex(k))),
      q = bones.map((b) => b.quaternion.clone().normalize())
    const h = m.g.rotation.y
    side.set(Math.cos(h), 0, -Math.sin(h))
    const kn = knees.map(([a, b, e]) => {
      const A = at(a),
        B = at(b),
        E = at(e),
        n = B.clone().sub(A).cross(E.clone().sub(B)),
        l = B.distanceTo(A) * E.distanceTo(B)
      return n.dot(side) / l
    })
    if (L) {
      f.forEach((v, k) => {
        let n = 0,
          s = 0
        v.forEach((w, j) => {
          const u = L.f[k][j]
          if (w.y < 0.012 && u.y < 0.012) n++, (s += Math.hypot(w.x - u.x, w.z - u.z))
        })
        if (n) out.slip.push([(s / n) * 100, tag, i, k])
      })
      q.forEach((x, k) => {
        const a = x.angleTo(L.q[k]) * D
        out.turn.push([a, tag, i, bones[k].name])
      })
      kn.forEach((x, k) => {
        if (x * L.kn[k] < 0 && Math.min(Math.abs(x), Math.abs(L.kn[k])) > 0.12)
          out.flip.push([Math.abs(x - L.kn[k]), tag, i, k])
      })
    }
    const speed = L ? 60 * Math.hypot(m.X - L.x, m.Y - L.y) : 0
    const low = Math.min(...f.map((v) => v.reduce((a, p) => Math.min(a, p.y), Infinity)))
    // 原片有跑步騰空相、撲咬與衝撞。按實際位移與戰鬥狀態分組，不用蹄高決定是否可騰空。
    const flight = c.lift > 0 || speed > 3.8 || (c.st === 'strike' && c.moves[c.mv]?.shape === 'line')
    // 撲咬最後一段，後掌若已接地，不能隔一格又彈回空中。
    if (c.mv === 'wolf_bite' && c.st === 'strike' && speed < 0.01 && c.t > c.moves[c.mv].strike * 0.75) {
      if (touched) assert.ok(low < 0.012, '撲咬落地後再離地 ' + i)
      touched = low < 0.012
    } else touched = false
    if (low < 0.012) out.grounded++
    else if (flight) out.fast++
    else out.air.push([tag, i, low, speed, c.st])
    if (!flight) out.support++
    if (S.hits.length > out.hits.length) out.hits.push(i)
    out.frames++
    out.maxV = Math.max(out.maxV, speed)
    L = { f, q, kn, x: m.X, y: m.Y }
  }
  const step = () => {
    S.tick(1 / 60)
    measure()
    i++
  }
  let V = [0, 0],
    H = 0,
    path = [0, 0, 0]
  const net = {
    seen: true,
    follow: true,
    solo: () => false,
    view(o) {
      const [f, r, w] = path,
        h = o.head,
        dt = 1 / 60,
        gx = f * Math.sin(h) + r * Math.cos(h) - V[0],
        gy = f * Math.cos(h) - r * Math.sin(h) - V[1],
        g = Math.hypot(gx, gy),
        k = Math.min(1, (13 * dt) / (g || 1))
      V[0] += gx * k
      V[1] += gy * k
      H += Math.max(-0.75, Math.min(0.75, w - H))
      o.X += V[0] * dt
      o.Y += V[1] * dt
      o.head += H * dt
      o.v1 = Math.hypot(...V)
      S.locoAnim?.(o)
    },
  }
  const go = (t, s, f, r, w) => {
    tag = t
    path = [f, r, w]
    for (let k = 0; k < s * 60; k++) {
      m.net = net
      Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0 })
      aim(6)
      step()
    }
  }
  S.env.window.RC_SAFE = false
  const top = { wolf: 6.6, boar: 5.4, deer: 8.4, ibex: 7.4 }[sp]
  if (kind === '停轉')
    for (const w of [1.5, 3, 5])
      for (const e of [0.3, 0.45, 0.62]) {
        go('轉' + w, e, 0, 0, w)
        go('停' + w, 0.5, 0, 0, 0)
        go('轉-' + w, e, 0, 0, -w)
        go('停' + w, 0.5, 0, 0, 0)
      }
  if (kind === '換檔')
    for (const e of [0.55, 0.7, 0.83]) {
      go('走', e, 1.1, 0, 0)
      go('小跑', e, 2.7, 0, 0)
      go('奔跑', e, top, 0, 0)
      go('小跑', e, 2.7, 0, 0)
      go('走', e, 1.1, 0, 0)
      go('停', 0.5, 0, 0, 0)
      go('起跑', e, top, 0, 0)
      go('停', 0.6, 0, 0, 0)
    }
  if (kind === '慢走')
    for (const v of [0.4, 0.7, 1.1]) {
      go('慢' + v, 1.2, v, 0, 0)
      go('慢轉' + v, 1.2, v, 0, 1.2)
      go('慢轉-' + v, 0.9, v, 0, -1.2)
      go('停', 0.5, 0, 0, 0)
    }
  if (kind === '落地')
    for (const [mv, M] of Object.entries(c.moves))
      for (const d of M.shape === 'leap' ? [6, 8] : M.shape === 'line' ? [4, 7] : [2]) {
        m.net = null
        Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0, flee: false, rammed: false })
        m.v1 = 0
        S.env.window.RC_SAFE = true
        tag = mv + '前'
        for (let k = 0; k < 30; k++) {
          c.cd = 99
          Object.assign(c, { st: 'chase', t: 0 })
          aim(M.behind ? -1.9 : d)
          step()
        }
        S.env.window.RC_SAFE = false
        S.start(m, mv)
        for (let k = 0; k < 240 && ['wind', 'strike', 'recover'].includes(c.st); k++) {
          c.cd = 99
          tag = mv + '_' + c.st
          step()
        }
        S.env.window.RC_SAFE = true
        for (let k = 0; k < 20; k++) {
          Object.assign(c, { st: 'chase', cd: 99, t: 0 })
          tag = mv + '後'
          aim(3)
          step()
        }
        S.env.window.RC_SAFE = false
      }
  return out
}

for (const sp of ['wolf', 'boar', 'deer', 'ibex'])
  for (const kind of ['停轉', '換檔', '慢走', '落地']) {
    test(sp + ' ' + kind + ' 支撐交接與膝彎', async (t) => {
      const random = Math.random
      try {
        const o = await run(sp, kind)
        const peak = (list) => list.reduce((a, b) => (a[0] > b[0] ? a : b), [0])
        const slip = peak(o.slip),
          turn = peak(o.turn)
        t.diagnostic(
          JSON.stringify({
            sp,
            kind,
            frames: o.frames,
            slip,
            turn,
            flip: o.flip.length,
            air: o.air.length,
            fast: o.fast,
            support: o.support,
            grounded: o.grounded,
            contacts: o.slip.length,
            hits: o.hits,
            maxV: o.maxV,
          }),
        )
        // f28decb5 同一條實戰路徑的逐次命中格，檢查落腳沒有延後出招。
        if (kind === '落地') {
          const hits = {
            wolf: [69, 229, 363, 531, 714],
            boar: [84, 288, 461, 586],
            deer: [58, 184, 338],
            ibex: [67, 213, 418],
          }
          assert.deepEqual(o.hits, hits[sp])
        }
        assert.ok(o.support > 0 && o.slip.length > 0 && o.turn.length > 0, '不可缺少接地樣本')
        assert.ok(slip[0] <= 3, '滑移公分 ' + slip)
        assert.ok(turn[0] <= 35, '關節角度 ' + turn)
        assert.equal(o.flip.length, 0, '膝翻面 ' + o.flip[0])
        assert.equal(o.air.length, 0, '無支撐 ' + o.air[0])
      } finally {
        Math.random = random
      }
    })
  }
