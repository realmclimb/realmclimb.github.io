// 倒下與硬直的腳。12-23 逐格量出：野鹿側倒 0.32～0.47 秒，撐到最後的後蹄貼著地滑，單格 3.8 公分連十格，前腿單格轉 53 度；
// 夜鉤猞硬直的原片往上彈兩次，四腳最多離地 15 公分，人卻沒有往後退，像懸在半空。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, THREE as T } from './stage.mjs'
import { motionV2 } from '../../animation/motion_v2.mjs'
import { meter } from './boss_close/landing.mjs'

async function play(sp, begin, frames, see) {
  const random = Math.random
  let seed = 44
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  try {
    const S = await stage(), motion = motionV2(T), show = motion.wildlife.show, scene = new T.Scene()
    S.env.motion = motion
    motion.wildlife.show = (...a) => show(...a.slice(0, 5), { scene: () => scene, rich: () => true, surface: () => 'grass' })
    const m = await S.spawn(sp), c = m.cb, skin = m.g.getObjectByProperty('isSkinnedMesh', true), read = meter(() => 0)
    if (sp === 'lynx') m.look = { head: m.g.getObjectByName('head'), base: new T.Quaternion(), rot: new T.Quaternion(), parent: new T.Quaternion(), euler: new T.Euler() }
    S.env.window.RC_SAFE = false
    c.noRespawn = true
    const legs = skin.skeleton.bones.filter((b) => /^(front|rear|clav)/.test(b.name))
    let last
    const step = () => {
      S.P.X = m.X + Math.sin(m.head) * 3
      S.P.Y = m.Y + Math.cos(m.head) * 3
      S.tick(1 / 60)
      m.g.updateMatrixWorld(true)
      const q = legs.map((b) => b.quaternion.clone()), turn = last ? Math.max(...q.map((x, i) => x.angleTo(last[i]) * 57.3)) : 0
      last = q
      return { feet: read(skin), turn, t: c.t, st: c.st }
    }
    m.net = { seen: true, follow: true, solo: () => false, view(o) { o.v1 = 0; S.locoAnim(o) } }
    for (let i = 0; i < 40; i++) Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0 }), step()
    m.net = null
    begin(S, m)
    for (let i = 0; i < frames; i++) see(step(), i)
  } finally { Math.random = random }
}
for (const [sp, name] of [['deer', '野鹿'], ['ibex', '岩羊']])
  test(`${name}倒下：蹄不貼著地拖，腿骨單格不超過 35 度`, () =>
    play(sp, (S, m) => S.mobDie(m, 0), 90, (r, i) => {
      assert.ok(r.turn <= 35.2, `第 ${i} 格轉 ${r.turn.toFixed(0)} 度`)
      for (const f of r.feet) assert.ok(!(f.mm > 30 && f.low < 12), `第 ${i} 格貼著地滑 ${Math.round(f.mm)} 毫米`)
    }))
test('夜鉤猞硬直：有腳踩著，不整隻懸在半空（被打的頭 0.13 秒往上縮不算）', () =>
  play('lynx', (S, m) => S.mobStagger(m, 0.6), 60, (r, i) => {
    const low = Math.min(...r.feet.map((f) => f.low))
    if (r.st === 'stag' && r.t > 0.13) assert.ok(low < 20, `第 ${i} 格最低的掌離地 ${low.toFixed(0)} 毫米`)
    assert.ok(low > -15, `第 ${i} 格掌插進地裡 ${low.toFixed(0)} 毫米`)
  }))
for (const [sp, name] of [['deer', '野鹿'], ['ibex', '岩羊']])
  test(`${name}側移：身體不趴低（修腳滑時一度蹲滿，岩羊矮 17 公分、野鹿矮 10 公分）`, async () => {
    const mean = {}
    for (const [k, f, r] of [['走', 1.1, 0], ['側移', 0.1, 1.2]]) {
      let hips, n = 0, sum = 0
      await play(sp, (S, m) => {
        hips = m.g.getObjectByProperty('isSkinnedMesh', true).skeleton.bones[0]
        const v = [0, 0]
        m.net = { seen: true, follow: true, solo: () => false, view(o) {
          const h = o.head, dt = 1 / 60
          v[0] += Math.max(-0.2, Math.min(0.2, f - v[0]))
          v[1] += Math.max(-0.2, Math.min(0.2, r - v[1]))
          o.X += (Math.sin(h) * v[0] + Math.cos(h) * v[1]) * dt
          o.Y += (Math.cos(h) * v[0] - Math.sin(h) * v[1]) * dt
          o.v1 = Math.hypot(...v)
          S.locoAnim(o)
        } }
      }, 90, (_, i) => i > 25 && (n++, (sum += hips.matrixWorld.elements[13] * 100)))
      mean[k] = sum / n
    }
    assert.ok(mean.走 - mean.側移 < 7, `側移 ${mean.側移.toFixed(1)}，走路 ${mean.走.toFixed(1)} 公分`)
  })
test('夜鉤猞站著：腳踩在地上（原片整隻離地 2.5 公分）', () =>
  play('lynx', (S, m) => (m.net = { seen: true, follow: true, solo: () => false, view(o) { o.v1 = 0; S.locoAnim(o) } }), 90, (r, i) => i > 15 && assert.ok(Math.min(...r.feet.map((f) => f.low)) < 13, `第 ${i} 格離地 ${Math.min(...r.feet.map((f) => f.low)).toFixed(0)} 毫米`)))
