// 12-21 回歸：遠端玩家的位置時間環不能和任何廣播欄位同名（稱號 tt 曾把時間環蓋成 null，每次收到位置都報錯、遠端玩家不更新）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
test('位置時間環叫 tm，不再用 tt 當陣列', () => {
  assert.match(src, /tf: new Float64Array\(NS\), tm: new Float64Array\(NS\)/)
  assert.doesNotMatch(src, /\btt: new Float64Array/)
  assert.doesNotMatch(src, /r\.tt\[/)
})
test('時間環欄位名不和廣播欄位撞名', () => {
  const ring = [...src.matchAll(/(\w+): new Float64Array\(NS\)/g)].map(m => m[1])
  const sent = new Set()
  for (const m of src.matchAll(/presence\(\{([^}]*)\}\)/g)) for (const k of m[1].matchAll(/(?:^|,)\s*(\w+)\s*(?::|,|$)/g)) sent.add(k[1])
  assert.ok(sent.has('tt'), '應該找得到稱號欄位 tt')
  for (const k of ring) assert.ok(!sent.has(k), '時間環欄位 ' + k + ' 和廣播欄位撞名')
})
