import { collision, garment } from './cloak_fit.mjs'
import { loadShapes, shapes, cover } from './cloak_shapes.mjs'
// 12-17 狼皮短肩披外觀（製作人 Meshy「Frostfang Mantle」）。
// 素材 m/cloak_wolf.glb：男、女各一個蒙皮 mesh，共用一張 1024 顏色＋法線貼圖。
//   綁定姿勢用鄰近 12 個身體頂點的權重插值，保留 16% 原始權重。
//   沿肩線平滑並保留前四個影響，依最近身體三角面法線外推。
//   JOINTS_0 對的是 extras.bones[性別] 的骨名，載入時換成主角骨架的索引。
// 用法：const W = createCloakWear(THREE, url)；W.apply(root, sex, on) 每次外觀或穿脫改變時呼叫（重複呼叫無害）。
export const CLOAK_NODE = 'cloak_wolf'

export function bodyMesh(root) {
  let sk = null
  root?.traverse((o) => {
    if (o.name === CLOAK_NODE || !o.isSkinnedMesh || o.skeleton.bones.length < 50) return
    if (!sk || o.geometry.attributes.position.count > sk.geometry.attributes.position.count) sk = o
  })
  return sk
}

// 骨名 → 主角骨架索引；找不到的骨頭（理論上不會發生）退回 Spine2
export function remapJoints(names, bones) {
  const at = new Map(bones.map((b, i) => [b.name, i]))
  const spine = at.get('mixamorigSpine2') ?? 0
  return names.map((n) => at.get(n) ?? spine)
}

export function createCloakWear(THREE, url, useShapes = true) {
  let gltf = null
  const load = () => gltf || (gltf = new Promise((ok, no) => new THREE.GLTFLoader().load(url, ok, null, no)).catch((e) => {
    console.log('cloak fail', e && e.message)
    gltf = null
    return null
  }))

  // 精靈長直髮 h14 是整片掛在頭骨上的硬髮束。直劈轉頭時肩毛會穿出，
  // 只把肩線附近的後髮往外彎，不動瀏海、共用底模或 h201 的擺動骨架。
  function fitHair(cur, hair) {
    if (cur.hair === hair) return
    if (cur.hair) {
      cur.hair.geometry = cur.original
      cur.bent.dispose()
      cur.original = cur.bent = null
    }
    cur.hair = hair
    if (!hair) return
    cur.original = hair.geometry
    const bent = cur.bent = hair.geometry.clone()
    const p = bent.attributes.position
    const { smoothstep } = THREE.MathUtils
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i)
      // h14 綁定姿勢。肩線附近讓出 10 cm，髮尾收回以免碰到背劍。
      const w = smoothstep(1.36 - y, 0, .20) * smoothstep(.10 - z, 0, .15)
      p.setZ(i, z - .10 * w * (1 - .78 * smoothstep(1.08 - y, 0, .26)))
    }
    bent.computeBoundingSphere()
    hair.geometry = bent
  }

  function remove(root) {
    const old = root?.userData.cloak
    if (!old) return
    actors.delete(root)
    old.restore?.()
    fitHair(old, null)
    old.mesh.parent?.remove(old.mesh)
    old.mesh.geometry.dispose()
    root.userData.cloak = null
  }

  // r128 在 scene.onBeforeRender 之前更新骨架世界矩陣，之後才上傳頂點。
  // 只處理可見且姿勢已變的角色，主角和遠端共用同一條路徑。
  const actors = new Set()
  let clip, sphere, frustum, eye, turn = 0
  // 要重算的回傳離鏡頭多遠，看不到的回傳 -1
  function due(root, scene) {
    const state = root.userData.cloak
    if (!state?.fit) return -1
    const mesh = state.mesh
    let top = mesh
    while (top.parent) {
      if (!top.visible) return -1
      top = top.parent
    }
    if (top !== scene) return -1
    sphere.center.setFromMatrixPosition(mesh.matrixWorld)
    sphere.radius = 2.5
    return frustum.intersectsSphere(sphere) ? sphere.center.distanceTo(eye) : -1
  }
  function render(renderer, scene, camera) {
    if (!actors.size) return
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    eye.setFromMatrixPosition(camera.matrixWorld)
    // 一件要算好幾毫秒。最近的一件（通常是自己）每幀都算，其餘在 16 公尺內的輪流，一幀只多算一件；
    // 更遠看不出毛邊差別，穿上時算一次就好。滿街都是披肩也不會越來越慢
    let first = null, best = Infinity
    const rest = []
    for (const root of actors) {
      const d = due(root, scene), state = root.userData.cloak
      if (d < 0) continue
      if (d < best) { if (first) rest.push(first); first = root; best = d } else if (d < 16 || !state.fitted) rest.push(root)
    }
    if (!first) return
    if (best < 16 || !first.userData.cloak.fitted) { first.userData.cloak.fit(); first.userData.cloak.fitted = true }
    const others = rest.filter((o) => !o.userData.cloak.fitted || eye.distanceTo(sphere.center.setFromMatrixPosition(o.userData.cloak.mesh.matrixWorld)) < 16)
    if (!others.length) return
    const next = others.find((o) => !o.userData.cloak.fitted) || others[turn++ % others.length]
    next.userData.cloak.fit()
    next.userData.cloak.fitted = true
  }

  function correction(sk, mesh, run) {
    clip ||= new THREE.Matrix4()
    sphere ||= new THREE.Sphere()
    frustum ||= new THREE.Frustum()
    eye ||= new THREE.Vector3()
    const attribute = new THREE.BufferAttribute(new Float32Array(mesh.geometry.attributes.position.array.length), 3)
    mesh.geometry.setAttribute('mantle', attribute.setUsage(THREE.DynamicDrawUsage))
    const { bones, boneInverses } = sk.skeleton
    const m = new THREE.Matrix4(), inv = new THREE.Matrix4()
    const data = new Float32Array(bones.length * 16), previous = data.slice()
    return () => {
      inv.copy(sk.matrixWorld).invert()
      let changed = false
      for (let i = 0; i < bones.length; i++) {
        m.multiplyMatrices(inv, bones[i].matrixWorld).multiply(boneInverses[i]).multiply(sk.bindMatrix)
        m.toArray(data, i * 16)
      }
      for (let i = 0; i < data.length; i++) {
        if (Math.abs(data[i] - previous[i]) > 1e-6) { changed = true; break }
      }
      if (!changed || !run(data, attribute.array)) return
      previous.set(data)
      attribute.needsUpdate = true
    }
  }

  // r128 的 GLTFLoader 把沒有獨立 skin 的模板當靜態材質。
  // 顏色與陰影都要開蒙皮；每種骨序只編譯一次，姿勢修正共用同一個頂點緩衝。
  const materials = new Map()
  function surfaces(src, sex, bones, exact) {
    const at = name => bones.findIndex(b => b.name === 'mixamorig' + name)
    const ids = ['Spine', 'Spine1', 'Head', 'LeftShoulder', 'LeftArm', 'RightShoulder', 'RightArm', 'LeftForeArm', 'LeftHand', 'RightForeArm', 'RightHand'].map(at)
    const key = 'wolf-' + exact + '-' + sex + '-' + ids.join('-')
    if (materials.has(key)) return materials.get(key)
    // 綁定空間的胸、肩、臂膠囊。跟著同一份骨矩陣，在混合後沿碰撞面法線補回折角體積。
    const z = sex === 'f' ? .022 : -.013
    const point = (i, x, y, z) => `(bindMatrixInverse * getBoneMatrix(${ids[i]}.0) * vec4(${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)},1.)).xyz`
    const arm = (s, i) => `{
      vec3 shoulder = ${point(i,.066*s,1.045,z+.01)};
      vec3 upper = ${point(i+1,.155*s,1.042,z)};
      vec3 elbow = ${point(i+1,.25*s,sex === 'f' ? .88 : .865,z)};
      vec3 fore = ${point(i+4,.25*s,sex === 'f' ? .88 : .865,z)};
      vec3 wrist = ${point(i+4,.35*s,sex === 'f' ? .75 : .735,z+.014)};
      vec3 palm = ${point(i+5,.41*s,sex === 'f' ? .70 : .66,z+.01)};
      cloakPush(transformed, wrist, palm, .059);
      cloakPush(transformed, fore, wrist, .068);
      cloakPush(transformed, upper, elbow, .079);
      cloakPush(transformed, shoulder, upper, .095);
    }`
    const patch = shader => {
      if (exact) {
        shader.vertexShader = 'attribute vec3 mantle;\n' + shader.vertexShader.replace(
          '#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += mantle;')
        return
      }
      if (ids.includes(-1)) return
      shader.vertexShader = `
        void cloakPush(inout vec3 p, vec3 a, vec3 b, float r) {
          vec3 u = b-a;
          vec3 v = p-a-u*clamp(dot(p-a,u)/max(dot(u,u),1.e-8),0.,1.);
          float d = length(v);
          p += v * (max(0.,r-d)/max(.034,d));
        }
      ` + shader.vertexShader.replace('#include <skinning_vertex>', `
        #include <skinning_vertex>
        vec3 chin = ${point(2,0,1.376,.043)};
        cloakPush(transformed, chin, chin, .243);
        ${arm(1,3)}
        ${arm(-1,5)}
        cloakPush(transformed, ${point(0,0,.94,z+.04)}, ${point(1,0,1.04,z+.033)}, .127);
      `)
    }
    const material = src.material.clone()
    // 只畫正面：抬手、扭腰時內裡會擠出毛面，兩面都畫就露出一塊塊橘色皮裡。影子仍兩面都算。
    material.side = THREE.FrontSide
    material.shadowSide = THREE.DoubleSide
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
    for (const m of [material, depth]) {
      m.skinning = true
      m.onBeforeCompile = patch
      m.customProgramCacheKey = () => key
    }
    const pair = { material, depth }
    materials.set(key, pair)
    return pair
  }

  // 暫時斷線時仍顯示退回版。利用既有外觀同步重試，不為每個角色留計時器。
  function retry(state) {
    state.delay = Math.min(60000, (state.delay || 1000) * 2)
    state.retryAt = performance.now() + state.delay
  }

  async function wear(root, sex) {
    const want = root.userData.cloakWant
    const g = await load()
    if (root.userData.cloakWant !== want) return
    if (!g) { root.userData.cloakWant = null; return }
    if (!want || want.sex !== sex || root.userData.cloak !== want.previous) return
    const [solver,wasm] = useShapes ? await Promise.all([loadShapes(sex),collision()]) : [null,null]
    if (root.userData.cloakWant !== want) return
    if (want.previous && (!solver || !wasm)) {
      retry(want.previous)
      root.userData.cloakWant = null
      return
    }
    const sk = bodyMesh(root)
    const src = g.scene.getObjectByName(CLOAK_NODE + '_' + sex)
    if (!sk || !src) { root.userData.cloakWant = null; return }
    const names = g.parser.json.extras?.bones?.[sex] || []
    const map = remapJoints(names, sk.skeleton.bones)
    const geo = src.geometry.clone()
    const J = geo.attributes.skinIndex
    const idx = new Uint16Array(J.count * 4)
    for (let i = 0; i < J.count; i++) for (let k = 0; k < 4; k++) idx[i * 4 + k] = map[J.array[i * 4 + k]] ?? 0
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4))
    const run = solver && solver.n === sk.geometry.attributes.position.count && solver.v === J.count &&
      shapes(solver, sk.skeleton.bones.map(b => b.name), garment(wasm,sk.geometry,geo,sex,solver))
    const { material, depth } = surfaces(src, sex, sk.skeleton.bones, !!run)
    const mesh = new THREE.SkinnedMesh(geo, material)
    mesh.customDepthMaterial = depth
    mesh.name = CLOAK_NODE
    mesh.castShadow = true
    mesh.frustumCulled = false
    mesh.position.copy(sk.position)
    mesh.quaternion.copy(sk.quaternion)
    mesh.scale.copy(sk.scale)
    // 新資料已完整才換下舊披肩。套回身體遮蔽前先還原原材質。
    if (want.previous) remove(root)
    sk.parent.add(mesh)
    mesh.bind(sk.skeleton, sk.bindMatrix)
    root.userData.cloak = { mesh, sex, fit: run && correction(sk, mesh, run), restore: run && cover(THREE, sk, solver) }
    if (run) actors.add(root)
    if (useShapes && (!solver || !wasm) && globalThis.DecompressionStream && globalThis.WebAssembly)
      retry(root.userData.cloak)
    root.userData.cloakWant = null
    fitHair(root.userData.cloak, want.hair)
  }

  return {
    load, render,
    // 換 root 前對舊的呼叫 apply(root, sex, false)，也會取消未完成的載入。
    apply(root, sex, on, hair = null) {
      if (!root) return
      const cur = root.userData.cloak
      if (!on) {
        root.userData.cloakWant = null
        remove(root)
        return
      }
      const pending = root.userData.cloakWant
      if (cur && cur.sex === sex && cur.mesh.parent) {
        fitHair(cur, hair)
        if (pending) { pending.hair = hair; return }
        if (!cur.retryAt || performance.now() < cur.retryAt) return
        root.userData.cloakWant = { sex, hair, previous: cur }
        wear(root, sex)
        return
      }
      if (pending && pending.sex === sex) { pending.hair = hair; return }
      if (cur) remove(root)
      root.userData.cloakWant = { sex, hair, previous: root.userData.cloak }
      wear(root, sex)
    },
    worn: (root) => !!root?.userData.cloak,
  }
}
