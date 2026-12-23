async ([field, base]) => {
  const T = THREE,
    { dissolve, plantMesh, fillMissingNormals } =
      await import('./dev/render/detail.mjs'),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.2, 9000),
    r = new T.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    }),
    UVT = { value: 1.7 },
    CVP = { value: new T.Vector3(0, 0, -9999) },
    cvBand = { value: new T.Vector2(99, 121) },
    weatherFX = null,
    e = field.target
  /*src*/

  const light = new T.DirectionalLight(0xfff7e5, 0.88)
  light.position.set(-4, 7, 4)
  scene.add(light, new T.HemisphereLight(0xf3f7ff, 0xc0b598, 0.86))
  const a = new T.Object3D()
  coverSize(e, a.scale)
  a.quaternion.fromArray(e.q)
  a.position.set(e.x - 600, e.h - 0.05 * e.s, 550 - e.y)
  a.updateMatrix()
  const C = new T.Color(),
    b = 0.9 + 0.2 * e.u,
    hh = (((e.r * 3.17) % 1) - 0.5) * 0.1
  C.setRGB(b * (1 + hh), b, b * (1 - hh * 0.5))
  const quality = field.tier,
    hq = quality === 'high' || quality === 'extreme',
    standard = quality === 'high'
  const { surfaces } = await import('./dev/render/surfaces.mjs')
  const assets = [],
    names = [standard ? 'hq/SBc' : 'hqx/SBc_x', 'SBc', 'SBn', 'SB', 'SBf']
  await MeshoptDecoder.ready
  let X
  // 高檔讀遊戲自己的 KTX2 轉碼器，低檔依清單選半尺寸。
  const worker = hq ? new Worker('./dev/render/basis/worker.js') : null
  if (hq && !r.extensions.has('WEBGL_compressed_texture_s3tc'))
    throw Error('缺少 S3TC')
  let serial = 0
  async function readTexture(path, uri) {
    const code = hq && field.packed[path + uri]
    if (!code) return new T.TextureLoader().loadAsync(base + '/' + path + uri)
    const buffer = await (await fetch('ktx/' + code + '.ktx2')).arrayBuffer()
    const id = ++serial
    const { mips, width, height } = await new Promise((ok, no) => {
      function done({ data }) {
        if (data.id === id) {
          worker.removeEventListener('message', done)
          data.error ? no(Error(data.error)) : ok(data)
        }
      }
      worker.addEventListener('message', done)
      worker.postMessage({ id, buffer, target: 2 }, [buffer])
      setTimeout(() => no(Error('KTX2 等待逾時')), 15000)
    })
    const t = new T.CompressedTexture(
      mips,
      width,
      height,
      T.RGB_S3TC_DXT1_Format,
    )
    t.needsUpdate = true
    return t
  }
  for (const i of [2, 3, 4, 1, 0]) {
    if (quality && !hq && i === 0) continue
    const file = names[i],
      folder = i === 0 ? (standard ? 'hq/' : 'hqx/') : '',
      dir = base + '/' + folder,
      d = await (await fetch(base + '/' + file + '.json')).json(),
      bin = new Uint8Array(
        await (await fetch(dir + d.buffers[0].uri)).arrayBuffer(),
      ),
      prim = d.meshes[0].primitives[0],
      g = new T.BufferGeometry(),
      node = d.nodes[0]
    function attr(id) {
      const a = d.accessors[id],
        v = d.bufferViews[a.bufferView],
        q = v.extensions?.EXT_meshopt_compression,
        o = new Uint8Array(v.byteLength)
      if (q)
        MeshoptDecoder.decodeGltfBuffer(
          o,
          q.count,
          q.byteStride,
          bin.subarray(q.byteOffset || 0, (q.byteOffset || 0) + q.byteLength),
          q.mode,
          q.filter,
        )
      else
        o.set(
          bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength),
        )
      const A = {
          5120: Int8Array,
          5121: Uint8Array,
          5122: Int16Array,
          5123: Uint16Array,
          5125: Uint32Array,
          5126: Float32Array,
        }[a.componentType],
        ar = new A(o.buffer),
        n = { SCALAR: 1, VEC3: 3, VEC2: 2 }[a.type],
        arr = new A(n * a.count)
      for (let j = 0; j < a.count; j++)
        for (let l = 0; l < n; l++)
          arr[j * n + l] =
            ar[
              (a.byteOffset || 0) / A.BYTES_PER_ELEMENT +
                j * (v.byteStride / A.BYTES_PER_ELEMENT || n) +
                l
            ]
      return new T.BufferAttribute(arr, n, !!a.normalized)
    }
    for (let [k, v] of Object.entries({
      POSITION: 'position',
      NORMAL: 'normal',
      TEXCOORD_0: 'uv',
    }))
      g.setAttribute(v, attr(prim.attributes[k]))
    g.setIndex(attr(prim.indices))
    const [map, normalMap] = await Promise.all(
      d.images.map(async (im, j) => {
        const half = quality === 'low' && field.half['m/' + file + '.json']?.[j]
        const t = await readTexture(folder, half || im.uri)
        if (
          base === 'new' &&
          (i === 1 || i === 2) &&
          t.image.width !== (quality === 'low' ? 1024 : 2048)
        )
          throw Error(file + ' 貼圖尺寸不符')
        t.flipY = false
        t.anisotropy = 4
        return t
      }),
    )
    const m = new T.MeshPhongMaterial({
        map,
        normalMap: normalMap || null,
        specular: 0,
        shininess: 0,
        side: i === 0 ? T.DoubleSide : T.FrontSide,
      }),
      sc = new T.Mesh(g, m)
    sc.position.fromArray(node.translation)
    sc.scale.fromArray(node.scale)
    const o = s1Geo(sc, X)
    // SBn 與各級共用原始根部。量化解碼後檢查新增頂點兩側的三角形確實折起。
    if (base === 'new' && quality && i === 2) {
      const m = o.g,
        pos = m.attributes.position,
        index = m.index.array,
        bends = new Map()
      const pt = (j) => new T.Vector3().fromBufferAttribute(pos, j)
      for (let j = 0; j < index.length; j += 3) {
        const ids = index.subarray(j, j + 3),
          mid = ids.find((v) => v >= 8864)
        if (mid === undefined) continue
        const normal = T.Triangle.getNormal(
          pt(ids[0]),
          pt(ids[1]),
          pt(ids[2]),
          new T.Vector3(),
        )
        if (!bends.has(mid)) bends.set(mid, [])
        bends.get(mid).push(normal)
      }
      if (bends.size !== 550) throw Error('折面頂點數量不符')
      for (const pair of bends.values())
        if (pair.length !== 2 || pair[0].angleTo(pair[1]) < Math.PI / 30)
          throw Error('新增折面小於六度')
    }
    if (base === 'new' && quality && i < 2) {
      const m = o.g,
        ix = m.index.array
      const sum = (attr, D, scale) => {
        const pt = (j) => new D().fromBufferAttribute(attr, j).multiply(scale)
        let area = 0
        for (let j = 0; j < ix.length; j += 3) {
          const origin = pt(ix[j]),
            x = pt(ix[j + 1]).sub(origin),
            y = pt(ix[j + 2]).sub(origin)
          area += x.isVector3 ? x.cross(y).length() : Math.abs(x.cross(y))
        }
        return area / 2
      }
      const density =
        map.image.width *
        Math.sqrt(
          sum(m.attributes.uv, T.Vector2, new T.Vector2(1, 1)) /
            sum(m.attributes.position, T.Vector3, a.scale),
        )
      if (quality !== 'low' && !(density >= 280))
        throw Error('貼圖密度不足 ' + density)
    }
    X = o.X
    if (!i) fillMissingNormals(T, o.g)
    cvMat(m, false, base === 'new' && field.leaf_on !== false && i <= 2)
    if (hq) {
      const hook = m.onBeforeCompile
      m.onBeforeCompile = function (sh, rd) {
        hook.call(this, sh, rd)
        sh.fragmentShader = surfaces(
          sh,
          sh.fragmentShader,
          light,
          'object',
          { rich: { value: standard ? 0 : 2 } },
          m,
        )
      }
    }
    dissolve(m, true)
    const im = plantMesh(T, o, 1)
    im.setColorAt(0, C)
    im.setMatrixAt(0, a.matrix)
    im.frustumCulled = false
    assets[i] = im
    scene.add(im)
  }
  worker?.terminate()
  const band = { value: new T.Vector4(99, 121, 310, 360) },
    hedge = shrubs(T, { cover: [e], scene }, band)
  await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (band.ready) {
        clearInterval(timer)
        resolve()
      }
    }, 20)
    setTimeout(() => reject(Error('地被圖集未就緒')), 10000)
  })
  // 一般鏡頭含正式遠景看板，放大檢查單獨比較網格。
  window.shot = (list, d, ang, zoom, w, h, el, back = false) => {
    if (back) light.position.set(0, 2, -7)
    else light.position.set(-4, 7, 4)
    hedge.visible = zoom === 1
    r.setSize(w, h)
    camera.aspect = w / h
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    camera.position
      .copy(a.position)
      .add(
        new T.Vector3(
          d * Math.sin((ang * Math.PI) / 180),
          (zoom === 1
            ? field.heights[field.views.findIndex((row) => row[0] === d)]
            : 1.45) +
            0.05 * e.s +
            d * Math.tan((el * Math.PI) / 180),
          d * Math.cos((ang * Math.PI) / 180),
        ),
      )
    camera.lookAt(a.position.x, a.position.y + e.s * 0.5, a.position.z)
    for (const im of assets) if (im) im.visible = false
    for (const [i, k] of list) {
      const im = assets[i]
      im.visible = true
      const c = im.geometry.attributes.detailCut
      c.setX(0, k)
      c.needsUpdate = true
    }
    r.render(scene, camera)
    return r.domElement.toDataURL()
  }
}
