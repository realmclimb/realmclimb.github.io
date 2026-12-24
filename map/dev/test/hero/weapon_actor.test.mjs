// 每個角色各自的狀態：法杖款式、換款重建、隱藏後重設、低更新率
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { look, steady, trial } from '../../animation/weapon_trial.mjs'
import { staffGrade } from '../../animation/weapon_gear.mjs'
import { playback } from '../../animation/weapon_play.mjs'
import { bowstring } from '../../animation/weapon_bow.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
const T = createRequire(import.meta.url)('three')

test('連線資料的種類與法杖款式：兩種寫法都讀得懂，缺欄位或不認得的一律漂流木', () => {
  for (const g of [0, 1, 2]) { assert.deepEqual(look('st', g), { kind: 'st', grade: g }); assert.deepEqual(look('st:' + g), { kind: 'st', grade: g }) }
  for (const g of [undefined, null, NaN, -1, 3, 1.5, '1', {}, [1], Infinity]) { assert.equal(staffGrade(g), 0); assert.equal(look('st', g).grade, 0) }
  for (const x of ['st:', 'st:9', 'st:x', 'st:-1', 'st:1.5']) assert.deepEqual(look(x, 2), { kind: 'st', grade: 0 })
  assert.deepEqual(look('bo', 2), { kind: 'bo', grade: 0 })      // 別的武器不帶款式
  for (const x of [undefined, null, 7, {}, ['st'], 'zz', 'constructor', 'zz:1']) assert.deepEqual(look(x, 1), { kind: '', grade: 0 })
})

function stage() {
  globalThis.document ??= { createElement: () => ({ style: {}, dataset: {}, append() {}, setAttribute() {} }), getElementById: () => null, body: {} }
  globalThis.MutationObserver ??= class { observe() {} disconnect() {} }
  globalThis.window ??= globalThis; globalThis.dispatchEvent ??= () => true
  const made = [], gone = [], person = (id) => ({ id, sword: { visible: true, parent: {}, userData: {} }, root: {}, sex: 'm', anim: { n: 'Idle' }, size: 512 })
  const kit = { assets: async (T_, kind, sex, grade) => ({ kind, grade }), attach: (T_, a, root, sex, kind, data) => { made.push([a.id, kind, data.grade]); return { busy: () => a.busy, far() {}, restore() {}, body() {}, step() {}, dispose() { gone.push(a.id) } } } }
  const local = person('我'), t = trial(null, local, () => {}, 0, kit), calm = () => new Promise((r) => setTimeout(r, 0))
  return { t, local, person, made, gone, calm, mine: () => t.tick(local.root, 'm', 1 / 60, 1, 'Idle', null, false, false) }
}
test('各自拿各自的法杖：自己換款不影響別人，別人換款只重建他自己', async () => {
  const { t, person, made, gone, calm, mine } = stage(), a = person('甲'), b = person('乙')
  t.choose('st'); t.staff(2); a.trialWeapon = b.trialWeapon = 'st'; a.trialStaff = 1      // 乙是舊版，沒有款式欄位
  const frame = async () => { mine(); t.remote(a, 1, 1 / 60); t.remote(b, 1, 1 / 60); await calm(); mine(); t.remote(a, 1, 1 / 60); t.remote(b, 1, 1 / 60) }
  await frame(); assert.deepEqual(made, [['我', 'st', 2], ['甲', 'st', 1], ['乙', 'st', 0]]); assert.equal(t.grade, 2)
  made.length = 0; t.staff(0); await frame(); assert.deepEqual([made, gone], [[['我', 'st', 0]], ['我']])
  made.length = gone.length = 0; a.trialStaff = 2; await frame(); assert.deepEqual([made, gone], [[['甲', 'st', 2]], ['甲']])
  made.length = gone.length = 0; b.trialWeapon = 'st:1'; await frame(); assert.deepEqual([made, gone], [[['乙', 'st', 1]], ['乙']])
  made.length = gone.length = 0; b.trialStaff = 9; await frame(); assert.deepEqual([made, gone], [[], []])      // 沒有真的換就不重建
  t.choose('bo'); assert.equal(t.grade, 0)
})
test('拔收、交接與剛換動作的遠方角色要更新得密一點，平常不用', async () => {
  const { t, person, calm } = stage(), a = person('甲'); a.trialWeapon = 'st'
  assert.equal(t.hot(a), false); t.remote(a, 1, 1 / 10); await calm(); t.remote(a, 1, 1 / 10)
  assert.equal(t.hot(a), false); a.busy = true; assert.equal(t.hot(a), true); a.busy = false; a.anim.n = 'MH_A1'; assert.equal(t.hot(a), true)
})

// 真的播放器＋簡化骨架：身體不動，只看手臂與武器
function actor(name) {
  const t = tracks[name], width = 34 + 7 * t.gear.length, data = Float32Array.from(new Int16Array(new Uint8Array(readFileSync(new URL('../../weapons/' + name + '.bin', import.meta.url))).buffer), (v) => v / 16000), size = Math.max(...Object.values(t.ranges).map(([a, n]) => a + n + 1))
  const hero = new T.Group(), B = {}, put = (n, p, x, y, z) => { const b = (B[n] = new T.Bone()); b.position.set(x, y, z); (B[p] || hero).add(b) }
  put('Hips', '', 0, 0.62, 0); put('Spine', 'Hips', 0, 0.06, 0); put('Spine1', 'Spine', 0, 0.07, 0); put('Spine2', 'Spine1', 0, 0.08, 0); put('Neck', 'Spine2', 0, 0.12, 0); put('Head', 'Neck', 0, 0.05, 0)
  for (const [s, k] of [['Left', 1], ['Right', -1]]) { put(s + 'UpLeg', 'Hips', 0.09 * k, -0.04, 0); put(s + 'Leg', s + 'UpLeg', 0, -0.27, 0); put(s + 'Foot', s + 'Leg', 0, -0.25, 0); put(s + 'ToeBase', s + 'Foot', 0, -0.05, 0.1); put(s + 'Shoulder', 'Spine2', 0.05 * k, 0.08, 0); put(s + 'Arm', s + 'Shoulder', 0, 0.1, 0); put(s + 'ForeArm', s + 'Arm', 0, 0.2, 0); put(s + 'Hand', s + 'ForeArm', 0, 0.2, 0) }
  const objects = t.gear.map(() => new T.Group()); objects.forEach((o) => B.Spine2.add(o)); if (t.show) objects[0].add(bowstring(T))
  const play = playback(T, { ...t, data, width, body: t.body && { at: size * width, ranges: t.body } }, B, objects, [() => {}, () => {}]), arms = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => B[s + k])), rest = arms.map((b) => b.quaternion.clone())
  const back = () => arms.forEach((b, i) => b.quaternion.copy(rest[i])), go = steady(play, back), pose = () => { hero.updateMatrixWorld(true); return objects.map((o) => o.matrixWorld.clone()) }
  const run = (n, from, sec, fps, dur = 1) => { for (let i = 1; i <= Math.round(sec * fps); i++) { back(); hero.updateMatrixWorld(true); go(1, n, { time: (from + i / fps) % dur, timeScale: 1, getClip: () => ({ duration: dur }) }, 1 / fps, false, false) } return pose() }
  return { play, run, hero }
}
const turn = (a, b) => { const q = (m) => new T.Quaternion().setFromRotationMatrix(m); return (q(a).angleTo(q(b)) * 180) / Math.PI }
test('低更新率：交接走到同一刻，每秒 10、20 格和 60 格的武器方向差不到 2 度', () => {
  for (const name of ['stm', 'stf', 'shm', 'bom']) for (const [a, b] of [['Sword_Idle', 'MH_A1'], ['MH_A1', 'MH_SPIN'], ['MH_RUN', 'MH_JUMP'], ['MH_SPIN', 'Sword_Idle']]) {
    const end = (fps) => { const x = actor(name); x.run(a, 0, 0.5, 60); return x.run(b, 0, 0.2, fps)[0] }, exact = end(60)
    for (const fps of [10, 20]) assert.ok(turn(end(fps), exact) < 2, `${name} ${a}→${b} ${fps} 格差 ${turn(end(fps), exact).toFixed(1)} 度`)
  }
})
test('隱藏後再出現：先前釘住的杖尾、讓開量都作廢，站在哪裡就從哪裡開始', () => {
  for (const name of ['stm', 'stf']) {
    const a = actor(name), b = actor(name); a.run('Idle', 0, 1, 60, 2); a.play.reset(); a.hero.position.set(8, 0, -5); b.hero.position.set(8, 0, -5)
    const p = a.run('Idle', 0.3, 1 / 60, 60, 2)[0], q = b.run('Idle', 0.3, 1 / 60, 60, 2)[0], d = new T.Vector3().setFromMatrixPosition(p).distanceTo(new T.Vector3().setFromMatrixPosition(q))
    assert.ok(d < 0.002 && turn(p, q) < 0.5, `${name} 差 ${(d * 100).toFixed(1)} 公分、${turn(p, q).toFixed(1)} 度`)
  }
})
