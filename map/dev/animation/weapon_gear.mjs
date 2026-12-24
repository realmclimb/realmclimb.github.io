import { shieldScale } from './weapon_dimensions.mjs'
import { HANG, STAFF } from './weapon_staff.mjs'
import { straps } from './weapon_strap.mjs'
import { arrow, bowstring } from './weapon_bow.mjs'
import { guardSpace, handle } from './weapon_grip.mjs'
import { BODY_WIDTH } from './weapon_play.mjs'
import { tracks } from './weapon_tracks.mjs'

// 握把原點和長軸沿用兩個演練台。TW1 與正式地圖同名，絕不能共用地址。
const models = {
  gs: [['GS1', 1.7 / 1.9, 0, 0.618, 0, -1]],
  sh: [
    ['SW1', 0.497, 0, -0.58, 0, 1],
    ['SH1', null, -0.2, 0, -0.248, 0],
  ],
  tw: [
    ['TW1', 0.58 / 1.9, -0.036, -0.716, 0, 1],
    ['TW1', 0.58 / 1.9, -0.036, -0.716, 0, 1],
  ],
  bo: [
    ['BOW1', 1.15 / 1.9, -0.148, 0, 0, 0],
    ['QV1', 0.6 / 1.9, 0, 0, 0, 0],
  ],
  // 全長 1.37 公尺，杖尾到握點 0.566 公尺，和動作資料用的 STAFF 同一組數字
  st: [['STA', STAFF.length / 1.9, 0, STAFF.foot * (1.9 / STAFF.length) - 0.95, 0, 1]],
}
// 法杖三階：基礎漂流木、進階鐵燈籠、高階水晶矛尖。姿勢與握點共用，只換模型
export const STAFFS = ['STA', 'ST2', 'ST3']
// 款式由每個角色自己帶著（weapon_trial.mjs 的 grade），這裡不留全域狀態。不認得的一律當漂流木
export const staffGrade = (n) => (Number.isInteger(n) && STAFFS[n] ? n : 0)
const cache = new Map()
function cached(key, load) {
  if (!cache.has(key))
    cache.set(
      key,
      load().catch((e) => {
        cache.delete(key)
        throw e
      }),
    )
  return cache.get(key)
}
async function read(path) {
  const r = await fetch(new URL(path, import.meta.url))
  if (!r.ok) throw Error(path)
  return r
}
async function model(T, id) {
  const dir = id === 'SW1' ? '../../m/' : '../weapons/'
  const doc = await (await read(id === 'SW1' ? '../../m/SW1.json' : '../weapons/m/' + id + '.json')).text()
  const loader = new T.GLTFLoader().setMeshoptDecoder(window.MeshoptDecoder)
  const gl = await new Promise((ok, fail) =>
    loader.parse(doc, new URL(dir, import.meta.url).href, ok, fail),
  )
  return id === 'ST3' ? join(T, gl.scene) : gl.scene.children[0]
}
// 有布條、羽毛這類獨立零件的模型併成一個網格，一次畫完
function join(T, root) {
  const parts = []
  root.updateMatrixWorld(true)
  root.traverse((o) => o.isMesh && parts.push(o))
  if (parts.length === 1) return parts[0]
  let count = 0, faces = 0
  for (const p of parts) { count += p.geometry.attributes.position.count; faces += p.geometry.index.count }
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2), idx = new Uint32Array(faces), v = new T.Vector3(), m = new T.Matrix3()
  let at = 0, i0 = 0
  for (const p of parts) {
    const g = p.geometry, { position: a, normal: b, uv: c } = g.attributes
    m.getNormalMatrix(p.matrixWorld)
    // 貼圖座標存成 0～65535 的整數，直接讀不會換回 0～1
    const k = c.normalized ? (c.array instanceof Uint16Array ? 65535 : c.array instanceof Uint8Array ? 255 : 1) : 1
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(p.matrixWorld).toArray(pos, (at + i) * 3)
      v.fromBufferAttribute(b, i).applyMatrix3(m).normalize().toArray(nor, (at + i) * 3)
      uv[(at + i) * 2] = c.getX(i) / k; uv[(at + i) * 2 + 1] = c.getY(i) / k
    }
    if (p !== parts[0]) { // 布條、羽毛
      let top = -Infinity
      for (let i = at; i < at + a.count; i++) top = Math.max(top, pos[3 * i + 1])
      for (let i = at; i < at + a.count; i++) { pos[3 * i + 1] = top - (top - pos[3 * i + 1]) * HANG; v.fromArray(nor, 3 * i); v.y /= HANG; v.normalize().toArray(nor, 3 * i) }
    }
    for (let i = 0; i < g.index.count; i++) idx[i0 + i] = g.index.getX(i) + at
    at += a.count; i0 += g.index.count
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(new T.BufferAttribute(idx, 1))
  return new T.Mesh(g, parts[0].material)
}
async function make(T, kind, grade) {
  const templates = await Promise.all(
    models[kind].map(async ([base, scale, x, y, z, turn], i) => {
      const id = kind === 'st' ? STAFFS[grade] : base
      const mesh = (await cached(id, () => model(T, id))).clone()
      const group = new T.Group(),
        offset = new T.Group()
      offset.scale.setScalar(id === 'SH1' ? shieldScale(mesh) : scale)
      if (id === 'TW1' && i) offset.scale.x *= -1
      offset.rotation.x = (turn * Math.PI) / 2
      if (id === 'BOW1') offset.rotation.y = Math.PI / 2
      mesh.position.sub(new T.Vector3(x, y, z))
      mesh.castShadow = true
      group.add(offset)
      offset.add(mesh)
      if (id === 'GS1' || id === 'TW1') guardSpace(T, group, id === 'GS1')
      if (kind === 'st') handle(T, group, 0.02, -0.126, 0.36) // 雙手握時左手在上段
      if (id === 'SW1') handle(T, group, 0.02, -0.098, 0.062) // 原柄半徑 3～3.9 公分，手指會陷進去
      if (id === 'BOW1') {
        handle(T, group, 0.02, -0.079, 0.088, true)
        group.add(bowstring(T))
      }
      if (id === 'SH1') {
        // 盾背壓平，皮件與盾面共用一個局部座標。
        mesh.updateMatrix()
        const inv = mesh.matrix.clone().invert(),
          p = new T.Vector3()
        mesh.geometry = mesh.geometry.clone()
        const attr = mesh.geometry.attributes.position
        for (let j = 0; j < attr.count; j++) {
          p.fromBufferAttribute(attr, j).applyMatrix4(mesh.matrix)
          if (p.z < 0.212) p.z = 0.212 + (p.z - 0.212) * 0.11
          p.z -= 0.215
          p.applyMatrix4(inv)
          attr.setXYZ(j, p.x, p.y, p.z)
        }
        mesh.position.x -= 0.2
        group.add(straps(T))
      }
      // 刀光、附魔與蓄力取樣一律使用局部 +Y。僅附加座標，不更換判定用的劍。
      if (!i || kind === 'tw') {
        const socket = new T.Group()
        socket.name = 'weaponFX'
        if (kind !== 'bo') socket.rotation.x = Math.PI / 2
        socket.userData.baseY = { gs: 0.21, sh: 0.15, tw: 0.07, st: 0.12, bo: 0.07 }[kind]
        socket.userData.tipY = { gs: 1.4, sh: 0.76, tw: 0.5, st: STAFF.tip, bo: 0.54 }[kind]
        // 附魔特效也會讀第一個子網格的輪廓。掛同一份模型，不重畫第二把。
        group.add(socket)
        socket.attach(mesh)
        group.remove(offset)
      }
      return group
    }),
  )
  if (kind === 'bo') templates.push(arrow(T))
  return templates
}
// 姿勢三款法杖共用：依類別、體型、版本只解一次
const poses = (name, v) => cached('pose:' + name + ':' + v, async () => Float32Array.from(new Int16Array(await (await read('../weapons/' + name + '.bin?v=' + v)).arrayBuffer()), (x) => x / 16000))
export function assets(T, kind, sex, style = 0) {
  const name = kind + sex,
    info = tracks[name],
    grade = kind === 'st' ? staffGrade(style) : ''
  return cached(name + grade, async () => {
    const [objects, data] = await Promise.all([cached(kind + grade, () => make(T, kind, grade)), poses(name, info.v)])
    const width = 34 + 7 * objects.length
    const size = Math.max(...Object.values(info.ranges).map(([from, n]) => from + n + 1))
    // 手臂與武器的資料後面接著腰腿的資料（只有站姿與跑步前傾有）
    const tail = info.body ? Math.max(...Object.values(info.body).map(([from, n]) => from + n + 1)) * BODY_WIDTH : 0
    if (data.length !== size * width + tail) throw Error('動作資料長度不符')
    return { objects, data, width, ...info, body: info.body && { at: size * width, ranges: info.body } }
  })
}
