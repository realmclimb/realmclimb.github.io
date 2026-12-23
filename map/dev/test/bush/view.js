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
  const assets = [],
    names = ['hqx/SBc_x', 'SBc', 'SBn', 'SB', 'SBf']
  await MeshoptDecoder.ready
  let X
  for (const i of [2, 3, 4, 1, 0]) {
    const file = names[i],
      dir = i === 0 ? 'new/hqx/' : base + '/',
      d = await (
        await fetch((i === 0 ? 'new' : base) + '/' + file + '.json')
      ).json(),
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
      d.images.map(async (im) => {
        const t = await new T.TextureLoader().loadAsync(dir + im.uri)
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
    X = o.X
    if (!i) fillMissingNormals(T, o.g)
    cvMat(m, false)
    dissolve(m, true)
    const im = plantMesh(T, o, 1)
    im.setColorAt(0, C)
    im.setMatrixAt(0, a.matrix)
    im.frustumCulled = false
    assets[i] = im
    scene.add(im)
  }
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
  window.shot = (list, d, ang, zoom, w, h, el) => {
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
    for (const im of assets) im.visible = false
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
