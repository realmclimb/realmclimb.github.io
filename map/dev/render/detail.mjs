import { ramparts } from './visibility206.mjs'
// 在排序完成後選擇材質，保留原本的繪製次序。只共用同一來源的貼圖和掛鉤。
function releaseSolid() {
  this.rcSolid?.dispose()
  this.rcBlend?.dispose()
  this.rcSolid = this.rcBlend = null
  this.removeEventListener('dispose', releaseSolid)
}
function solidFor(g, o) {
  const cut = g.attributes.detailCut || o.instanceColor, min = g.attributes.detailMin
  if (!cut || !o.count) return this
  let full = true
  for (let i = 0; i < o.count; i++) {
    if (cut.getX(i) !== 1 || (min && min.getX(i) !== 0)) {
      full = false
      break
    }
  }
  const slot = full ? 'rcSolid' : 'rcBlend'
  const cached = this[slot]
  if (cached) {
    if (cached.map === this.map && cached.normalMap === this.normalMap && cached.side === this.side &&
        cached.onBeforeCompile === this.onBeforeCompile) return cached
    releaseSolid.call(this)
  }
  const m = this[slot] = this.clone(), key = this.customProgramCacheKey()
  m.rcFull = full
  m.onBeforeCompile = this.onBeforeCompile
  m.customProgramCacheKey = () => key + (full ? '|完整' : '|精模交接')
  this.addEventListener('dispose', releaseSolid)
  return m
}

// r128。不透明層共用螢幕點陣，按門檻分配互補像素。1 表示全畫。
// 一般交接帶用兩層，闊葉樹的兩道交接帶重疊時最多用三層。
export function dissolve(m, plant, band=false, T=null) {
  m.rcSolidFor = solidFor
  const hook = m.onBeforeCompile,
    key = m.customProgramCacheKey()
  m.customProgramCacheKey = () => key + (band ? '|樹冠中段' : plant ? '|植被過渡' : '|建物過渡')
  m.onBeforeCompile = function (sh, r) {
    hook.call(this, sh, r)
    // r128 的 PCFSoft 對九格深度各做硬切，斜照門框時會沿牆留下三角齒。
    // 日光深度範圍 1～600 m，僅在遮擋交界前後各 4 cm 漸變，保留原有投影位置及取樣數。
    if (!plant && T) {
      const shadow = T.ShaderChunk.shadowmap_pars_fragment.replace(
        'return step( compare, unpackRGBAToDepth',
        'return smoothstep( compare-0.000067, compare+0.000067, unpackRGBAToDepth',
      )
      sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>', shadow)
    }
    if (this.rcFull !== undefined) {
      // 建物的 instanceColor 只有交接門檻，原著色器固定乘白色。樹木則保留每株色差和風擺。
      if (!plant) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '')
      if (this.rcFull) return
    }
    const init = plant ? 'vDetail=detailCut;' : 'vDetail=instanceColor.x;vColor=vec3(1.);'
    // 中景樹冠只取兩個門檻之間的片段。其他材質不增加屬性。
    sh.vertexShader =
      (band ? 'attribute float detailMin; varying float vMin;\n' : '') +
      'varying float vDetail;\n' +
      (plant ? 'attribute float detailCut;\n' : '') +
      sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n' + init + (band ? 'vMin=detailMin;' : ''))
    sh.fragmentShader =
      (band ? 'varying float vMin;\n' : '') +
      'varying float vDetail;\n' +
      sh.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
    if(vDetail<1.${band ? "||vMin>0." : ""}){
      float q=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(${band ? 'q<vMin||q>=vDetail' : 'vDetail<0.?q< -vDetail:q>=vDetail'}) discard;
    }`,
      )
  }
}
// 蘋果樹和樺樹等共用幾何，不共用實例門檻。
export function plantMesh(T, o, cap) {
  const g = new T.BufferGeometry()
  for (const k in o.g.attributes) g.setAttribute(k, o.g.attributes[k])
  g.setIndex(o.g.index)
  g.setAttribute(
    'detailCut',
    new T.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1).setUsage(T.DynamicDrawUsage),
  )
  return new T.InstancedMesh(g, o.m, cap)
}

// r128 先送陰影，再對主畫面呼叫 onBeforeRender。主畫面零實例直接返回，
// 陰影沿用中模輪廓，不讓相機背後的高模再送一次。還原 count 供下一格及量測使用。
function hideCaster() {
  this.userData.savedCount = this.count
  this.count = 0
}
function showCaster() {
  this.count = this.userData.savedCount
}
export function shadowOnly(im) {
  im.castShadow = true
  im.receiveShadow = false
  im.onBeforeRender = hideCaster
  im.onAfterRender = showCaster
  return im
}
// 球測通過後，以局部盒在六個視錐平面上的最大投影作第二道測試。
// 支援非等比縮放及旋轉。保留 5 cm 給量化與 GPU 矩陣捨入。
export function outsideBox(planes, m, {min:a,max:b}) {
  for(let i=0;i<6;i++){
    const {normal:n,constant:k}=planes[i]
    const x=n.x*m[0]+n.y*m[1]+n.z*m[2], y=n.x*m[4]+n.y*m[5]+n.z*m[6], z=n.x*m[8]+n.y*m[9]+n.z*m[10]
    if(k+n.x*m[12]+n.y*m[13]+n.z*m[14]+x*(x<0?a.x:b.x)+y*(y<0?a.y:b.y)+z*(z<0?a.z:b.z)<-.05)return true
  }
  return false
}

// 反繞三角形，補回負行列式造成的正反面顛倒。法線由實例矩陣換算，不必改。
export function unmirror(T, src) {
  const g = new T.BufferGeometry(),
    n = src.index ? src.index.count : src.attributes.position.count,
    a = src.index ? src.index.array.slice(0, n) : Uint32Array.from({ length: n }, (_, i) => i)
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k])
  for (let i = 0; i + 2 < n; i += 3) {
    const v = a[i + 1]
    a[i + 1] = a[i + 2]
    a[i + 2] = v
  }
  g.setIndex(new T.BufferAttribute(a, 1))
  g.boundingBox = src.boundingBox
  g.boundingSphere = src.boundingSphere
  return g
}

export function createDetail(T, scene, items) {
  const caster = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, toneMapped: false }),
    batches = new Map(),
    mirrored = new Map(),
    list = [],
    fr = new T.Frustum(),
    vp = new T.Matrix4()
  const walls=ramparts(T)
  let tight = false, dirty = true,
    active = false
  // 只把相鄰的靜態來源收進同一層，維持 r128 主畫面和陰影的走訪次序。
  // 不用 Group，避免重設物件的 groupOrder。低畫質直接顯示來源。
  const sources = []
  function addSource(root, lod) {
    let block = sources[sources.length - 1]
    if (!block || scene.children[scene.children.length - 1] !== block) {
      block = new T.Object3D()
      block.visible = !active
      sources.push(block)
      scene.add(block)
    }
    block.add(root)
    // 來源階層只會在換模時改變。父矩陣仍逐格計算，郵船升降時當格就能更新子樹。
    const update = lod.updateMatrixWorld, last = new T.Matrix4()
    let valid = false
    lod.updateMatrixWorld = function (force) {
      if (valid && !this.userData.refresh && last.equals(root.matrixWorld)) return
      update.call(this, true)
      last.copy(root.matrixWorld)
      valid = true
      this.userData.refresh = false
    }
  }
  // 同一份幾何的所有重複物件只建立一組緩衝。區分投影與不投影，避免陰影重畫整片城鎮。
  // 實例批次只看整批的矩陣決定正反面，不看單一實例。鏡射的來源（A13 外梯）若混在一般批次，
  // 正面會被剔掉、只剩背面板子，所以另立一批，索引反繞一次。
  // 頂點緩衝與來源共用，釋放前先解除共用（drop），否則來源的緩衝會一起被刪。
  function drop(g) {
    if (!g) return
    for (const k in g.attributes) g.deleteAttribute(k)
    g.dispose()
  }
  function shape(b) {
    if (!b.flip) return b.src.geometry
    const g = b.src.geometry
    if (b.from === g) return b.geo
    const old = b.geo
    b.from = g
    b.geo = unmirror(T, g)
    if (old) {
      if (b.view) b.view.geometry = b.geo
      if (b.shadow) b.shadow.geometry = b.geo
      drop(old)
    }
    return b.geo
  }
  function batch(src) {
    const flip = src.matrixWorld.determinant() < 0,
      pool = flip ? mirrored : batches
    let b = pool.get(src.material)
    if (b) {
      // 背景換模時來源材質身分不變，已建立的實例批次也要換回對應的貼圖和面向。
      b.m.map = src.material.map
      b.m.normalMap = src.material.normalMap
      if (b.m.side !== src.material.side) {
        b.m.side = src.material.side
        b.m.needsUpdate = true
      }
      b.src=src
      if(b.view)b.view.geometry=shape(b)
      if(b.shadow)b.shadow.geometry=shape(b)
      return b
    }
    const m = src.material.clone()
    m.onBeforeCompile = src.material.onBeforeCompile
    dissolve(m, false, false, T)
    b = { src, m, flip, shadow: null, view: null, cap: 0 }
    pool.set(src.material, b)
    list.push(b)
    src.material.addEventListener('dispose', release)
    return b
  }
  function release() {
    this.removeEventListener('dispose', release)
    for (const pool of [batches, mirrored]) {
      const b = pool.get(this)
      if (!b) continue
      for (const im of [b.shadow, b.view])
        if (im) {
          scene.remove(im)
          im.dispose()
        }
      drop(b.geo)
      b.m.dispose()
      pool.delete(this)
      list.splice(list.indexOf(b), 1)
    }
    dirty = true
  }
  function allocate(b, shadow) {
    const im = new T.InstancedMesh(shape(b), shadow ? caster : b.m, b.cap)
    im.userData.uploaded = 0
    im.userData.matrixDirty = im.userData.cutDirty = false
    im.name = '分級實例 ' + (b.src.name || b.src.parent.name)
    im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(b.cap * 3), 3)
    im.instanceMatrix.setUsage(T.DynamicDrawUsage)
    im.instanceColor.setUsage(T.DynamicDrawUsage)
    im.frustumCulled = false
    im.receiveShadow = true
    if (shadow) shadowOnly(im)
    else im.castShadow = false
    im.count = 0
    scene.add(im)
    return im
  }
  function rebuild() {
    for (const item of items) {
      const lod = item.lod
      // 串流只重建實際換模的位置。已載好的 700 多個位置沿用原矩陣與包圍球。
      if (item.parts && !lod.userData.changed) continue
      lod.userData.changed = false
      if (item.parts) for (const layer of item.parts) for (const part of layer) part.b.cap--
      lod.parent.updateWorldMatrix(true, true)
      item.parts = lod.levels.map((l) => {
        const list = []
        l.object.traverse((o) => {
          if (!o.isMesh) return
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
          const b = batch(o)
          b.cap++
          list.push({
            b,
            matrix: o.matrixWorld,
            ball: o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld),
          })
        })
        return list
      })
    }
    for (const b of list)
      for (const key of ['shadow', 'view']) {
        const im = b[key]
        if (im && im.instanceMatrix.count < b.cap) {
          scene.remove(im)
          im.dispose()
          b[key] = null
        }
      }
    dirty = false
  }
  function submit(parts, cut, shadow) {
    for (let j = 0; j < parts.length; j++) {
      const p = parts[j],
        b = p.b
      if (!shadow) {
        if (!fr.intersectsSphere(p.ball)||walls.hidden(b.src.geometry,p.matrix)) continue
        if (tight) {
          const g = b.src.geometry
          if (g.attributes.position.count > 20000 && !g.attributes.position.normalized) {
            if (!g.boundingBox) g.computeBoundingBox()
            if (outsideBox(fr.planes, p.matrix.elements, g.boundingBox)) continue
          }
        }
      }
      const im = shadow ? b.shadow || (b.shadow = allocate(b, true)) : b.view || (b.view = allocate(b, false))
      const i = im.count++
      // 靜止鏡位仍可能有郵船升降、物件換序和淡入淡出。依實際 Float32 內容分開判斷。
      const state = im.userData, pos = i * 16, a = im.instanceMatrix.array, e = p.matrix.elements
      if (!state.matrixDirty && i < state.uploaded) {
        for (let k = 0; k < 16; k++) {
          if (a[pos+k] !== Math.fround(e[k])) { state.matrixDirty = true; break }
        }
      } else state.matrixDirty = true
      if (state.matrixDirty) im.setMatrixAt(i, p.matrix)
      if (i >= state.uploaded || im.instanceColor.getX(i) !== Math.fround(cut)) {
        state.cutDirty = true
        im.instanceColor.setX(i, cut)
      }
    }
  }
  function update(camera, quality) {
    const range=quality==='extreme'?120:quality==='ultra'?75:54
    const enabled = quality !== 'low'
    if (enabled !== active) {
      active = enabled
      for (const block of sources) block.visible = !active
      for (const item of items) item.lod.visible = !active
      for (let i = 0; i < list.length; i++) {
        const b = list[i]
        if (b.shadow) b.shadow.visible = false
        if (b.view) b.view.visible = false
      }
    }
    if (!enabled) return

    const test = scene.userData.test188k
    walls.update(camera, quality==='mid' || scene.userData.before206 ? null : globalThis.__v6)
    tight = (quality==='extreme'||(quality==='ultra'&&!scene.userData.before206b)) && test!=='before'
    if (dirty) rebuild()
    for (let i = 0; i < list.length; i++) {
      const b = list[i]
      if (b.shadow) b.shadow.count = 0
      if (b.view) b.view.count = 0
    }
    fr.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (let j = 0; j < items.length; j++) {
      const item = items[j],
        root = item.lod.parent
      if (!root.visible) continue
      const d = root.position.distanceTo(camera.position),
        levels = item.lod.levels,
        parts = item.parts
      if (d < range) submit(parts[1].length ? parts[1] : parts[0], 1, true)
      let i = 0
      for (; i + 1 < levels.length; i++) {
        const edge = levels[i + 1].distance,
          w = Math.min(6, edge * 0.066)
        if (d >= edge + w) continue
        if (d > edge - w && parts[i].length && parts[i + 1].length) {
          const k = (d - edge + w) / (2 * w)
          if (k < 1) submit(parts[i], -k, false)
          if (k > 0) submit(parts[i + 1], k, false)
          i = -1
        } else if (d >= edge) i++
        break
      }
      if (i >= 0) submit(parts[i], 1, false)
    }
    for (let i = 0; i < list.length; i++) {
      const b = list[i]
      finish(b.shadow)
      finish(b.view)
    }
  }
  function finish(im) {
    if (!im) return
    im.visible = !!im.count
    if (im.visible) {
      const state = im.userData
      if (state.matrixDirty) {
        im.instanceMatrix.updateRange.count = im.count * 16
        im.instanceMatrix.needsUpdate = true
      }
      if (state.cutDirty) {
        im.instanceColor.updateRange.count = im.count * 3
        im.instanceColor.needsUpdate = true
      }
      state.uploaded = im.count
      state.matrixDirty = state.cutDirty = false
    }
  }
  return {
    update,
    addSource,
    changed(lod) {
      if (!lod?.isLOD) return
      lod.userData.refresh = true
      lod.userData.changed = true
      dirty = true
    },
  }
}

// 原檔有正反面共用頂點的葉片，兩邊加總會抵消。只補零法線，取最大相鄰面的方向。
// s1Geo 已轉浮點，hqx 仍為正規化整數。r128 的 setXYZ 直接寫入底層陣列。
// 分批補法線，跨批保留每個頂點遇過的最大面積。只在解碼期間執行。
export function* normalBatches(T, g) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    index = g.index
  let missing = 0
  for (let i = 0; i < n.count; i++) {
    if (i && !(i & 8191)) yield
    if (!n.getX(i) && !n.getY(i) && !n.getZ(i)) missing++
  }
  if (!missing) return 0
  const packed = n.normalized && n.data?.array instanceof Int8Array
  const weights = new Float64Array(n.count)
  for (let i = 0; i < n.count; i++) {
    if (i && !(i & 8191)) yield
    if (n.getX(i) || n.getY(i) || n.getZ(i)) weights[i] = Infinity
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  for (let i = 0; i < (index ? index.count : p.count); i += 3) {
    if (i && !(i & 2047)) yield
    const x = index ? index.getX(i) : i,
      y = index ? index.getX(i + 1) : i + 1,
      z = index ? index.getX(i + 2) : i + 2
    if (weights[x] === Infinity && weights[y] === Infinity && weights[z] === Infinity) continue
    a.fromBufferAttribute(p, x)
    b.fromBufferAttribute(p, y).sub(a)
    c.fromBufferAttribute(p, z).sub(a)
    b.cross(c)
    const w = b.lengthSq()
    if (!w) continue
    b.multiplyScalar(1 / Math.sqrt(w))
    for (let j = 0; j < 3; j++) {
      const v = j === 0 ? x : j === 1 ? y : z
      if (w > weights[v]) {
        weights[v] = w
        if (packed) n.setXYZ(v, Math.round(b.x * 127), Math.round(b.y * 127), Math.round(b.z * 127))
        else n.setXYZ(v, b.x, b.y, b.z)
      }
    }
  }
  for (let i = 0; i < n.count; i++) {
    if (i && !(i & 8191)) yield
    if (!weights[i]) n.setXYZ(i, 0, packed ? 127 : 1, 0)
  }
  n.needsUpdate = true
  return missing
}

export function fillMissingNormals(T,g) {
  const work=normalBatches(T,g)
  let result
  do { result=work.next() } while(!result.done)
  return result.value
}
