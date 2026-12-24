import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { build, compile, loadMap, rng } from './navsim/world.mjs'

const at = p => new URL(p, import.meta.url)
const make = compile(readFileSync(at('../../../index.html'), 'utf8'))
const map = loadMap(at('navsim/pins.json.gz'))
function scenario(t, sp) {
  const W = build(make, map, { town: false })
  const random = Math.random
  t.after(() => { Math.random = random })
  Math.random = rng(55)
  const m = W.spawn(sp, 381.5, 826, Math.PI)
  Object.assign(W.P, { onG: true, y: W.gridH(381.5, 826) })
  globalThis.heroFloor = (x,y,z) => W.walkTop(x,y,z)
  globalThis.tryMove = () => false
  return { W, m, c: m.cb, P: W.P }
}

test('沼背獸每 15 格停 9 走 6，八輪不觸發，站定後後蹬不轉', t => {
  const { W, m, c, P } = scenario(t, 'marsh')
  let a = 0, kicks = 0, turn = 0
  for (let i = 0; i < 540; i++) {
    if (i < 120 && i % 15 >= 9) a += 4.44 / (60 * 2.6)
    P.X = 381.5 + 2.6 * Math.sin(a)
    P.Y = 826 - 2.6 * Math.cos(a)
    const head = m.head, kick = c.st === 'wind' && c.mv === 'boar_kick'
    W.step(1 / 60)
    assert.ok(!c.hug?.on)
    if (i === 119) assert.equal(c.hug.sum, 48)
    if (i >= 120 && kick) {
      kicks++
      turn += Math.abs(m.head - head)
    }
  }
  assert.ok(kicks > 0)
  assert.equal(c.hug.sum, 0)
  assert.equal(turn, 0)
})

for (const hz of [30, 60, 144]) test('夜鉤猞飛撲命中時模型抵達落點，' + hz + ' 格', t => {
  const { W, m, c, P } = scenario(t, 'lynx')
  Object.assign(P, { X: 381.5, Y: 814, y: W.gridH(381.5, 814) })
  let lastY, samples = 0
  for (let i = 1; i <= hz * 3; i++) {
    W.step(1 / hz)
    const g = m.g.position
    if (hz === 60 && i === 94) assert.ok(Math.abs(g.z - m.y - c.lift) < .001)
    if (W.log.length) {
      assert.equal(i, Math.ceil(96 * hz / 60))
      assert.equal(c.mv, 'tiger_pounce')
      assert.ok(Math.hypot(g.x - c.lx, g.y - c.ly, g.z - m.y) <= .05)
      if (hz === 144) assert.ok(samples >= 60)
      return
    }
    if (hz === 144 && c.st === 'strike' && c.t > 0) {
      if (lastY !== undefined) assert.ok(g.y < lastY, '空中停格或倒退 ' + i)
      lastY = g.y
      samples++
    }
  }
  assert.fail('未命中')
})
