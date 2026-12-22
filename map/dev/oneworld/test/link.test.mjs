/* Astra 第二輪 O4：門口與世界之間的舊連線遲到關閉，不得影響新連線。先在 958896c2 上確認會失敗。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
const { cloud } = await import('./cffake.mjs')
const { GateDO, WorldDO } = await import('../platform/cf_worker.mjs'), wait = ms => new Promise(r => setTimeout(r, ms))
const up = () => new Request('https://x.test/world', { headers: { Upgrade: 'websocket' } })
async function start() { const { env, made } = cloud(GateDO, WorldDO, { GATE_CONNS: '10' }); const gid = env.GATE.idFromName('gate-0'), r = await env.GATE.get(gid).fetch(up()); assert.equal(r.status, 101); return { env, gid, G: made[gid], W: () => made.Wworld, r } }

for (const kind of ['close', 'error']) test('O4 舊連線遲到的 ' + kind + '：新門口與上面的玩家都不受影響', async () => {
  const { env, gid, G, W } = await start(), old = G.link; G.lost(); await wait(20); assert.ok(G.gate === null)
  const r2 = await env.GATE.get(gid).fetch(up()); assert.equal(r2.status, 101); const g = G.gate, link = G.link; assert.ok(link !== old)
  let code = 0; r2.webSocket.addEventListener('close', e => { code = e.code }); old.emit(kind, { code: 1006 }); await wait(20)
  assert.ok(G.gate === g, '門口還在'); assert.ok(G.link === link); assert.equal(code, 0, '玩家沒有被踢'); assert.equal(W().world.gates.size, 1); g.conns.clear(); G.gate = null; link.close()
})
test('O4 舊連線遲到的訊息不會餵進新門口；世界端也不理舊連線', async () => {
  const { env, gid, G, W } = await start(), old = G.link, far = old.peer; G.lost(); await wait(10); await env.GATE.get(gid).fetch(up()); let n = 0; const down = G.gate.down.bind(G.gate); G.gate.down = (...a) => { if (a[0].some(i => i.k === 'mark')) n++; down(...a) }
  const { packLink } = await import('../core/link.mjs'), z = new Uint8Array(0); old.emit('message', { data: packLink([{ k: 'mark' }], z).buffer }); assert.equal(n, 0); G.link.emit('message', { data: packLink([{ k: 'mark' }], z).buffer }); assert.equal(n, 1)
  let seen = 0; const real = W().world.up.bind(W().world); W().world.up = (...a) => { if (a[1].some(i => i.k === 'mark')) seen++; real(...a) }; far.emit('message', { data: packLink([{ k: 'mark' }], z).buffer }); assert.equal(seen, 0); far.emit('close', {}); assert.equal(W().world.gates.size, 1); G.gate.conns.clear(); const l = G.link; G.gate = null; l.close()
})
test('O4 連到一半世界連線斷掉、又有人進來：只留一條連線，舊的那條自己關掉', async () => {
  const { env, made } = cloud(GateDO, WorldDO, { GATE_CONNS: '10' }), gid = env.GATE.idFromName('gate-0'), real = env.WORLD.get; let hold; env.WORLD.get = id => ({ fetch: async (...a) => { const r = await real(id).fetch(...a); if (!hold) await new Promise(ok => { hold = ok }); return r } })
  const p1 = env.GATE.get(gid).fetch(up()); await wait(10); const G = made[gid]; G.lost(); const r2 = await env.GATE.get(gid).fetch(up()); assert.equal(r2.status, 101); const link = G.link; hold(); const r1 = await p1; await wait(20)
  assert.ok(G.link === link, '遲到的連線不得蓋掉目前這條'); assert.equal(link.readyState, 1); assert.equal(made.Wworld.world.gates.size, 1); assert.ok([101, 502].includes(r1.status)); G.gate.conns.clear(); G.gate = null; link.close(); setTimeout(() => process.exit(process.exitCode || 0), 300)
})
