// 野獸動作品質：用離線舞台（stage.mjs）跑正式的播放流程，逐格量姿勢。數字是製作人看得出好壞的界線，不是現值照抄。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe, THREE as T } from './stage.mjs'

const flat = await stage()
const aim = (S, m, d) => {
  S.P.X = m.X + Math.sin(m.head) * d
  S.P.Y = m.Y + Math.cos(m.head) * d
}
// 遊走：照 stepMobs 自己走，前 pre 格不量
async function walk(S, sp, n, seen, pre = 100) {
  const m = await S.spawn(sp),
    p = probe(m, S.ground)
  S.env.window.RC_SAFE = true
  m.st = 'walk'
  m.t = 99
  m.tx = m.X
  m.ty = m.Y + 60
  for (let i = 0; i < pre + n; i++) {
    aim(S, m, -11)
    S.tick()
    if (i >= pre) seen(p.read(), m, p)
  }
}

test('夜鉤猞站立與走路：骨盆不低於 1.65 m，前腿大致伸直，不再肘腕折平跪著走', async () => {
  // 前腿＝上臂骨到腕，骨長合計 1.07 m。原本骨盆 1.51～1.62 m、前腿只剩 0.56～0.85 m
  const leg = (p, s) => p.bone('frontUpr' + s).getWorldPosition(new T.Vector3()).distanceTo(p.bone('frontHorselink' + s).getWorldPosition(new T.Vector3()))
  const S = flat,
    m = await S.spawn('lynx'),
    p = probe(m)
  S.env.window.RC_SAFE = true
  aim(S, m, 12)
  for (let i = 0; i < 120; i++) {
    S.tick()
    if (i < 40) continue
    assert.ok(p.read().hip.y > 1.65, '待機骨盆 ' + p.read().hip.y)
    assert.ok(leg(p, 'L') > 0.95 && leg(p, 'R') > 0.95, '待機前腿 ' + leg(p, 'L'))
  }
  const span = []
  await walk(S, 'lynx', 90, (r, m, p) => {
    assert.ok(r.hip.y > 1.65, '走路骨盆 ' + r.hip.y)
    assert.ok(Math.min(...r.feet) < 0.04, '四掌全離地')
    span.push(leg(p, 'L'), leg(p, 'R'))
  })
  assert.ok(Math.min(...span) > 0.8, '走路前腿最短 ' + Math.min(...span))
})

test('坡地走路：前掌落在坡面上，整隻不被墊高（原本夜鉤猞上坡離地 6～16 公分）', async () => {
  for (const k of [0.25, -0.25]) {
    const S = await stage({ ground: (x, z) => -z * k })
    for (const sp of ['lynx', 'wolf', 'boar'])
      await walk(S, sp, 60, (r) => assert.ok(Math.min(...r.feet) < 0.04, `${sp} 坡度 ${k} 離地 ${Math.min(...r.feet)}`))
  }
})

// 受擊結束切回走跑、以及走跑切進受擊之後：吻端與四掌相對身體的單格位移
test('受擊接回走跑：前三格單格位移有上限，不再瞬移（原本野豬四蹄 45、灰狼吻端 39、夜鉤猞頭 50 公分）', async () => {
  const cap = { wolf: 0.2, boar: 0.15, lynx: 0.24 }
  const S = flat
  for (const sp in cap)
    for (const dur of [0.2, 0.6])
      for (const run of [false, true]) {
        const m = await S.spawn(sp),
          p = probe(m),
          c = m.cb
        S.env.window.RC_SAFE = false
        c.agg = true
        c.st = 'chase'
        const step = () => {
          c.cd = 99
          aim(S, m, run ? 7 : 3.2)
          S.tick()
        }
        for (let i = 0; i < 60; i++) step()
        S.mobStagger(m, dur)
        let last = null, seen = 0
        for (let i = 0; i < 60 && seen < 3; i++) {
          const was = c.st
          step()
          const now = p.local(p.read())
          if (c.st === 'chase') {
            seen++
            for (const k in now) {
              const d = Math.hypot(...now[k].map((v, j) => v - last[k][j]))
              assert.ok(d < cap[sp], `${sp} 硬直 ${dur} ${run ? '奔跑' : '站立'} 接回第 ${seen} 格 ${k} 跳 ${(d * 100).toFixed(0)} 公分`)
            }
          } else assert.equal(was, 'stag')
          last = now
        }
        assert.equal(seen, 3)
      }
})
