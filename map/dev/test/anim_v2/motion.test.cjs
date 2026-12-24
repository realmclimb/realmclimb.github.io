const test = require('node:test')
const assert = require('node:assert/strict')
const T = require('three')
const fs = require('node:fs')
const path = require('node:path')

const floor = () => 0
const almost = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, x + ' 與 ' + y + ' 不符')
global.matchMedia = () => ({ matches: false })
async function setup() {
  const { motionV2 } = await import('../../animation/motion_v2.mjs')
  const m = motionV2(T),
    hero = new T.Group(),
    root = new T.Group()
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute([0, -0.02, 0], 3))
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute([0, 0, 0, 0], 4))
  geo.setAttribute('skinWeight', new T.Uint8BufferAttribute([255, 0, 0, 0], 4, true))
  const mesh = new T.SkinnedMesh(geo)
  mesh.name = 'Mesh_0'
  root.add(mesh)
  hero.add(root)
  const bones = [
    'mixamorigLeftFoot',
    'mixamorigSpine',
    'mixamorigSpine2',
    'mixamorigHead',
    'mixamorigRightArm',
  ].map((name) => {
    const b = new T.Bone()
    b.name = name
    mesh.add(b)
    return b
  })
  mesh.bind(new T.Skeleton(bones))
  const P = { X: 0, Y: 0, y: 0, head: 0, onG: true }
  const c = { kick: new T.Vector3(), hs: 0, hurtCount: 0 }
  m.bind(root, floor)
  function tick(dt, name = 'MH_IDLE0', v = 0) {
    m.hero.restore()
    m.hero.sample(dt, P, c, name, v, true)
    hero.rotation.y = Math.PI - P.head
    m.hero.orient(hero, P)
    m.hero.ground(dt, hero, P, true)
  }
  return { m, P, c, hero, root, tick, bones }
}

test('新版動作預設載入，只有 anim=v1 回到舊版', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../../index.html'), 'utf8')
  const gate = html.match(/const motion=([^\n]+)\s*\?await import\('\.\/dev\/animation\/motion_v2\.mjs'\)/)
  assert.ok(gate, '找不到入口的動作版本判斷')
  const { runInNewContext } = require('node:vm')
  for (const search of ['', '?go&q=mid', '?anim=v2', '?anim=other', '?anim=v1', '?go&anim=v1&wx=clear']) {
    const enabled = runInNewContext(gate[1], { URLSearchParams, location: { search } })
    assert.equal(enabled, !search.includes('anim=v1'), search)
  }
})

test('戰鬥接線避開分離和尋路', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../../index.html'), 'utf8')
  const combat = html.split('// ===== COMBAT BEGIN =====')[1].split('// ===== COMBAT END =====')[0]
  assert.ok(combat.length > 30000)
  assert.doesNotMatch(combat, /motion\.hero|motion_v2/)
  assert.match(combat, /motion\.pack\.ready/)
  for (const name of ['mobTurn', 'mobSep', 'navMove', 'detour', 'navFlank', 'aimMove']) {
    const start = combat.indexOf(' ' + name + '(')
    assert.ok(start > 0)
    assert.doesNotMatch(combat.slice(start, combat.indexOf('\nfunction ', start)), /motion\.pack/)
  }
})
test('拔收劍全程單調，換掛點不偏移', async () => {
  const { m } = await setup(),
    g = 24 / 54
  for (const p of [0, g, 1]) almost(m.blade(p, g), p)
  let last = -1
  for (let i = 0; i <= 200; i++) {
    const p = i / 200,
      s = m.blade(p, g)
    assert.ok(s > last && s < g === p < g)
    last = s
  }
})
test('跨過 ±π 取短弧，一般轉速在各幀率一致，傳送不沿用上格', async () => {
  for (const hz of [20, 30, 60, 120]) {
    const { P, tick, hero } = await setup()
    P.head = Math.PI - 0.01
    tick(1 / hz)
    P.head = -Math.PI + 0.01
    tick(1 / hz)
    almost(Math.cos(hero.rotation.y), Math.cos(0.01))
    const before = hero.rotation.y
    P.head += 2.9
    tick(1 / hz)
    const d = hero.rotation.y - before
    almost(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * hz, 11)
    P.X = 100
    tick(1 / hz)
    almost(hero.rotation.y, Math.PI - P.head)
  }
})
test('接地不回授，停頓顯示不改動戰鬥狀態，解除後恢復骨架', async () => {
  const { m, c, tick, root, bones } = await setup()
  for (let i = 0; i < 100; i++) tick(1 / 60)
  almost(root.position.y, 0.022)
  c.atk = { A: { heavy: true }, t: 0.22, hit: 0.22, done: true }
  c.hs = 0.053
  const state = JSON.stringify(c)
  tick(1 / 60, 'MH_A1')
  m.hero.restore()
  bones[4].rotation.x = 0.4
  tick(0.001, 'MH_A1')
  almost(bones[4].rotation.x, 0)
  m.hero.reset()
  almost(root.position.y, 0)
  almost(bones[4].rotation.x, 0.4)
  assert.equal(JSON.stringify(c), state)
})
test('技能命中前解除轉向延遲，第一人稱及離地交還原姿勢', async () => {
  const { m, c, P, tick, hero, root } = await setup()
  tick(1 / 60)
  c.cast = { S: { at: 0.24 }, t: 0.19 }
  P.head = 2
  tick(1 / 60, 'MH_JUDGE')
  almost(hero.rotation.y, Math.PI - P.head)
  P.onG = false
  tick(1 / 60)
  almost(root.position.y, 0)
  m.hero.sample(1 / 60, P, c, 'MH_IDLE', 0, false)
  m.hero.ground(1 / 60, hero, P, true)
  almost(root.position.y, 0)
})
test('近景四足只改顯示，每格先還原，離場不殘留', async () => {
  const { m, hero, root, P } = await setup()
  const neck = hero.getObjectByName('mixamorigHead')
  neck.name = 'neck1'
  const mob = {
    sp: 'deer',
    X: 0,
    Y: 1,
    y: 0,
    head: 0,
    g: hero,
    cb: { hitAge: 0, st: 'wind', moves: { deer_charge: {} }, mv: 'deer_charge', t: 0.5, wind: 0.55 },
  }
  const state = JSON.stringify(mob.cb)
  m.wildlife.restore()
  m.wildlife.show([mob], P, 1 / 60, floor)
  assert.ok(neck.quaternion.angleTo(new T.Quaternion()) > 0.01)
  m.wildlife.restore()
  almost(neck.quaternion.w, 1)
  almost(root.position.y, 0)
  mob.Y = 30
  m.wildlife.show([mob], P, 1 / 60, floor)
  assert.ok(Math.abs(root.position.y) < 0.16)
  m.wildlife.restore()
  mob.Y = 32
  m.wildlife.show([mob], P, 1 / 60, floor)
  almost(neck.quaternion.w, 1)
  assert.equal(JSON.stringify(mob.cb), state)
})

test('音效關閉時不預取，開啟後快取輪替檔，重複準備不再解碼', async (t) => {
  const { createAudio } = await import('../../game/audio.mjs')
  t.mock.method(global, 'setInterval', () => undefined)
  let enabled = false,
    decoded = 0
  const audio = createAudio({
    ctx: () => ({
      async decodeAudioData() {
        decoded++
        return {}
      },
    }),
    sfxOn: () => enabled,
  })
  const files = []
  const real = global.fetch
  t.after(() => {
    global.fetch = real
  })
  global.fetch = async (url) => {
    if (url.endsWith('audio-index.json')) return { json: async () => ({ sprites: {} }) }
    assert.ok(url.includes('/map/sfx/'))
    files.push(url.split('/').pop())
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(2) }
  }
  assert.equal(await audio.init(), true)
  await audio.prepareMotion()
  assert.equal(files.length, 0)
  enabled = true
  await audio.prepareMotion()
  for (const key of ['draw_a.mp3', 'draw_b.mp3', 'sheathe_a.mp3', 'wolf_bite.mp3', 'boar_charge_4.mp3'])
    assert.ok(files.includes(key))
  const count = files.length
  await audio.prepareMotion()
  assert.equal(decoded, count)
  assert.equal(files.length, count)
})

test('鏡頭沿用原始震動狀態，減少動態模式把位移縮到 12%', async (t) => {
  const screen = { matches: false }
  const prev = global.matchMedia
  global.matchMedia = () => screen
  t.after(() => {
    global.matchMedia = prev
  })
  const { m, c, P, tick, bones } = await setup()
  const view = new T.PerspectiveCamera()
  const shake = () => {
    view.position.x += 1
    c.kick.multiplyScalar(0.5)
  }
  tick(1 / 60)
  c.kick.z = 0.2
  c.hurtCount++
  m.camera(1 / 60, view, false, P, c, shake)
  almost(view.position.x, 0.82)
  almost(c.kick.z, 0.1)
  assert.ok(bones[2].quaternion.angleTo(new T.Quaternion()) > 0.05)
  screen.matches = true
  view.position.setScalar(0)
  m.camera(1 / 60, view, true, P, c, shake)
  almost(view.position.x, 0.12)
  almost(view.position.z, 0)
  almost(c.kick.z, 0.05)
})

test('四足補步縮短跨步，保留骨長、腳掌朝向，還原不累積', async () => {
  const { replant } = await import('../../animation/replant_v2.mjs')
  const group = new T.Group()
  const [hip, knee, end, toe] = ['frontUprL', 'frontLwrL', 'frontHorselinkL', 'frontToeL'].map((name) => {
    const bone = new T.Bone()
    bone.name = name
    return bone
  })
  group.add(hip)
  hip.add(knee)
  knee.add(end)
  end.add(toe)
  hip.position.y = 0.8
  knee.position.set(0, -0.35, 0.15)
  end.position.set(0, -0.35, -0.15)
  toe.position.set(0, -0.1, 0.07)
  const rig = replant(T, { skeleton: { bones: [hip, knee, end, toe] } }, 7)
  rig.step(1 / 60, true, 0)
  group.position.x = 0.32
  rig.step(1 / 60, true, 0)
  const p = toe.getWorldPosition(new T.Vector3())
  assert.ok(p.x < 0.17 && p.y > 0.02)
  almost(end.getWorldQuaternion(new T.Quaternion()).w, 1)
  almost(knee.position.length(), Math.hypot(0.35, 0.15))
  almost(end.position.length(), Math.hypot(0.35, 0.15))
  rig.restore()
  for (const b of [hip, knee, end]) almost(b.quaternion.w, 1)
  rig.step(1 / 60, false, 0)
  group.position.x = 0.64
  rig.step(1 / 60, true, 0)
  almost(toe.getWorldPosition(p).x, 0.64)
})

test('狼群只在本機成對起手，首擊出手後不補人，也不讓第三隻插隊', async () => {
  const { createPack } = await import('../../animation/pack_v2.mjs')
  const group = createPack(),
    P = { X: 0, Y: 0, head: 0 }
  const mobs = [0, 1, -1].map((a) => ({
    sp: 'wolf',
    X: Math.sin(a) * 5,
    Y: Math.cos(a) * 5,
    head: a + Math.PI,
    cb: { st: 'chase', agg: true, hp: 50, cd: 0, waitT: 1, mcd: {} },
  }))
  const step = () => group.prepare(1 / 60, mobs, P, false)
  step()
  assert.ok(group.ready(mobs[0]))
  group.start(mobs[0])
  mobs[0].cb.st = 'wind'
  for (let i = 0; i < 10; i++) {
    step()
    assert.ok(!mobs.some(group.ready))
  }
  for (let i = 0; i < 7; i++) step()
  const next = mobs.find(group.ready)
  assert.ok(next && next !== mobs[0])
  group.start(next)
  next.cb.st = 'wind'
  assert.equal(group.damage(mobs[0]), group.damage(next))
  assert.ok(group.damage(next) < 1)
  for (let i = 0; i < 24; i++) {
    step()
    assert.ok(!mobs.some(group.ready))
  }
  mobs[0].cb.st = 'strike'
  next.cb.st = 'stag'
  step()
  assert.ok(!mobs.some(group.ready))
  for (const m of mobs) m.net = { follow: false, solo: () => false }
  step()
  assert.ok(!mobs.some(group.member))
  assert.equal(group.damage(next), 1)
})
test('單狼、菁英和遠端跟隨都不佔雙攻名額', async () => {
  const { createPack } = await import('../../animation/pack_v2.mjs')
  const group = createPack(),
    cb = { agg: true, st: 'chase', hp: 50 }
  const wolf = { cb, X: 0, Y: 1, sp: 'wolf' }
  const f = { ...wolf, net: { follow: true } },
    e = { ...wolf, cb: { ...cb, elite: true } }
  group.prepare(0.1, [wolf, f, e], { X: 0, Y: 0 }, false)
  assert.ok(!group.member(wolf))
  group.start(wolf)
  assert.equal(group.damage(wolf), 1)
})

test('四足轉向跨過 ±π 與突然反向時逐幀限速，恢復不累積', async () => {
  for (const hz of [30, 60, 120]) {
    const { m, hero, P } = await setup()
    const mob = { sp: 'deer', X: 0, Y: 1, y: 0, head: Math.PI - 0.01, g: hero, cb: { st: 'roam', moves: {} } }
    let last
    for (let i = 0; i < hz; i++) {
      m.wildlife.restore()
      if (i === 1) mob.head = -Math.PI + 0.01
      if (i === 4) mob.head = 0
      hero.rotation.y = Math.PI - mob.head
      m.wildlife.show([mob], P, 1 / hz, floor)
      const angle = hero.rotation.y
      if (i)
        assert.ok(Math.abs(Math.atan2(Math.sin(last - angle), Math.cos(last - angle))) <= 5.85 / hz + 1e-5)
      last = angle
    }
    m.wildlife.restore()
    almost(hero.rotation.y, Math.PI)
  }
})
test('近景待機每格保持呼吸與頭部跟視，不依賴移動切換', async () => {
  const { stage } = await import('../mob/stage.mjs')
  const S = await stage(), m = S.env.motion, P = S.P
  const mob = await S.spawn('wolf', 600, 551)
  mob.cb.st = 'chase'
  // 近景動作會取肩、頸與腳掌骨，使用正式狼骨架並啟用近景。
  mob.rig.on = true
  P.Y = 550
  const head = mob.g.getObjectByName('head')
  const rest = head.quaternion.clone()
  let count = 0
  const prev = rest.clone()
  for (let i = 0; i < 120; i++) {
    m.wildlife.restore()
    P.X = 600 + Math.sin(i / 20)
    m.wildlife.show([mob], P, 1 / 60, floor)
    if (head.quaternion.angleTo(prev) > 1e-6) count++
    prev.copy(head.quaternion)
  }
  assert.equal(count, 120)
  m.wildlife.restore()
  assert.deepEqual(head.quaternion.toArray(), rest.toArray())
})

test('兩至四隻的配對減傷只影響同一輪，孤狼重新起手恢復原傷害', async () => {
  const { createPack } = await import('../../animation/pack_v2.mjs')
  for (const [n, expected] of [
    [2, 0.74],
    [3, 0.7],
    [4, 0.75],
  ]) {
    const pack = createPack()
    const p = { X: 0, Y: 0, head: 0 }
    const mobs = Array.from({ length: n }, (_, i) => ({
      sp: 'wolf',
      X: 0,
      Y: 4 + i * 0.1,
      head: Math.PI,
      cb: { st: 'chase', hp: 50, agg: true, cd: 0, mcd: {}, waitT: 0.3 },
    }))
    pack.prepare(1 / 60, mobs, p, false)
    const first = mobs.find(pack.ready)
    pack.start(first)
    first.cb.st = 'wind'
    assert.equal(pack.damage(first), 1)
    for (let i = 0; i < 13; i++) pack.prepare(1 / 60, mobs, p, false)
    const partner = mobs.find(pack.ready)
    assert.ok(partner && partner !== first)
    pack.start(partner)
    partner.cb.st = 'wind'
    assert.equal(pack.damage(first), expected)
    assert.equal(pack.damage(partner), expected)
    assert.equal(pack.damage(partner, true, p, 1.25), expected)
    p.head = Math.PI
    assert.equal(pack.damage(partner, true, p, 1.25), n === 3 ? 0.38 : expected)
    assert.equal(pack.damage(first, false, p, 1.25), expected)
    p.head = 0
    for (const m of mobs) if (m !== first) m.cb.hp = 0
    first.cb.st = 'chase'
    pack.prepare(1 / 60, mobs, p, false)
    pack.start(first)
    assert.equal(pack.damage(first), 1)
  }
})

test('翻滾背劍觸地時支撐肩背，還原後不改掛點或角色高度', async () => {
  const { m, P, c, root, tick, bones } = await setup()
  const sw = new T.Group()
  sw.userData = { baseY: -0.085, tipY: 0.4 }
  bones[2].add(sw)
  c.sword = sw
  c.dodge = { kind: 'roll', t: 0.28, G: { dur: 0.6 } }
  tick(1 / 60, 'MH_ROLL')
  sw.updateWorldMatrix(true, false)
  const h = new T.Vector3(0, sw.userData.baseY, 0).applyMatrix4(sw.matrixWorld).y
  almost(h, 0.002)
  almost(P.y, 0)
  almost(sw.position.length(), 0)
  m.hero.restore()
  almost(root.position.length(), 0)
})

test('地形上界僅略過框內不可能最低的頂點，框外高地必須完整查詢', async () => {
  const { skinGap } = await import('../../animation/mob_surface.mjs')
  const { root } = await setup()
  const mesh = root.getObjectByName('Mesh_0')
  const geo = (mesh.geometry = mesh.geometry.clone())
  geo.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 2, 0, 3, 1, 0], 3))
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(Array(12).fill(0), 4))
  geo.setAttribute(
    'skinWeight',
    new T.Uint8BufferAttribute([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0], 4, true),
  )
  root.updateMatrixWorld(true)
  const box = { x0: -2, x1: 2, z0: -2, z1: 2, max: 0.01 }
  function queries(gap, patch) {
    const xs = []
    almost(gap(x => {
      xs.push(x)
      return x > 2 ? 1.1 : 0
    }, patch), -0.1)
    return xs
  }
  // 根骨與第一個頂點都在 x=0。x=1 高 2，已被斜率排除，框外 x=3 仍須查。
  const original = skinGap(T, mesh)
  assert.deepEqual(queries(original), [0, 0, 3])
  assert.deepEqual(queries(original, box), [0, 0, 3])

  // 先量框外高地，再測框內同一位置的高、低兩點。低點只會被地形上界排除。
  mesh.geometry = geo.clone()
  mesh.geometry.setAttribute('position', new T.Float32BufferAttribute([3, 1, 0, 1, 2, 0, 1, 1, 0], 3))
  const gap = skinGap(T, mesh)
  assert.deepEqual(queries(gap), [0, 3, 1])
  assert.deepEqual(queries(gap, box), [0, 3])
})

test('三狼候攻依群體方位分扇區，換招不往背後累加，離開再接敵重新選位', async () => {
  const { createPack } = await import('../../animation/pack_v2.mjs')
  const pack = createPack()
  const p = { X: 0, Y: 0, head: 0 }
  const mobs = [0, -1, 1].map((angle) => ({
    sp: 'wolf',
    X: 4 * Math.sin(angle),
    Y: 4 * Math.cos(angle),
    head: angle + Math.PI,
    cb: { agg: true, st: 'chase', hp: 50, cd: 1, mcd: {} },
  }))
  const m = mobs[2]
  function wait() {
    pack.prepare(1 / 60, mobs, p, false)
    const face = Math.atan2(-m.X, -m.Y)
    assert.ok(
      pack.press(
        m,
        p,
        4,
        1 / 60,
        face,
        null,
        () => {},
        () => 0.03,
        () => true,
      ),
    )
  }
  wait()
  assert.equal(m.cb.v2Rank, 2)
  almost(m.cb.v2Slot, .78)
  m.cb.v2Time = 0
  m.X = 4 * Math.sin(1.8)
  m.Y = 4 * Math.cos(1.8)
  wait()
  // 群軸每秒最多偏轉 0.9 弧度，換招不重設。
  almost(m.cb.v2Slot, .78 + .9 / 60)
  m.cb.agg = false
  pack.prepare(1 / 60, mobs, p, false)
  m.cb.agg = true
  wait()
  assert.equal(m.cb.v2Rank, 2)
  almost(m.cb.v2Slot, .78 + .9 / 60)
})

test('顯示接觸保留主角位置，兩狼平分位移，分開後不再推動', async () => {
  const { separate } = await import('../../animation/contact_v2.mjs')
  const point = (x) => ({ x, z: 0, bounds: new Float64Array(16).fill(0.36) })
  const a = point(0),
    b = point(0.45)
  almost(separate(a, b, 0.05, true), 0.32)
  almost(a.x, 0)
  almost(b.x, 0.77)
  almost(separate(a, b, 0.05, true), 0)
  a.x = 0
  b.x = 0.4
  almost(separate(a, b, 0.08, false), 0.4)
  almost(a.x, -0.2)
  almost(b.x, 0.6)
  almost(separate(a, b, 0.08, false), 0)
})

test('拔劍伸手分散到握柄前，不改掛點切換格或起訖', async () => {
  const { m } = await setup()
  const grip = 24 / 54
  let last = -1
  for (let i = 0; i <= 108; i++) {
    const p = i / 108, mapped = m.blade(p, grip)
    assert.equal(mapped < grip, p < grip)
    assert.ok(mapped > last)
    if (i === 0 || i === 48 || i === 108) almost(p, mapped)
    last = mapped
  }
  assert.ok(m.blade(.2, grip) - m.blade(.16, grip) < .032)
})

test('後撤只移動畫面骨架，蹬地後收回，提前取消也還原', async () => {
  const { c, P, tick, root, m } = await setup()
  tick(1 / 60)
  const pos = { ...P }
  c.dodge = { kind: 'back', G: { dur: .35 }, t: .1 }
  tick(1 / 60, 'Dodge_Backward')
  assert.ok(root.position.z > .1)
  assert.deepEqual(P, pos)
  m.hero.restore()
  almost(root.position.z, 0)
  c.dodge.t = .35
  tick(1 / 60, 'Dodge_Backward')
  almost(root.position.z, 0)
  assert.deepEqual(P, pos)
})

test('翻滾只收臂，破防及受擊上下身分開限速，下一次混合前恢復原片', async () => {
  for (const hz of [30, 60, 120]) {
    for (const mode of ['roll', 'hurt', 'broken']) {
      const { m, c, tick, bones } = await setup()
      tick(1 / hz)
      m.hero.restore()
      const foot = bones[0], arm = bones[4]
      foot.rotation.x = arm.rotation.x = 1
      if (mode === 'roll') c.dodge = { kind: 'roll', G: { dur: .55 }, t: 1 / hz }
      if (mode === 'broken') c.stun = 1
      if (mode === 'hurt') c.hurt = { t: 0 }
      tick(1 / hz, mode)
      almost(arm.rotation.x, (mode === 'roll' ? 16 : 12) / hz)
      almost(foot.rotation.x, mode === 'roll' ? 1 : 13 / hz)
      m.hero.restore()
      almost(arm.rotation.x, 1)
      almost(foot.rotation.x, 1)
    }
  }
})
