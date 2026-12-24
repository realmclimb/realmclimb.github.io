import { world } from './world.mjs'
import { capyMoves } from '../../game/capy_motion.mjs'
import { THREE } from '../mob/stage.mjs'
import assert from 'node:assert/strict'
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
