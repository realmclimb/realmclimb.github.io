// 12-21 製作人：遊戲時鐘放右上「線上幾人｜已同步」下方，風格照血魔球。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { skyAt, bodyAt, clockText, PHASE_NAMES, SKY_CLOCK_CSS } from '../../game/sky_clock.mjs'

test('時刻文字：兩位數時分，跨午夜不出錯', () => {
  assert.equal(clockText(0), '00:00')
  assert.equal(clockText(17.8334), '17:50')
  assert.equal(clockText(23.999), '23:59')
  assert.equal(clockText(24.5), '00:30')
  assert.equal(clockText(-0.5), '23:30')
})

test('太陽 06:00 從左升、12:00 在頂、18:00 落右；月亮接著走夜裡那一段', () => {
  assert.deepEqual(bodyAt(6), [0, true])
  assert.deepEqual(bodyAt(12), [.5, true])
  assert.deepEqual(bodyAt(18), [0, false])
  assert.deepEqual(bodyAt(0), [.5, false])
  assert.ok(bodyAt(5.99)[0] > .99 && !bodyAt(5.99)[1])
})

test('天空色：正午藍、午夜深、黃昏地平線偏橘，色值都在 0～255', () => {
  const [noonTop] = skyAt(12), [nightTop] = skyAt(0), [, duskBot] = skyAt(18.2)
  assert.ok(noonTop[2] > 150 && nightTop[2] < 40)
  assert.ok(duskBot[0] > 200 && duskBot[0] > duskBot[2] * 2)
  for (let h = 0; h < 24; h += .25) for (const c of skyAt(h)) for (const v of c) assert.ok(v >= 0 && v <= 255 && Number.isInteger(v), h)
})

test('四個時段都有中文名稱；外框沿用血魔球的金屬環漸層；右上、線上人數下方', () => {
  assert.deepEqual(Object.keys(PHASE_NAMES).sort(), ['dawn', 'day', 'dusk', 'night'])
  const hud = readFileSync(new URL('../../game/hud2.css', import.meta.url), 'utf8')
  const ring = 'transparent 58%,var(--ui-edge-dim,#6d5528) 59%,var(--ui-edge,#c9a35a) 63%,#2a1f10 66%,transparent 67%'
  assert.ok(hud.replace(/\s+/g, '').includes(ring.replace(/\s+/g, '')), '血魔球外環仍是這組漸層')
  assert.ok(SKY_CLOCK_CSS.replace(/\s+/g, '').includes(ring.replace(/\s+/g, '')))
  assert.match(SKY_CLOCK_CSS, /#rcClock\{position:fixed;top:40px;right:14px/)
})

test('右上時鐘與遊戲時鐘每一分鐘都顯示相同（含整分）', async () => {
  const { clockText: game } = await import('../../game/gametime.mjs')
  const { clockText: sky } = await import('../../game/sky_clock.mjs')
  for (const e of [0, 1e-7, 0.5 / 60]) {
    const bad = Array.from({ length: 1440 }, (_, i) => i / 60 + e).filter((h) => game(h) !== sky(h))
    assert.equal(bad.length, 0, `偏移 ${e}：${bad.slice(0, 3).map((h) => game(h) + '≠' + sky(h)).join(', ')}`)
  }
  assert.equal(sky(17 + 50 / 60), '17:50')
})
