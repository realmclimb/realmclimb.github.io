// 沼背獸繞著玩家橫走、後退不飄起來；原地急轉不拖著一隻腳。
// 12-23：身體高度的跟隨會衝過頭越盪越高，橫著繞時最低的掌離地一公尺；急轉時步子太疏，四腳懸著、一隻在地上一格拖二十幾公分。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, THREE as T } from './stage.mjs'
import { motionV2 } from '../../animation/motion_v2.mjs'
import { marshMob, meter } from './boss_close/landing.mjs'

async function boss(run) {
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
      S.tick(1 / 60)
      m.g.updateMatrixWorld(true)
      return read(skin)
    }
    await run(S, m, step)
  } finally { Math.random = random }
}
test('橫著繞、邊退邊繞、後退接側移：最低的掌一直踩在地上', async () => {
  for (const list of [[[0.9, 0]], [[-0.9, 0.6]], [[0.9, -0.6]], [[0, -1.1], [0, 0], [1, 0.1]], [[0, -0.6], [-0.9, 0], [0.9, 0.6]]])
    await boss(async (S, m, step) => {
      const v = [0, 0]
      let want = [0, 0]
      m.net = { seen: true, follow: true, solo: () => false, view(o) {
        const dt = 1 / 60, h = o.head
        for (const k of [0, 1]) v[k] += Math.max(-3 * dt, Math.min(3 * dt, want[k] - v[k]))
        o.X += (Math.sin(h) * v[1] + Math.cos(h) * v[0]) * dt
        o.Y += (Math.cos(h) * v[1] - Math.sin(h) * v[0]) * dt
        o.v1 = 0
        o.cb.pacing = !!(want[0] || want[1])
        S.locoAnim(o)
      } }
      for (want of [[0, 0], ...list])
        for (let i = 0; i < 110; i++) {
          const feet = step(m.X + Math.sin(m.head) * 3, m.Y + Math.cos(m.head) * 3), low = Math.min(...feet.map((f) => f.low))
          assert.ok(low < 25 && low > -20, `${JSON.stringify(list)} 走 ${want} 第 ${i} 格最低的掌離地 ${low.toFixed(0)} 毫米`)
        }
    })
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
