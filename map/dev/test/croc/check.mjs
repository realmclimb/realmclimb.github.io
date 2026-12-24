// NODE_PATH 指向 three r128 的 node_modules。使用正式模型、貼皮與未改的兩個片段。
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { THREE as T, probe } from '../mob/stage.mjs'
import { crocMotion, bites } from '../../game/croc_motion.mjs'
const file = (p) => new URL('../../../' + p, import.meta.url)
const read = (p) => JSON.parse(readFileSync(file(p)))
const decoder = createRequire(import.meta.url)(file('cc/meshopt_decoder.js').pathname)
await decoder.ready
const j = read('g/croc.json')
j.buffers[0].uri = 'data:application/octet-stream;base64,' + readFileSync(file('g/croc.bin')).toString('base64')
for (const k of ['images', 'materials', 'textures']) delete j[k]
delete j.meshes[0].primitives[0].material
const { scene } = await new Promise((ok, no) =>
  new T.GLTFLoader().setMeshoptDecoder(decoder).parse(JSON.stringify(j), '', ok, no),
)
const clips = Object.fromEntries(
  Object.entries(read('c/croc.json')).map(([id, c]) => [id, T.AnimationClip.parse(c)]),
)
const combat = readFileSync(file('dev/combat/combat.js'), 'utf8')
const pose = Function(
  'waterAt',
  combat.slice(combat.indexOf('function mobPose('), combat.indexOf('// 直線追擊與出招共用')) + ';return mobPose',
)
assert.deepEqual(
  Object.values(bites).map((m) => [m.wind, m.strike, m.recover]),
  [
    [0.8, 0.35, 0.9],
    [0.5, 0.2, 0.7],
  ],
)
function run(old, mode) {
  const g = new T.Group(),
    model = T.SkeletonUtils.clone(scene),
    box = new T.Box3().setFromObject(model)
  g.scale.setScalar(3.4 / (box.max.z - box.min.z))
  model.position.y = -box.min.y
  g.add(model)
  const rig = !old && crocMotion(T, g, clips),
    mix = new T.AnimationMixer(model)
  const base = mix.clipAction(clips[mode === 'idle' ? 'croc_idle' : 'croc_walk'])
  if (old) base.play()
  const { names, vertex, bones, bone, skin } = probe({ g })
  const feet = ['frontL', 'frontR', 'rearL', 'rearR'].map((s) => {
    const re = new RegExp('^' + s.slice(0, -1) + '(Foot|Toe|Horselink).*' + s.at(-1) + '$')
    return names.flatMap((n, i) => (re.test(n) ? [i] : []))
  })
  const joints = bones.filter((b) => /^(front|rear)(Upr|Lwr|Horselink)/.test(b.name))
  const trunk = [bone('hips'), bone('chest')]
  const ticks = [0, 0, 0, 0],
    down = []
  let peak = 0,
    flip = 0,
    prevSign,
    slip = 0,
    air = 0,
    tap = 0,
    turn = 0,
    deep = 0,
    jolt = 0,
    prev,
    q,
    last,
    prior,
    steps = 0
  const floor = (x, z) =>
    mode === 'slope'
      ? 0.1 * z
      : mode === 'bank'
        ? -0.135 * z
        : mode === 'shore'
          ? -Math.max(0, Math.min(0.66, z * 0.25, (11 - z) * 0.25))
          : 0
  const dt = 1 / 60
  let water = 0
  const actor = { sp: 'croc', croc: rig, g, X: 600, Y: 550 }
  if (rig) rig.floor = floor
  const apply = pose(() => water)
  const chains = joints.filter((b) => b.name.includes('Horselink'))
  assert.equal(chains.length, 4)
  assert.ok(feet.every((pad) => pad.length > 10))
  for (let i = 0; i <= (mode === 'shore' ? 420 : 240); i++) {
    const t = i * dt
    const speed = { walk: 0.4315, trot: 1.16, slope: 0.6, water: 0.64, bank: 1.05, turn: 0, quick: 0 }[mode] || 0
    const w = mode === 'turn' ? 0.65 : mode === 'quick' ? 1.55 : 0
    water =
      mode === 'shore'
        ? -0.015
        : mode === 'bank'
          ? 0
          : mode === 'water'
            ? 0.8 * Math.sin((Math.PI * t) / 4) ** 2
            : mode === 'croc_lunge'
              ? 0.85
              : 0
    const action =
      mode === 'shore' && t >= 2.4 && t < 4.45
        ? 'croc_lunge'
        : mode in bites || ['light', 'heavy', 'dead'].includes(mode)
          ? mode
          : ''
    g.rotation.y = mode === 'reverse' ? (t < 1.5 ? 0.65 * t : 0.975 - 1.55 * (Math.min(t, 3) - 1.5)) : w * t
    g.position.z =
      mode === 'shore'
        ? t + 4 * Math.max(0, Math.min(1, (t - 3.2) / 0.35))
        : mode === 'change'
          ? 0.4315 * t + 0.7285 * Math.max(0, t - 1.5) - 1.16 * Math.max(0, t - 3)
          : speed * t
    g.position.y = floor(0, g.position.z)
    if (old) {
      base.timeScale = mode === 'turn' ? 0.3 : 1
      if (mode === 'slope') g.rotation.x = -Math.atan(0.1) * (1 - Math.exp(-10 * t))
      mix.update(dt)
      g.updateMatrixWorld(true)
    } else {
      let c
      if (action in bites) {
        const { wind, strike, recover } = bites[action]
        const at = mode === 'shore' ? t - 2.4 : t
        if (at < wind + strike + recover)
          c = {
            mv: action,
            st: at < wind ? 'wind' : at < wind + strike ? 'strike' : 'recover',
            t: at < wind ? at : at < wind + strike ? at - wind : at - wind - strike,
          }
      } else if (action) c = { st: action === 'dead' ? 'dead' : 'stag', t, stagD: action === 'heavy' ? 0.5 : 0.25 }
      actor.cb = c
      apply(actor, dt)
      if (action in bites && Math.abs(t - bites[action].wind) < 0.001)
        assert.ok(skin.morphTargetInfluences[0] > 0.75)
      if (action in bites && Math.abs(t - bites[action].wind - bites[action].strike) < 0.001)
        assert.equal(skin.morphTargetInfluences[0], 0)
      if (mode === 'dead' && t > 2.2) assert.equal(skin.visible, false)
    }
    const at = (b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld)
    const sign = chains.map((end) => {
      const a = at(end.parent.parent),
        b = at(end.parent),
        e = at(end)
      return b
        .clone()
        .sub(a)
        .normalize()
        .cross(e.sub(b).normalize())
        .dot(new T.Vector3(Math.cos(g.rotation.y), 0, -Math.sin(g.rotation.y)))
    })
    if (i)
      sign.forEach((v, index) => {
        if (v * prevSign[index] < 0 && Math.min(Math.abs(v), Math.abs(prevSign[index])) > 0.12) flip++
      })
    prevSign = sign
    const f = feet.map((pad) =>
      pad.map((n) => {
        const p = vertex(n)
        p.y -= floor(p.x, p.z)
        return p
      }),
    )
    const low = f.map((p) => Math.min(...p.map((v) => v.y)))
    const h = trunk.map((b) => b.matrixWorld.elements[13])
    const active = water - g.position.y < 0.3
    if (i > 0) joints.forEach((b, k) => (turn = Math.max(turn, (b.quaternion.angleTo(q[k]) * 180) / Math.PI)))
    if (i > 1 && active) {
      jolt = Math.max(jolt, ...h.map((v, k) => Math.abs(v - 2 * last[k] + prior[k])))
      if (Math.min(...low) > 0.012) air++
      deep = Math.min(deep, ...low)
      f.forEach((pad, k) => {
        const on = low[k] < 0.012
        if (down[k] !== on) {
          if (i > 6 && ticks[k] < 4) tap++
          ticks[k] = 0
          if (on) steps++
        }
        down[k] = on
        ticks[k]++
        let n = 0,
          sum = 0
        pad.forEach((v, a) => {
          const u = prev[k][a]
          if (v.y < 0.012 && u.y < 0.012) {
            const ds = Math.hypot(u.x - v.x, u.z - v.z)
            sum += ds
            peak = Math.max(peak, ds)
            n++
          }
        })
        if (n > 3) slip = Math.max(slip, sum / n)
      })
    }
    prev = f
    q = joints.map((b) => b.quaternion.clone())
    prior = last
    last = h
  }
  return [slip * 1000, air, tap, turn, deep * 1000, jolt * 1000, steps, peak * 1000, flip].map((x) => +x.toFixed(2))
}
console.log('60 Hz｜滑移毫米、無支撐格、急點地、轉角度、最低毫米、胸髖二階差毫米、落腳數、單點滑移毫米、反折')
for (const mode of [
  'idle',
  'walk',
  'trot',
  'turn',
  'quick',
  'reverse',
  'change',
  'slope',
  'bank',
  'shore',
  'water',
  'light',
  'heavy',
  'croc_snap',
  'croc_lunge',
  'dead',
]) {
  const old = ['idle', 'walk', 'turn', 'slope'].includes(mode) ? run(true, mode) : null
  const result = run(false, mode)
  console.log(mode, old?.join(' ') || '', '→', result.join(' '))
  if (result[0] > 10 || result[1] || result[2] || result[3] > 35 || result[5] > 20 || result[7] > 10 || result[8])
    process.exitCode = 1
}
