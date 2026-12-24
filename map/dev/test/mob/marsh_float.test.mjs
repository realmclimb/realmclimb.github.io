// 沼背獸繞著玩家橫走、後退不飄起來；原地急轉不拖著一隻腳。
// 12-23：身體高度的跟隨會衝過頭越盪越高，橫著繞時最低的掌離地一公尺；急轉時步子太疏，四腳懸著、一隻在地上一格拖二十幾公分。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, THREE as T } from './stage.mjs'
import { motionV2 } from '../../animation/motion_v2.mjs'
import { marshMob, meter } from './boss_close/landing.mjs'

async function boss(run, hz = 60) {
  const random = Math.random
  let seed = 44
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  try {
    const S = await stage(), motion = motionV2(T), show = motion.wildlife.show, scene = new T.Scene()
    S.env.motion = motion
    motion.wildlife.show = (...a) => show(...a.slice(0, 5), { scene: () => scene, rich: () => true, surface: () => 'grass' })
    S.env.window.RC_SAFE = false
    const { m } = await marshMob(S, true), c = m.cb, skin = m.g.getObjectByProperty('isSkinnedMesh', true), read = meter(() => 0)
    Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0, noRespawn: true })
    const step = (x, y) => {
      S.P.X = x
      S.P.Y = y
      Object.assign(c, { agg: true, cd: 99, st: 'chase' })
      S.tick(1 / hz)
      m.g.updateMatrixWorld(true)
      return read(skin)
    }
    await run(S, m, step)
  } finally { Math.random = random }
}
// 12-24：每秒一百多格時，換邊、起步那幾格四隻掌會一起被提起來，最低的離地七公分
test('橫著繞、邊退邊繞、後退接側移：最低的掌一直踩在地上，每秒 30、60、144 格都一樣', async () => {
  for (const hz of [30, 60, 144]) for (const list of [[[0.9, 0]], [[-0.9, 0.6]], [[0.9, -0.6]], [[0, -1.1], [0, 0], [1, 0.1]], [[0, -0.6], [-0.9, 0], [0.9, 0.6]]])
    await boss(async (S, m, step) => {
      const v = [0, 0]
      let want = [0, 0]
      m.net = { seen: true, follow: true, solo: () => false, view(o) {
        const dt = 1 / hz, h = o.head
        for (const k of [0, 1]) v[k] += Math.max(-3 * dt, Math.min(3 * dt, want[k] - v[k]))
        o.X += (Math.sin(h) * v[1] + Math.cos(h) * v[0]) * dt
        o.Y += (Math.cos(h) * v[1] - Math.sin(h) * v[0]) * dt
        o.v1 = 0
        o.cb.pacing = !!(want[0] || want[1])
        S.locoAnim(o)
      } }
      for (want of [[0, 0], ...list])
        for (let i = 0; i < (110 * hz) / 60; i++) {
          const feet = step(m.X + Math.sin(m.head) * 3, m.Y + Math.cos(m.head) * 3), low = Math.min(...feet.map((f) => f.low))
          assert.ok(low < 25 && low > -20, `每秒 ${hz} 格 ${JSON.stringify(list)} 走 ${want} 第 ${i} 格最低的掌離地 ${low.toFixed(0)} 毫米`)
        }
    }, hz)
})
test('玩家繞到背後：原地急轉，貼地的掌一格拖過三公分的不超過百分之一（修前 18／1234）', async () => {
  await boss(async (S, m, step) => {
    let bad = 0, n = 0
    for (let i = 0; i < 30; i++) step(m.X + Math.sin(m.head) * 3.5, m.Y + Math.cos(m.head) * 3.5)
    for (const a of [3, -1.7, 1.2, -2.6, 0.8, 2.2, -3]) {
      const h = m.head + a, x = m.X + Math.sin(h) * 4.2, y = m.Y + Math.cos(h) * 4.2
      for (let i = 0; i < 110; i++) for (const f of step(x, y)) f.mm !== null && (n++, f.mm > 30 && bad++)
    }
    assert.ok(n > 900 && bad <= n * 0.01, `${bad}／${n}`)
  })
})
test('起步側移、換邊、急轉：身體上下變速單格不超過 3 公分（修前側步起步 4.0、急轉 6.4，看起來一格往上跳）', async () => {
  for (const list of [[[0, 0, 0], [1.2, 0.1, 0], [-1.2, 0.1, 0]], [[0, 0, 0], [0, 0, 3], [0, 0, 0], [0, 0, -3]]])
    await boss(async (S, m, step) => {
      const v = [0, 0, 0], hips = m.g.getObjectByProperty('isSkinnedMesh', true).skeleton.bones[1], y = []
      let want = list[0]
      m.net = { seen: true, follow: true, solo: () => false, view(o) {
        const dt = 1 / 60, h = o.head
        for (const k of [0, 1]) v[k] += Math.max(-13 * dt, Math.min(13 * dt, want[k] - v[k]))
        v[2] += Math.max(-0.75, Math.min(0.75, want[2] - v[2]))
        o.X += (Math.sin(h) * v[1] + Math.cos(h) * v[0]) * dt
        o.Y += (Math.cos(h) * v[1] - Math.sin(h) * v[0]) * dt
        o.head += v[2] * dt
        o.v1 = 0
        o.cb.pacing = Math.abs(want[0]) > 0.3
        S.locoAnim(o)
      } }
      for (want of list)
        for (let i = 0; i < 45; i++) {
          step(m.X + Math.sin(m.head) * 6, m.Y + Math.cos(m.head) * 6)
          y.push(hips.matrixWorld.elements[13] * 100)
          const [a, b, c] = y.slice(-3), jolt = y.length > 4 ? Math.abs(c - 2 * b + a) : 0
          assert.ok(jolt < 3, `${want} 第 ${i} 格上下變速 ${jolt.toFixed(1)} 公分`)
        }
    })
})
