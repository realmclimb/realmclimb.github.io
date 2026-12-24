import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { build, compile, loadMap, rng } from './navsim/world.mjs'

const at = p => new URL(p, import.meta.url)
const make = compile(readFileSync(at('../../../index.html'), 'utf8'))
const map = loadMap(at('navsim/pins.json.gz'))

// 每 1/30 秒送相同的貼繞座標，無假人選招、翻滾或輸入回饋。
function orbit(hz) {
  const W = build(make, map, { town: false, steps: 120 }), { P } = W
  Math.random = rng(55)
  const m = W.spawn('marsh', 381.5, 826, Math.PI), c = m.cb
  Object.assign(P, { onG: true, y: W.gridH(381.5, 826) })
  globalThis.heroFloor = (x,y,z) => W.walkTop(x,y,z)
  globalThis.tryMove = () => false
  const trace = []
  for (let i = 0; i < 450; i++) {
    const a = i * 4.44 / (30 * 2.6)
    P.X = 381.5 + 2.6 * Math.sin(a)
    P.Y = 826 - 2.6 * Math.cos(a)
    for (let j = Math.ceil(i * hz / 30); j < Math.ceil((i + 1) * hz / 30); j++) W.step(1 / hz)
    trace.push([c.st, c.t, m.head, m.X, m.Y, W.log.length, c.hug?.sum, c.hug?.on])
  }
  return trace
}
test('沼背獸同一貼繞軌跡，30、60 與 144 格的戰鬥階段、時間、朝向、位置、命中相同', () => {
  const old = Math.random
  try {
    const a = orbit(30), b = orbit(60), c = orbit(144)
    console.log('命中', a.at(-1)[5], b.at(-1)[5], c.at(-1)[5], '相異樣本', a.filter((v,i)=>v.some((x,j)=>x!==b[i][j])).length)
    a.forEach((v, i) => assert.deepEqual(v, c[i], '144 格樣本 ' + i))
    assert.equal(b.at(-1)[5], 4)
    a.forEach((v, i) => assert.deepEqual(v, b[i], '樣本 ' + i))
  } finally { Math.random = old }
})
