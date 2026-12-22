/* Astra 第二輪 O5：全員同座標時，壓測也要量得到三個級別的延遲。需要 ws 套件；沒有就略過。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
test('O5 同座標壓測有延遲樣本（近、中、遠都有），晚到的人也量得到', { skip: !existsSync('/home/claude/lab/node_modules/ws'), timeout: 60000 }, () => {
  const r = JSON.parse(execFileSync(process.execPath, [new URL('../bench/load.mjs', import.meta.url).pathname, JSON.stringify({ mode: 'new', n: 170, dist: 'same', always: true, sec: 4, late: true })], { encoding: 'utf8' }))
  assert.equal(r.joined, 170); for (const k of [1, 2, 3]) assert.ok(r.lat[k][0] > 20, '級別 ' + k + ' 樣本 ' + r.lat[k][0]); assert.ok(r.lat.all[1] >= 0 && r.lat.all[1] < 3000); assert.ok(r.late.別人看到他 > 0 && r.late.他看齊全場 > 0); console.log(JSON.stringify([r.lat, r.late]))
})
