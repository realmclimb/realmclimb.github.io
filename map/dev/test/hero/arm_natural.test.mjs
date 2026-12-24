import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { judge, measure, native, nativeTwo, skillRows } from './arm_natural.mjs'

const bad = (L, k) => L.filter((x) => (!k || x.k === k) && x.bad.length)
const say = (L) => bad(L).map((x) => `${x.hand} ${x.k} ${x.worst}：${x.bad.join(',')}`).join('\n')

test('標準來自原生 Meshy 揮劍，男女都量得到', async () => {
  for (const s of 'mf') { const N = await native(s); assert.ok(N.list.length > 400); assert.ok(N.elbow > 20 && N.elbow < 90); for (const r of Object.values(N.range)) assert.ok(Number.isFinite(r.low) || Number.isFinite(r.high)) }
})
test('雙手標準：左右手分開量，肘速上限就是原生重擊的速度', async () => { for (const s of 'mf') { const N = await nativeTwo(s); assert.deepEqual(N.clips, ['H_Attack', 'H_Skill_02', 'H_Two_Handed_Parry']); for (const h of ['Left', 'Right']) assert.ok(N.range[h].肘速.high > 0.2 && N.range[h].肘速.high < 0.3) } })
test('抓得到第一版交叉斬扭過頭的手臂（製作人指出的那一版）', async () => {
  const L = await judge(JSON.parse(readFileSync(new URL('./arm_twisted_v1.json', import.meta.url))).rows.map((r) => r.map((v) => v * 1e-4)), 'm')
  assert.ok(bad(L, '上臂扭').length, '上臂扭過頭沒抓到'); assert.ok(bad(L, '肘向').length, '手肘翻向沒抓到'); assert.ok(bad(L, '肘速').length, '手肘甩太快沒抓到')
})
test('現在的交叉斬每一格都在原生範圍內', async () => { for (const s of 'mf') { const L = await judge(skillRows('TW_CROSS', s), s); assert.equal(say(L), '', s) } })
// 雙手標準來自原生雙手片段。頭尾要接回戰鬥站姿，站姿的左手肘本來就比原生多收一點（雙手劍動作線在處理），所以那幾格改成「不比站姿差」
test('崩山斬：揮砍全程在原生雙手範圍內，頭尾幾格不比戰鬥站姿差', async () => {
  for (const s of 'mf') {
    const R = skillRows('GS_CRAG', s), L = await judge(R, s, 60, true), M = await measure(R, s), skin = ['袖口', '肘上', '肘下']
    for (const x of L) for (const i of x.bad) {
      assert.ok((i < 7 || i > 53) && skin.includes(x.k), `${s} ${x.hand} ${x.k} 第 ${i} 格 ${M[x.hand][i][x.k]}（原生 ${x.low}～${x.high}）`)
      assert.ok(M[x.hand][i][x.k] > Math.min(M[x.hand][0][x.k], M[x.hand].at(-1)[x.k]) - 0.01, `${s} ${x.hand} ${x.k} 第 ${i} 格比站姿差`)
    }
  }
})
test('崩山斬劈到底停住時兩臂伸直（肘角 130 度以上），至少停 4 格', async () => {
  for (const s of 'mf') { const M = await measure(skillRows('GS_CRAG', s), s, 60, false); for (const h of ['Left', 'Right']) for (let i = 31; i <= 35; i++) assert.ok(180 - M[h][i].肘彎 >= 130, `${s} ${h} 第 ${i} 格 ${(180 - M[h][i].肘彎).toFixed(0)} 度`) }
})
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
