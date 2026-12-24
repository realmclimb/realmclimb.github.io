// 真正的互推、角色落腳、連線角色阻擋與 presence 寄送函式。地圖高度及靜態障礙由場景提供。
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, connect } from 'node:net'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { createRoom } from '../../../mp/room.js'
import { createMobSync } from '../../../mp/mobsync.mjs'
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8')
const src = read('dev/combat/combat.js'),
  mp = read('mp/mp.js'),
  html = read('index.html')
function cut(s, a, b) {
  const i = s.indexOf(a),
    j = s.indexOf(b, i + 1)
  assert.ok(i >= 0 && j > i, a)
  return s.slice(i, j)
}
const code = [
  cut(src, 'function capOn(', 'function mobUnstick('),
  cut(src, 'const bodyCap=', '// T76'),
  cut(src, 'function heroGapAt(', 'function heroPushOut('),
  cut(src, 'const badGround=', 'function shortMove('),
  cut(src, 'let packTurn=', '\n'),
  cut(src, 'function mobVel(', 'function locoAnim('),
  cut(src, 'function cbMobBody(', '// 12-14 Codex #4'),
  cut(html, 'function tryMove(nx', '// 格網、樹幹'),
  cut(mp, 'function solidPeer(', 'function separate(dt'),
  cut(mp, 'const SVEC =', 'function syncConnection('),
  cut(mp, 'function sendTick(', '\n}'),
  '}',
  'window.__mpBodies={blocks};return {step(dt){beginYield();for(const m of MOBS) if(m.net?.follow) separateLocalHero(m,dt);else cbMobBody(m,dt)},sendTick,gap:m=>heroGapAt(m,P.X,P.Y)}',
].join('\n')
function fixture(sp = 'lynx', room, level = () => 0, wall = () => false, clear = () => true) {
  const P = { X: 600.01, Y: 550, y: 0, onG: true },
    CB = {},
    RL = []
  const m = {
    sp,
    head: 0,
    X: 600,
    Y: 550,
    y: 0,
    v: sp === 'lynx' ? 1.72 : 1.09,
    r: sp === 'lynx' ? 1.32 : 1.6,
    o: true,
    g: { visible: true },
    cb: { capW: 0.6, capB: 0.84, capF: 1, agg: true, st: 'chase', capBlk: true },
  }
  const H = { P, CB, hero: { rotation: { y: 0 } }, heroCur: 'Idle', heroActs: {} }
  const MOBS = [m]
  const env = {
    MOBS,
    H,
    P,
    CB,
    RL,
    room,
    connected: true,
    window: {},
    SEND_MS: 100,
    HERO_R: 0.36,
    PR: 0.35,
    CLEAR: Number(html.match(/CLEAR=([\d.]+)/)[1]),
    STEP: 0.6,
    MAXRISE: 1,
    BODY: 1.8,
    CL: (x, l, h) => Math.max(l, Math.min(x, h)),
    cbMob: () => true,
    gridH: level,
    heroFloor: level,
    blocked: wall,
    deckCeiling: () => Infinity,
    stuckPen: () => 0,
    treeBlocked: () => false,
    mobClipN: () => 0,
    mobFree: clear,
    mobSupport: level,
    slopeAt: () => 0,
    waterAt: () => -100,
  }
  const api = Function(...Object.keys(env), code)(...Object.values(env))
  return { m, P, CB, MOBS, RL, ...api }
}
for (const sp of ['lynx', 'marsh'])
  test(sp + ' 30、60、120 Hz 互推全程守限，玩家站穩，不重算命中', () => {
    for (const hz of [30, 60, 120])
      for (const gap of [0, 0.01, 0.8]) {
        const { m, P, step, gap: dist } = fixture(sp)
        P.X = 600 + gap
        for (let i = 0; i < hz; i++) {
          const a = m.X,
            b = P.X,
            prev = dist(m)
          step(1 / hz)
          assert.ok(dist(m) >= prev - 1e-7)
          assert.ok(Math.abs(m.X - a) <= m.v / hz + 1e-9)
          assert.ok(Math.abs(P.X - b) <= 3 / hz + 1e-9)
          assert.equal(m.cb.capBlk, true)
        }
        assert.ok(dist(m) > -0.001)
      }
  })
test('角色貼牆、臨崖、平台及遠端玩家擋住時不走進障礙，兩側封死不傳送', () => {
  for (const type of ['wall', 'drop', 'step', 'peer', 'closed']) {
    const level = (x) => (x < 600.04 ? 0 : type === 'drop' ? -3 : type === 'step' ? 1 : 0)
    const wall = (x) => (type === 'wall' ? x >= 600.04 : type === 'closed' && x > 600.01)
    const { m, P, step, RL, gap } = fixture('lynx', null, level, wall, () => type !== 'closed')
    if (type === 'peer')
      RL.push({ vis: true, ns: true, cc: true, anim: { n: 'Idle' }, h: 0, x: 600.72, y: 550 })
    for (let i = 0; i < 120; i++) {
      step(1 / 60)
      assert.equal(level(P.X), 0)
      assert.ok(!wall(P.X))
      if (type === 'peer') assert.ok(Math.hypot(P.X - 600.72, P.Y - 550) >= 0.7 - 1e-8)
    }
    if (type === 'closed') assert.deepEqual([P.X, m.X], [600.01, 600])
    else assert.ok(gap(m) > -0.001, type)
  }
})
test('跟隨端只移自己，兩隻同格不疊加，翻滾與攀爬都不拖人', () => {
  const { m, P, MOBS, step, CB } = fixture()
  m.net = { follow: true, seen: true }
  MOBS.push({ ...m })
  for (const state of ['dodge', 'climb', 'dead']) {
    const o = state === 'climb' ? P : CB
    o[state] = true
    step(1 / 60)
    o[state] = false
    assert.equal(P.X, 600.01)
  }
  step(1 / 60)
  assert.ok(P.X > 600.01 && P.X <= 600.060001)
  assert.deepEqual(
    MOBS.map((v) => v.X),
    [600, 600],
  )
})
// 兩個房間實例以本機迴路中繼交換完整與增量封包。首領是個人遭遇，不應出現在野獸帳。
test('雙端中繼收到互推後的玩家位置，首領不入帳、野狼照常共用', { timeout: 8000 }, async (t) => {
  globalThis.window = {
    document: { hidden: false, addEventListener() {} },
    addEventListener() {},
    setInterval() {
      return 1
    },
    clearInterval() {},
  }
  t.after(() => delete globalThis.window)
  const server = createServer(),
    sockets = new Set()
  t.after(() => {
    for (const s of sockets) s.destroy()
    server.close()
  })
  server.on('connection', (s) => {
    sockets.add(s)
    createInterface({ input: s }).on('line', (line) => {
      for (const other of sockets) if (other !== s) other.write(line + '\n')
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const clients = []
  for (const id of ['a', 'b']) {
    const s = connect(server.address().port, '127.0.0.1')
    await once(s, 'connect')
    let hooks
    const room = createRoom({
      peerId: id,
      getUid: async () => id,
      rateHz: 10,
      transport: async () => ({
        name: 'ws',
        graceMs: 0,
        start(h) {
          hooks = h
        },
        send(e, d) {
          s.write(JSON.stringify([e, d]) + '\n')
          return true
        },
        destroy() {
          s.destroy()
        },
      }),
    })
    t.after(() => room.destroy())
    await new Promise((r) => setImmediate(r))
    createInterface({ input: s }).on('line', (line) => hooks.message(...JSON.parse(line)))
    const f = fixture(id === 'a' ? 'lynx' : 'marsh', room)
    const wolf = {
      sp: 'wolf',
      X: 601,
      Y: 550,
      head: 0,
      cb: { hp: 300, max: 300, st: 'roam', moves: {}, mcd: {} },
    }
    const sync = createMobSync(room, {
      P: f.P,
      CB: f.CB,
      MOBS: [f.m, wolf],
      mobAnim() {},
      hideTel() {},
      freePack() {},
      adopt() {},
    })
    clients.push({ ...f, hooks, room, id, sync, wolf })
  }
  for (const a of clients) {
    a.hooks.status(true)
    a.hooks.members(clients.map((b) => ({ peer: b.id, uid: b.id })))
    a.room.presence({ g: 'm1' })
    a.sync.tick(0.11)
    assert.equal(a.m.net, undefined)
    assert.equal(a.wolf.net.id, 100)
    a.sendTick(0.11)
  }
  const delay = (ms) => new Promise((r) => setTimeout(r, ms))
  for (let i = 0; i < 10; i++) {
    await delay(110)
    for (const a of clients) {
      for (let j = 0; j < 6; j++) a.step(1 / 60)
      a.sendTick(0.1)
      a.sync.tick(0.1)
    }
  }
  await delay(250)
  for (const a of clients) {
    const b = clients.find((q) => q !== a)
    const seen = b.room.peers().find((p) => p.peer === a.id)?.presence
    assert.ok(Math.abs(seen.s[0] - a.P.X) < 0.036)
    assert.ok(a.P.X > 600.5)
    assert.equal(seen.s.length, 10)
    assert.equal(a.m.net, undefined)
  }
  assert.equal(clients.filter((a) => a.wolf.net.follow).length, 1)
})

test('真骨架重新量膠囊的那一格，追擊與互推合計不超過走速，玩家平滑退出', async () => {
  const { stage } = await import('./stage.mjs')
  const S = await stage({ separation: true })
  const m = await S.spawn('lynx')
  Object.assign(m.cb, { st: 'chase', agg: true, cd: 99 })
  const velocities = []
  for (let i = 0; i < 55; i++) {
    if (i <= 25) {
      const dist = i === 25 ? m.cb.capF + m.cb.capW + 0.36 - 0.55 : 7
      S.P.X = m.X + Math.sin(m.head) * dist
      S.P.Y = m.Y + Math.cos(m.head) * dist
    }
    const x = m.X,
      y = m.Y,
      px = S.P.X,
      py = S.P.Y
    S.tick()
    if (i >= 25 && i < 48) {
      const speed = Math.hypot(m.X - x, m.Y - y) * 60
      assert.ok(speed <= m.v + 1e-5, JSON.stringify({ i, speed, walk: m.v }))
      velocities.push(Math.hypot(S.P.X - px, S.P.Y - py) * 60)
    }
  }
  assert.ok(velocities[0] > 0 && velocities[0] < velocities[1] && velocities[1] < velocities[2])
  assert.ok(Math.max(...velocities) <= 3.00001)
  assert.ok(velocities.at(-1) < velocities.at(-2))
  assert.ok(S.capGap(m, m.X, m.Y) > -0.001)
})
