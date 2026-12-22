// T104 兩輪從信號柱迎向夜鉤猞，主角與夜鉤猞停在灌木同一側，原版超過 60 秒沒有出招。
// node --test map/dev/test/mob/lynx_detour.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { brushBlocked } from '../../animation/mob_surface.mjs'

const source = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const logic = source.slice(source.indexOf('function chaseClear('), source.indexOf('function tryAimTurn('))
const shrub = { x: 595.699594, y: 350.079567, t: 'sb', s: 1.151973 }

for (const [mode, px, py, x, y] of [
  ['high', 595.304847, 348.179161, 598.353362, 349.252649],
  ['auto', 595.306265, 348.183579, 598.354823, 349.256945],
]) {
  test(mode + ' 側邊灌木不取消原地爪擊，擋在正前方仍須繞路', () => {
    const grid = new Map([[Math.floor(x / 16) * 1000 + Math.floor(y / 16), [shrub]]])
    let wall = false, slope = 0, water = 0
    const detour = runInNewContext(logic + '\ndetour', {
      PR: 0.35,
      L: (a, b, t) => a + (b - a) * t,
      gridH: () => 0, mobSupport: () => 0,
      blocked: X => wall && Math.abs(X - 597) < 0.3,
      slopeAt: () => slope,
      waterAt: () => water,
      wildCover: (...args) => brushBlocked(grid, 16, ...args),
    })
    const moves = { tiger_lunge: { min: 4 }, tiger_swipe: { max: 4.9 } }
    const c = { cd: 0, moves, via: 0.65, goalX: px, goalY: py, vx1: 597.48, vy1: 350.54 }
    function check(expected, sp = 'lynx') {
      const m = { sp, rig: {}, X: x, Y: y, cb: c }
      assert.equal(detour(m, { X: px, Y: py }, Math.hypot(px - x, py - y), 1 / 30), expected)
      c.via = 0
    }
    check(false)
    check(false)
    c.cd = 1
    check(true)
    c.cd = 0
    check(false, 'wolf')
    check(false, 'boar')
    wall = true
    check(true)
    wall = false
    slope = 1
    check(true)
    slope = 0
    water = 1
    check(true)
    water = 0
    grid.values().next().value[0] = { ...shrub, x: (px + x) / 2, y: (py + y) / 2 }
    check(true)
  })
}
