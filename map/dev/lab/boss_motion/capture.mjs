// 在分支根目錄執行。沼背獸以另外一份含 09 正式模型的 map 為輸入，勿用野豬替身。
import fs from 'node:fs'
import { resolve } from 'node:path'
const { motionV2 } = await import(
  process.env.BOSS_BASE
    ? resolve(process.env.BOSS_BASE, 'map/dev/animation/motion_v2.mjs')
    : '../../animation/motion_v2.mjs'
)
const [out, sp, other = 'map'] = process.argv.slice(2)
const cat = sp === 'lynx',
  path = resolve(other)
const { stage, THREE: T } = await import(path + '/dev/test/mob/stage.mjs')
const scene = new T.Scene(),
  fx = { scene: () => scene, rich: () => true, surface: () => (cat ? 'grass' : 'mud') }
const text = (name) => fs.readFileSync(path + '/' + name, 'utf8')
const raw = JSON.parse(text('g/' + sp + '.json'))
const buf = (b) =>
  b.uri.startsWith('data:')
    ? Buffer.from(b.uri.split(',')[1], 'base64')
    : fs.readFileSync(path + '/g/' + b.uri)
const tex =
    raw.images[raw.textures[raw.materials[0].pbrMetallicRoughness.baseColorTexture.index].source ?? 1],
  view = raw.bufferViews[tex.bufferView]
fs.writeFileSync(
  out + '.tex',
  tex.uri
    ? buf(tex)
    : buf(raw.buffers[view.buffer]).subarray(view.byteOffset, view.byteOffset + view.byteLength),
)
let seed = 44
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pressure = !!process.env.PRESSURE
const S = await stage({
    separation: pressure,
    fightSource: pressure && process.env.FIGHT ? fs.readFileSync(process.env.FIGHT, 'utf8') : undefined,
  }),
  dt = 1 / 60
const motion = motionV2(T)
S.env.motion = motion
const show = motion.wildlife.show
motion.wildlife.show = (...args) => show(...args, fx)
const floor = () => 0
let m, bank
if (cat) {
  m = await S.spawn(sp)
  m.look = {
    head: m.g.getObjectByName('head'),
    base: new T.Quaternion(),
    rot: new T.Quaternion(),
    parent: new T.Quaternion(),
    euler: new T.Euler(),
  }
} else {
  const api = await import(path + '/dev/game/marsh_motion.mjs')
  const html = text('index.html')
  const start = html.indexOf('MOBCB.marsh=Object.assign')
  new Function('MOBCB', html.slice(start, html.indexOf('});', start) + 3))(S.MOBCB)
  delete raw.images
  delete raw.textures
  raw.materials = [{}]
  const ctx = {
    THREE: T,
    scene,
    SPEC: S.SPEC,
    MOBCB: S.MOBCB,
    prepModel: S.prepModel,
    gridH: floor,
    waterAt: () => -100,
    loadGLB: async () => new Promise((ok, no) => new T.GLTFLoader().parse(JSON.stringify(raw), '', ok, no)),
    loadJSON: async (p) => JSON.parse(text(p)),
  }
  const marsh = await api.marshModel(ctx),
    { g, k, mix, acts, spec } = marsh
  S.MOBCB.marsh.moves = marsh.combat.moves
  m = {
    g,
    mix,
    acts,
    spec,
    marsh,
    sp,
    X: 600,
    Y: 550,
    y: 0,
    hx: 600,
    hy: 550,
    rad: 8,
    head: 0,
    st: 'idle',
    t: 1,
    v: spec.v * k,
    r: Math.max(0.4, spec.len * 0.3),
    o: true,
    rig: null,
    hide: false,
  }
  S.MOBS.push(m)
  S.mobInit(m)
  m.cb.noRespawn = 1
  S.mobAnim(m, m.cb.idle, 0.3)
  bank = api
}
const c = m.cb,
  skin = m.g.getObjectByProperty('isSkinnedMesh', true)
const { bones, boneInverses } = skin.skeleton,
  geo = skin.geometry,
  attr = geo.attributes
const data = {
  names: bones.map((b) => b.name),
  parents: bones.map((b) => bones.indexOf(b.parent)),
  inv: boneInverses.map((x) => x.toArray()),
  bind: skin.bindMatrix.toArray(),
  index: Array.from(geo.index.array),
  moves: c.moves,
}
for (const key of ['position', 'uv', 'skinIndex', 'skinWeight']) {
  const a = attr[key],
    norm = a.normalized ? (a.array instanceof Uint8Array ? 255 : 65535) : 1
  data[key] = Array.from({ length: a.count }, (_, i) =>
    [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)].slice(0, a.itemSize).map((v) => v / norm),
  )
}
data.morph = geo.morphAttributes.position?.map((a) => Array.from(a.array))
data.relative = geo.morphTargetsRelative
console.log(sp, attr.position.count, data.names.join(' '), data.morph?.length)
fs.writeFileSync(out + '.mesh', JSON.stringify(data))
const fd = fs.openSync(out + '.bin', 'w'),
  rows = [],
  mats = new Float32Array(bones.length * 16),
  logic = []
let key = ''
function record(label, model = m.g) {
  model.updateMatrixWorld(true)
  const mesh = model === m.g ? skin : model.getObjectByProperty('isSkinnedMesh', true)
  mesh.skeleton.bones.forEach((b, i) => b.matrixWorld.toArray(mats, i * 16))
  fs.writeSync(fd, mats)
  if (!rows.length && mesh.geometry !== geo) {
    for (const key of ['skinIndex', 'skinWeight']) {
      const a = mesh.geometry.attributes[key]
      data[key] = Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)])
    }
    fs.writeFileSync(out + '.mesh', JSON.stringify(data))
  }
  const hit = S.hits.length
  logic.push([m.X, m.Y, m.y, m.head, c.anim, c.t, c.st, c.mv, c.hitDone, hit, c.lift, c.hp])
  const name = label === 'attack' ? c.mv + '_' + c.st : label
  if (name !== key) {
    console.log(rows.length, name, c.anim, c.t.toFixed(3), hit)
    key = name
  }
  rows.push([
    name,
    ...model.position.toArray(),
    m.head,
    c.t,
    c.st,
    c.mv,
    mesh.morphTargetInfluences?.slice() || [],
    c.introT,
  ])
}
const aim = (d, a = 0) => {
  S.P.X = m.X + Math.sin(m.head + a) * d
  S.P.Y = m.Y + Math.cos(m.head + a) * d
}
const run = (name, n, d, ang = 0) => {
  for (let i = 0; i < n; i++) {
    aim(d, ang)
    S.tick(dt)
    record(name)
  }
}
if (pressure) {
  // 在真骨架量完尺寸後，讓玩家被落地膠囊罩到 55 cm。只設一次，不逐幀把他傳回首領體內。
  Object.assign(c, { st: 'chase', agg: true, cd: 99 })
  for (let i = 0; i < 120; i++) {
    if (i < 25) aim(7)
    if (i === 25) aim(c.capF + c.capW + 0.36 - 0.55)
    const { X, Y } = m,
      px = S.P.X,
      py = S.P.Y
    S.tick(dt)
    record('contact')
    logic
      .at(-1)
      .push(
        Math.hypot(m.X - X, m.Y - Y) / dt,
        Math.hypot(S.P.X - px, S.P.Y - py) / dt,
        S.capGap(m, m.X, m.Y),
        m.v,
        S.P.X,
        S.P.Y,
      )
  }
} else if (process.env.BANK) {
  const terrain = JSON.parse(text('dev/test/perf/marsh_ground.json')),
    a = terrain.banks
  const gridH = (x, y) => {
    const i = (x - 665) / 2.5,
      j = (y - 662.5) / 2.5,
      u = Math.floor(i),
      v = Math.floor(j),
      s = i - u,
      t = j - v
    return (1 - t) * ((1 - s) * a[v][u] + s * a[v][u + 1]) + t * ((1 - s) * a[v + 1][u] + s * a[v + 1][u + 1])
  }
  for (const [i, [x, w]] of terrain.site.entries()) {
    const g =
        motion.wildlife.prepareShore?.(m, ['low', 'mid', 'high'][i], () => T.SkeletonUtils.clone(m.g)) ??
        T.SkeletonUtils.clone(m.g),
      mix = new T.AnimationMixer(g.children[0]),
      act = mix.clipAction(m.acts.emerge.getClip())
    act.setLoop(T.LoopOnce, 1)
    act.clampWhenFinished = true
    act.play()
    for (let j = 0; j <= 120; j++) {
      mix.setTime(j / 60)
      bank.emergePose(g, { x, w, y: 668 }, j / 60, gridH)
      record('bank' + i, g)
      logic[logic.length - 1].push(j, g.position.x, g.position.z, g.rotation.y)
    }
  }
} else {
  Object.assign(c, { noRespawn: true, introT: cat ? 2.9 : 1.6, show: cat ? 'roar' : null, showT: 0, cd: 99 })
  m.restFor = m.t = 999
  run('intro', cat ? 174 : 96, 9)
  Object.assign(c, { agg: false, st: 'roam', cd: 99, show: null })
  S.env.window.RC_SAFE = true
  run('idle', 90, 9)
  m.restFor = 0
  m.st = 'walk'
  m.t = 99
  m.tx = m.X
  m.ty = m.Y + 70
  S.mobAnim(m, c.walk)
  run('walk', 96, 12, Math.PI)
  S.env.window.RC_SAFE = false
  const chase = () => Object.assign(c, { agg: true, st: 'chase', cd: 99, t: 0, show: null })
  if (process.env.PACE) {
    chase()
    let speed = 0,
      turn = 0
    const net = m.net
    m.net = {
      seen: true,
      follow: true,
      view(o, step) {
        o.head += turn * step
        o.X += Math.sin(o.head) * speed * step
        o.Y += Math.cos(o.head) * speed * step
        o.v1 = speed
      },
    }
    for (const [name, v, w, clip] of [
      ['guard', 0, 0, c.alert || c.idle],
      ['stride', 1, 0, c.walk],
      ['trot', 2.7, 0, c.trot],
      ['run', 6, 0, c.run],
      ['stop', 0, 0, c.idle],
      ['turn', 0, -1.35, c.idle],
      ['circle', 2.7, 1.45, c.trot],
    ]) {
      c.guard = name === 'guard'
      S.mobAnim(m, clip || c.walk)
      const start = speed
      for (let i = 0; i < 84; i++) {
        speed = start + (v - start) * Math.min(1, (i + 1) / 12)
        turn = w * Math.min(1, (i + 1) / 12, (84 - i) / 12)
        run(name, 1, 8)
      }
    }
    m.net = net
  } else {
    chase()
    run('guard', 50, 3.2)
    run('trot', 48, 4.8)
    run('run', 68, 10)
    run('stop', 44, 2.8)
    run('turn', 42, 3, -1.1)
    run('circle', 65, 4, 0.77)
  }
  for (const mv of Object.keys(c.moves)) {
    chase()
    run('ready', 25, process.env.PACE ? 6 : 3.4)
    const M = c.moves[mv]
    aim(
      M.shape === 'leap' ? (process.env.PACE ? 9 : 7) : M.shape === 'line' ? 5 : 3.1,
      M.behind ? Math.PI : 0,
    )
    S.start(m, mv)
    for (let i = 0; i < 200 && ['wind', 'strike', 'recover'].includes(c.st); i++) {
      S.tick(dt)
      record('attack')
    }
  }
  chase()
  run('ready', 25, 5)
  for (const [name, d] of [
    ['hit', 0.2],
    ['stagger', 0.65],
  ]) {
    S.mobStagger(m, d)
    run(name, Math.round(d * 60), 4)
    run('resume', 26, 4)
  }
  S.mobDie(m, 0)
  run('fall', 100, 5)
  run('lie', 65, 5)
}
fs.closeSync(fd)
fs.writeFileSync(out + '.jsn', JSON.stringify(rows))
fs.writeFileSync(out + '.logic', JSON.stringify(logic))
