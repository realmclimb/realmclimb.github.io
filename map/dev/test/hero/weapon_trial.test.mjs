import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { valid } from '../../animation/weapon_trial.mjs'
import { sample } from '../../animation/weapon_pose.mjs'

const kinds = ['gs', 'sh', 'bo', 'st', 'tw']
test('多人的試用欄位只接受五個代號，舊版與未知值仍是單手劍', () => {
  for (const v of [undefined, 1, true, {}, ['bo'], '../m/SW2', 'constructor', '__proto__', ''])
    assert.equal(valid(v), '')
  for (const k of kinds) assert.equal(valid(k), k)
})
test('男女上肢資料與內容章相符，所有片段可達且沒有缺格', () => {
  for (const k of kinds)
    for (const s of ['m', 'f']) {
      const { gear, ranges, v } = tracks[k + s]
      const buf = readFileSync(new URL('../../weapons/' + k + s + '.bin', import.meta.url))
      assert.equal(createHash('sha256').update(buf).digest('hex').slice(0, 10), v)
      let end = 0
      for (const [from, count] of Object.values(ranges)) {
        assert.equal(from, end)
        end += count + 1
      }
      assert.equal(buf.length, end * (34 + gear.length * 7) * 2)
      for (const p of [0, 0.36, 1])
        for (const clip of [
          'Idle',
          'MH_WALK',
          'MH_RUN',
          'Sword_Block',
          'Hit_Light',
          'Spellcast_Shoot',
          'Dodge_Forward',
          'Dodge_Backward',
          'MH_A1',
          'MH_A2',
          'MH_A3',
          'MH_HV',
          '1H_Melee_Attack_Stab',
          '1H_Melee_Attack_Chop',
        ]) {
          for (let i = 0; i <= 60; i++) {
            const [key, u] = sample(k, p, clip, i / 60, 1, false)
            assert.ok(ranges[key] && u >= 0 && u <= 1)
          }
        }
    }
})
test('三刀使用遊戲已對時的接觸格。弓、杖只近戰，沒有搭弦或投射片段', () => {
  for (const k of kinds)
    for (const [i, t] of [0.188, 0.26, 0.336].entries()) {
      const [key, , mode, f, stroke] = sample(k, 1, 'MH_A' + (i + 1), t, 0.8, false)
      assert.equal(f, 0.5)
      assert.equal(stroke, i)
      if (k === 'bo' || k === 'st') assert.equal(mode, 'swing')
      else assert.equal(key, 'chain')
    }
})
test('站定和移動共用拔收進度，收起與持械翻滾分開', () => {
  for (const k of kinds) {
    assert.equal(sample(k, 0, 'Dodge_Forward', 0.2, 0.5, false)[0], 'backroll')
    assert.equal(sample(k, 1, 'Dodge_Forward', 0.2, 0.5, false)[0], 'roll')
    for (const n of ['MH_WALK', 'Idle', 'MH_RUN'])
      assert.deepEqual(sample(k, 0.61, n, 0.2, 1, false), ['draw', 0.61])
  }
})
