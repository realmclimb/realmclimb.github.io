// 0.17 冰霜附魔凍結：跟隨端送 'f' 事件，主控照秒數強制僵直（不看僵直免疫），格式不對或舊事件不處理。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMobSync } from './mobsync.mjs'

function setup(t) {
  globalThis.window = { document: { hidden: false, addEventListener() {} }, setInterval: () => 1, clearInterval() {}, addEventListener() {} }
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const presence = {}, peers = [], stag = []
  const m = { sp: 'wolf', X: 0, Y: 0, head: 0, cb: { hp: 332, max: 332, st: 'roam', immune: 5, moves: {}, mcd: {} } }
  const room = { peerId: 'a', connected: () => true, peers: () => peers, onConnection() {}, presence(p) { Object.assign(presence, p) } }
  const sync = createMobSync(room, { MOBS: [m], CB: {}, P: { X: 1, Y: 1 }, freePack() {}, adopt() {}, reward() {}, mobDie() {}, hideTel() {}, mobAnim() {}, stagger: (mob, s) => stag.push(s) })
  const tick = (ms = 110) => { now += ms; sync.tick(ms / 1000) }
  tick()
  const peer = { peer: 'b', presence: { g: 'm1', mv: presence.mv, b72: [1, 1], s: [3, 4] } }
  peers.push(peer)
  tick(3100)
  assert.equal(sync.host, 'a')
  return { sync, presence, peer, m, tick, stag }
}

test('跟隨端：freeze(秒) 送出 f 事件（0.1 秒單位，限 0.1～2 秒）', (t) => {
  const { m, presence, tick } = setup(t)
  m.net.freeze(1)
  m.net.freeze(0.5)
  m.net.freeze(9)
  tick()
  const f = presence.e72.filter(e => e[1] === 'f').map(e => e.slice(2))
  assert.deepEqual(f, [[m.net.id, m.net.gen, 10], [m.net.id, m.net.gen, 5], [m.net.id, m.net.gen, 20]])
})

test('主控：收到 f 事件就強制僵直（免疫中也凍），死掉、重生代不同、格式錯誤都不理', (t) => {
  const { m, peer, tick, stag } = setup(t)
  const id = m.net.id, gen = m.net.gen
  peer.presence = { ...peer.presence, e72: [[1, 'p', id, gen, 0]] } // 第一次讀到只記序號
  tick()
  peer.presence = { ...peer.presence, e72: [[1, 'p', id, gen, 0], [2, 'f', id, gen, 10], [3, 'f', id, gen + 1, 10], [4, 'f', id, gen, 99], [5, 'f', id, gen, 0], [6, 'f', id, gen, 5, 1]] }
  tick()
  assert.deepEqual(stag, [1])
  m.cb.st = 'dead'
  peer.presence = { ...peer.presence, e72: [...peer.presence.e72, [7, 'f', id, gen, 10]] }
  tick()
  assert.deepEqual(stag, [1])
})
