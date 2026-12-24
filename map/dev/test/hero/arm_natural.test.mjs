import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { judge, native, skillRows } from './arm_natural.mjs'

const bad = (L, k) => L.filter((x) => (!k || x.k === k) && x.bad.length)
const say = (L) => bad(L).map((x) => `${x.hand} ${x.k} ${x.worst}：${x.bad.join(',')}`).join('\n')

test('標準來自原生 Meshy 揮劍，男女都量得到', async () => {
  for (const s of 'mf') { const N = await native(s); assert.ok(N.list.length > 400); assert.ok(N.elbow > 20 && N.elbow < 90); for (const r of Object.values(N.range)) assert.ok(Number.isFinite(r.low) || Number.isFinite(r.high)) }
})
test('抓得到第一版交叉斬扭過頭的手臂（製作人指出的那一版）', async () => {
  const L = await judge(JSON.parse(readFileSync(new URL('./arm_twisted_v1.json', import.meta.url))).rows.map((r) => r.map((v) => v * 1e-4)), 'm')
  assert.ok(bad(L, '上臂扭').length, '上臂扭過頭沒抓到'); assert.ok(bad(L, '肘向').length, '手肘翻向沒抓到'); assert.ok(bad(L, '肘速').length, '手肘甩太快沒抓到')
})
test('現在的交叉斬每一格都在原生範圍內', async () => { for (const s of 'mf') { const L = await judge(skillRows('TW_CROSS', s), s); assert.equal(say(L), '', s) } })
// 原生沒有雙手握劍的片段：左手要橫過身體去握柄，袖口、手肘截面本來就比單手揮劍多收一點，站姿也一樣。所以這裡只管扭轉與肘的朝向
test('崩山斬的手臂沒有扭過頭，手肘朝向和原生同一類', async () => { for (const s of 'mf') { const L = await judge(skillRows('GS_CRAG', s), s); for (const k of ['上臂扭', '前腕扭', '肘向']) assert.equal(say(L.filter((x) => x.k === k)), '', s) } })
// 角度定義和 weapon_joints.test.mjs 相同
const T = createRequire(import.meta.url)('three'), V = (...a) => new T.Vector3(...a), DEG = 180 / Math.PI
const wrist = (q, side) => { const f = V(0, 1, 0), th = V(0, 0, 1).applyQuaternion(q), y = V(0, 1, 0).applyQuaternion(q), D = Math.asin(Math.max(-1, Math.min(1, th.y))), t = V(th.x, 0, th.z).normalize(), ny = f.multiplyScalar(Math.cos(D)).addScaledVector(t, -Math.sin(D)); return [D * DEG, Math.atan2(y.dot(th.clone().cross(ny)) * -side, y.dot(ny)) * DEG] }
test('兩招手腕的尺偏、掌屈每一格都不超過 20 度，格數不變', () => {
  for (const [name, n] of [['GS_CRAG', 70], ['TW_CROSS', 44]]) for (const s of 'mf') {
    const R = skillRows(name, s); assert.equal(R.length, n)
    R.forEach((r, i) => [[12, 1], [28, -1]].forEach(([o, side]) => { const a = wrist(new T.Quaternion().fromArray(r, o).normalize(), side); assert.ok(Math.max(...a.map(Math.abs)) <= 20, `${name} ${s} 第 ${i} 格 ${side > 0 ? '左' : '右'}手 ${a.map((v) => v.toFixed(1))}`) }))
  }
})
test('雙手持握的尺：崩山斬量得出雙手握柄，雙刀量不到', async () => {
  const { grip } = await import('./two_hand.mjs'), g = await grip(skillRows('GS_CRAG', 'm'), 'm'), one = await grip(skillRows('TW_CROSS', 'm'), 'm')
  assert.ok(g.held > 0.95, `雙手 ${g.held}`); assert.ok(one.held < 0.3, `雙刀 ${one.held}`)
})
