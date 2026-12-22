/* 會打怪的玩家：真的 mobsync.mjs 接真的 room.js。給 review3 用。註解只用區塊註解。 */
import { createMobSync } from '../client/map/mp/mobsync.mjs'
import { createPay } from '../client/map/mp/world_pay.mjs'
const heard = []
export const doc = { hidden: false, addEventListener(k, f) { if (k === 'visibilitychange') heard.push(f) } }
globalThis.window = { document: doc, setInterval: () => 1, clearInterval() {}, addEventListener() {} }
export const show = on => { doc.hidden = !on; for (const f of heard) f() }
export const wipe = () => { heard.length = 0; doc.hidden = false }
const AT = [['wolf', 300, 262], ['wolf', 302, 264]]
export function fighter(k, id, x, y, o = {}) {
  const p = k.player(id, x, y, o), hp = o.hp || 332; p.awards = []; p.shares = []; p.nums = []; p.P = { X: x, Y: y }
  p.mobs = (o.mobs || AT).map(([sp, X, Y]) => ({ sp, X, Y, hx: X, hy: Y, head: 0, cb: { hp, max: hp, st: 'roam', t: 0, moves: {}, mcd: {}, vx: 0, vy: 0, immune: 0 } }))
  const die = m => { const c = m.net.credit(); m.cb.st = 'dead'; m.cb.t = 0; m.cb.hp = 0; if (c === 1) p.awards.push(m.net.id); else if (c === 2) p.shares.push(m.net.id) }
  p.sync = createMobSync(p.room, { MOBS: p.mobs, CB: p.CB = {}, P: p.P, statsV2: true, canReward: o.ready, pay: o.store && createPay(o.store, () => o.cid || ''), strikeNumber: (m, d) => p.nums.push(d), freePack() {}, adopt() {}, reward: m => p.awards.push(m.net.id), share: m => p.shares.push(m.net.id), stagger() {}, taunt() {}, hideTel() {}, mobAnim() {}, burst() {}, dmgNum() {}, hitPoint: () => ({ y: 0 }), mobDie: m => die(m) })
  p.go = (nx, ny) => { p.P.X = nx; p.P.Y = ny; p.at(nx, ny) }
  p.host = i => p.sync.hostOf(p.mobs[i].net?.id ?? 100 + i)
  /* 照 combat.js 的順序：主控先在本機扣血、倒地；跟隨者只送出。獎勵一律等世界 */
  p.strike = (i, d, move = 'a0', crit = false) => { const m = p.mobs[i], c = m.cb; if (c.st === 'dead') return; p.CB.atk = {}; if (!m.net.follow) c.hp -= d; const follow = m.net.hit(d, 1, 0, 0, 0, 0, crit, 0, 0, 0, 0, d, move); if (!follow && c.hp <= 0) die(m) }
  return p
}
export async function play(k, ps, ms, bots = []) {
  for (let i = 0; i < ms / 100; i++) { for (const p of ps) { p.sync.tick(0.11); for (const m of p.mobs) if (m.cb.st === 'dead' && !m.net.follow) m.cb.t += 0.1 } if (i % 10 === 0) for (const b of bots) b.beat(); await k.run(100) }
}
