// 從倉庫根目錄執行。沿用正式近景播放器與碰撞，平地固定 60 Hz，分段第一格也和上一格比較。
import { stage, probe, THREE as T } from '../stage.mjs'
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
const out = process.argv[2],
  S = await stage(),
  rnd = Math.random
for (const sp of process.argv.slice(3)) {
  let seed = 44
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  S.env.window.RC_SAFE = true
  const m = await S.spawn(sp),
    c = m.cb,
    p = probe(m),
    { skin, bones } = p,
    g = skin.geometry,
    inv = skin.skeleton.boneInverses
  m.look = {
    head: m.g.getObjectByName('head'),
    base: new T.Quaternion(),
    rot: new T.Quaternion(),
    parent: new T.Quaternion(),
    euler: new T.Euler(),
  }
  const noseID = p.names.reduce(
    (k, n, i) =>
      /head|jaw|neck/.test(n) && g.attributes.position.getZ(i) > g.attributes.position.getZ(k) ? i : k,
    0,
  )
  const mesh = {
    bones: bones.map((b, i) => [
      b.name,
      b.parent.name,
      new T.Vector3().setFromMatrixPosition(inv[i].clone().invert()).toArray(),
    ]),
    ix: [...g.index.array],
  }
  for (const k of ['position', 'skinIndex', 'skinWeight']) mesh[k] = [...g.attributes[k].array]
  // 中間格看不出交接斜率，額外指定修前最突兀的格及其前後格。
  const beats =
    process.env.POSE_BEATS &&
    {
      deer: [899, 900, 901, 961, 962, 963],
      ibex: [130, 131, 132, 182, 183, 184, 966, 967, 968, 1028, 1029, 1030],
      lynx: [913, 914, 915, 921, 922, 923, 976, 977, 978],
    }[sp]
  const rows = [],
    samples = {},
    events = []
  const aim = (d, a = 0) => {
    S.P.X = m.X + Math.sin(m.head + a) * d
    S.P.Y = m.Y + Math.cos(m.head + a) * d
  }
  let last,
    prior = {},
    prev = '',
    seq = 0
  function frame(key, select = false) {
    S.tick()
    const state = c.st
    if (key === 'attack') key = c.mv + '_' + state
    if (key !== prev) {
      seq = 0
      prev = key
    }
    seq++
    const orient = new T.Matrix4()
      .makeRotationY(m.head - Math.PI)
      .multiply(new T.Matrix4().makeTranslation(-m.g.position.x, 0, -m.g.position.z))
    const points = {},
      rate = {}
    for (const b of bones) {
      points[b.name] = new T.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(orient).toArray()
      rate[b.name] = prior[b.name] ? (b.quaternion.angleTo(prior[b.name]) * 180) / Math.PI : 0
      prior[b.name] = b.quaternion.clone().normalize()
    }
    const nose = p.vertex(noseID).applyMatrix4(orient)
    const v = last ? nose.clone().sub(last) : new T.Vector3()
    rows.push([key, seq, state, nose.toArray(), v.toArray(), rate, points, m.la?.n, c.hitDone, m.v1 || 0])
    last = nose
    if (beats ? beats.includes(rows.length) : select || seq === 1 || seq % 8 === 0) {
      if (beats) rows.at(-1)[0] += '_' + seq
      samples[rows.length] = bones.map((b, i) =>
        orient.clone().multiply(b.matrixWorld).multiply(inv[i]).multiply(skin.bindMatrix).toArray(),
      )
    }
  }
  const run = (name, n, d, a = 0) => {
    for (let i = 1; i <= n; i++) {
      aim(d, a)
      frame(name, i === Math.ceil(n / 2) || i === n)
    }
  }
  if (process.env.STRIDES) {
    // 由收訊端輸入固定速度，避免膽小的動物在單一場地不肯追人。
    c.agg = true
    c.st = 'chase'
    let speed = 0
    m.net = {
      seen: true,
      follow: true,
      view(o, dt) {
        o.Y += dt * speed
        o.v1 = speed
      },
    }
    for (const [key, v, name] of [
      ['guard', 0, c.alert || (sp === 'deer' ? 'D_cattle_alert' : c.idle)],
      ['walk', 1, c.walk],
      ['trot', 2.7, c.trot],
      ['run', 6, c.run],
      ['stop', 0, c.idle],
    ]) {
      speed = v
      c.guard = key === 'guard'
      S.mobAnim(m, name)
      run(key, 60, 8)
    }
  } else {
    m.restFor = 1000
    m.t = 1000
    m.restSide = 1
    run('idle', 96, 10)
    m.restFor = m.t = 2.6
    if (sp === 'deer' || sp === 'ibex') {
      m.graze = true
      const k = sp + '_graze'
      S.mobAnim(m, k, 0.35, true, m.acts[k].getClip().duration / 2.6)
    }
    run('sniff', 154, 10)
    m.restFor = 0
    m.graze = false
    S.mobAnim(m, c.walk)
    m.st = 'walk'
    m.t = 99
    m.tx = m.X
    m.ty = m.Y + 60
    run('walk', 96, 10, Math.PI)
    S.env.window.RC_SAFE = false
    const chase = () => Object.assign(c, { agg: true, st: 'chase', cd: 99, t: 0, show: null })
    chase()
    run('alert', 45, 3.2)
    run('trot', 48, 4.8)
    run('run', 80, 10)
    run('stop', 44, 2.8)
    run('left', 32, 3, -1.1)
    run('right', 32, 3, 1.1)
    for (const mv of Object.keys(c.moves)) {
      chase()
      run('ready', 24, 3.4)
      aim(c.moves[mv].shape === 'leap' ? 5 : 3.1)
      S.start(m, mv)
      for (let i = 0; i < 200 && ['wind', 'strike', 'recover'].includes(c.st); i++) frame('attack')
      events.push([mv, rows.length, c.hitDone])
    }
    chase()
    run('ready', 25, 5)
    for (const [k, d] of [
      ['hit', 0.2],
      ['stagger', 0.65],
    ]) {
      S.mobStagger(m, d)
      run(k, Math.round(d * 60), 4)
      run('resume', 26, 4)
    }
    S.mobDie(m, 0)
    run('fall', 100, 5)
    run('lie', 70, 5)
  }
  const save = (suffix, obj) =>
    fs.writeFileSync(
      out + '/' + sp + suffix + '.gz',
      gzipSync(
        JSON.stringify(obj, (_, x) => (typeof x === 'number' ? +x.toFixed(6) : x)),
        { level: 2 },
      ),
    )
  save('Mesh', mesh)
  save('Frames', { rows, samples, events })
  console.log(sp, rows.length, [...new Set(rows.map((r) => r[0]))].join(' '))
}
Math.random = rnd
