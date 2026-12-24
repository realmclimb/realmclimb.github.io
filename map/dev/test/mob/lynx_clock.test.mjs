import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build, compile, loadMap, rng } from './navsim/world.mjs'
import { hug } from './navsim/hug.mjs'

const at = name => new URL(name, import.meta.url)
const map = loadMap(at('navsim/pins.json.gz'))
const make = compile(readFileSync(at('../../../index.html'), 'utf8'))

// 三種格率共同的取樣點。保持距離避開互推，分離出轉向、計時、命中和冷卻。
// 第一趟記錄的目標座標餵給後兩趟，不讀後兩趟的怪物位置決定輸入。
function replay(hz, path) {
  const W = build(make, map, { town: false, steps: 120 }), { P } = W
  Math.random = rng(55)
  const m = W.spawn('lynx', 381.5, 826, 0), c = m.cb
  Object.assign(c, { st: 'chase', agg: true, cd: 0, introT: 0 })
  Object.assign(P, { onG: true, y: W.gridH(381.5, 829) })
  globalThis.heroFloor = (x, y, z) => W.walkTop(x, y, z)
  globalThis.tryMove = () => false
  const trace = []
  for (let j = 0; j < 90; j++) {
    path[j] ??= { X: m.X + Math.sin(j * .72) * 1.54, Y: m.Y + 3.4 }
    Object.assign(P, path[j])
    for (let i = 0; i < hz / 6; i++) W.step(1 / hz)
    trace.push([c.st, c.t, m.head, m.X, m.Y, W.log.length])
  }
  return trace
}

test('夜鉤猞相同輸入 15 秒，30、60、144 格的階段、餘時、朝向、座標、命中一致', () => {
  const original = Math.random
  try {
    const path = [], reference = replay(60, path)
    assert.ok(reference.at(-1)[5] > 0)
    for (const hz of [30, 144]) {
      const trace = replay(hz, path)
      trace.forEach((row, i) => assert.deepEqual(row, reference[i], hz + ' Hz/樣本 ' + i))
    }
  } finally { Math.random = original }
})

for (const hz of [30, 60, 144]) test('三面牆左貼 30 秒，最長間隔不超過五秒 ' + hz, () => {
  const walls = [[0,-1.782,3,.2,0], [0,3.266,3,.2,0], [-1.08,0,4,.2,Math.PI/2]]
  const r = hug(map, make, 'lynx', Math.PI/2, {
    walls, hz, probe(m) {
      if (m.cb.st === 'wind') assert.equal(m.cb.wind, .42)
      assert.equal(m.cb.moves.tiger_swipe.dir, undefined)
    }
  })
  assert.ok(r.hits && r.gap <= 5, JSON.stringify(r))
})
