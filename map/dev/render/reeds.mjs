// 蘆葦叢（製作人設定圖，Blender 建模，做法在 dev/tools/reeds）。三種叢型、三級：近＝完整、中＝減面、遠＝交叉卡片。
// 點位由 index.html 的 buildReeds 給；抓不到檔案時地圖保留原本的簡單蘆葦。
const PARTS = [['a',0,736,0,2352],['b',736,1524,2352,4734],['c',2260,696,7086,2208],['af',2956,208,9294,504],['bf',3164,548,9798,1314],['cf',3712,264,11112,630],['ac',3976,8,11742,12],['bc',3984,8,11754,12],['cc',3992,8,11766,12]]
const VERTS = 4000
// 三種叢型莖葉往外伸最遠的距離（公尺，還沒乘大小）；測試會和 reed.bin 核對
export const REACH = [0.89, 1.41, 1.09]
export const RANGE = { low: [10, 34, 130], mid: [16, 52, 190], high: [24, 80, 260], ultra: [32, 105, 330], extreme: [38, 125, 360] }

// 排成一片一片的蘆葦床：雜訊高的地方當中心，周圍再長三到六叢；其餘水面只留零星幾叢。
// place(x,y) 回傳可以種的地面高度，不能種（棧道、碰撞、太深）回 null。叢型、大小、朝向由座標決定，每次都一樣
// room(x,y,r) 檢查定好叢型與大小之後，莖葉伸出去的範圍會不會穿到柱子
export function choose(points, noise, place, max = 2600, room = () => true) {
  const cells = new Map(), out = [], hash = (x, y, k) => Math.abs(Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453) % 1
  const add = (x, y, h, gap, edge) => {
    if (out.length >= max) return
    const cx = Math.floor(x / 2.6), cy = Math.floor(y / 2.6)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of cells.get((cx + i) * 4096 + cy + j) || []) if (Math.hypot(p[0] - x, p[1] - y) < gap) return
    const r = hash(x, y, 1)
    const p = [x, y, h, edge ? (r < 0.5 ? 0 : r < 0.75 ? 2 : 1) : r < 0.72 ? 1 : r < 0.86 ? 0 : 2, (edge ? 0.74 : 0.9) + 0.3 * hash(x, y, 2), hash(x, y, 3) * Math.PI * 2]
    if (!room(x, y, REACH[p[3]] * p[4])) return
    const key = cx * 4096 + cy
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(p)
    out.push(p)
  }
  for (const [x, y, h] of points) {
    if (out.length >= max) break
    const n = noise(x, y)
    if (n < 0.5) { if (hash(x, y, 4) < 0.05) add(x, y, h, 2.4, true); continue }
    add(x, y, h, 0.8, n < 0.54)
    const more = n > 0.6 ? 6 : n > 0.55 ? 4 : 2
    for (let k = 0; k < more; k++) {
      const a = (k + hash(x, y, 5 + k)) * 2.4, d = 0.9 + 1.3 * hash(x, y, 20 + k), X = x + Math.sin(a) * d, Y = y + Math.cos(a) * d, g = place(X, Y)
      if (g !== null) add(X, Y, g, 0.8, k > 3)
    }
  }
  return out
}

export const createReeds = (T, scene, camera, points) => createClumps(T, scene, camera, points, { bin: new URL('./reed.bin?v=5c3e37c5dc', import.meta.url).href, image: new URL('./reed.webp?v=52411c80c2', import.meta.url).href, parts: PARTS, verts: VERTS, range: RANGE, name: 'reed', color: 0xa8a399, emissive: 0x141413, tall: 2.35 })

// 三種叢型、三級的植物叢：蘆葦、花叢共用（檔案格式同 dev/tools/reeds）
import { quickImage } from './quick_image.mjs'
export async function createClumps(T, scene, camera, points, { bin, image, parts: PARTS, verts: VERTS, range: RANGE, name, color, emissive, tall }) {
  const [res, map] = await Promise.all([fetch(bin), quickImage(T, image)])
  if (!res.ok) throw Error(name + '.bin ' + res.status)
  const raw = await res.arrayBuffer()
  const pos = new Float32Array(raw, 0, VERTS * 3), nor = new Int8Array(raw, VERTS * 12, VERTS * 4), uv = new Uint16Array(raw, VERTS * 16, VERTS * 2), idx = new Uint16Array(raw, VERTS * 20)
  map.flipY = false
  map.encoding = T.sRGBEncoding
  map.anisotropy = 4
  const uP = { value: new T.Vector3(1e6, 0, 0) }
  // 三級各一份材質，只差淡入淡出的距離：換級的一小段兩級同時畫，像素交錯著換，看不出一叢一叢跳
  const materials = [0, 1, 2].map((level) => {
    const material = new T.MeshLambertMaterial({ map, alphaTest: 0.42, side: T.DoubleSide, color, emissive, emissiveMap: map })
    const fade = (material.userData.fade = { value: new T.Vector4(-2, -1, 1e6, 1e6 + 1) })
    material.name = name + level
    material.onBeforeCompile = (sh) => {
      sh.uniforms.uReedBy = uP
      sh.uniforms.uReedFade = fade
      // 主角走過時往兩旁倒；風由天氣模組統一加。距離用相機空間算：這版 three 不會替這種材質更新 cameraPosition
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uReedBy;varying float vReedD;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vReedD=0.;
      #ifdef USE_INSTANCING
      {vec3 c=instanceMatrix[3].xyz;vReedD=length((viewMatrix*vec4(c+vec3(0.,1.,0.),1.)).xyz);vec2 w=(instanceMatrix*vec4(transformed,1.)).xz-uReedBy.xz;float d=length(w),k=(1.-smoothstep(.25,1.15,d))*step(abs(c.y-uReedBy.y),3.);
       vec2 o=w/max(d,.05)*k*.55*smoothstep(.1,1.2,transformed.y),X=instanceMatrix[0].xz,Z=instanceMatrix[2].xz;
       transformed.xz+=vec2(dot(o,X),dot(o,Z))/max(vec2(1e-4),vec2(dot(X,X),dot(Z,Z)));}
      #endif`)
      // 葉片兩面用同一個朝上的法線，背面不會突然變黑
      sh.fragmentShader = sh.fragmentShader.replace(/gl_FrontFacing/g, 'true').replace('#include <common>', '#include <common>\nuniform vec4 uReedFade;varying float vReedD;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      {float n=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
       if(n>=smoothstep(uReedFade.x,uReedFade.y,vReedD)||n<smoothstep(uReedFade.z,uReedFade.w,vReedD))discard;}`)
    }
    return material
  })
  const geos = PARTS.map(([, v0, vn, i0, n]) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos.slice(v0 * 3, (v0 + vn) * 3), 3))
    g.setAttribute('normal', new T.BufferAttribute(nor.slice(v0 * 4, (v0 + vn) * 4), 4, true))
    g.setAttribute('uv', new T.BufferAttribute(uv.slice(v0 * 2, (v0 + vn) * 2), 2, true))
    g.setIndex(new T.BufferAttribute(idx.slice(i0, i0 + n), 1))
    return g
  })
  const batches = geos.map((g, i) => {
    const m = new T.InstancedMesh(g, materials[(i / 3) | 0], points.length)
    m.name = name + '-' + PARTS[i][0]
    m.frustumCulled = false
    m.receiveShadow = i < 6
    m.count = 0
    m.visible = false
    scene.add(m)
    return m
  })
  const e = new T.Euler(), q = new T.Quaternion(), items = points.map(([x, y, h, kind, s, yaw]) => {
    const c = new T.Vector3(x - 600, h - 0.06, 550 - y)
    return { kind, sphere: new T.Sphere(c.clone().setY(c.y + 1), 1.9), matrix: new T.Matrix4().compose(c, q.setFromEuler(e.set(0, yaw, 0)), new T.Vector3(s, s, s)) }
  })
  const box = new T.Sphere()
  if (items.length) new T.Box3().setFromPoints(items.map((i) => i.sphere.center)).getBoundingSphere(box)
  const fr = new T.Frustum(), vp = new T.Matrix4(), last = new T.Vector3(1e9, 0, 0), dir = new T.Vector3(), look = new T.Vector3()
  let tier = '', stale = true, over = false, open = false, aspect = 0, scale = 0
  const put = (i, it) => batches[i].setMatrixAt(batches[i].count++, it.matrix)
  function send() { for (const m of batches) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true } }
  // 換級前後各多留 half 公尺兩級都畫；鏡頭每移動 2 公尺才重排，所以再多留 2 公尺
  const half = (d) => 1 + d * 0.05
  function fades() {
    const [a, b] = RANGE[tier] || RANGE.high, A = half(a), B = half(b), f = materials.map((m) => m.userData.fade.value)
    if (over) { f[0].set(1e6, 1e6 + 1, 2e6, 2e6 + 1); f[1].copy(f[0]); f[2].set(-2, -1, 1e6, 1e6 + 1) }
    else { f[0].set(-2, -1, a - A, a + A); f[1].set(a - A, a + A, b - B, b + B); f[2].set(b - B, b + B, 1e6, 1e6 + 1) }
  }
  // whole＝全圖俯瞰：進去時全部排成遠景一次，之後不再動；far＝不限遠近（關霧時），仍依距離分級
  function update(hero, whole = false, unlimited = false) {
    if (hero) uP.value.copy(hero)
    if (unlimited !== open) { open = unlimited; stale = true }
    if (whole !== over) { over = whole; stale = true; fades() }
    if (over) {
      if (!stale) return
      stale = false
      for (const m of batches) m.count = 0
      for (const it of items) put(it.kind + 6, it)
      return send()
    }
    const proj = camera.projectionMatrix.elements
    camera.getWorldDirection(dir)
    if (!stale && camera.position.distanceToSquared(last) < 4 && dir.dot(look) > 0.9995 && aspect === proj[0] && scale === proj[5]) return
    stale = false
    aspect = proj[0]
    scale = proj[5]
    last.copy(camera.position)
    look.copy(dir)
    const [near, mid, range] = RANGE[tier] || RANGE.high, far = unlimited ? 1e5 : range, A = half(near) + 2, B = half(mid) + 2
    for (const m of batches) m.count = 0
    if (camera.position.distanceTo(box.center) < box.radius + far) {
      // 視野外多留一圈，轉鏡頭時不會從畫面邊緣冒出來
      fr.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      for (const it of items) {
        const d = camera.position.distanceTo(it.sphere.center)
        if (d > far) continue
        if (d > 12) { it.sphere.radius = 5 + d * 0.05; if (!fr.intersectsSphere(it.sphere)) continue }
        if (d < near + A) put(it.kind, it)
        if (d > near - A && d < mid + B) put(it.kind + 3, it)
        if (d > mid - B) put(it.kind + 6, it)
      }
    }
    send()
  }
  function quality(q) { if (tier !== q) { tier = q; stale = true; fades() } }
  quality('high')
  return { materials, batches, items, update, quality, stats: () => batches.map((m) => m.count) }
}
