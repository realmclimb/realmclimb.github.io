import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { SLANT, blend, leanOf, slantOf } from '../../animation/weapon_slant.mjs'
import { SLANT as old, playback } from '../../animation/weapon_play.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
const T = createRequire(import.meta.url)('three')

test('握角：單一數值、一格或兩格陣列都整理成兩階，沒有就是不斜', () => {
  assert.deepEqual(slantOf(26), [26, 26])
  assert.deepEqual(slantOf([26]), [26, 26])
  assert.deepEqual(slantOf([26, 42]), [26, 42])
  assert.deepEqual(slantOf([42, 26]), [26, 42])
  for (const v of [0, null, undefined, NaN, -5, [], [0, 0], 'x', [NaN]]) assert.equal(slantOf(v), null)
  assert.equal(old, SLANT)      // 舊的匯入位置與新的是同一份
})

test('斜幾度換成 0～2：只有一階時最多到 1，任何輸入都是有限值', () => {
  assert.equal(leanOf([26, 42], 13), 0.5)
  assert.equal(leanOf([26, 42], 26), 1)
  assert.equal(leanOf([26, 42], 34), 1.5)
  assert.equal(leanOf([26, 42], 90), 2)
  assert.equal(leanOf(26, 90), 1)
  for (const v of [26, [26], [26, 42], 0, undefined, NaN]) for (const d of [-90, 0, 1e-9, 26, 42, 180, NaN]) { const x = leanOf(v, d); assert.ok(Number.isFinite(x) && x >= 0 && x <= 2, `${v} ${d} ${x}`) }
})

test('手指形狀在兩階之間連續，超出範圍不外插', () => {
  assert.equal(blend(1, 3, 7, 0), 1)
  assert.equal(blend(1, 3, 7, 1), 3)
  assert.equal(blend(1, 3, 7, 1.5), 5)
  assert.equal(blend(1, 3, 7, 5), 7)
  assert.equal(blend(1, 3, 7, NaN), 1)
  assert.ok(Math.abs(blend(1, 3, 7, 1 - 1e-9) - blend(1, 3, 7, 1 + 1e-9)) < 1e-6)
})

test('雙刀播放：握角給單值、陣列或不給，傳給手指的握緊與斜度都不是 NaN；實際握角停在第一階，輸入 42 度能播到第二階', () => {
  for (const sex of ['m', 'f']) for (const slant of [undefined, 26, [26, 42]]) {
    const name = 'tw' + sex, bones = { Spine2: new T.Bone() }, info = tracks[name], width = 34 + 7 * info.gear.length
    for (const s of ['Left', 'Right']) { let p = bones.Spine2; for (const k of ['Shoulder', 'Arm', 'ForeArm', 'Hand']) { const b = (bones[s + k] = new T.Bone()); b.position.y = 0.15; p.add(b); p = b } }
    const data = Float32Array.from(new Int16Array(new Uint8Array(readFileSync(new URL('../../weapons/' + name + '.bin', import.meta.url))).buffer), (v) => v / 16000), objects = info.gear.map(() => new T.Group())
    objects.forEach((o) => bones.Spine2.add(o))
    let most = 0
    const palms = [0, 1].map(() => (t, lean) => { assert.ok(Number.isFinite(t) && Number.isFinite(lean), `${name} ${slant} ${t} ${lean}`); most = Math.max(most, lean) })
    const play = playback(T, { ...info, body: null, data, width }, bones, objects, palms, slant)
    for (const n of ['Idle', 'MH_WALK', 'MH_RUN', 'MH_A1', 'MH_A2', 'MH_A3', 'Dodge_Forward']) for (let i = 0; i < 40; i++) play(1, n, { time: i / 60, getClip: () => ({ duration: 0.7 }) }, 1 / 60)
    if (!slant) assert.equal(most, 0)
    else if (Array.isArray(slant)) {
      // 目前男女雙刀片段最大 25.999°（Int16 量化）。另用同一播放器驗更斜的握法。
      assert.ok(Math.abs(most - 1) < .001, name + ' 第一階 ' + most)
      const [start, count] = info.ranges['up:MH_A3']
      const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -42 * Math.PI / 180)
      for (let i = start; i <= start + count; i++) q.toArray(data, i * width + 37)
      for (let i = 0; i < 40; i++) play(1, 'MH_A3', { time: i / 60, getClip: () => ({ duration: .7 }) }, 1 / 60)
      assert.ok(most > 1.999 && most <= 2, name + ' 第二階 ' + most)
    }
    else assert.ok(most > 0.5 && most <= 1, '第一階 ' + most)
  }
})
