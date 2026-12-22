// 12-22 高、超高、極限三檔畫質：草皮、樹葉、環境光、超取樣的基本保證
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blades, TURF } from '../../render/meadow.mjs'
import { scatter, LEAVES } from '../../render/leaves.mjs'
import { AMBIENT } from '../../render/ambient.mjs'
import { VISTA } from '../../render/vista.mjs'
import { levels } from '../../render/frame_guard.mjs'
const order = ['high', 'ultra', 'extreme']
test('三檔逐級變強：草葉、樹葉、遮蔽取樣都比前一檔多', () => {
  for (const [a, b] of [['high', 'ultra'], ['ultra', 'extreme']]) {
    assert.ok(TURF[b].blades > TURF[a].blades * 1.5 && TURF[b].reach > TURF[a].reach)
    assert.ok(LEAVES[b].count > LEAVES[a].count * 1.5 && LEAVES[b].reach > LEAVES[a].reach)
    assert.ok(AMBIENT[b].slices * AMBIENT[b].steps > AMBIENT[a].slices * AMBIENT[a].steps)
    assert.ok(VISTA[b] >= VISTA[a])
  }
})
test('草葉分布平均：任何前綴都鋪滿整個方塊，不會空一塊', () => {
  const b = blades(1000, 4, 3, false), grid = new Set()
  for (let i = 0; i < 300; i++) grid.add(Math.floor(b.seed[i * 21] / .5) * 8 + Math.floor(b.seed[i * 21 + 1] / .5))
  assert.equal(grid.size, 64)
  assert.equal(b.index.length, 1000 * 15)
  assert.ok(Math.max(...b.index) === 6999)
})
test('樹葉依面積灑在樹冠上，貼近地面的樹幹不長葉，每次結果相同', () => {
  const tri = (y, s) => [0, y, 0, s, y, 0, 0, y, s]
  const position = new Float32Array([...tri(.02, 1), ...tri(.5, 1), ...tri(.8, 2)])
  const attribute = array => ({ array })
  const g = { attributes: { position: attribute(position), normal: attribute(new Float32Array(27).fill(1)), uv: attribute(new Float32Array(18)) }, index: null }
  const a = scatter(g, 2000), b = scatter(g, 2000)
  assert.deepEqual(a.at, b.at)
  let mid = 0, top = 0
  for (let i = 0; i < 2000; i++) { const y = a.at[i * 3 + 1]; assert.ok(y > .4); y < .6 ? mid++ : top++ }
  assert.ok(Math.abs(top / mid - 4) < .8, top + '/' + mid)
})
test('超取樣吃緊時最先退，且不低於螢幕本身的解析度', () => {
  const q = { high: { sm: 3072, pr: 1.75 }, ultra: { sm: 4096, pr: 2, ss: 1.2 }, extreme: { sm: 6144, pr: 2.5, ss: 1.5 } }
  const e = levels('extreme', q, 1), u = levels('ultra', q, 1)
  assert.equal(e[0].ratio, 1.5); assert.equal(e[1].ratio, 1.25); assert.equal(e[1].cloud, 'extreme')
  assert.equal(u[0].ratio, 1.2); assert.equal(e.at(-1).ratio, 1); assert.equal(u.at(-1).ratio, 1)
  assert.equal(levels('extreme', q, 2)[0].ratio, 2.5)
})
test('低、中畫質不載入新效果', () => {
  const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  const q = page.slice(page.indexOf('const QUAL={'), page.indexOf("if(trim188==='plants')"))
  assert.equal((q.match(/post:true/g) || []).length, 3)
  assert.ok(!/mid:\{[^}]*post/.test(q) && !/low:\{[^}]*post/.test(q))
})
