// 蘆葦叢（製作人設定圖，Blender 建模，做法在 dev/tools/reeds）。三種叢型、三級：近＝完整、中＝減面、遠＝交叉卡片。
// 點位由 index.html 的 buildReeds 給；抓不到檔案時地圖保留原本的簡單蘆葦。
const PARTS = [['a',0,688,0,2112],['b',688,1224,2112,3744],['c',1912,600,5856,1800],['af',2512,128,7656,360],['bf',2640,328,8016,864],['cf',2968,172,8880,444],['ac',3140,8,9324,12],['bc',3148,8,9336,12],['cc',3156,8,9348,12]]
const VERTS = 3164
export const RANGE = { low: [10, 34, 130], mid: [16, 52, 190], high: [24, 80, 260], ultra: [32, 105, 330], extreme: [38, 125, 360] }

// 排成一片一片的蘆葦床：雜訊高的地方當中心，周圍再長三到六叢；其餘水面只留零星幾叢。
// place(x,y) 回傳可以種的地面高度，不能種（棧道、碰撞、太深）回 null。叢型、大小、朝向由座標決定，每次都一樣
export function choose(points, noise, place, max = 2600) {
  const cells = new Map(), out = [], hash = (x, y, k) => Math.abs(Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453) % 1
  const add = (x, y, h, gap, edge) => {
    const cx = Math.floor(x / 2.6), cy = Math.floor(y / 2.6)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of cells.get((cx + i) * 4096 + cy + j) || []) if (Math.hypot(p[0] - x, p[1] - y) < gap) return
    const r = hash(x, y, 1)
    const p = [x, y, h, edge ? (r < 0.5 ? 0 : r < 0.75 ? 2 : 1) : r < 0.72 ? 1 : r < 0.86 ? 0 : 2, (edge ? 0.74 : 0.9) + 0.3 * hash(x, y, 2), hash(x, y, 3) * Math.PI * 2], key = cx * 4096 + cy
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

export async function createReeds(T, scene, camera, points) {
  const [res, map] = await Promise.all([fetch(new URL('./reed.bin?v=b1a651dfa3', import.meta.url).href), new T.TextureLoader().loadAsync(new URL('./reed.webp?v=a5ac439169', import.meta.url).href)])
  if (!res.ok) throw Error('reed.bin ' + res.status)
  const raw = await res.arrayBuffer()
  const pos = new Float32Array(raw, 0, VERTS * 3), nor = new Int8Array(raw, VERTS * 12, VERTS * 4), uv = new Uint16Array(raw, VERTS * 16, VERTS * 2), idx = new Uint16Array(raw, VERTS * 20)
  map.flipY = false
  map.encoding = T.sRGBEncoding
  map.anisotropy = 4
  const uP = { value: new T.Vector3(1e6, 0, 0) }
  const material = new T.MeshLambertMaterial({ map, alphaTest: 0.42, side: T.DoubleSide, color: 0xa8a399, emissive: 0x141413, emissiveMap: map })
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uReedBy = uP
    // 主角走過時往兩旁倒；風由天氣模組統一加
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uReedBy;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {vec3 c=instanceMatrix[3].xyz;vec2 w=(instanceMatrix*vec4(transformed,1.)).xz-uReedBy.xz;float d=length(w),k=(1.-smoothstep(.25,1.15,d))*step(abs(c.y-uReedBy.y),3.);
       vec2 o=w/max(d,.05)*k*.55*smoothstep(.1,1.2,transformed.y),X=instanceMatrix[0].xz,Z=instanceMatrix[2].xz;
       transformed.xz+=vec2(dot(o,X),dot(o,Z))/max(vec2(1e-4),vec2(dot(X,X),dot(Z,Z)));}
      #endif`)
    // 葉片兩面用同一個朝上的法線，背面不會突然變黑
    sh.fragmentShader = sh.fragmentShader.replace(/gl_FrontFacing/g, 'true')
  }
  const geos = PARTS.map(([, v0, vn, i0, n]) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos.slice(v0 * 3, (v0 + vn) * 3), 3))
    g.setAttribute('normal', new T.BufferAttribute(nor.slice(v0 * 4, (v0 + vn) * 4), 4, true))
    g.setAttribute('uv', new T.BufferAttribute(uv.slice(v0 * 2, (v0 + vn) * 2), 2, true))
    g.setIndex(new T.BufferAttribute(idx.slice(i0, i0 + n), 1))
    return g
  })
  const batches = geos.map((g, i) => {
    const m = new T.InstancedMesh(g, material, points.length)
    m.name = 'reed-' + PARTS[i][0]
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
  let tier = 'high', stale = true
  function update(hero, all = false) {
    if (hero) uP.value.copy(hero)
    camera.getWorldDirection(dir)
    if (!stale && !all && camera.position.distanceToSquared(last) < 4 && dir.dot(look) > 0.9995) return
    stale = all
    last.copy(camera.position)
    look.copy(dir)
    const [near, mid, far] = RANGE[tier] || RANGE.high
    for (const m of batches) m.count = 0
    if (all || camera.position.distanceTo(box.center) < box.radius + far) {
      // 視野外多留一圈，轉鏡頭時不會從畫面邊緣冒出來
      fr.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      for (const it of items) {
        const d = camera.position.distanceTo(it.sphere.center)
        if (!all && d > far) continue
        if (!all && d > 12) { it.sphere.radius = 5 + d * 0.05; if (!fr.intersectsSphere(it.sphere)) continue }
        const m = batches[it.kind + (d < near && !all ? 0 : d < mid && !all ? 3 : 6)]
        m.setMatrixAt(m.count++, it.matrix)
      }
    }
    for (const m of batches) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true }
  }
  return { material, batches, items, update, quality(q) { if (tier !== q) { tier = q; stale = true } }, stats: () => batches.map((m) => m.count) }
}
