// 直接執行 node dev/test/mob/navsim/bridge.mjs 可重播舊長護欄窄道，與正式橋段共用門檻。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadMap, compile, build } from './world.mjs'
import { run } from './course.mjs'

export function checkBridge(lines, make, sp, n) {
  const r = run(lines, make, '過橋', sp, n, { trace: true }), W = build(make, lines)
  assert.ok(r.rows.some((q) => q.x > 462), `${sp}×${n} 沒有過橋`)
  // 河中央（橋下）不能有野獸
  for (const q of r.rows) if (q.x > 446 && q.x < 458) assert.ok(W.walkTop(q.x, q.y, 99) - W.gridH(q.x, q.y) > 0.3 || W.waterAt(q.x, q.y) - W.gridH(q.x, q.y) < 0.5, `${sp} 掉進河裡 ${q.x.toFixed(1)},${q.y.toFixed(1)}`)
  assert.ok(r.stall < 3, `${sp}×${n} 過橋卡住 ${r.stall.toFixed(1)} 秒`)
  return r.stall
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const make = compile(readFileSync(new URL('../../../../index.html', import.meta.url), 'utf8'))
  checkBridge(loadMap(new URL('courses.json.gz', import.meta.url)), make, 'wolf', 3)
}
