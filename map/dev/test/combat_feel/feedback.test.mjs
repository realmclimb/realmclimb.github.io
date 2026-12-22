import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { cues } from '../../game/cues.mjs'
import { Vector3, Quaternion } from 'three'

const src = readFileSync(
  new URL('../../combat/combat.js', import.meta.url),
  'utf8',
)
function block(start, end) {
  const i = src.indexOf(start),
    j = src.indexOf(end, i)
  assert.ok(i > 0 && j > i)
  return src.slice(i, j)
}
function world() {
  const c = vm.createContext({
    OLD_FX: false,
    CB: { hs: 0, shake: 0, kick: new Vector3() },
    THREE: { Vector3 },
    P: { X: 0, Y: 0 },
    E: (x, y, h) => new Vector3(x, h, -y),
    MOBS: [],
    camera: {
      position: new Vector3(),
      quaternion: new Quaternion(),
      fov: 58,
      updateProjectionMatrix() {},
    },
    motion: null,
    first: false,
  })
  vm.runInContext(
    block('const FEEL=', 'const AI=') +
      block('let contactAge', 'const recoilAxis') +
      block('function camKick', '// 衝擊環') +
      block('let FOV0=', 'function cbShake(dt)') +
      src.match(/function cbShake\(dt\)\{[\s\S]*?\n\}/)[0] +
      ';this.grades=FEEL',
    c,
  )
  return c
}
test('同格取最強、跨格不續時，野獸、命中與移動時鐘不跟著慢放', () => {
  const w = world()
  for (const k of ['light', 'crush', 'light'])
    w.feelHit(null, w.grades[k], 1, 0, false)
  assert.equal(w.CB.hs, 0.081)
  for (let j = 1; j <= 10; j++) {
    assert.equal(w.cbTime(1 / 60), 1 / 60)
    w.feelHit(null, w.grades.kill, 1, 0, false)
    assert.ok(w.CB.hs <= Math.max(0, 0.101 - j / 60) + 1e-9)
  }
  w.cbTime(1 / 60)
  w.feelHit(null, w.grades.light, 1, 0, false)
  assert.equal(w.CB.hs, 0.032)
})
test('關掉停頓、震動彼此獨立，也不影響旁觀端', () => {
  const w = world(),
    remote = world()
  for (const enabled of [true, false])
    for (const shake of [true, false]) {
      w.setFeedback(enabled, shake)
      w.camera.position.set(0, 0, 0)
      w.feelHit(null, w.grades.kill, 1, 0, false)
      w.cbShake(1 / 60)
      w.stepPunch(1 / 60)
      assert.equal(w.CB.hs > 0, enabled)
      assert.equal(w.camera.position.length() > 0, shake)
      assert.equal(w.camera.fov < 58, shake)
      assert.equal(remote.CB.hs, 0)
      assert.equal(remote.CB.shake, 0)
    }
})
test('普攻、末擊、精準格擋、滿蓄、暴擊和擊殺有不同的停頓及震幅', () => {
  const w = world()
  const p = ['light', 'third', 'parry', 'crush', 'crit', 'kill'].map(
    (k) => w.grades[k],
  )
  for (let i = 1; i < p.length; i++) {
    assert.ok(p[i].stop > p[i - 1].stop && p[i].sh > p[i - 1].sh)
    assert.ok(Math.ceil(60 * p[i].stop) > Math.ceil(60 * p[i - 1].stop))
  }
})
test('原本晚起音的兩支素材於一格內進入主要音頭', () => {
  for (const [key, index, onset] of [
    ['beastHit', 0, 0.035],
    ['heroBlock', 1, 0.0275],
  ]) {
    const delay = onset - cues[key].pick[index].offset
    assert.ok(delay >= 0 && delay / 0.8 < 1 / 60)
  }
})
test('一刀收招、最早接刀與結束格沿用原時鐘，顯示在停頓關閉時也連續', () => {
  const ctx = vm.createContext({})
  vm.runInContext(block('function recoverClock', 'function stepAtk'), ctx)
  for (const hz of [30, 60, 90, 120, 144]) {
    for (const rate of [1, 1.06, 1.22]) {
      for (const rest of [0.035, 0.053, 0.098, 0.136, 0.145, 0.16, 0.17]) {
        for (const [hit, chain, dur] of [
          [0.22, 0.39, 0.44],
          [0.2, 0.38, 0.42],
          [0.3, 0, 0.64],
        ]) {
          const dt = 1 / hz
          const a = {
            A: { chain },
            contact: hit,
            t: hit,
            dur,
            recovery: rest,
            rest,
          }
          let legacy = hit,
            wait = rest,
            last = hit
          while (legacy < dur) {
            const used = Math.min(wait, dt)
            wait -= used
            legacy += (dt - 0.94 * used) * rate
            const display = ctx.recoverClock(a, dt, rate)
            assert.ok(
              display > last && display <= legacy + 0.94 * rest * rate + 1e-9,
            )
            assert.equal(legacy, a.t)
            if (legacy >= (chain || dur)) assert.equal(display, legacy)
            last = display
          }
        }
      }
    }
  }
})
test('火焰附魔複製傷害時，輕三的收招仍屬於原攻擊，連線等級不變', () => {
  const w = world()
  const sent = []
  const shown = []
  const noop = () => {}
  Object.assign(w, {
    D: { crit: 0 },
    GEAR: { dmg: 1, crit: 0 },
    AI: { big: 0.25 },
    EN: { on: 'fire' },
    ENCH: { fire: { dmg: 0.2 } },
    skillFX: { feedback: noop },
    SV2: { attackForce: () => 1 },
    _hp: new Vector3(),
    v2CritP: () => 0,
    v2CritK: () => 2,
    growLvDeal: () => 1,
    v2Def: () => 1,
    hitPoint: noop,
    markPlate: noop,
    bodyR: () => 0.5,
    tgSurf: () => 1,
    enchVisual: noop,
    impact: (_, g) => shown.push(g),
  })
  vm.runInContext(
    block('function hitMob(', 'function impact(') +
      block('{const base=hitMob;', '{const base=skillHit;'),
    w,
  )
  const a = { code: 2, t: 0.3, A: {}, dmg: 10 }
  w.CB.atk = a
  w.CB.stats = { hits: 0 }
  for (let i = 0; i < 3; i++) {
    const m = {
      cb: { hp: 200, max: 200 },
      net: {
        follow: true,
        hit: (dmg, grade) => {
          sent.push([dmg, grade])
          return true
        },
      },
    }
    w.hitMob(m, a, 0, 2)
  }
  assert.deepEqual(sent, [
    [12, 1],
    [12, 1],
    [12, 1],
  ])
  assert.equal(shown.length, 3)
  assert.ok(shown.every((g) => g === w.grades.third))
  assert.equal(a.dmg, 10)
  assert.equal(a.rest, 0.053)
})
