// T79。地表的遠景層只用既有物件的資料，不改碰撞、出生點或地圖亂數。
const fogVertex = '#include <fog_vertex>'
const fogFragment = '#include <fog_fragment>'
const grain = 'fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))'

// SBn、HTn、FEn 的四個正交視角。和樹看板一樣，先預乘 alpha 再縮 mip。
// 對相鄰視角插值，近端用和實體互補的點陣，遠端在霧裡退去。
function shrubs(T, w, band) {
  const g = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  const n = w.cover.length
  const roots = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4)
  const shape = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4)
  const lean = new T.InstancedBufferAttribute(new Float32Array(n * 2), 2) // 順坡傾斜，和近處網格同一份
  for (let i = 0; i < n; i++) {
    const e = w.cover[i],
      k = e.t === 'sb' ? 0 : e.t === 'ht' ? 1 : 2
    const h = e.s * (k ? 0.88 + 0.24 * e.u : 0.9 + 0.2 * e.u)
    roots.setXYZW(i, e.x - 600, e.h - 0.05 * e.s, 550 - e.y, h)
    shape.setXYZW(i, e.r, k, e.s * (k ? 2.7 : 1.69), 0.9 + 0.2 * e.u)
    lean.setXY(i, e.lx || 0, e.lz || 0)
  }
  g.setAttribute('lean', lean)
  g.setAttribute('root', roots)
  g.setAttribute('shape', shape)
  g.instanceCount = n
  const atlas = new T.TextureLoader().load(
    new URL('./cover.png', import.meta.url).href,
    () => {
      band.ready = true
    },
    undefined,
    () => console.warn('地被圖集載入失敗，保留網格'),
  )
  atlas.premultiplyAlpha = true
  const uniforms = T.UniformsUtils.clone(T.UniformsLib.fog)
  uniforms.atlas = { value: atlas }
  uniforms.band = band
  uniforms.missing = { value: new T.Vector3() }
  const m = new T.ShaderMaterial({
    fog: true,
    uniforms,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec4 root,shape;
      attribute vec2 lean;
      uniform vec4 band;
      uniform vec3 missing;
      varying vec4 st;
      varying vec3 tint;
      varying vec2 fade;
      void main(){
        vec3 eye=cameraPosition-root.xyz;
        float d=length(eye);
        float fallback=shape.y<.5?missing.x:shape.y<1.5?missing.y:missing.z;
        if((d<band.x&&fallback<.5)||d>band.w){gl_Position=vec4(2.,2.,2.,1.);return;}
        float a=atan(eye.x,eye.z)-shape.x;
        float side=sin(a);
        float width=shape.z*mix(mix(.95,1.35,side*side),1.,step(.5,shape.y));
        vec3 right=normalize(vec3(eye.z+.0001,0.,-eye.x));
        vec3 p=root.xyz+right*position.x*width;
        float up=(.5+position.y*1.35)*root.w;
        p+=vec3(lean.x*up,up,lean.y*up);
        vec4 mvPosition=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        ${fogVertex}
        st=vec4(uv,mod(a*.63661977,4.),shape.y);
        tint=vec3(shape.w);
        fade=vec2(max(fallback,smoothstep(band.x,band.y,d)),smoothstep(band.z,band.w,d));
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform sampler2D atlas;
      varying vec4 st;
      varying vec3 tint;
      varying vec2 fade;
      void main(){
        float noise=${grain};
        if(noise>=fade.x||noise<fade.y)discard;
        vec2 uv0=vec2(st.x,3.-st.w+st.y);
        float a=floor(st.z);
        vec4 t=mix(texture2D(atlas,(uv0+vec2(a,0.))*.25,-.5),
                   texture2D(atlas,(uv0+vec2(mod(a+1.,4.),0.))*.25,-.5),smoothstep(.18,.82,fract(st.z)));
        if(t.a<.31)discard;
        gl_FragColor=vec4(t.rgb/t.a*tint,1.);
        ${fogFragment}
      }`,
  })
  const mesh = new T.Mesh(g, m)
  mesh.name = '遠景灌木'
  mesh.frustumCulled = mesh.visible = false
  w.scene.add(mesh)
  return mesh
}

// 平原遠端以稀疏的扇形草簇補足輪廓，位置鎖在世界格子。只在鏡頭移動 12 m 後重填。
function meadow(T, w, band) {
  const g = new T.InstancedBufferGeometry()
  const pos = [],
    color = []
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.18
    pos.push(x - 0.12, 0, 0, x + 0.12, 0, 0, x * 1.5, 0.32 + 0.16 * Math.cos(i * 4), 0)
    color.push(0.34, 0.4, 0.13, 0.34, 0.4, 0.13, 0.74, 0.78, 0.38)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  let cells = new T.InstancedBufferAttribute(new Float32Array(32000 * 4), 4).setUsage(T.DynamicDrawUsage)
  g.setAttribute('cell', cells)
  g.instanceCount = 0
  const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.band = band
    sh.vertexShader =
      'attribute vec4 cell;uniform vec4 band;\n' +
      sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace(
        '#include <begin_vertex>',
        `
        float d=distance(cell.xyz,(-viewMatrix[3].xyz)*mat3(viewMatrix));
        float k=cell.w*smoothstep(band.x*.42,band.x*.93,d)*(1.-smoothstep(band.z-12.,band.w,d));
        vec3 transformed=cell.xyz+vec3(viewMatrix[0][0]*position.x,position.y,viewMatrix[2][0]*position.x)*k;
      `,
      )
  }
  m.customProgramCacheKey = () => 'meadow79'
  const mesh = new T.Mesh(g, m)
  mesh.name = '遠景草簇'
  mesh.frustumCulled = false
  w.scene.add(mesh)
  let cx = Infinity,
    cy = Infinity,
    last = 0
  return function update(radius) {
    mesh.visible = radius > 0
    if (!radius) return
    const x = w.camera.position.x + 600,
      y = 550 - w.camera.position.z
    if (radius === last && (x - cx) ** 2 + (y - cy) ** 2 < 144) return
    cx = x
    cy = y
    last = radius
    const { R, NX, NY, RG, G, AW, hash, gridH, waterAt, inFootG } = w
    const r = radius + 14,
      right = Math.min(NX - 2, (x + r) / R),
      top = Math.min(NY - 2, (y + r) / R)
    // 以整個網格外框作上限，避免大半徑截斷北側。重新綁定時清掉 r128 的實例上限。
    const capacity = radius > 230 ? Math.ceil(2 * (360 + 14) / R + 2) ** 2 : 32000
    if (capacity !== cells.count) {
      g.dispose()
      delete g._maxInstanceCount
      cells = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage)
      g.setAttribute('cell', cells)
    }
    let n = 0
    for (let j = Math.max(0, Math.floor((y - r) / R)); j <= top; j++) {
      for (let i = Math.max(0, Math.floor((x - r) / R)); i <= right; i++) {
        const k = j * NX + i,
          ri = RG[k],
          p = k * 4
        if (!ri || ri === 1 || ri === 12 || G[k] > 86 || AW[p] + AW[p + 1] + AW[p + 2] + AW[p + 3] > 0.18) continue
        const X = (i + hash(i, j) - 0.5) * R,
          Y = (j + hash(j + 0.4, i) - 0.5) * R
        if ((X - x) ** 2 + (Y - y) ** 2 > r * r || inFootG(X, Y, 0.2)) continue
        const h = gridH(X, Y)
        if (h <= waterAt(X, Y) + 0.14) continue
        cells.setXYZW(n++, X - 600, h - 0.05, 550 - Y, 0.75 + 0.6 * hash(i + 0.2, j))
      }
    }
    g.instanceCount = n
    if (n) {
      cells.updateRange.count = n * 4
      cells.needsUpdate = true
    }
  }
}

// 接地暗部烘到單通道地圖。樹冠、地被、石塊和房屋用不同的半徑，房屋按實際朝向。
function contactMap(T, w) {
  const n = Math.min(2048, w.renderer.capabilities.maxTextureSize),
    scale = n / 1200
  const pixels = new Uint8Array(n * n)
  function stamp(x, y, a, b, angle, strength) {
    x *= scale
    y *= scale
    a = Math.max(1, a * scale)
    b = Math.max(1, b * scale)
    const r = Math.ceil(a + b),
      c = Math.cos(angle),
      s = Math.sin(angle)
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(n - 1, y + r); j++)
      for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(n - 1, x + r); i++) {
        const dx = i + 0.5 - x,
          dy = j + 0.5 - y,
          u = (dx * c + dy * s) / a,
          v = (dy * c - dx * s) / b
        const f = 1 - u * u - v * v
        if (f > 0) pixels[j * n + i] = Math.max(pixels[j * n + i], strength * f * f)
      }
  }
  for (const e of w.trees) stamp(e.x, e.y, e.s * 0.56, e.s * 0.56, 0, 114)
  for (const e of w.cover) stamp(e.x, e.y, e.s * 1.6, e.s * 1.6, 0, 128)
  for (const s of w.scenery)
    if (s.range === 180)
      for (let i = 0; i < s.src.length; i += 16) {
        const r = Math.abs(s.src[i + 5]) * 1.95
        stamp(s.src[i + 12] + 600, 550 - s.src[i + 14], r, r, 0, 175)
      }
  for (const e of w.foot) if (e.r < 40) stamp(e.X, e.Y, e.hx * 1.55 + 1, e.hz * 1.55 + 1, e.rot, 187)
  const tex = new T.DataTexture(pixels, n, n, w.renderer.capabilities.isWebGL2 ? T.RedFormat : T.LuminanceFormat)
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

// 以發光源在畫面上的投影估算光暈，不讓天空、白牆、UI 或普通材質一起泛光。
function halos(T, w) {
  const g = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  const src = new T.InstancedBufferAttribute(new Float32Array(w.lights.length * 4), 4)
  for (let i = 0; i < w.lights.length; i++) src.setXYZW(i, ...w.lights[i])
  g.setAttribute('source', src)
  g.instanceCount = w.lights.length
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: `attribute vec4 source;varying vec2 p;varying float power;
      void main(){
        vec4 v=viewMatrix*vec4(source.xyz,1.);
        p=position.xy*2.;
        power=(source.w>2.? .19:.095)*(1.-smoothstep(22.,80.,-v.z));
        v.xy+=position.xy*source.w;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `varying vec2 p;varying float power;
      void main(){float d=dot(p,p);gl_FragColor=vec4(vec3(1.,.54,.19)*(exp(-5.*d)+.5*exp(-25.*d))*power,1.);}`,
  })
  const mesh = new T.Mesh(g, mat)
  mesh.name = '燈火光暈'
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  w.scene.add(mesh)
  return mesh
}

export function landscape(T, w) {
  const band = { value: new T.Vector4(), ready: false }
  const hedge = shrubs(T, w, band),
    grass = meadow(T, w, band),
    glow = halos(T, w)
  const ao = w.renderer.capabilities.maxTextures >= 13 ? contactMap(T, w) : null
  // 最近四位 NPC 共用地面接觸陰影。只更新位置，沿用場景既有角色清單。
  const contacts = Array.from({ length: 4 }, () => new T.Vector3(0, -1000, 0))
  const distance = new Float32Array(4)
  function nearPeople() {
    const actors = window.__v6?.NPCMIX
    distance.fill(400)
    for (let i = 0; i < 4; i++) contacts[i].set(0, -1000, 0)
    if (!actors) return
    for (let i = 0; i < actors.length; i++) {
      const root = actors[i].g
      if (!root.visible) continue
      const d = root.position.distanceToSquared(w.camera.position)
      let k = 3
      if (d >= distance[k]) continue
      while (k > 0 && d < distance[k - 1]) {
        distance[k] = distance[k - 1]
        contacts[k].copy(contacts[k - 1])
        k--
      }
      distance[k] = d
      contacts[k].copy(root.position)
    }
  }
  const hearth = w.lights.find((e) => e[3] > 3)
  return {
    // 水面已在進場時建立。共用遊戲秒數，暫停與逐格重播時雲層也跟著走。
    seconds: w.scene.children.find((o) => o.material?.uniforms?.tW)?.material.uniforms.uT ?? { value: 0 },
    warmth: { value: 0 },
    rich: { value: 0 },
    toSun: { value: new T.Vector3(0, 1, 0) },
    // r128 不會給沒有環境貼圖的 Lambert 地面傳 cameraPosition。
    eye: { value: w.camera.position },
    bankDepth: { value: null },
    contacts: { value: contacts },
    hearth: { value: hearth ? new T.Vector3(hearth[0], hearth[1], hearth[2]) : new T.Vector3(0, -1000, 0) },
    band,
    ao,
    update(level,tier) {
      const high = level === 2
      this.rich.value = tier === 'extreme' ? 2 : tier === 'ultra' ? 1 : 0
      if (high) nearPeople()
      if(high&&tier==='extreme')band.value.set(99,121,310,360)
      else if(high&&tier==='ultra')band.value.set(72,88,240,285)
      else band.value.set(high ? 52 : 33, high ? 64 : 42, high ? 195 : 112, high ? 230 : 142)
      hedge.visible = level > 0 && band.ready
      // 近景網格晚到或失敗時，先用同款圖集補上近景。
      if (hedge.visible)
        hedge.material.uniforms.missing.value.set(w.cvM.sb ? 0 : 1, w.cvM.ht ? 0 : 1, w.cvM.fe ? 0 : 1)
      glow.visible = high
      grass(level ? band.value.w : 0)
    },
  }
}
