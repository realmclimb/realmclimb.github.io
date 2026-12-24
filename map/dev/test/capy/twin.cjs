// 兩個獨立瀏覽器環境，以正式房間協定連本機專案中繼。從 map/ 跑。
const { Miniflare, convertV4MiniflareOptions = (opts) => opts } = require('miniflare'),
  { chromium } = require('playwright'),
  { openMap } = require('./map.cjs'),
  { execFileSync } = require('node:child_process'),
  assert = require('node:assert/strict')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function main() {
  const server = require('node:http').createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(server.app)
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const relay = new Miniflare(
    await convertV4MiniflareOptions({
      host: '127.0.0.1',
      workers: [
        {
          name: 'test',
          compatibilityDate: '2025-01-01',
          modules: ['index.js', 'auth.js'].map((path) => ({
            path,
            type: 'ESModule',
            contents: execFileSync('git', ['show', 'HEAD:relay/src/' + path], { encoding: 'utf8' }),
          })),
          durableObjects: { ROOM: 'Room' },
          bindings: { ALLOWED_ORIGINS: 'http://127.0.0.1:' + server.address().port, ROOMS: 'capy-test' },
        },
      ],
    }),
  )
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    const url = 'ws://127.0.0.1:' + (await relay.ready).port + '/room/capy-test'
    const clients = await Promise.all([openMap(b, server), openMap(b, server)])
    const [a, z] = clients
    for (const [i, c] of clients.entries()) {
      await c.page.evaluate(
        ([fn, id, url]) =>
          window.test('(' + fn + ')(' + JSON.stringify(id) + ',' + JSON.stringify(url) + ')'),
        [String(start), i ? 'b-guest' : 'a-host', url],
      )
    }
    const both = (fn) => Promise.all(clients.map((c) => c.run(fn)))
    const show = async (tag) => {
      const state = await both(() => window.statusTest())
      console.log(tag, JSON.stringify(state))
      for (const s of state) assert(!s.error, s.error)
      return state
    }
    await wait(4100)
    const ready = await show('ready')
    ready.forEach((s, i) =>
      assert(s.online && s.v2 && s.peers === 2 && s.m.length === 4 && s.m.every((m) => m[0] === !!i)),
    )
    await both(() => {
      window.playing = true
    })
    await z.run(() => {
      P.Y = 520
    })
    // 預警後兩端站在同一落點，逐隻核對攻擊編號和長度。
    async function enter() {
      await a.page.waitForFunction(() => window.lane(), null, { timeout: 6000 })
      const [x, y, n] = await a.run(() => window.lane())
      await Promise.all(clients.map((c) => c.page.evaluate(([x, y]) => window.moveToTest(x, y), [x, y])))
      return n
    }
    const first = await enter()
    await wait(3800)
    const near = await show('near')
    await both(() => {
      P.X = 726
      P.Y = 510
    })
    await wait(7700)
    await show('rest')
    await z.run(() => {
      window.shoot(0)
    })
    await wait(4700)
    const shot = await show('attack')
    // 遠客持續以蓄滿重劈走正式傷害、入帳、死亡事件，不直接寫入血條。
    for (let i = 0; i < 18; i++) {
      if (!(await z.run(() => window.chop()))) break
      await wait(1550)
    }
    await wait(550)
    const killed = await show('kill')
    await both(() => {
      P.Y = 490
    })
    await a.page.waitForFunction(() => window.reborn(), null, { timeout: 31000 })
    await wait(600)
    const again = await show('respawn')
    await z.run(() => {
      P.X = 727
      P.Y = 511
    })
    await wait(400)
    await z.run(() => {
      window.shoot(2)
    })
    const last = await enter()
    await z.page
      .waitForFunction(() => window.struck(), null, { polling: 20, timeout: 5000 })
      .catch(async (e) => {
        await show('miss')
        throw e
      })
    const charging = await show('charging')
    await a.page.close()
    clients.shift()
    await wait(2100)
    const [adopt] = await show('adopt')
    await z.run(() => {
      P.X = 726
      P.Y = 510
    })
    await wait(5000)
    await z.run(() => {
      window.shoot(1)
    })
    await wait(3400)
    const [resume] = await show('resume')
    for (const pair of [near, shot]) {
      for (const phase of ['alert', 'wind', 'strike']) {
        const rows = pair.map((s) => s.events.filter((e) => e[1] === phase).sort((a, b) => a[0] - b[0]))
        // 被擋住時會先回岸，不強迫每隻都衝。兩端實際出招清單仍須逐一相同。
        assert(rows[0].length > 0)
        if (phase === 'alert' || pair === near)
          assert.deepEqual(
            rows[0].map((e) => e[0]),
            [0, 1, 2, 3],
          )
        assert.deepEqual(
          rows[0].map((e) => e.slice(0, 3)),
          rows[1].map((e) => e.slice(0, 3)),
        )
        if (phase === 'wind')
          rows[0].forEach((r, i) => assert(r[3] && rows[1][i][3] && Math.abs(r[4] - rows[1][i][4]) < 0.006))
      }
    }
    for (const s of near) assert(s.hits.some((h) => h[0] === first && h[3] > 0))
    const ids = (s) => s.hits.map((h) => h.slice(0, 3).join('/')).sort()
    assert.deepEqual(ids(near[0]), ids(near[1]))
    for (const s of charging) assert.equal(new Set(ids(s)).size, s.hits.length)
    assert(shot[0].m[0][1] === shot[1].m[0][1] && shot[0].m[0][1] < 348)
    for (const s of killed) assert(s.m[0][3] === 'dead')
    for (const pair of [killed, again]) {
      assert(
        pair[0].gold === 0 && pair[0].drops.length === 0 && pair[1].drops.length === 1 && pair[1].gold > 0,
      )
    }
    for (const s of again) assert(s.m[0][2] === 2 && s.m[0][1] === 348)
    assert(charging[0].m.some((m) => m[3] === 'strike'))
    assert(charging[1].hits.some((h) => h[0] === last))
    assert(adopt.peers === 1 && adopt.m.every((m) => !m[0] && m[3] === 'roam'))
    assert(!adopt.events.some((e) => e[1] === 'alert'), '交棒後原地玩家不應再次引起警戒')
    assert.equal(adopt.hits.length, charging[1].hits.length)
    assert(resume.events.some((e) => e[1] === 'strike'))
    console.log('雙端預警、命中、擊殺、掉落、重生與衝撞換手通過')
  } finally {
    server.close()
    await b.close()
    await relay.dispose()
  }
}
async function start(id, url) {
  const [{ createRoom }, { wsTransport }, { createMobSync }, { mountLoot }, { createInventory }] =
    await Promise.all(
      [
        './mp/room.js',
        '../js/sb/transport-ws.js',
        './mp/mobsync.mjs',
        './dev/game/loot.mjs',
        './dev/game/inventory.mjs',
      ].map((p) => import(p)),
    )
  const room = createRoom({
    peerId: id,
    getUid: async () => id,
    transport: (env) => wsTransport({ ...env, url }),
    rateHz: () => 10,
  })
  const net = createMobSync(room, window.__mobWorld)
  const inv = createInventory(),
    events = [],
    drops = []
  mountLoot({
    THREE,
    scene,
    ground: gridH,
    world: E,
    inv,
    onPick: (_, gold, items) => drops.push([gold, items]),
  })
  Object.assign(P, { X: 726, Y: 490 })
  CB.hp = D.maxHp
  CB.dead = false
  window.moveToTest = (x, y) => {
    P.X = x
    P.Y = y
  }
  const hits = [],
    raw = hurtHero
  hurtHero = (d, m, heavy) => {
    const hp = CB.hp,
      r = raw(d, m, heavy)
    hits.push([m.extraId, m.net.gen, m.net.attack, hp - CB.hp])
    return r
  }
  window.reborn = () => MOBS[0].net.gen === 2
  window.lane = () => {
    const m = MOBS.find((m) => m.cb.st === 'wind' && m.cb.mv === 'capy_charge' && m.cb.lx > 1.5)
    return m ? [m.X + Math.sin(m.head) * 1.27, m.Y + Math.cos(m.head) * 1.27, m.extraId] : null
  }
  window.struck = () =>
    MOBS.some(
      (m) =>
        m.cb.st === 'strike' &&
        hits.some((h) => h[0] === m.extraId && h[1] === m.net.gen && h[2] === m.net.attack),
    )
  window.shoot = (i) => skillHit(MOBS[i], SK.blade.dmg, { kind: 'blade' })
  window.chop = () => {
    const m = MOBS[0]
    if (!m.cb.hp) return false
    P.X = m.X
    P.Y = m.Y - 2
    hitMob(m, { A: M1H.heavy, code: 8, k: 1, dmg: M1H.heavy.dmg[1] }, 0, 2)
    return true
  }
  window.statusTest = () => ({
    id,
    xy: [P.X, P.Y],
    online: room.connected(),
    peers: room.peers().length,
    v2: !!SV2,
    hp: CB.hp,
    hits,
    error: window.err,
    events: events.splice(0),
    drops,
    gold: inv.P.gold,
    m: MOBS.map((m) => [m.net?.follow, m.cb.hp, m.net?.gen, m.cb.st]),
  })
  const states = []
  const timer = setInterval(() => {
    try {
      room.presence({ g: 'm1', s: [P.X, P.Y] })
      CB.iframe = Math.max(0, (CB.iframe || 0) - 1 / 30)
      net.tick(1 / 30)
      if (!window.playing) return
      stepMobs(1 / 30)
      mobSep()
      MOBS.forEach((m, i) => {
        const c = m.cb,
          n = m.net,
          k =
            c.st === 'roam'
              ? (n?.follow ? c.phase : m.capy.state.phase) === 'alert'
                ? 'alert'
                : 'roam'
              : c.st
        if (k !== states[i]) {
          states[i] = k
          const t = c.tel[c.mv]
          events.push([i, k, n?.attack, t?.visible, t?.material.uniforms.endZ?.value, m.X, m.Y, m.head])
        }
      })
    } catch (e) {
      clearInterval(timer)
      window.err = e.stack
    }
  }, 1000 / 30)
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
