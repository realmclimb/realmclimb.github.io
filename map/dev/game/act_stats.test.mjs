import test from 'node:test'
import assert from 'node:assert/strict'
import * as base from '../../../js/core.js'
import { ITEMS, derive, cooldown, expected } from './act_stats.mjs'

const stats = (patch) => derive({ ...base.baseStats(), ...patch }, 5)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b)
const gear = { dmg: 1, crit: 0 }

test('第一幕只改地圖派生值，不改共用公式或舊存檔', () => {
  const st = Object.freeze({ ...base.baseStats(), agi: 35 })
  const original = base.derive(st, 5)
  const d = derive(st, 5)
  close(original.miss, 0.1875)
  close(d.miss, 0.075)
  assert.deepEqual(base.derive(st, 5), original)
  close(stats({ agi: 35, acc: 17 }).miss, 0.003)
  assert.equal(stats({ agi: 35, acc: 18 }).miss, 0)
  assert.equal(stats({ agi: 200 }).miss, 0.3)
  assert.equal(stats({}).cooldownCut, 0)
  assert.equal(stats({}).crit, 0.05)
})
test('幸運超過智力支撐仍可暴擊，掉落與原先一致', () => {
  const d = stats({ luk: 35 })
  close(d.crit, 0.17)
  close(d.luck, 1.06)
  assert.equal(d.lukEff, 10)
  close(stats({ luk: 35, int: 18 }).crit, d.crit)
  close(stats({ luk: 200 }).luckCrit, 0.15)
  close(stats({ luk: 200, acc: 200 }).crit, 0.5)
})
test('先算技能段數，保留冷卻下限與持續增益的空窗', () => {
  close(stats({ int: 15 }).cooldownCut, 0.1)
  const cut = stats({ int: 35 }).cooldownCut
  close(cut, 0.3)
  close(stats({ int: 200 }).cooldownCut, cut)
  close(cooldown({ cd: 6 }, cut), 4.2)
  close(cooldown({ cd: 2.5 * 0.9 }, cut), 1.575)
  close(cooldown({ cd: 2 }, cut), 1.5)
  close(cooldown({ cd: 8 * 0.9, dur: 4 }, cut), 5.04)
  close(cooldown({ cd: 4, dur: 3 }, cut), 4)
})
test('同級期望依段取整，技能不套用普通失手，治療不計暴擊', () => {
  const d = stats({ agi: 35 })
  const hit = (raw, p = 0.05) => Math.round(raw) * (1 - p) + Math.round(raw * 1.6) * p
  // 12-18 生物防禦 1.25：預覽照實際傷害（÷1.25）
  const k = 1 / 1.25
  close(expected('cleave', { dmg: 54 }, d, 5, gear), hit(54 * k))
  close(expected('dash', { dmg: 40 }, d, 5, gear), Math.round(40 * k * 1.6))
  close(expected('flurry', { dmg: 12, n: 4 }, d, 5, gear), 3 * hit(12 * k) + hit(19.2 * k))
  close(expected('quake', { dmg: 46 }, d, 15, gear), hit(46 * 1.3 * k))
  close(expected('blade', { dmg: 27 }, stats({ acc: 15 }), 5, gear), hit(27 * 1.3 * k, 0.2))
  close(
    expected('missile', { dmg: 12, n: 3 }, stats({ int: 15 }), 5, { crit: 0.03, dmg: 1.1 }),
    3 * hit(12 * 1.4 * 1.1 * k, 0.08),
  )
  assert.equal(expected('heal', { heal: 40 }, d, 5, gear), 40)
  assert.equal(expected('wall', {}, d, 5, gear), null)
})

test('第一次讀取快捷列已登記地圖專屬道具，不依賴背包開啟順序', () => {
  for (const [id, name] of Object.entries({ potion:'治療藥水', qpot:'速效藥水', tpscroll:'傳送卷軸', meat:'獸肉' })) {
    assert.equal(ITEMS[id]?.name, name)
  }
})
