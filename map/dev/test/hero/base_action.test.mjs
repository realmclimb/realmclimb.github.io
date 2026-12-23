import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { baseAction, prepareBase } from '../../animation/hero_action.mjs'
import { parts, minem, minef, ropem, ropef } from '../../animation/hero_action_keys.mjs'

const raw = JSON.parse(readFileSync(new URL('../../../c/hero_meshy.json', import.meta.url)))
function rig(sex) {
  const root = new T.Group()
  const bones = parts.map((n) => {
    const b = new T.Bone()
    b.name = 'mixamorig' + n
    root.add(b)
    return b
  })
  const skeleton = new T.Skeleton(bones)
  skeleton.boneInverses[0].makeTranslation(0, sex === 'f' ? -0.796 : -0.732, 0)
  return { bones, act: baseAction(T, root, { skeleton }) }
}
for (const sex of ['m', 'f']) {
  test(sex + ' 顯示烘焙不改片段時鐘、水平位移、打擊軌與閃避旋轉', () => {
    for (const key of ['MH_A1', 'MH_A2', 'MH_A3', 'MH_HV', 'MH_ROLL', 'MH_RUN']) {
      const clip = T.AnimationClip.parse(structuredClone(raw[key]))
      const before = clip.clone()
      prepareBase(T, clip, sex)
      assert.equal(clip.duration, before.duration)
      clip.tracks.forEach((tr, i) => {
        const source = before.tracks[i]
        if (!/Hips.position$/.test(tr.name) || !['MH_ROLL', 'MH_RUN'].includes(key)) {
          assert.deepEqual(tr.values, source.values)
          assert.deepEqual(tr.times, source.times)
          return
        }
        const at = source.createInterpolant()
        for (let j = 0; j < tr.times.length; j++) {
          const v = at.evaluate(tr.times[j])
          for (const axis of [0, 2]) assert.ok(Math.abs(tr.values[3 * j + axis] - v[axis]) < 1e-6)
        }
        assert.equal(tr.values[1], source.values[1])
        assert.equal(tr.values.at(-2), source.values.at(-2))
      })
    }
  })
  test(sex + ' 採集及攀繩烘焙格數、正規化與跨週期連續', () => {
    for (const frames of sex === 'm' ? [minem, ropem] : [minef, ropef]) {
      assert.ok(frames.length >= 24)
      for (const [i, row] of frames.entries()) {
        assert.equal(row.length, 3 + 4 * parts.length)
        for (let b = 3; b < row.length; b += 4) {
          const a = new T.Quaternion().fromArray(row, b)
          const next = new T.Quaternion().fromArray(frames[(i + 1) % frames.length], b)
          assert.ok(Math.abs(a.length() / 1e4 - 1) < 0.00015)
          assert.ok(a.normalize().angleTo(next.normalize()) < 0.9, i + ' ' + parts[(b - 3) / 4])
        }
      }
    }
  })
  test(sex + ' 上下繩與採集都可被打斷，每格還原，不污染攻擊或死亡', () => {
    const { act, bones } = rig(sex)
    for (const up of [true, false, null]) {
      const p = { head: 0, climb: up === null ? null : { up, dur: 3, sx: 0, sy: 0, ex: 1, ey: 4 } }
      for (let i = 0; i < 120; i++) {
        if (p.climb) p.climb.t = i / 60
        act.sample(1 / 60, p, {}, p.climb ? 'MH_IDLE0' : '1H_Melee_Attack_Chop', true)
        if (i > 12) assert.ok(bones[0].position.y > 0.5)
        act.restore()
        for (const b of bones) {
          assert.equal(b.position.length(), 0)
          assert.ok(b.quaternion.equals(new T.Quaternion()))
        }
      }
      for (const c of [
        { dead: true },
        { dodge: {} },
        { atk: {} },
        { cast: {} },
        { hurt: {} },
        { guard: true },
      ]) {
        act.sample(1 / 60, p, c, '1H_Melee_Attack_Chop', true)
        assert.equal(bones[0].position.length(), 0)
      }
    }
  })
}

for (const sex of ['m', 'f']) {
  test(sex + ' 一般跳躍抬膝相位突進時，八格內追上原姿勢並保留原軌', () => {
    const { act, bones } = rig(sex)
    const left = bones[parts.indexOf('LeftUpLeg')]
    const prev = left.quaternion.clone(),
      src = prev.clone()
    const p = { head: 0, onG: false }
    for (let i = 0; i < 31; i++) {
      act.restore()
      const angle = i < 15 ? 0 : 77.75
      src.setFromAxisAngle(new T.Vector3(1, 0, 0), T.MathUtils.degToRad(angle))
      left.quaternion.copy(src)
      act.sample(1 / 60, p, {}, 'MH_JUMP_AIR', true)
      assert.ok(prev.angleTo(left.quaternion) < T.MathUtils.degToRad(35))
      if (i >= 22) assert.ok(src.angleTo(left.quaternion) < 1e-6)
      prev.copy(left.quaternion)
    }
    act.restore()
    assert.ok(src.angleTo(left.quaternion) < 1e-6)
  })
  test(sex + ' 倒下時只在右手持一般劍且有擦碰的身體調腕，下一格還原', () => {
    for (const draw of [false, true]) {
      const { act, bones } = rig(sex)
      const palm = bones[parts.indexOf('RightHand')],
        orig = palm.quaternion.clone()
      const c = { dead: true, sword: { parent: draw ? palm : null } }
      for (let i = 0; i <= 20; i++) {
        act.sample(1 / 60, { onG: true }, c, 'Death_A', true)
        const angle = palm.quaternion.angleTo(orig)
        if (!draw || sex === 'm' || i >= 16) assert.ok(angle < 1e-6)
        else if (i === 7 || i === 8) assert.ok(Math.abs(angle - 0.15) < 1e-6)
        act.restore()
        assert.ok(orig.angleTo(palm.quaternion) < 1e-6)
      }
    }
  })
}
