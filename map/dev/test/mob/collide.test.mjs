// 走到石頭邊上：用正式的移動程式沿著模型走，量身體離三角面多遠。人不能陷進石頭，也不能停在離石頭老遠的地方。
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const map = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..')
// 範圍、起點、量哪些模型
const PLACES = [
  ['白石拱', [722, 447, 748, 483], [735, 465], k => k === 'FL5'],
  ['界門門框與門板', [888, 1072, 962, 1097], [925, 1078], k => /^L6[GDE]$/.test(k)],
  ['艾柏水門橋面', [600, 588.5, 704, 595.5], [652, 592], k => /^WG/.test(k)],
  ['界門谷東側岩壁', [966, 1010, 995, 1050], [968, 1030], k => k === '界門谷岩壁'],
]
test('大型石造物：身體陷進模型不超過 8 公分，被擋下時離模型不超過 40 公分', { skip: !existsSync(path.join(map, 'm')) && '沒有模型資料夾' }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { reach } = await import('../../tools/collide/reach.mjs'), { measure, LIMIT, worst } = await import('../../tools/collide/measure.mjs')
  const w = await open({ map, models: path.join(map, 'm') })
  w.WALKERS.length = 0
  for (const [name, b, [x, y], only] of PLACES) {
    const box = [Math.min(b[0], x - 1), Math.min(b[1], y - 1), Math.max(b[2], x + 1), Math.max(b[3], y + 1)], nodes = reach(w, { box, seeds: [[x, y, null]] })
    assert.ok(nodes.length / 4 > 200, name + ' 走不開')
    const r = await measure(w, { box, nodes, only, tile: 60 }), at = p => `${name} ${p.key} (${p.x.toFixed(2)},${p.y.toFixed(2)}) ${(p.v * 100).toFixed(1)} 公分`
    assert.deepEqual(worst(r.into.filter(p => !p.low && p.v > LIMIT.into)).map(at), [])
    assert.deepEqual(worst(r.gap.filter(p => p.v > LIMIT.gap && p.src.some(s => typeof s === 'string'))).map(at), [])
  }
  // 橋上走得到對岸，拱下穿得過去，任務點站得到
  for (const [a, b, box] of [[[622, 592], [682, 592], [600, 588, 704, 596]], [[728, 465], [742, 465], [722, 447, 748, 483]]]) {
    const n = reach(w, { box, seeds: [[...a, null]] }); let ok = false
    for (let i = 0; i < n.length; i += 4) if (Math.hypot(n[i] - b[0], n[i + 1] - b[1]) < .8) ok = true
    assert.ok(ok, a + ' 走不到 ' + b)
  }
  const q = JSON.parse((await import('node:fs')).readFileSync(path.join(map, 'dev/game/quests_act2.json'), 'utf8')), S = JSON.stringify(q).match(/"a2Service":\{"name":"[^"]+","x":([\d.]+),"y":([\d.]+)/)
  assert.ok(!w.blocked(+S[1], +S[2], w.walkTop(+S[1], +S[2], 99), true), '維修通道入口落在石欄裡')
})
