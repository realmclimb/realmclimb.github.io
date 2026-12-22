import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const src = readFileSync(
  new URL('../../combat/combat.js', import.meta.url),
  'utf8',
)
const ctx = vm.createContext({ heroActs: { MH_ROLL: true } })
vm.runInContext(
  src.match(/const DODGES=.*;/)[0] +
    src.slice(
      src.indexOf('function rollSegment'),
      src.indexOf('function stepDodge'),
    ),
  ctx,
)
const { dodgeTravel } = ctx
for (const [kind, dur, dist] of [
  ['back', 0.36, 4.4],
  ['roll', 0.56, 4.34],
  ['fallback', 0.56, 4.34],
]) {
  test(kind + ' 路程連續、首三格漸快、收勢減速，分格不改終點', () => {
    ctx.heroActs.MH_ROLL = kind !== 'fallback'
    const e = dodgeTravel(kind === 'back' ? 'back' : 'roll')
    const tick = (i) => dist * (e(i / 60 / dur) - e((i - 1) / 60 / dur))
    assert.ok(tick(1) < tick(2) && tick(2) < tick(3))
    assert.ok(e(1) - e(0.99) < e(0.99) - e(0.98))
    for (const hz of [24, 30, 60, 90, 120, 144, 240]) {
      let sum = 0
      for (let i = 0; i < hz * dur; i++) {
        const inc =
          dist * (e(Math.min(1, (i + 1) / hz / dur)) - e(i / hz / dur))
        assert.ok(inc > 0)
        sum += inc
      }
      assert.ok(Math.abs(sum - dist) < 1e-10)
    }
    if (kind === 'back') {
      assert.ok(tick(1) >= 11 / 0.6 / 60 && tick(1) < 0.34)
      for (let i = 160; i <= 360; i++)
        assert.ok(Math.abs(e(i / 360) - (1 - (1 - i / 360) ** 2.2)) < 1e-10)
    }
  })
}
test('鎖定快閃不變', () => {
  for (const k of ['left', 'right', 'fwd'])
    assert.equal(dodgeTravel(k)(0.35), 1 - (1 - 0.35) ** 2.2)
})
