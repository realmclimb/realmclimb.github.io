/* 第二輪自查：第一輪修正之後仍然漏掉的情況。每一項都先在 f99c8e39 上確認會失敗。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { createMobSync } from '../client/map/mp/mobsync.mjs'
import { groupOf } from '../client/map/mp/mob_groups.mjs'

/* ---------- 恢復名單補送期間（每拍最多補 25 人），有人離線或走遠 ---------- */
for (const [name, act] of [['離線', p => p.room.destroy()], ['走遠', p => p.at(950, 950)]])
  test('恢復後還在分批補名單時有人' + name + '：A 不留幽靈', async t => {
    const k = kit(t, { gate: { enterPerTick: 2 } }), a = k.player('a', 565, 255), P = []
    for (let i = 0; i < 30; i++) P.push(k.player('p' + String(i).padStart(2, '0'), 566 + i, 255))
    await k.run(5000); assert.equal(a.sees().length, 30)
    a.ws.choke = true; await k.run(7000); a.ws.choke = false
    const c = [...k.C.gates[0].bySlot.values()].find(c => c.peer === 'a'); assert.ok(c.paused); while (c.paused) await k.run(10)
    assert.ok(c.want.length > 10, '還在補名單 ' + c.want.length); const last = P[29]; assert.ok(!c.known.has(k.W.byPeer.get('p29').slot)); act(last)
    await k.run(9000); assert.deepEqual(a.sees(), P.slice(0, 29).map(p => p.id))
  })

/* ---------- 只剩一人時由他自己算野獸，世界的資料會過期 ---------- */
const doc = { hidden: false, addEventListener() {} }
globalThis.window = { document: doc, setInterval: () => 1, clearInterval() {}, addEventListener() {} }
function fighter(k, id, x, y) {
  const p = k.player(id, x, y); p.awards = []; p.P = { X: x, Y: y }
  p.mobs = [['wolf', 300, 262], ['wolf', 302, 264]].map(([sp, X, Y]) => ({ sp, X, Y, hx: X, hy: Y, head: 0, cb: { hp: 332, max: 332, st: 'roam', t: 0, moves: {}, mcd: {} } }))
  p.sync = createMobSync(p.room, { MOBS: p.mobs, CB: {}, P: p.P, freePack() {}, adopt() {}, reward: m => p.awards.push(m.net.id), stagger() {}, taunt() {}, hideTel() {}, mobAnim() {}, burst() {}, dmgNum() {}, hitPoint: () => ({ y: 0 }), mobDie(m) { const c = m.net.credit(); m.cb.st = 'dead'; m.cb.t = 0; m.cb.hp = 0; if (c === 1) p.awards.push(m.net.id) } })
  p.host = i => p.sync.hostOf([100, 101][i])
  p.strike = (i, d) => { const m = p.mobs[i]; if (m.cb.st === 'dead') return; const follow = m.net.hit(d, 1, 0, 0, 0, 0, false); m.cb.hp = Math.max(0, m.cb.hp - d); if (!m.cb.hp && !follow) { m.net.credit() === 1 && p.awards.push(m.net.id); m.cb.st = 'dead'; m.cb.t = 0 } }
  return p
}
async function play(k, ps, ms) { for (let i = 0; i < ms / 100; i++) { for (const p of ps) p.sync.tick(0.11); await k.run(100) } }
for (const [ax, bx, who] of [[295, 330, '原主控留下'], [330, 295, '原主控離開']])
test('兩人變一人再變兩人（' + who + '）：獨自一人時打掉的血、打死的狼不會被世界的舊資料蓋回去，獎勵只有一次', async t => {
  const k = kit(t), a = fighter(k, 'a', ax, 262), b = fighter(k, 'b', bx, 262); await play(k, [a, b], 6000)
  a.strike(0, 32); await play(k, [a, b], 500); assert.equal(k.W.own[groupOf(100)].rows.get(100)[5], 300)
  b.ws.close(1000); b.room.destroy(); await play(k, [a], 3000); assert.equal(k.W.online, 1)
  a.strike(0, 100); a.strike(1, 332); assert.deepEqual(a.awards, [101]); await play(k, [a], 4000)
  assert.equal(a.mobs[0].cb.hp, 200); const c = fighter(k, 'c', 312, 262), seen = []
  for (let i = 0; i < 80; i++) { await play(k, [a, c], 100); seen.push(a.mobs[0].cb.hp); assert.equal(a.mobs[1].cb.st, 'dead', '不得復活') }
  assert.ok(seen.every(h => h === 200), '血量被蓋回 ' + [...new Set(seen)]); assert.equal(c.mobs[0].cb.hp, 200); assert.equal(c.mobs[1].cb.st, 'dead'); assert.deepEqual(a.awards, [101]); assert.deepEqual(c.awards, [])
})
test('獨自一人時的死亡也要留在世界端：世界重啟後仍查得到收據，血量不回滿', async t => {
  const k = kit(t), a = fighter(k, 'a', 295, 262); await play(k, [a], 5000)
  a.strike(0, 100); a.strike(1, 332); await play(k, [a], 3000); const o = k.W.own[groupOf(100)]
  assert.equal(o.rows.get(100)?.[5], 232); assert.deepEqual(k.W.receipt(101)?.book, [['a', 332]]); assert.ok(k.W.savedAt >= 0 || k.W.dirty)
})
test('獨自一人時狼重生過一代、人已走遠，後來的人接手：世代與血量和前一人一致，不會永遠對不上', async t => {
  const k = kit(t), a = fighter(k, 'a', 330, 262), b = fighter(k, 'b', 295, 262); await play(k, [a, b], 6000); a.strike(0, 332); await play(k, [a, b], 500)
  b.ws.close(1000); b.room.destroy(); await play(k, [a], 1500); const m = a.mobs[0], gen = m.net.gen + 1
  m.net.respawn(gen); m.cb.st = 'roam'; m.cb.t = 0; m.cb.hp = 332; await play(k, [a], 1500); a.strike(0, 50); a.P.X = 900; a.at(900, 900); await play(k, [a], 500)
  const c = fighter(k, 'c', 305, 262); await play(k, [a, c], 6000)
  assert.equal(c.host(0), 'c'); assert.deepEqual([c.mobs[0].net.gen, c.mobs[0].cb.hp], [gen, 282]); assert.deepEqual([m.net.gen, m.cb.hp], [gen, 282])
})
test('大家都離線很久之後第一個人回來：屍體補上離線期間，不必從頭再等一次重生', async t => {
  const k = kit(t), a = fighter(k, 'a', 295, 262), b = fighter(k, 'b', 330, 262); await play(k, [a, b], 6000); a.strike(0, 332); await play(k, [a, b], 1000)
  for (const p of [a, b]) { p.ws.close(1000); p.room.destroy() } await k.run(30000); assert.equal(k.W.online, 0)
  const c = fighter(k, 'c', 305, 262); await play(k, [c], 2000); assert.equal(c.mobs[0].cb.st, 'dead'); assert.ok(c.mobs[0].cb.t > 28, '屍體時間 ' + c.mobs[0].cb.t)
})
test('獨自一人時斷線、離線期間打死狼、連回來：世界補到最新狀態；獨自站著不打怪時不上傳', async t => {
  const k = kit(t), a = fighter(k, 'a', 295, 262); await play(k, [a], 4000); const n = k.C.gates[0].stats.rx; await play(k, [a], 10000); assert.ok(k.C.gates[0].stats.rx - n <= 2, '安靜 ' + (k.C.gates[0].stats.rx - n))
  k.net.down = true; a.ws.cut(); await play(k, [a], 7000); a.strike(0, 332); await play(k, [a], 1000); k.net.down = false; await play(k, [a], 15000)
  assert.equal(a.room.connected(), true); assert.equal(a.mobs[0].cb.st, 'dead'); assert.deepEqual(a.awards, [100]); assert.deepEqual(k.W.receipt(100)?.book, [['a', 332]])
})
test('關閉碼 4006：連線層留下代碼與次數，狀態列（不卡玩家分支＋patches/net_status.mjs.diff）顯示專屬階段；4002、4005 不受影響', async t => {
  const k = kit(t), P = ['x1', 'x2', 'x3'].map(id => k.player(id, 565, 255, { uid: 'same' })); await k.run(3000)
  const w = P[0].room.stats.wsError; assert.equal(w.code, 4006); assert.equal(P[0].room.world.state, 'too_many'); assert.equal(typeof w.tries, 'number')
  const { readFileSync } = await import('node:fs'), diff = readFileSync(new URL('../patches/net_status.mjs.diff', import.meta.url), 'utf8')
  assert.match(diff, /^\+ {2}too_many: \['', '這個帳號已在別處上線，這裡已中斷'\],$/m); assert.match(diff, /^\+ {2}if \(e\?\.code === 4006\) return 'too_many'/m)
})
