// 主角近身影子。廣場用的大影子圖一格約 3.5 公分，頭髮落在臉上會變成鋸齒色塊。
// 這裡用同一個太陽方向，另畫一張只含主角、2.6 公尺見方的小影子圖（一格約 2.5 公釐）。
// 皮膚和頭髮的著色器（cc.js 的 NEAR）用它算自己的影子，大影子圖只留下別的東西投來的影子。
const HALF = 1.3, DEPTH = 6, LAYER = 29
export function createNearShadow(T, renderer) {
  const cam = new T.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0, DEPTH)
  cam.layers.set(LAYER)
  const make = (skinning) =>
    new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, skinning, side: T.DoubleSide })
  const plain = make(false), skinned = make(true)
  const toUV = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
  const dir = new T.Vector3(), centre = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3()
  const clear = new T.Color(), swap = [], list = []
  let map = null, root = null, scan = 0, last = null

  function off(u) {
    if (u) u.ncOn.value = 0
  }
  function collect(hero) {
    for (const o of list) o.layers.disable(LAYER)
    list.length = 0
    hero.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.castShadow || Array.isArray(o.material)) return
      o.layers.enable(LAYER)
      list.push(o)
    })
  }
  // 每格在主畫面之前呼叫。u＝這個角色材質共用的 uniform，hero＝含頭髮、衣服、武器的群組。
  function draw(hero, u, sun, low, height = 1.7) {
    if (u !== last) off(last)
    last = u
    if (!u) return
    const big = sun.shadow
    if (!hero?.visible || !hero.parent || !renderer.shadowMap.enabled || !sun.castShadow || sun.intensity < 0.02)
      return off(u)
    if (root !== hero || --scan <= 0) {
      collect(hero)
      root = hero
      scan = 12
    }
    const size = low ? 512 : 1024
    if (map?.width !== size) {
      map?.dispose()
      map = new T.WebGLRenderTarget(size, size, { minFilter: T.NearestFilter, magFilter: T.NearestFilter })
    }
    // 主畫面稍後才更新矩陣。這裡先更新，否則跑步時影子會慢一格。
    hero.updateMatrixWorld()
    for (const o of list) if (o.isSkinnedMesh) o.skeleton.update()
    dir.subVectors(sun.position, sun.target.position).normalize()
    centre.setFromMatrixPosition(hero.matrixWorld)
    centre.y += height * 0.56
    cam.position.copy(centre).addScaledVector(dir, DEPTH / 2)
    cam.up.set(0, 1, 0)
    if (Math.abs(dir.y) > 0.98) cam.up.set(0, 0, 1)
    cam.lookAt(centre)
    cam.updateMatrixWorld()
    // 對齊格線，走動時影子邊緣才不會爬。
    right.setFromMatrixColumn(cam.matrixWorld, 0)
    up.setFromMatrixColumn(cam.matrixWorld, 1)
    const step = (2 * HALF) / size, x = cam.position.dot(right), y = cam.position.dot(up)
    cam.position.addScaledVector(right, Math.round(x / step) * step - x)
    cam.position.addScaledVector(up, Math.round(y / step) * step - y)
    cam.updateMatrixWorld()
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert()

    const target = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, wants = renderer.shadowMap.needsUpdate
    const reset = renderer.info.autoReset, wipe = renderer.autoClear, alpha = renderer.getClearAlpha()
    renderer.getClearColor(clear)
    swap.length = 0
    try {
      for (const o of list) {
        swap.push(o, o.material, o.onBeforeRender)
        o.material = o.customDepthMaterial || (o.isSkinnedMesh ? skinned : plain)
        o.onBeforeRender = nothing
      }
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = renderer.info.autoReset = false
      renderer.autoClear = true
      renderer.setClearColor(0xffffff, 1)
      renderer.setRenderTarget(map)
      renderer.render(hero, cam)
    } finally {
      for (let i = 0; i < swap.length; i += 3) {
        swap[i].material = swap[i + 1]
        swap[i].onBeforeRender = swap[i + 2]
      }
      renderer.setRenderTarget(target)
      renderer.setClearColor(clear, alpha)
      renderer.shadowMap.autoUpdate = auto
      renderer.shadowMap.needsUpdate = wants
      renderer.info.autoReset = reset
      renderer.autoClear = wipe
    }
    u.ncMap.value = map.texture
    u.ncMat.value.multiplyMatrices(toUV, cam.projectionMatrix).multiply(cam.matrixWorldInverse)
    const c = big.camera, texel = (c.right - c.left) / Math.max(1, big.mapSize.x)
    // x：大圖每公尺的深度，y：找主角最前緣的範圍（大圖取樣會吃到兩格半以內），z：柔邊半寬，w：每公尺的深度。
    u.ncK.value.set(1 / (c.far - c.near), (2.5 * texel) / (2 * HALF), 0.013 / (2 * HALF), 1 / DEPTH)
    u.ncOn.value = low ? 2 : 1
  }
  function dispose() {
    off(last)
    for (const o of list) o.layers.disable(LAYER)
    list.length = 0
    map?.dispose()
    plain.dispose()
    skinned.dispose()
    map = root = last = null
  }
  return { draw, dispose }
}
function nothing() {}
