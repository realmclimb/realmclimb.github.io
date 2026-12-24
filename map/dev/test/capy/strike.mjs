// 多人主控端的頂咬：命中那一格就要判到，不能因為讀到上一格的時間而漏掉。
import assert from 'node:assert/strict'
import { world } from './world.mjs'
import { capyMoves } from '../../game/capy_motion.mjs'
for (const fps of [30, 60])
  for (const net of [false, true]) {
    const { P, m, c, hits, capyWorld } = world()
    const M = capyMoves.capy_bite,
      W = capyWorld(capyMoves)
    P.X = m.X
    P.Y = m.Y + 1
    m.head = 0
    if (net) m.net = { attack: 1, tested: 0 }
    Object.assign(c, { mv: 'capy_bite', st: 'strike', t: M.at - 1 / fps }) // 上一格留下的時間
    const a = { m, mv: 'capy_bite', st: 'strike', phase: 'strike', t: M.at }
    W.strike(a, P, m.X, m.Y)
    assert.equal(hits.length, 1, `${fps} 格、${net ? '多人' : '單人'}要扣一次血`)
    if (net) {
      W.strike(a, P, m.X, m.Y)
      assert.equal(hits.length, 1, '同一招不可重複扣血')
    }
  }
console.log('頂咬在 30／60 格、單人／多人主控都只扣一次')
