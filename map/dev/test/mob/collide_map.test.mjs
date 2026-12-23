// 全圖抽查：橋、棧道、水道、小船、倒木、散石、城塔、燈座。沿著模型走，身體不能陷進去，也不能隔很遠就被擋下。
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const map = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const PLACES = [
  ['北橋與橋底', [535, 125, 545, 142], [538, 145], /^(BR1|橋底石牆)$/],
  ['水道側牆', [650, 795, 668, 812], [655, 800], /^CWC$/],
  ['城外舢舨', [640, 202, 650, 209.5], [645, 201], /^P16$/],
  ['露米的郵船', [641, 238.5, 654, 246], [648, 246], /^A47$/],
  ['散石', [505, 672, 525, 682], [504, 676], /^rock$/],
  ['倒木底下', [425, 700, 440, 720], [432, 700], /^LOG1$/],
  ['城牆東南塔', [624, 312, 640, 330], [628, 314], /^TW1$/],
  ['第二盞燈', [622, 394, 634, 406], [622, 400], /^LP1$/],
]
test('橋、船、散石、倒木、城塔、燈座：陷入不超過 8 公分、空隙不超過 40 公分', { skip: !existsSync(path.join(map, 'm')) && '沒有模型資料夾' }, async () => {
  const { open } = await import('../../tools/collide/solid.mjs'), { reach } = await import('../../tools/collide/reach.mjs'), { measure, LIMIT, worst } = await import('../../tools/collide/measure.mjs')
  const w = await open({ map, models: path.join(map, 'm') }); w.WALKERS.length = 0
  const fail = []
  for (const [name, b, [x, y], re] of PLACES) {
    const box = [Math.min(b[0], x) - 2, Math.min(b[1], y) - 2, Math.max(b[2], x) + 2, Math.max(b[3], y) + 2], nodes = reach(w, { box, seeds: [[x, y, null]], fall: false })
    assert.ok(nodes.length / 4 > 100, `${name} 走不開 ${nodes.length / 4}`)
    const r = await measure(w, { box, nodes, tile: 60 }), at = (p, t) => `${name} ${t} ${p.key} (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.h.toFixed(2)}) ${(p.v * 100).toFixed(1)} 公分`
    fail.push(...worst(r.into.filter(p => !p.low && re.test(p.key) && p.v > LIMIT.into + .005)).map(p => at(p, '陷入')), ...worst(r.gap.filter(p => re.test(p.key ?? '') && p.v > LIMIT.gap + .01)).map(p => at(p, '空隙')))
  }
  assert.deepEqual(fail, [])
})
