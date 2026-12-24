// 以正式 presence 交換兩端房間快照，不連外。
import assert from 'node:assert/strict'
import { createMobSync } from '../../../mp/mobsync.mjs'
import { capyHerd } from '../../game/capy_herd.mjs'
import { capyMoves } from '../../game/capy_motion.mjs'
globalThis.window = {}
const peers = new Map()
function client(peer, X) {
  const presence = { g: 'm1', s: [X, 524] }
  const room = {
    peerId: peer,
    connected: () => true,
    peers: () => [...peers.values()].filter((p) => p.peer !== peer),
    presence: (p) => Object.assign(presence, p),
  }
  peers.set(peer, { peer, presence })
  const MOBS = Array.from({ length: 4 }, (_, i) => ({
    sp: 'capy',
    extraId: 170 + i,
    capy: {},
    X: 723 + i * 2,
    Y: 524,
    head: 0,
    cb: { max: 400, hp: 400, st: 'roam', moves: capyMoves, mcd: {} },
  }))
  const noop = () => {}
  const herd = capyHerd({ depth: () => 0, free: () => true, hide: noop, warn: noop }, () => 0.5)
  MOBS.forEach(herd.add)
  const sync = createMobSync(room, {
    MOBS,
    P: { X, Y: 524 },
    CB: {},
    statsV2: true,
    freePack: noop,
    adopt: noop,
    hideTel: noop,
    mobAnim: noop,
  })
  return { MOBS, presence, sync, herd }
}
const a = client('a', 780),
  b = client('b', 721)
for (const c of [a, b, a, b]) c.sync.tick(0.1)
assert.deepEqual(
  a.presence.w72.map((row) => row[0]),
  [170, 171, 172, 173],
)
assert.equal(b.presence.w72, null)
for (const c of [a, b]) {
  c.herd.step(0.03, null)
  assert(c.MOBS.every((m) => m.net.follow === (c === b)))
  assert(c.MOBS.every((m) => m.capy.state.phase === (c === a ? 'delay' : 'rest')))
}
// 下一份快照同步已觸發的冷卻，原地等候的玩家接手不應再觸發一次。
a.sync.tick(0.1)
b.sync.tick(0.1)
b.herd.step(0.03, null)
assert(b.MOBS.every((m) => m.cb.cd > 4))
peers.delete('a')
b.sync.tick(0.1)
assert(b.MOBS.every((m) => !m.net.follow))
for (let i = 0; i < 180; i++) b.herd.step(1 / 30, null)
assert(b.MOBS.every((m) => m.capy.state.phase === 'rest'))
b.MOBS[0].cb.hp--
b.herd.step(0.03, null)
assert(b.MOBS.every((m) => m.capy.state.phase === 'delay'))
console.log('四隻同主控、非戰鬥遠客觸發、跟隨端不決策、離線換手通過')
