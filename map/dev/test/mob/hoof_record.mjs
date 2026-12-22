// 近景真骨架與蒙皮，在同一版戰鬥舞台比較三套播放器。單位為公尺。
import fs from 'node:fs'
import { resolve } from 'node:path'
const [out, sp, variant = 'hit'] = process.argv.slice(2)
const path = resolve('map'),
  raw = JSON.parse(fs.readFileSync(path + '/g/' + sp + '.json'))
const {
  stage,
  THREE: T,
  probe,
} = await import(process.env.STAGE ? resolve(process.env.STAGE) : './stage.mjs')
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
const grade = Math.tan((Number(process.env.GRADE || 0) * Math.PI) / 180)
const S = await stage({ ground: (_, z) => -grade * z })
if (process.env.PLAYER)
  S.env.motion = (await import(resolve(process.env.PLAYER, 'motion_v2.mjs'))).motionV2(T)
const m = await S.spawn(sp),
  p = probe(m, S.ground)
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
  mats = new Float32Array(bones.length * 16)
const logic = [],
  slip = []
const aim = (d) => {
  S.P.X = m.X + Math.sin(m.head) * d
  S.P.Y = m.Y + Math.cos(m.head) * d
}
const fps = +(process.env.FPS || 60)
let prev = ''
function tick(tag) {
  S.tick(1 / fps)
  const name = tag || c.mv + '_' + c.st
  if (prev !== name) console.log(rows.length, name, c.anim, m.Y, S.hits.length)
  prev = name
  bones.forEach((b, i) => b.matrixWorld.toArray(mats, i * 16))
  fs.writeSync(fd, mats)
  const r = p.read(1 / fps)
  const slide = r.slip.map((v) => (v * 1000) / fps)
  slip.push([name, slide, r.feet])
  rows.push([name, ...m.g.position.toArray(), m.head, c.t, c.st, c.mv, []])
  logic.push([m.X, m.Y, m.y, m.head, c.t, c.st, c.mv, c.hitDone, S.hits.length, c.hp])
}
const deer = sp === 'deer'
S.env.window.RC_SAFE = true
for (let i = 0; i < 30; i++) {
  aim(5)
  tick('stand')
}
S.env.window.RC_SAFE = false
for (const [mv, M] of Object.entries(c.moves)) {
  const line = M.shape === 'line'
  Object.assign(c, { agg: true, st: 'chase', cd: 99, t: 0, show: null, flee: false })
  for (let j = 0; j < (line ? 36 : 24); j++) {
    aim(line ? 8 : 3.5)
    tick('ready')
  }
  aim(line ? (variant === 'miss' ? 15 : variant === 'close' ? 4 : deer ? 7.8 : 10.5) : M.behind ? -1.9 : 1.95)
  S.start(m, mv)
  for (let j = 0; j < fps * 4 && ['wind', 'strike', 'recover'].includes(c.st); j++) tick()
  Object.assign(c, { st: 'chase', t: 0, cd: 99, agg: true })
  if (process.env.STRIDES) {
    const speed = line ? 6 : 1
    m.net = {
      seen: true,
      follow: true,
      view(o, dt) {
        o.Y += dt * speed
        o.v1 = speed
      },
    }
    S.mobAnim(m, line ? c.run : c.walk)
  }
  for (let j = 0; j < 36; j++) {
    aim(7)
    tick('exit')
  }
  delete m.net
}
fs.closeSync(fd)
for (const [key, a] of Object.entries({ jsn: rows, logic, slip }))
  fs.writeFileSync(out + '.' + key, JSON.stringify(a))
