/* 會打怪的玩家：真的 mobsync.mjs 接真的 room.js。給 review3 用。註解只用區塊註解。 */
import { createMobSync } from '../client/map/mp/mobsync.mjs'
const heard = []
export const doc = { hidden: false, addEventListener(k, f) { if (k === 'visibilitychange') heard.push(f) } }
globalThis.window = { document: doc, setInterval: () => 1, clearInterval() {}, addEventListener() {} }
export const show = on => { doc.hidden = !on; for (const f of heard) f() }
export const wipe = () => { heard.length = 0; doc.hidden = false }
const AT = [['wolf', 300, 262], ['wolf', 302, 264]]
export function fighter(k, id, x, y, o = {}) {
  const p = k.player(id, x, y, o), hp = o.hp || 332; p.awards = []; p.shares = []; p.P = { X: x, Y: y }
  p.mobs = AT.map(([sp, X, Y]) => ({ sp, X, Y, hx: X, hy: Y, head: 0, cb: { hp, max: hp, st: 'roam', t: 0, moves: {}, mcd: {}, vx: 0, vy: 0, immune: 0 } }))
  p.sync = createMobSync(p.room, { MOBS: p.mobs, CB: {}, P: p.P, statsV2: o.v2, freePack() {}, adopt() {}, reward: m => p.awards.push(m.net.id), share: m => p.shares.push(m.net.id), stagger() {}, taunt() {}, hideTel() {}, mobAnim() {}, burst() {}, dmgNum() {}, hitPoint: () => ({ y: 0 }), mobDie(m) { const c = m.net.credit(); m.cb.st = 'dead'; m.cb.t = 0; m.cb.hp = 0; if (c === 1) p.awards.push(m.net.id); else if (c === 2) p.shares.push(m.net.id) } })
  p.go = (nx, ny) => { p.P.X = nx; p.P.Y = ny; p.at(nx, ny) }
  p.host = i => p.sync.hostOf(100 + i)
  p.strike = (i, d) => { const m = p.mobs[i]; if (m.cb.st === 'dead') return; const follow = o.v2 ? m.net.hit(d, 1, 0, 0, 0, 0, false, 0, 0, 0, 1, d) : m.net.hit(d, 1, 0, 0, 0, 0, false); m.cb.hp = Math.max(0, m.cb.hp - d); if (!m.cb.hp && !follow) { m.net.credit() === 1 && p.awards.push(m.net.id); m.cb.st = 'dead'; m.cb.t = 0 } }
  return p
}
export async function play(k, ps, ms, bots = []) {
  for (let i = 0; i < ms / 100; i++) { for (const p of ps) { p.sync.tick(0.11); for (const m of p.mobs) if (m.cb.st === 'dead' && !m.net.follow) m.cb.t += 0.1 } if (i % 10 === 0) for (const b of bots) b.beat(); await k.run(100) }
}
