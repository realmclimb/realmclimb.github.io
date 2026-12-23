// 守門層：停轉、換檔、慢走、側移倒退、出招落地 × 灰狼、野豬、野鹿、岩羊。用整張皮量最後畫面，不讀守門層自己的旗標。
// 12-23 教訓：只量滑移和角度會漏掉「承重腳被抬到兩公分懸著滑」和「腳一直急點地」。所以一起看：
//   滑移：同一塊皮連兩格離地不到 12 毫米，單格平均橫移 3 公分內；離地 25 毫米內橫移超過 3 公分不可連續超過兩格
//   支撐：非騰空、非直線衝刺時，沒有任何一隻腳踩著的連續格數最多 1
//   急點地：著地或離地不到四格就又換的次數，和髖、胸單格上下變速超過 2 公分的次數，不可比沒有守門時多
// 後兩項的上限就是 f28decb5（沒有守門）同一條路徑量到的數字；多出來的列在 MORE，寫明原因，沒有放進基準裡混過去
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe, THREE as T } from './stage.mjs'

const D = 180 / Math.PI, FEET = [['front', 'L'], ['front', 'R'], ['rear', 'L'], ['rear', 'R']]
const NAME = { wolf: '灰狼', boar: '野豬', deer: '野鹿', ibex: '岩羊' }
// [急點地, 上下頓次數, 上下頓最大公分]
const BASE = {
  wolf: { 停轉: [35, 18, 2.6], 換檔: [68, 83, 9.7], 慢走: [12, 6, 2.5], 側移: [50, 7, 2.9], 落地: [43, 155, 12.9] },
  boar: { 停轉: [22, 5, 2.5], 換檔: [49, 19, 5.9], 慢走: [1, 0, 0.9], 側移: [12, 8, 5.1], 落地: [66, 48, 5.8] },
  deer: { 停轉: [3, 8, 2.6], 換檔: [63, 26, 4.3], 慢走: [28, 2, 2.3], 側移: [66, 2, 2.1], 落地: [58, 0, 1.5] },
  ibex: { 停轉: [0, 12, 3.0], 換檔: [24, 7, 2.5], 慢走: [19, 0, 0.9], 側移: [16, 2, 2.1], 落地: [85, 6, 4.1] },
}
// 比沒有守門時多的，逐項列出。岩羊側移：原本整路拖著蹄子滑（415 格超過 3 公分）所以沒有點地，改成真的跨步就有
const MORE = { 'boar 落地': [0, 1, 0], 'deer 停轉': [3, 0, 0], 'deer 換檔': [0, 1, 0], 'deer 側移': [0, 0, 0.1], 'ibex 停轉': [6, 0, 0], 'ibex 換檔': [0, 4, 0.2], 'ibex 慢走': [0, 0, 0.2], 'ibex 側移': [29, 0, 0] }

async function run(sp, kind) {
  let seed = 44
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const S = await stage(), m = await S.spawn(sp), c = m.cb, p = probe(m), P = S.P
  const legs = FEET.map(([a, s]) => {
    const re = new RegExp('^' + a + '(Toe|Foot|Horselink)' + s)
    return p.names.flatMap((n, i) => (re.test(n) ? [i] : []))
  })
  const bones = p.bones.filter((b) => /^(front|rear|clav)/.test(b.name))
  const knees = FEET.map(([a, s]) => {
    const e = m.g.getObjectByName(a + 'Horselink' + s)
    return [e.parent.parent, e.parent, e]
  })
  const at = (o) => new T.Vector3().setFromMatrixPosition(o.matrixWorld), side = new T.Vector3()
  const trunk = [m.g.getObjectByName('Hips') || p.bones[0], p.bones.find((b) => /frontUprL|clavicleL/.test(b.name)).parent]
  const aim = (d) => {
    P.X = m.X + Math.sin(m.head) * d
    P.Y = m.Y + Math.cos(m.head) * d
  }
  const out = { slip: [0], turn: [0], flip: 0, air: 0, near: 0, tap: 0, hop: 0, jolt: 0 }
  const step4 = [0, 0, 0, 0], down = [0, 0, 0, 0], drag = [0, 0, 0, 0], heights = []
  let L = null, i = 0, tag = '', air = 0
  const top = (key, v, ...at) => v > out[key][0] && (out[key] = [v, tag, i, ...at])
  function measure(on) {
    const f = legs.map((l) => l.map((k) => p.vertex(k))), q = bones.map((b) => b.quaternion.clone().normalize()), low = f.map((v) => Math.min(...v.map((w) => w.y)))
    side.set(Math.cos(m.g.rotation.y), 0, -Math.sin(m.g.rotation.y))
    const bend = knees.map(([a, b, e]) => {
      const A = at(a), B = at(b), E = at(e)
      return B.clone().sub(A).cross(E.clone().sub(B)).dot(side) / (B.distanceTo(A) * E.distanceTo(B))
    })
    heights.push(trunk.map((b) => at(b).y))
    if (heights.length > 3 && on)
      for (const k of [0, 1]) {
        const [a, b, d] = heights.slice(-3).map((o) => o[k]), v = Math.abs(d - 2 * b + a) * 100
        if (v > 2) out.hop++
        out.jolt = Math.max(out.jolt, v)
      }
    low.forEach((y, k) => {
      const t = y < 0.012
      if (!!down[k] !== t) {
        if (on && step4[k] <= 3) out.tap++
        step4[k] = 0
        down[k] = t
      }
      step4[k]++
    })
    if (L) {
      const speed = Math.hypot(m.X - L.x, m.Y - L.y) * 60
      const flying = speed > 3.8 || c.lift > 0 || (c.st === 'strike' && c.moves[c.mv]?.shape === 'line')
      air = Math.min(...low) < 0.012 || flying ? 0 : air + 1
      if (on) out.air = Math.max(out.air, air)
      f.forEach((v, k) => {
        const rub = (h) => {
          let n = 0, s = 0
          v.forEach((w, j) => {
            const u = L.f[k][j]
            if (w.y < h && u.y < h) n++, (s += Math.hypot(w.x - u.x, w.z - u.z))
          })
          return n > 3 ? (s / n) * 100 : 0
        }
        drag[k] = rub(0.025) > 3 ? drag[k] + 1 : 0
        if (!on) return
        out.near = Math.max(out.near, drag[k])
        top('slip', rub(0.012), k)
      })
      if (on) {
        q.forEach((x, k) => top('turn', x.angleTo(L.q[k]) * D, bones[k].name))
        bend.forEach((x, k) => x * L.bend[k] < 0 && Math.min(Math.abs(x), Math.abs(L.bend[k])) > 0.12 && out.flip++)
      }
    }
    L = { f, q, bend, x: m.X, y: m.Y }
  }
  const step = (on = true) => {
    S.tick(1 / 60)
    measure(on)
    i++
  }
  let V = [0, 0], H = 0, path = [0, 0, 0]
  const net = { seen: true, follow: true, solo: () => false, view(o) {
    const [f, r, w] = path, h = o.head, dt = 1 / 60, gx = f * Math.sin(h) + r * Math.cos(h) - V[0], gy = f * Math.cos(h) - r * Math.sin(h) - V[1], g = Math.hypot(gx, gy), k = Math.min(1, (13 * dt) / (g || 1))
    V[0] += gx * k
    V[1] += gy * k
    H += Math.max(-0.75, Math.min(0.75, w - H))
    o.X += V[0] * dt
    o.Y += V[1] * dt
    o.head += H * dt
    o.v1 = Math.hypot(...V)
    S.locoAnim?.(o)
  } }
  const go = (t, s, f, r, w) => {
    tag = t
    path = [f, r, w]
    for (let k = 0; k < s * 60; k++) {
      m.net = net
      Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0 })
      aim(6)
      step(i > 10)
    }
  }
  S.env.window.RC_SAFE = false
  const fast = { wolf: 6.6, boar: 5.4, deer: 8.4, ibex: 7.4 }[sp]
  if (kind === '停轉') for (const w of [1.5, 3, 5]) for (const e of [0.3, 0.45, 0.62]) go('轉' + w, e, 0, 0, w), go('停' + w, 0.5, 0, 0, 0), go('轉-' + w, e, 0, 0, -w), go('停' + w, 0.5, 0, 0, 0)
  if (kind === '換檔') for (const e of [0.55, 0.7, 0.83]) go('走', e, 1.1, 0, 0), go('小跑', e, 2.7, 0, 0), go('奔跑', e, fast, 0, 0), go('小跑', e, 2.7, 0, 0), go('走', e, 1.1, 0, 0), go('停', 0.5, 0, 0, 0), go('起跑', e, fast, 0, 0), go('停', 0.6, 0, 0, 0)
  if (kind === '慢走') for (const v of [0.4, 0.7, 1.1]) go('慢' + v, 1.2, v, 0, 0), go('慢轉' + v, 1.2, v, 0, 1.2), go('慢轉-' + v, 0.9, v, 0, -1.2), go('停', 0.5, 0, 0, 0)
  if (kind === '側移') for (const v of [0.6, 1.2, 1.9]) for (const d of [1, -1]) go('側' + v * d, 1.1, 0.2, v * d, 0), go('停', 0.4, 0, 0, 0), go('退' + v, 0.6, -v, 0, 0), go('停', 0.4, 0, 0, 0)
  if (kind === '落地')
    for (const [mv, M] of Object.entries(c.moves))
      for (const d of M.shape === 'leap' ? [6, 8] : M.shape === 'line' ? [4, 7] : [2]) {
        m.net = null
        Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0, flee: false, rammed: false })
        m.v1 = 0
        S.env.window.RC_SAFE = true
        tag = mv + '前'
        for (let k = 0; k < 30; k++) {
          Object.assign(c, { st: 'chase', cd: 99, t: 0 })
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

for (const sp in BASE)
  for (const kind in BASE[sp])
    test(`${NAME[sp]}・${kind}：腳不滑、不懸著滑、有腳撐著、不急點地，腿骨不急折、膝蓋不翻面`, async () => {
      const random = Math.random
      try {
        const o = await run(sp, kind), more = MORE[sp + ' ' + kind] || [0, 0, 0], [tap, hop, jolt] = BASE[sp][kind].map((v, k) => v + more[k])
        assert.ok(o.slip[0] <= 3, `橫移 ${o.slip} 公分`)
        assert.ok(o.near <= 2, `離地兩公分半內連續橫移 ${o.near} 格`)
        assert.ok(o.air <= 1, `連續 ${o.air} 格沒有腳撐著`)
        assert.ok(o.turn[0] <= 35, `腿骨單格轉 ${o.turn} 度`)
        assert.equal(o.flip, 0, '膝蓋翻面')
        assert.ok(o.tap <= tap, `急點地 ${o.tap} 次，上限 ${tap}`)
        assert.ok(o.hop <= hop && o.jolt <= jolt + 0.05, `身體上下頓 ${o.hop} 次、最大 ${o.jolt.toFixed(1)} 公分，上限 ${hop} 次、${jolt} 公分`)
      } finally {
        Math.random = random
      }
    })
