import { decodeView } from './mesh_workers.mjs'
import { normalBatches } from './detail.mjs'

// web_model 的近景檔只含一個等比縮放的量化節點。沿用既有的樹根定位、
// 建物矩陣與實例緩衝，只把頂點換到它們的局部空間。兩級共用一套 2K 貼圖。
const originals = new Set(['TAc', 'FRc', 'SBc', 'HTc', 'A08n', 'A09n', 'A21An', 'A21Bn', 'A21Cn'])

// 計時器作為舊版瀏覽器的後備，背景頁也能完成，不佔住載入名額。
const resume = () => globalThis.scheduler?.yield?.() ?? new Promise(resolve=>setTimeout(resolve,0))

export async function decodeNear(T, doc, bytes, basis) {
  const node = doc.nodes[0],
    [p, n, uv, idx] = doc.accessors
  const [vp, vn, vt, vi] = doc.bufferViews
  if (
    bytes.byteLength !== doc.buffers[0].byteLength ||
    doc.nodes.length !== 1 ||
    p.componentType !== 5122 ||
    p.normalized ||
    vp.byteStride !== 8 ||
    n.componentType !== 5120 ||
    !n.normalized ||
    vn.byteStride !== 4 ||
    uv.componentType !== 5123 ||
    !uv.normalized ||
    vt.byteStride !== 4 ||
    idx.componentType !== 5125 ||
    p.count !== n.count ||
    p.count !== uv.count ||
    node.rotation ||
    !node.scale.every((v) => v === node.scale[0])
  )
    throw Error('近景模型格式不符')
  // 四個區塊各自解碼。保留法線、UV 和索引時不會連帶保留已展開的位置原始資料。
  const compressed = !!vp.extensions?.EXT_meshopt_compression
  let views
  if (compressed) {
    const decoder = globalThis.MeshoptDecoder
    if (!decoder?.supported) throw Error('近景缺少 meshopt 解碼器')
    await decoder.ready
    views = await Promise.all(
      doc.bufferViews.map((v, i) => {
        const ext = v.extensions?.EXT_meshopt_compression
        const stride = i === 0 ? 8 : 4
        if (
          !ext ||
          ext.buffer !== 0 ||
          ext.mode !== (i === 3 ? 'INDICES' : 'ATTRIBUTES') ||
          ext.byteStride !== stride ||
          ext.count !== doc.accessors[i].count ||
          v.byteLength !== stride * ext.count ||
          v.byteLength > 32 * 1024 * 1024 ||
          ext.byteOffset < 0 ||
          ext.byteLength <= 0 ||
          ext.byteOffset + ext.byteLength > bytes.byteLength
        )
          throw Error('近景壓縮區塊不符')
        return decodeView(decoder, bytes, ext)
      }),
    )
  }
  const matrix = new T.Matrix4()
    .makeScale(...node.scale)
    .setPosition(...node.translation)
    .premultiply(basis)
  const v = new T.Vector3(),
    pos = new Float32Array(p.count * 3)
  const raw = new Int16Array(views?.[0] ?? bytes, compressed ? 0 : vp.byteOffset, p.count * 4)
  const normals = new Int8Array(views?.[1] ?? bytes, compressed ? 0 : vn.byteOffset, n.count * 4)
  let missing = false
  // 分段讓出主執行緒。法線、UV 與索引直接使用原量化緩衝，不展成浮點複本。
  for (let i = 0; i < p.count; i++) {
    if (i && !(i % 16384)) await resume()
    if (!(normals[4 * i] | normals[4 * i + 1] | normals[4 * i + 2])) missing = true
    v.fromArray(raw, i * 4)
      .applyMatrix4(matrix)
      .toArray(pos, i * 3)
  }
  const packed = new T.InterleavedBuffer(normals, 4)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new T.InterleavedBufferAttribute(packed, 3, 0, true))
  geometry.setAttribute(
    'uv',
    new T.BufferAttribute(
      new Uint16Array(views?.[2] ?? bytes, compressed ? 0 : vt.byteOffset, uv.count * 2),
      2,
      true,
    ),
  )
  geometry.setIndex(
    new T.BufferAttribute(new Uint32Array(views?.[3] ?? bytes, compressed ? 0 : vi.byteOffset, idx.count), 1),
  )
  geometry.boundingBox = new T.Box3(new T.Vector3(...p.min), new T.Vector3(...p.max)).applyMatrix4(matrix)
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new T.Sphere())
  if (missing) {
    let deadline=performance.now()+1.5
    for (const _ of normalBatches(T,geometry)) {
      if (performance.now()<deadline) continue
      await resume()
      deadline=performance.now()+1.5
    }
  }
  geometry.name = node.name
  return geometry
}

export function nearAssets(T, asset, gate, bounded, anisotropy) {
  // 同款的其他檔案可能還在 model_cache 退避重試。整批結束才開放手動補件。
  async function batch(jobs) {
    try {
      return await Promise.all(jobs)
    } catch (e) {
      await Promise.allSettled(jobs)
      throw e
    }
  }
  async function read(path, type) {
    const url = 'm/hqx/' + path
    return gate(async () => {
      const r = await asset(url, { priority: 'low' })
      if (!r.ok) throw Error(path + ' ' + r.status)
      return r[type]()
    }, url)
  }
  async function texture(path) {
    const blob = await read(path, 'blob')
    let image
    if (globalThis.createImageBitmap)
      image = await bounded(createImageBitmap(blob, { colorSpaceConversion: 'none' }), path)
    else {
      image = new Image()
      image.src = URL.createObjectURL(blob)
      try {
        await bounded(image.decode(), path)
      } finally {
        URL.revokeObjectURL(image.src)
      }
    }
    const t = new T.Texture(image)
    t.name = path
    t.flipY = false
    t.anisotropy = anisotropy
    t.needsUpdate = true
    return t
  }
  return async (source, level) => {
    const key = source.name + (level === 'ultra' ? '_u' : '_x')
    const doc = await read(key + '.json', 'json')
    const [color, normal] = doc.images
    if (
      color.uri !== source.name + '_c.jpg' ||
      normal.uri !== source.name + '_n.jpg' ||
      doc.buffers[0].uri !== key + '.bin'
    )
      throw Error('近景資產不符 ' + key)
    // 只重試先前失敗的檔案，避免暫時斷線讓兩級永久失效。
    const cached = (path) =>
      (source.images[path] ??= texture(path).catch((e) => {
        delete source.images[path]
        throw e
      }))
    source.textures ??= batch([cached(color.uri), cached(normal.uri)]).catch((e) => {
      source.textures = null
      throw e
    })
    const [bytes, maps] = await batch([read(key + '.bin', 'arrayBuffer'), source.textures])
    const geometry = await decodeNear(T, doc, bytes, source.basis)
    return { geometry, maps, double: doc.materials[0].doubleSided }
  }
}

// 首批基礎模型已排定就取檔。最多兩款同時串流，快速切檔時丟棄尚未發出的工作，
// 已發出的工作可以完成並留在該級快取，但只有當前檔可換入場景。
export function createNear(T, load, track, changed, fallback, closeLandmark) {
  const sources = new Map(),
    attached = new WeakSet()
  let selected = null,
    started = false,
    scheduled = false,
    running = 0
  function swap(source) {
    const model = source.levels[selected]
    if (source.current && !model) for (const t of source.current.maps) t.dispose()
    source.current = model
    for (const slot of source.slots) {
      const { mesh, original, lod, material } = slot
      let target = original
      if (model) {
        target = model.geometry
        if (original.attributes.detailCut) {
          // 同種樹共用網格資料，各自保留實例交界門檻。
          if (!slot.wrap[selected]) {
            const g = new T.BufferGeometry()
            g.name = target.name
            for (const k in target.attributes) g.setAttribute(k, target.attributes[k])
            g.setAttribute('detailCut', original.attributes.detailCut)
            g.setIndex(target.index)
            g.boundingBox = target.boundingBox
            g.boundingSphere = target.boundingSphere
            slot.wrap[selected] = g
          }
          target = slot.wrap[selected]
        }
      }
      if (mesh.geometry === target) continue
      mesh.geometry.dispose()
      mesh.geometry = target
      const m = mesh.material
      m.map = model ? model.maps[0] : material.map
      m.normalMap = model ? model.maps[1] : material.normalMap
      const side = model?.double ? T.DoubleSide : material.side
      if (m.side !== side) {
        m.side = side
        m.needsUpdate = true
      }
      changed(lod)
    }
  }
  // 沿用近景剔除結果。SB、HT 的兩級幾何都比樹小，同時在畫面附近時先送小檔。
  // 最多九款、同檔每款只排一次。同順位保持註冊順序，移動鏡頭不取消在途工作。
  function rank(source) {
    for (const { mesh } of source.slots) {
      if (!mesh.isInstancedMesh || !mesh.visible || !mesh.count) continue
      return source.name === 'SBc' ? 0 : source.name === 'HTc' ? 1 : 2
    }
    return 3
  }
  function pump() {
    if (!started || !selected || running >= 2) return
    const level = selected
    const candidates = Array.from(sources.values()).filter((s) => !(level in s.levels))
    candidates.sort((a, b) => rank(a) - rank(b))
    for (const s of candidates) {
      if (running >= 2) break
      const retry = s.failed.delete(level)
      running++
      s.levels[level] = null
      const job = Promise.resolve()
        .then(() => load(s, level))
        .then((model) => {
          s.levels[level] = model
          if (selected === level) swap(s)
        })
        .catch((e) => {
          s.failed.add(level)
          throw e
        })
        .finally(() => {
          running--
          pump()
        })
      track(job, retry).catch((e) => console.warn('近景回退至高畫質', s.name, level, e))
    }
  }
  return {
    get failed() {
      let count = fallback.failed || 0
      if (selected) for (const s of sources.values()) if (s.failed.has(selected)) count++
      return count
    },
    start() {
      started = true
      pump()
    },
    select(level, retryFailed = false) {
      if (level === selected) {
        // 同檔重選只排回失敗項。背景 attach 不主動重試，也不重裝已有的幾何。
        if (level && retryFailed) {
          if (fallback.failed) fallback.select(level, true)
          for (const s of sources.values()) if (s.failed.has(level)) delete s.levels[level]
          pump()
        }
        return
      }
      selected = level
      fallback.select(level)
      for (const s of sources.values()) {
        if (s.failed.has(level)) delete s.levels[level]
        swap(s)
      }
      pump()
    },
    attach(name, mesh, lod, basis) {
      if (!originals.has(name)) return fallback.attach(mesh, lod)
      if (attached.has(mesh)) return
      attached.add(mesh)
      let s = sources.get(name)
      if (!s) {
        mesh.updateMatrix()
        s = {
          name,
          basis: basis || mesh.matrix.clone().invert(),
          slots: [],
          levels: {},
          images: {},
          failed: new Set(),
          materials: new Map(),
        }
        sources.set(name, s)
      }
      const m = mesh.material
      if (!s.materials.has(m)) {
        if (name.startsWith('A')) closeLandmark?.(m)
        s.materials.set(m, { map: m.map, normalMap: m.normalMap, side: m.side })
      }
      s.slots.push({ mesh, original: mesh.geometry, material: s.materials.get(m), lod, wrap: {} })
      if (s.current) swap(s)
      // 先收齊同一輪的 attach，避免樹木在草叢登記前就占滿兩個名額。
      if (!scheduled && started && selected && running < 2) {
        scheduled = true
        queueMicrotask(() => {
          scheduled = false
          pump()
        })
      }
    },
  }
}
