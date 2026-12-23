import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from './skills020_table.mjs'
import * as R from './skill_rules.mjs'

test('數值總表和資料表一致：改了資料要重跑 node dev/game/skills020_table.mjs', () => {
  assert.equal(readFileSync(T.DOC, 'utf8'), T.docTable())
  assert.ok(readFileSync(T.SIM, 'utf8').includes('資料指紋 ' + T.fingerprint()), '模擬文件是舊資料算的')
})
test('不放技能時，和原本的模擬器算出同樣的擊殺時間', () => {
  for (const [sp, lv] of [['deer', 1], ['boar', 1], ['boar', 2], ['wolf', 2], ['lynx', 3], ['lynx', 5]])
    assert.ok(Math.abs(T.killSeconds({ wp: 'sw', lv, sp, none: true, st: T.even(lv) }) - T.v2Kill(sp, lv)) < 0.01, sp + lv)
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
  const o = { wp: 'gs', lv: 10, sp: 'lynx', rare: true }; assert.ok(T.killSeconds({ ...o, over: T.SUGGEST.gs.over }) < T.killSeconds(o))
})
