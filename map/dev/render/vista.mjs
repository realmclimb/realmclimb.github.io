// 12-22 遠景陰影。日光陰影圖只涵蓋主角周圍（高 55、超高 72、極限 108 公尺），再遠的樹、山坡、城牆
// 完全沒有影子，看起來浮在草地上。這裡把整張地圖從太陽方向拍一張深度圖，地形、樹、建築都在裡面。
// 內容不會動，只在太陽走了一小段才重拍，平常每格沒有額外繪製。
export const VISTA = { high: 2048, ultra: 2048, extreme: 3072 }
export function createVista(T, { renderer, terrain, trees, boxes }) {
  const stage = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 3000)
  const material = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide })
  const matrix = { value: new T.Matrix4() }, map = { value: null }, bias = { value: .0005 }
  const ground = new T.Mesh(terrain.geometry, material)
  ground.frustumCulled = false
  stage.add(ground)
  let target = null, size = 0, planted = -1, built = -1, made = [], dir = new T.Vector3(), dirty = true
  const o = new T.Object3D()
  function put(geometry, list, pose) {
    if (!list.length) return
    const im = new T.InstancedMesh(geometry, material, list.length)
    list.forEach((e, i) => { pose(e); o.updateMatrix(); im.setMatrixAt(i, o.matrix) })
    im.frustumCulled = false
    stage.add(im); made.push(im)
  }
  // 道具同數量換位置也要重建，連座標一起比。
  const mark = l => l.reduce((s, e) => (s * 31 + e.x * 7.3 + e.y * 3.1) % 1e9, l.length)
  // 和近處的樹同一個傾斜姿態，影子落在樹幹上。
  const stand = (e, k) => {
    o.position.set(e.x - 600 + (e.lx || 0) * e.s * k, e.h + e.s * k, 550 - e.y + (e.lz || 0) * e.s * k)
    if (e.q) o.quaternion.fromArray(e.q); else o.rotation.set(0, e.r, 0)
  }
  function build() {
    const tree = trees(), solid = boxes(), a = mark(tree), b = mark(solid)
    if (a === planted && b === built) return
    planted = a; built = b; dirty = true
    for (const m of made) { stage.remove(m); m.geometry.dispose(); m.dispose() }
    made = []
    const round = tree.filter(e => e.t === 'oak' || e.t === 'birch'), cone = tree.filter(e => e.t === 'fir' || e.t === 'pine')
    put(new T.IcosahedronGeometry(1, 1), round, e => { stand(e, .66); o.scale.set(e.s * .37, e.s * .22, e.s * .35) })
    put(new T.CylinderGeometry(.06, .09, 1, 5), round, e => { stand(e, .25); o.scale.set(e.s * .8, e.s * .5, e.s * .8) })
    put(new T.ConeGeometry(1, 1, 7), cone, e => { stand(e, .56); o.scale.set(e.s * .15, e.s * .80, e.s * .15) })
    put(new T.BoxGeometry(1, 1, 1), solid, e => { o.position.set(e.x - 600, (e.lo + e.hi) / 2 - .8, 550 - e.y); o.rotation.set(0, e.a, 0); o.scale.set(Math.max(.4, e.w - 1.4), Math.max(.1, e.hi - e.lo - 1.6), Math.max(.4, e.d - 1.4)) })
  }
  const box = new T.Box3(), p = new T.Vector3()
  function shoot(want) {
    if (!target || size !== want) {
      target?.dispose()
      size = want
      target = new T.WebGLRenderTarget(want, want, { depthTexture: new T.DepthTexture(want, want, T.UnsignedIntType), minFilter: T.NearestFilter, magFilter: T.NearestFilter })
      map.value = target.depthTexture
    }
    // 沿太陽方向框住整張地圖（含最高的山脊）。
    camera.position.copy(dir).multiplyScalar(1500)
    camera.up.set(Math.abs(dir.y) > .99 ? 1 : 0, Math.abs(dir.y) > .99 ? 0 : 1, 0)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
    box.makeEmpty()
    for (const x of [-600, 600]) for (const y of [-10, 130]) for (const z of [-550, 550]) box.expandByPoint(p.set(x, y, z).applyMatrix4(camera.matrixWorldInverse))
    camera.left = box.min.x; camera.right = box.max.x; camera.bottom = box.min.y; camera.top = box.max.y
    camera.near = Math.max(1, -box.max.z - 20); camera.far = -box.min.z + 20
    camera.updateProjectionMatrix()
    // 斜照時每格涵蓋的地面較長，偏移跟著放大，山坡不會出現條紋。
    bias.value = (1.7 + .9 / Math.max(.16, dir.y)) / (camera.far - camera.near)
    matrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
    const old = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, reset = renderer.info.autoReset
    renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(stage, camera)
    renderer.setRenderTarget(old)
    renderer.shadowMap.autoUpdate = auto; renderer.info.autoReset = reset
    dirty = false
  }
  let wait = 0
  const now = new T.Vector3()
  function update(sunDir, tier) {
    const want = Math.min(VISTA[tier] || 0, renderer.capabilities.maxTextureSize)
    if (!want) { release(); return }
    if (wait-- <= 0) { wait = 90; build() }
    now.copy(sunDir).normalize()
    // 0.6 度才重拍；八分鐘走半圈的太陽約每 1.6 秒一次。
    if (dirty || want !== size || now.dot(dir) < .99994) { dir.copy(now); shoot(want) }
  }
  function release() { target?.dispose(); target = null; map.value = null; size = 0; dirty = true }
  // 顯示卡重置後深度圖內容已消失，下一格重拍。
  // 重置後舊資源已隨舊畫面消失，直接放掉引用；再去刪會被瀏覽器記成錯誤。
  return { update, release, reset() { target = null; map.value = null; size = 0; dirty = true }, map, matrix, bias, stage, camera }
}
