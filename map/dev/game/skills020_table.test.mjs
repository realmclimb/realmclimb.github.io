import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from './skills020_table.mjs'
import * as R from './skill_rules.mjs'

test('數值總表和資料表一致：改了資料要重跑 node dev/game/skills020_table.mjs', () => {
  assert.equal(readFileSync(T.DOC, 'utf8'), T.docTable())
  assert.ok(readFileSync(T.SIM, 'utf8').includes('資料指紋 ' + T.fingerprint()), '模擬文件是舊資料算的')
})
test('換回舊的體力規則、不放技能時，和原本的模擬器算出同樣的擊殺時間', () => {
  for (const [sp, lv] of [['deer', 1], ['boar', 1], ['boar', 2], ['wolf', 2], ['lynx', 3], ['lynx', 5]])
    assert.ok(Math.abs(T.killSeconds({ wp: 'sw', lv, sp, none: true, fill: true, light: 1, st: T.even(lv) }) - T.v2Kill(sp, lv)) < 0.01, sp + lv)
})
test('模擬用的技能就是資料表那些：現有招式的傷害、冷卻、魔力直接讀正式版，新招讀資料表', () => {
  assert.equal(T.SKILL.cleave.base[0], 54); assert.equal(T.SKILL.fire.cd, 2.5)
  for (const id of R.IDS) assert.equal(T.SKILL[id].cd, R.NEW[id].cd)
  for (const w in R.WEAPON) assert.ok(T.learned(w, 10, T.build(w, 10), true).length >= 6, w)
  for (const id of R.IDS) assert.ok(T.learned(R.NEW[id].wp, 10, T.build(R.NEW[id].wp, 10), true).some(S => S.id === id), '常見配點 Lv10 學得到：' + id)
})
test('技能只會變快不會變慢；傷害調高擊殺時間不會明顯變長', () => {
  for (const w in R.WEAPON) {
    const a = T.killSeconds({ wp: w, lv: 10, sp: 'lynx', none: true }), b = T.killSeconds({ wp: w, lv: 10, sp: 'lynx' }), c = T.killSeconds({ wp: w, lv: 10, sp: 'lynx', rare: true })
    assert.ok(b < a && c <= b, w)
  }
  const o = { wp: 'gs', lv: 10, sp: 'lynx', rare: true }; assert.ok(T.killSeconds({ ...o, over: { gsCrag: 3, gsLunge: 2.2 } }) < T.killSeconds(o))
})
test('Astra 第一輪抓到的：蓄力射不會被提前剔除，加了它打首領會明顯變快', () => {
  const o = { wp: 'bo', lv: 10, sp: 'swamp' }, a = T.killSeconds({ ...o, none: true }), b = T.killSeconds({ ...o, skills: [T.SKILL.bowCharge] }); assert.ok(b < a * 0.8, a + ' → ' + b)
})
test('體力不夠時不會乾等：有招式就先放，連段重來也能繼續揮；等待不會比等滿久', () => {
  for (const w in R.WEAPON) for (const sp of ['lynx', 'swamp']) { const o = { wp: w, lv: 10, sp }; assert.ok(T.killSeconds(o) <= T.killSeconds({ ...o, fill: true }) * 1.03, w + sp) }
})
test('群怪：各站位分開結算；被圍時範圍招式有用、排成一列時直線招式有用', () => {
  const k = (id, pack) => T.killSeconds({ wp: R.weaponOf(id), lv: 10, sp: 'wolf', pack, skills: [T.SKILL[id]] })
  assert.ok(k('gsSweep', 'close') < k('gsSweep', 'line')); assert.ok(k('gsWave', 'line') < k('gsWave', 'close')); assert.ok(k('bowEagle', 'line') < k('bowEagle', 'close'))
  for (const pack in T.PACKS) { const t = T.killSeconds({ wp: 'gs', lv: 10, sp: 'wolf', pack, none: true }); assert.ok(Number.isFinite(t) && t > T.killSeconds({ wp: 'gs', lv: 10, sp: 'wolf', none: true }) * 1.2, pack) }
})
test('升級不會假退步：同一把武器打一般怪，每升一級都不會變慢', () => {
  for (const wp in R.WEAPON) for (const sp of ['boar', 'wolf']) { let was = Infinity; for (let lv = 1; lv <= 10; lv++) { const t = T.killSeconds({ wp, lv, sp, rare: true }); assert.ok(t <= was * 1.005, `${wp} ${sp} Lv${lv} ${was.toFixed(2)} → ${t.toFixed(2)}`); was = t } }
})
test('和第三輪審查的獨立模擬對得上：法杖單狼十級、沼背獸（既有招調整打開）', () => {
  R.RULE.tune = true; T.loadSkills()
  try {
    const staff = [12.46, 10.68, 8.98, 7.01, 6.1, 4.66, 3.94, 3.75, 3.63, 3.61]   // 第十級用審查擴大搜尋後的值
    staff.forEach((v, i) => { const t = T.killSeconds({ wp: 'st', lv: i + 1, sp: 'wolf', rare: true }); assert.ok(t <= v * 1.01 && t > v * 0.94, `Lv${i + 1} ${t.toFixed(2)} 對 ${v}`) })
    // 審查的模擬體力用完要等滿，這裡能動就動，所以允許快一點（弓最多快 8%），不能比它慢 3% 以上
    for (const [wp, lv, v] of [['gs', 8, 93.99], ['gs', 9, 79.76], ['gs', 10, 71.99], ['st', 8, 85.68], ['st', 9, 74.91], ['st', 10, 68.58], ['tw', 8, 93.95], ['tw', 9, 82.9], ['tw', 10, 73.02], ['sw', 10, 67.34], ['bo', 10, 70.14]]) { const t = T.killSeconds({ wp, lv, sp: 'swamp', rare: true }); assert.ok(t < v * 1.03 && t > v * 0.9, `${wp} Lv${lv} ${t.toFixed(2)} 對 ${v}`) }
  } finally { R.RULE.tune = false; T.loadSkills() }
})
