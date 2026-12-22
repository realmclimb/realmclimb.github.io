import { smoothClip } from './curve.mjs'
// 12-21 岩羊動作：烤片段（dev/animation/ibex_bake.mjs）與測試（dev/test/mob/ibex.test.mjs）共用的量測工具。
// 遊戲不載入這支（片段已在離線烤好、貼好地，遊戲只照名字播放）。
//
// 做法照野鹿 deer.mjs：用 three r128 對遊戲模型 g/ibex（減面後 8,000 面）逐格蒙皮，量「最低頂點離地多少」，
// 再改 root.position 的高度把蹄子放回地面。差別是野鹿在遊戲裡套表，岩羊直接烤進 c/ibex.json、c/ibex_combat.json。
//
// 換片段：把新的 Meshy 動作檔加進 MESHY_SRC（或用 --meshy 指定），在 BAKE 加一行（名稱、貼地方式），
//   重跑 node dev/animation/ibex_bake.mjs，再改 combat.js 的 MOBCB.ibex 對照表（idle／walk／trot／run／alert／death）。

// 片段來源：Meshy 動作檔（同一副 42 根骨，只讀）與 12-02 動作實驗室烤好的片段
export const MESHY_SRC = [
  '/mnt/user-data/uploads/Meshy_AI_Ironfang_Boar_20261126_animate__1_.glb', // 12-21 製作人補的岩羊動作（檔名寫野豬，核對過是同一隻）
  '/home/claude/x/a/岩羊_ibex_多動畫.glb', // 原檔（fawn_idle02、fawn_walk01、fawn_run01、fawn_run02）
]
export const LAB_SRC = '/home/claude/gtest/assets/meshy/ibex_clips.json'
export const JSON_SRC = '/home/claude/fixwork/beast/ibex_new2.json' // 12-22 製作人補的嗅聞（已修成低到腿前就停）與豹畏縮

// 貼地方式：
//   stand＝四蹄一直有支撐（站、走、受擊、頂角）：每一格都把最低點放回地面
//   gait ＝有騰空的跑步（照野鹿 Sprint）：只把陷進地面的格抬回地面，騰空的格保留；水平根位移去掉（移動由遊戲決定）
//   lie  ＝倒地：每一格最低點放回地面（倒下後身體貼地、不陷進地裡）
// out：c/ibex.json（移動、警戒、死亡）或 c/ibex_combat.json（招式、受擊、實驗室倒地）
export const BAKE = {
  I_fawn_idle: { src: 'fawn_idle', ground: 'stand', out: 'ibex' },
  I_fawn_idle02: { src: 'fawn_idle02', ground: 'stand', out: 'ibex' },
  I_fawn_walk02: { src: 'fawn_walk02', ground: 'stand', out: 'ibex', loop: 1 },
  I_horse_Canter: { src: 'horse_Canter', ground: 'gait', out: 'ibex', loop: 1 },
  I_horse_Sprint: { src: 'horse_Sprint', ground: 'gait', out: 'ibex', loop: 1 },
  I_cattle_alert: { src: 'cattle_alert', ground: 'stand', out: 'ibex' },
  I_cattle_dead: { src: 'cattle_dead', ground: 'lie', out: 'ibex' },
  ibex_graze: { by: 'deer_bake', ground: 'stand', out: 'ibex' }, // 前蹄要另外踩回地面，由 deer_bake.mjs 烤
  ibex_hit1: { lab: 'hit1', ground: 'stand', out: 'ibex_combat' },
  ibex_cower: { json: 'I_leopard_sesuo', ground: 'stand', out: 'ibex_combat' },
  ibex_butt1: { lab: 'butt1', ground: 'stand', out: 'ibex_combat' },
  ibex_ram: { lab: 'ram', ground: 'gait', out: 'ibex_combat', seg: 'ibex_ram' },
  ibex_deathL: { lab: 'deathL', ground: 'lie', out: 'ibex_combat' },
  ibex_deathR: { lab: 'deathR', ground: 'lie', out: 'ibex_combat' },
}
// 只量不烤（給 Astra 的交接用）：舊的與沒用上的片段
export const SURVEY = ['fawn_idle01', 'fawn_walk01', 'fawn_run01', 'fawn_run02', 'horse_Canter_Left', 'horse_Canter_Right', 'horse_Sprint_Left', 'horse_Sprint_Right', 'horse_Jump_Canter', 'horse_Jump_Sprint', 'horse_Jump_Walk']

// 實驗室招式片段的段落（舊專案 gtest/js/meshy08.js 的 SEG：預備／出招／收招，秒）→ 遊戲招式時間（MOBCB.ibex.moves）
// 烤的時候把每段伸縮到遊戲的秒數，遊戲從 off 秒開始以 1 倍速播放就對得上。頂角原本就和遊戲一樣長，不用伸縮。
export const SEG = {
  ibex_ram: { off: 0.2, from: [0.2, 1.0, 2.3, 3.9], to: [0.8, 0.5, 1.1] },
}

export const LEN = 1.5 // SPEC.ibex.len：地圖上的身長（公尺）

// ---------- glb／gltf 讀取 ----------
const TYPES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const ARR = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
export function parseGlb(buf) {
  const len = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'))
  const binStart = 20 + len + 8
  const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + len))
  return { json, buffers: [bin] }
}
// buffers[i]：已解好的 Buffer（meshopt 壓縮的 bufferView 用 decoder 解開）
export function accessor(g, i, decoder) {
  const a = g.json.accessors[i],
    bv = g.json.bufferViews[a.bufferView],
    n = TYPES[a.type],
    C = ARR[a.componentType]
  const ext = bv.extensions?.EXT_meshopt_compression
  let bytes, stride
  if (ext) {
    const src = g.buffers[ext.buffer].subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength)
    bytes = new Uint8Array(ext.count * ext.byteStride)
    decoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride, new Uint8Array(src), ext.mode, ext.filter || 'NONE')
    stride = ext.byteStride
  } else {
    const b = g.buffers[bv.buffer]
    bytes = new Uint8Array(b.buffer, b.byteOffset + (bv.byteOffset || 0), bv.byteLength)
    stride = bv.byteStride || n * C.BYTES_PER_ELEMENT
  }
  const out = new Float32Array(a.count * n),
    off = a.byteOffset || 0,
    dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType]
  const norm = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1
  for (let i2 = 0; i2 < a.count; i2++)
    for (let k = 0; k < n; k++) {
      const v = dv[get](off + i2 * stride + k * C.BYTES_PER_ELEMENT, true)
      out[i2 * n + k] = a.normalized ? Math.max(v / norm, -1) : v
    }
  return out
}

// 同 three r128 GLTFLoader（PropertyBinding.sanitizeNodeName）：節點名稱去掉 . : / [ ]、空白換底線。
// 遊戲裡骨頭叫 rearToeR、earR_01，片段軌道名稱要用這個名字才綁得上（實驗室片段本來就是）。
export const boneName = (n) => String(n || '').replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '')

// 片段一定要有各自的 uuid：r128 的 AnimationClip.parse 直接拿 json.uuid，AnimationMixer.clipAction 用 uuid 分辨片段，
// 沒有 uuid 的片段全部會被當成同一段（走路、待機、警戒都播第一段）。依名稱算固定值，重烤不會變。
export function clipId(name) {
  let h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b]
  for (const ch of String(name))
    h = h.map((x, i) => Math.imul(x ^ (ch.codePointAt(0) + i * 131), 16777619) >>> 0)
  const hex = h.map((x) => x.toString(16).padStart(8, '0')).join('').toUpperCase()
  return [hex.slice(0, 8), hex.slice(8, 12), '4' + hex.slice(13, 16), '8' + hex.slice(17, 20), hex.slice(20, 32)].join('-')
}

// ---------- 把 Meshy 動作轉成 three 的 AnimationClip JSON ----------
// 去掉縮放軌（同野鹿）；非 root 骨頭的位移軌若整段等於靜止姿勢就拿掉（檔案小一半）
export function meshyClip(g, anim, name) {
  const nodes = g.json.nodes,
    tracks = []
  for (const ch of anim.channels) {
    const s = anim.samplers[ch.sampler],
      node = nodes[ch.target.node],
      path = ch.target.path
    if (path === 'scale') continue
    const times = Array.from(accessor(g, s.input)),
      values = Array.from(accessor(g, s.output))
    if (path === 'translation' && node.name !== 'root') {
      const r = node.translation || [0, 0, 0]
      if (values.every((v, i) => Math.abs(v - r[i % 3]) < 1e-4)) continue
    }
    tracks.push({ name: boneName(node.name) + (path === 'rotation' ? '.quaternion' : '.position'), times, values, type: path === 'rotation' ? 'quaternion' : 'vector' })
  }
  const duration = Math.max(...tracks.map((t) => t.times.at(-1)))
  return { name, duration, tracks, uuid: clipId(name), blendMode: 2500 }
}

// ---------- 遊戲模型（g/ibex）→ three 的蒙皮網格 ----------
export function gameModel(THREE, g, decoder) {
  const J = g.json,
    prim = J.meshes[0].primitives[0],
    at = prim.attributes
  const pos = accessor(g, at.POSITION, decoder),
    jt = accessor(g, at.JOINTS_0, decoder),
    wt = accessor(g, at.WEIGHTS_0, decoder)
  for (let i = 0; i < wt.length; i += 4) {
    const s = wt[i] + wt[i + 1] + wt[i + 2] + wt[i + 3] || 1
    for (let k = 0; k < 4; k++) wt[i + k] /= s
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(jt), 4))
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4))
  const objs = J.nodes.map((n, i) => {
    const o = J.skins[0].joints.includes(i) ? new THREE.Bone() : new THREE.Object3D()
    o.name = boneName(n.name)
    if (n.translation) o.position.fromArray(n.translation)
    if (n.rotation) o.quaternion.fromArray(n.rotation)
    if (n.scale) o.scale.fromArray(n.scale)
    return o
  })
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => objs[i].add(objs[c])))
  const scene = new THREE.Group()
  const meshNode = J.nodes.findIndex((n) => n.mesh !== undefined)
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial())
  for (const i of J.scenes[J.scene || 0].nodes) if (i !== meshNode) scene.add(objs[i])
  scene.add(mesh)
  const ibm = accessor(g, J.skins[0].inverseBindMatrices, decoder)
  const bones = J.skins[0].joints.map((i) => objs[i])
  const inv = bones.map((_, k) => new THREE.Matrix4().fromArray(ibm, k * 16))
  scene.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4())
  geo.computeBoundingBox()
  const bb = geo.boundingBox,
    size = new THREE.Vector3()
  bb.getSize(size)
  // 同 index.html prepModel：k＝身長 ÷ 水平最長邊；地面＝靜止網格最低點
  const rest = objs.map((o) => [o, o.position.clone(), o.quaternion.clone(), o.scale.clone()])
  const reset = () => {
    for (const [o, p, q, s] of rest) {
      o.position.copy(p)
      o.quaternion.copy(q)
      o.scale.copy(s)
    }
  }
  return { scene, mesh, bones, reset, k: LEN / Math.max(size.x, size.z), floor: bb.min.y }
}

// 逐格量：回傳每格 { low：最低點離地（毫米，遊戲大小）, feet：各蹄最低點 }
// 四蹄：前腳 frontHorselink、後腳 rearHorselink 以下（含蹄）的骨頭；每個頂點歸到權重最大的骨頭
const FEET = ['frontHorselinkL', 'frontHorselinkR', 'rearHorselinkL', 'rearHorselinkR']
export function prepFeet(model) {
  const geo = model.mesh.geometry,
    si = geo.attributes.skinIndex.array,
    sw = geo.attributes.skinWeight.array,
    n = geo.attributes.position.count
  const foot = model.bones.map((b) => {
    for (let o = b; o; o = o.parent) {
      const f = FEET.indexOf(o.name)
      if (f >= 0) return f
    }
    return -1
  })
  const own = new Int8Array(n).fill(-1)
  for (let v = 0; v < n; v++) {
    let best = 0
    for (let k = 1; k < 4; k++) if (sw[v * 4 + k] > sw[v * 4 + best]) best = k
    own[v] = foot[si[v * 4 + best]]
  }
  return own
}
export function measure(THREE, model, clipJSON, step = null) {
  // 量遊戲真正播的樣子：載入時會改成平滑曲線（curve.mjs）
  const clip = smoothClip(THREE, THREE.AnimationClip.parse(clipJSON))
  // 每條軌道都要綁得上骨頭，不然量到的是靜止姿勢
  for (const t of clip.tracks) if (!model.scene.getObjectByName(t.name.slice(0, t.name.lastIndexOf('.')))) throw new Error(clip.name + ' 綁不上 ' + t.name)
  model.reset()
  const mixer = new THREE.AnimationMixer(model.scene)
  const act = mixer.clipAction(clip)
  act.play()
  const root = clipJSON.tracks.find((t) => t.name === 'root.position')
  const times = step ? Array.from({ length: Math.floor(clip.duration / step) + 1 }, (_, i) => i * step) : root.times
  const own = model.own || (model.own = prepFeet(model))
  const v = new THREE.Vector3(),
    n = model.mesh.geometry.attributes.position.count,
    s = model.k * 1000
  const out = []
  for (const t of times) {
    mixer.setTime(Math.min(t, clip.duration - 1e-6))
    model.scene.updateMatrixWorld(true)
    let low = Infinity
    const feet = [Infinity, Infinity, Infinity, Infinity],
      fz = [0, 0, 0, 0]
    for (let i = 0; i < n; i++) {
      model.mesh.boneTransform(i, v)
      if (v.y < low) low = v.y
      const f = own[i]
      if (f >= 0 && v.y < feet[f]) {
        feet[f] = v.y
        fz[f] = v.z
      }
    }
    const row = { t, low: (low - model.floor) * s, feet: feet.map((y) => (y - model.floor) * s), fz: fz.map((z) => z * model.k) }
    out.push(row)
  }
  act.stop()
  mixer.uncacheRoot(model.scene)
  model.reset()
  return out
}
