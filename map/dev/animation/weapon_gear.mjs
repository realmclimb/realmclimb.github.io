import { shieldScale } from './weapon_dimensions.mjs'
import { STAFF, crown } from './weapon_staff.mjs'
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
  st: [['ST1', 1.2 / 1.9, -0.002, -0.054, -0.018, 1]],
}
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
  return gl.scene.children[0]
}
async function make(T, kind) {
  const templates = await Promise.all(
    models[kind].map(async ([id, scale, x, y, z, turn], i) => {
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
      if (id === 'ST1') handle(T, group, 0.02, -0.126, 0.187)
      if (id === 'BOW1') {
        handle(T, group, 0.02, -0.079, 0.088, true)
        const line = new T.Mesh(
          new T.CylinderGeometry(0.0015, 0.0015, 1.756 * scale, 6),
          new T.MeshStandardMaterial({ color: 0xd9c5a0 }),
        )
        line.position.z = -0.322 * scale
        group.add(line)
      }
      if (id === 'SH1') {
        // 盾心握把與盾面共用一個局部座標。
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
        const grip = new T.Mesh(
          new T.CylinderGeometry(0.016, 0.016, 0.196, 12),
          new T.MeshStandardMaterial({ color: 0x572e19 }),
        )
        grip.position.z = -0.0635
        group.add(grip)
        for (const y of [-0.09, 0.09]) {
          const pin = new T.Mesh(
            new T.CylinderGeometry(0.013, 0.013, 0.08, 10),
            new T.MeshStandardMaterial({ color: 0xb88e5b, metalness: 0.5 }),
          )
          pin.rotation.x = Math.PI / 2
          pin.position.set(0, y, -0.03)
          group.add(pin)
        }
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
        if (id === 'ST1') crown(T, socket, mesh)
        group.remove(offset)
      }
      return group
    }),
  )
  return templates
}
export function assets(T, kind, sex) {
  const name = kind + sex,
    info = tracks[name]
  return cached(name, async () => {
    const [objects, raw] = await Promise.all([
      cached(kind, () => make(T, kind)),
      read('../weapons/' + name + '.bin?v=' + info.v).then((r) => r.arrayBuffer()),
    ])
    const width = 34 + 7 * objects.length
    const data = Float32Array.from(new Int16Array(raw), (v) => v / 16000)
    const size = Math.max(...Object.values(info.ranges).map(([from, n]) => from + n + 1))
    // 手臂與武器的資料後面接著腰腿的資料（只有站姿與跑步前傾有）
    const tail = info.body ? Math.max(...Object.values(info.body).map(([from, n]) => from + n + 1)) * BODY_WIDTH : 0
    if (data.length !== size * width + tail) throw Error('動作資料長度不符')
    return { objects, data, width, ...info, body: info.body && { at: size * width, ranges: info.body } }
  })
}
