// 首領登場落地、上岸：踩著的腳單格滑移 30 毫米內（整張皮量，修前夜鉤猞 122.9、沼背獸中潮 43.6、高潮 54.5），
// 而且真的有腳踩著，不是把腳抬高躲過去；爪尖不插進地裡。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lynxIntro, marshShore, worst } from './boss_close/landing.mjs'

const down = (r) => r.feet.filter((f) => f.low < 25).length, low = (rows) => Math.min(...rows.flatMap((r) => r.feet.map((f) => f.low)))
for (const [name, opt] of [['高畫質', {}], ['低畫質', { rich: false }], ['玩家在側面', { side: 1 }]])
  test(`夜鉤猞登場（${name}）：四腳一起落地，踩著的腳不滑，刨地時另外三隻撐著`, async () => {
    const rows = await lynxIntro(opt)
    assert.ok(worst(rows) <= 30, `最大 ${worst(rows).toFixed(1)} 毫米`)
    assert.ok(low(rows) > -12, `插進地裡 ${low(rows).toFixed(0)} 毫米`)
    for (const r of rows.slice(56, 108)) assert.equal(down(r), 4, `第 ${r.i} 格只有 ${down(r)} 隻腳著地`)
    for (const r of rows.slice(46, 172)) assert.ok(down(r) >= 2, `第 ${r.i} 格只有 ${down(r)} 隻腳著地`)
  })
for (const [tide, name] of [['low', '低潮'], ['mid', '中潮'], ['high', '高潮']])
  test(`沼背獸上岸（${name}）：一對一對往坡上跨，踩著的腳不滑，停下來四腳都踩著`, async () => {
    const rows = await marshShore(tide)
    assert.ok(worst(rows) <= 30, `最大 ${worst(rows).toFixed(1)} 毫米`)
    assert.ok(low(rows) > -12, `插進坡裡 ${low(rows).toFixed(0)} 毫米`)
    for (const r of rows.slice(84)) assert.ok(down(r) >= 2, `第 ${r.i} 格只有 ${down(r)} 隻腳著地`)
    assert.equal(down(rows.at(-1)), 4)
  })
