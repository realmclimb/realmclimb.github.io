// 城鎮夜燈。沿用晝夜權重與 emitters，不依視角決定哪盞燈亮。
// 建築沒有玻璃子網格。以下為模型立面比例（正、左、背、右），不是地圖座標。
// 欄位為立面、橫向半寬比例、離地高度比例、外牆深度比例、窗半寬、窗半高。
// 多窗共用一排，著色時再按原材質和實際遮擋保留窗框。
// prettier-ignore
const panes = {
  A07: [[0,[-.41,0,.41],.48,.62,.46,.41],[0,[-.51],.21,.69,.5,.46],
    [1,[0],.49,.82,.5,.48],[3,[0],.49,.82,.5,.48],[2,[0],.49,.69,.5,.48]],
  A10: [[1,[0],.63,.94,.79,.84],[1,[0],.33,.94,.78,.81],[2,[-.24,.24],.41,.7,.88,1]],
  A13: [[0,[-.35,.31],.47,.62,.58,.64],[0,[-.35,.31],.70,.62,.58,.64],
    [2,[0],.27,.83,.61,.64],[2,[0],.59,.83,.6,.66],
    [1,[0],.47,.81,.6,.65],[3,[0],.47,.84,.6,.65]],
  A15: [[2,[0],.33,.74,.85,.84],[1,[0],.33,.9,.8,.79],[3,[0],.33,.9,.8,.79]],
  A16: [[2,[0],.38,.75,.63,.68],[1,[-.32],.38,.89,.67,.66],[3,[.32],.38,.89,.67,.66]],
  A17: [[1,[.44],.38,.88,.76,.65],[2,[-.43],.38,.9,.76,.65],[3,[-.44],.38,.88,.76,.65]],
  A23: [[1,[0],.49,.87,.48,.45],[2,[0],.49,.86,.48,.45],[3,[-.48],.49,.87,.48,.45]],
  A21A: [[0,[-.414],.456,.23,.50,.50],[1,[-.30],.456,.83,.53,.50],
    [2,[0],.456,.84,.50,.50],[3,[.30],.456,.83,.53,.50]],
  A21B: [[1,[-.13],.276,.80,.53,.50],[1,[-.13],.59,.79,.53,.50],
    [2,[0],.276,.84,.53,.50],[2,[0],.59,.84,.53,.50],
    [3,[.13],.276,.80,.53,.50],[3,[.13],.59,.79,.53,.50]],
  A21C: [[0,[-.49],.374,.60,.42,.41],[1,[-.34],.374,.85,.46,.41],
    [2,[0],.374,.85,.46,.41],[3,[.17],.374,.86,.46,.41]]
}
// 每戶以公分座標混出不同位元；不讀遊戲亂數、不受載入順序影響。
function household(x, y) {
  let h = Math.imul(Math.round(x * 100), 73856093) ^ Math.imul(Math.round(y * 100), 19349663)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return (h ^ (h >>> 16)) >>> 0
}
const smooth = (x) => ((x = Math.max(0, Math.min(1, x))), x * x * (3 - 2 * x))
const SIZE = 384
const vertexShader = `
attribute vec4 lamp, axis, shape;
varying vec4 L, A, S;
void main(){
  L=lamp; A=axis; S=shape;
  gl_Position=projectionMatrix*viewMatrix*vec4(L.xyz+position*L.w*1.055,1.);
}`
const fragmentShader = `
precision highp sampler2D;
uniform sampler2D zScene, image, z0, z1, z2;
uniform mat4 world, vp, m0, m1, m2;
uniform vec2 pixel;
uniform float fogK, power;
varying vec4 L,A,S;
float testZ(sampler2D tex,vec2 u,float z){
  return smoothstep(-.0007,.0007,z-texture2D(tex,u).r);
}
float shadow(sampler2D tex,mat4 mat,vec3 p){
  vec4 v=mat*vec4(p,1.);
  if(v.w<.4)return 0.;
  vec3 q=.5+.5*v.xyz/v.w;
  float edge=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
  if(edge<=0.)return 0.;
  vec2 d=vec2(.68/${SIZE}.,0.);
  return smoothstep(0.,.09,edge)*.25*(
    testZ(tex,q.xy+d.xy,q.z)+testZ(tex,q.xy-d.xy,q.z)+
    testZ(tex,q.xy+d.yx,q.z)+testZ(tex,q.xy-d.yx,q.z));
}
float blocked(vec3 p){
  vec4 q=vp*vec4(p,1.);
  vec3 u=q.xyz/q.w*.5+.5;
  if(q.w<=0.)return 0.;
  float d=(u.z-texture2D(zScene,u.xy).r)*q.w*q.w;
  vec2 e=min(u.xy,1.-u.xy);
  return smoothstep(.006,.025,d)*(1.-smoothstep(.06,.22,d))*smoothstep(0.,.03,min(e.x,e.y));
}
void main(){
  vec2 uv=gl_FragCoord.xy*pixel;
  float z=texture2D(zScene,uv).r;
  vec4 v=world*vec4(uv*2.-1.,2.*z-1.,1.);
  vec3 eye=v.xyz/v.w;
  vec3 p=eye+cameraPosition;
  vec3 toL=L.xyz-p;
  float d2=dot(toL,toL),r2=L.w*L.w;
  vec3 n=cross(dFdx(eye),dFdy(eye));
  n*=inversesqrt(max(1.e-16,dot(n,n)));
  if(d2>r2||z>=1.)discard;
  vec3 albedo=texture2D(image,uv).rgb;
  float fade=fogK/v.w;
  float strength=power*exp(-fade*fade)*A.w;
  float radial=1.-d2/r2;
  vec3 warm=vec3(1.,.53,.185);
  vec3 rgb;
  if(S.x>0.){
    // 在物件局部空間裁出拱窗，對原有橫豎窗櫺留暗。窗外沿法線單向漏光。
    vec2 f=A.xy;
    float h=dot(-toL.xz,f);
    vec2 b=vec2(dot(toL.xz,vec2(f.y,-f.x)),-toL.y)/S.xy;
    float rim=max(abs(b.x),max(-b.y,length(vec2(b.x,max(0.,b.y-.22)))));
    float mask=(1.-smoothstep(.93,1.1,rim))*(1.-smoothstep(.26,.62,abs(h)));
    float glass=mask*smoothstep(.97,1.34,(albedo.b+.008)/(albedo.r+.008))
        *smoothstep(.18,.69,dot(n.xz,f));
    // 民居窗嵌在單一木牆網格，不能以藍色判斷。十字窗框和外圈留暗。
    if(A.z>.5){
      float edge=A.z>1.5?length(b):rim;
      mask=(1.-smoothstep(.84,1.,edge))*(1.-smoothstep(.08,.15,abs(h)));
      vec2 bar=smoothstep(vec2(.11),vec2(.205),abs(b));
      glass=mask*bar.x*bar.y*smoothstep(.23,.76,dot(n.xz,f));
    }
    float falloff=smoothstep(-.45,0.,h);
    rgb=warm*(glass*(.78-.18*b.y)+.075*mask)+vec3(1.,.42,.12)*(.145*max(0.,1.-d2/6.)*max(0.,1.-d2/6.)*falloff);
    if(h>.0) {
      // 穿過窗櫺的光束隨距離張開。窗外的動態遮蔽與街燈共用名額。
      vec2 pane=vec2(b.x,b.y+h*1.28/S.y)/(1.+.62*h);
      vec2 bars=smoothstep(vec2(.035),vec2(.17),abs(pane));
      float gobo=bars.x*bars.y*(1.-smoothstep(.8,1.12,max(abs(pane.x),abs(pane.y))));
      float a=.48*radial*radial*gobo*smoothstep(.05,.55,h)*max(0.,dot(n,normalize(toL)));
      if(S.w>0.){
        vec3 start=p+n*.045;
        float s=S.z<.5?shadow(z0,m0,start):S.z<1.5?shadow(z1,m1,start):shadow(z2,m2,start);
        a*=1.-s*S.w;
      }
      rgb+=warm*a;
    }
  }else{
    float lambert=max(0.,dot(n,toL)*inversesqrt(max(.01,d2)));
    float a=radial*radial*(.12+.88*lambert)*(1.+(.28+.67*S.w)*(1.-abs(n.y)));
    if(dot(A.xy,A.xy)>.1) a*=.35+.65*smoothstep(-.42,.48,dot(-toL.xz,A.xy));
    vec3 start=p+n*.045;
    float occ=max(blocked(mix(start,L.xyz,.13)),blocked(mix(start,L.xyz,.34)))*.65;
    if(S.w>0.){
      float s=S.z<.5?shadow(z0,m0,start):S.z<1.5?shadow(z1,m1,start):shadow(z2,m2,start);
      occ=mix(occ,max(.96*s,occ),S.w);
    }
    // 石板的光圈向燈芯收束，牆面和人物保留側光。暗縫少反射，亮面不再二次放大。
    float floorK=smoothstep(.62,.94,n.y);
    vec3 bounce=mix(vec3(.35)+min(albedo*2.25,vec3(.85)),
        (vec3(.18)+min(albedo*1.75,vec3(.64)))*radial*.78,floorK);
    rgb=warm*(a*(1.-occ))*bounce;
  }
  gl_FragColor=vec4(rgb*strength,0.);
}`

// 影圖名額獨立於發光。舊燈退到 0 才換矩陣，距離同分時保留原燈。
function choose(slots, candidates, p, dt, late) {
  for (const l of candidates) {
    l.d = l.sleep && !late ? Infinity : Math.hypot(l.x - p.x, l.y - p.y, l.z - p.z)
    l.rank = l.d - (l.slot >= 0 ? 0.9 : 0)
  }
  // 只選前三名。燈清單獨立於繪製順序，不配置臨時排序陣列。
  for (let i = 0; i < Math.min(slots.length, candidates.length); i++) {
    let best = i
    for (let j = i + 1; j < candidates.length; j++) if (byDistance(candidates[j], candidates[best]) < 0) best = j
    const tmp = candidates[i]
    candidates[i] = candidates[best]
    candidates[best] = tmp
  }
  for (const s of slots) {
    const keep = s.lamp && s.lamp.d < 22 && candidates.indexOf(s.lamp) < slots.length
    s.t = Math.max(0, Math.min(1, s.t + Math.min(0.05, dt) * (keep ? (s.ready ? 2.6 : 0) : -3)))
    if (s.lamp && !keep && !s.t) {
      s.lamp.slot = -1
      s.lamp = null
    }
  }
  for (let i = 0; i < Math.min(slots.length, candidates.length); i++) {
    const l = candidates[i]
    if (l.d >= 22 || l.slot >= 0) continue
    for (let k = 0; k < slots.length; k++)
      if (!slots[k].lamp) {
        slots[k].lamp = l
        slots[k].ready = false
        l.slot = k
        break
      }
  }
}
const byDistance = (a, b) => a.rank - b.rank || a.id - b.id

function sources({ emitters, buildings, houses, town }) {
  const all = [],
    project = []
  function put(x, y, z, r, w, fx = 0, fz = 0, width = 0, height = 0, post = false, home = 0, sleep = false) {
    const l = { id: all.length, x, y, z, r, w, fx, fz, width, height, post, home, sleep, slot: -1 }
    all.push(l)
    if (!width || height > 0.45) project.push(l)
  }
  for (const [x, y, z, size] of emitters) {
    const fire = size > 2.5
    put(x, y, z, fire ? 7.2 : 8.4, fire ? 0.34 : 0.39, 0, 0, 0, 0, !fire)
  }
  const names = new Map(houses.map((o) => [o.lod, o.name]))
  for (const b of buildings) {
    if (!b.door) continue
    const key =
      names.get(b.root.children[0]) ||
      town.find((t) => t.m && t.x === b.X && Math.abs(t.y - b.Y) < 0.5)?.id.replace('-', '')
    const pos = b.root.position
    if (b.shop) {
      const x = Math.sin(b.rot),
        z = Math.cos(b.rot)
      const reach = key === 'A16' ? 0.28 : key === 'A15' ? 0.6 : key === 'A13' ? 0.72 : 0.9
      const off = key === 'A14' ? -0.38 * b.hx : key === 'A15' ? 0.53 * b.hx : 0
      put(pos.x + x * b.hz * reach + z * off, b.base + 2.65, pos.z + z * b.hz * reach - x * off, 6.2, 0.61, x, z)
    }
    const rows = panes[key] || []
    const home = key === 'A21B' ? 2 : key === 'A21A' || key === 'A21C' ? 1 : 0
    const seed = home ? household(b.X, b.Y) : 0
    if (home && seed % 100 >= 60) continue
    const first = home ? (seed >>> 8) % rows.length : 0
    const second = home && seed & 128 ? (first + 1 + ((seed >>> 16) % (rows.length - 1))) % rows.length : first
    const sleep = home && (seed >>> 24) % 5 < 2
    for (const [index, [side, row, y, dist, w, h]] of rows.entries()) {
      if (home && index !== first && index !== second) continue
      const a = b.rot - (side * Math.PI) / 2,
        x = Math.sin(a),
        z = Math.cos(a)
      const depth = dist * (side % 2 ? b.hx : b.hz)
      for (const k of row) {
        const off = k * (side % 2 ? b.hz : b.hx)
        put(
          pos.x + x * depth + z * off,
          b.base + y * b.h,
          pos.z + z * depth - x * off,
          Math.min(7.6, 3.15 + y * b.h),
          0.88,
          x,
          z,
          w,
          h,
          false,
          home,
          sleep,
        )
      }
    }
  }
  return { all, project }
}

export function createTownLights(T, data) {
  const { renderer, scene, camera, buildings, emitters, npcs } = data
  const slots = Array.from({ length: 3 }, () => ({ lamp: null, t: 0, map: null }))
  const stats = { lights: 0, maps: 0, calls: 0, triangles: 0, built: 0, actors: 0, blits: 0 }
  const stage = new T.Scene(),
    casters = new T.Scene()
  casters.autoUpdate = false
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false, skinning: true })
  const lampCamera = new T.PerspectiveCamera(141, 1, 0.36, 12)
  lampCamera.up.set(0, 0, -1)
  const clip = new T.Frustum(),
    sphere = new T.Sphere(),
    player = new T.Vector3()
  const u = {
    power: { value: 0 },
    fogK: { value: 0 },
    world: { value: new T.Matrix4() },
    vp: { value: new T.Matrix4() },
    pixel: { value: new T.Vector2() },
    zScene: { value: null },
    image: { value: null },
  }
  for (let i = 0; i < 3; i++) {
    u['z' + i] = { value: null }
    u['m' + i] = { value: new T.Matrix4() }
  }
  const material = new T.ShaderMaterial({
    uniforms: u,
    vertexShader,
    fragmentShader,
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    transparent: true,
    premultipliedAlpha: true,
    // 每個色頻僅補剩餘亮度，疊燈順序不影響結果。
    blending: T.CustomBlending,
    blendSrc: T.OneMinusDstColorFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
  })
  let lights,
    mesh,
    prev,
    visible = false,
    count = -1,
    hero,
    peers
  function rebuild() {
    count = emitters.length + buildings.length
    lights = sources(data)
    for (const s of slots) {
      s.lamp = null
      s.t = 0
      s.ready = false
    }
    if (mesh) {
      stage.remove(mesh)
      mesh.geometry.dispose()
    }
    const g = new T.InstancedBufferGeometry().copy(new T.SphereGeometry(1, 12, 8))
    for (const key of ['lamp', 'axis', 'shape'])
      g.setAttribute(
        key,
        new T.InstancedBufferAttribute(new Float32Array(4 * lights.all.length), 4).setUsage(T.DynamicDrawUsage),
      )
    mesh = new T.Mesh(g, material)
    mesh.frustumCulled = false
    stage.add(mesh)
  }
  function clearMaps() {
    for (const s of slots) {
      if (s.lamp) s.lamp.slot = -1
      s.lamp = null
      s.t = 0
      s.cache?.dispose()
      s.cache = null
      s.ready = false
      s.map?.dispose()
      s.map = null
    }
    u.z0.value = u.z1.value = u.z2.value = null
  }
  function invalidate() {
    for (const s of slots) {
      s.ready = false
      s.t = 0
    }
  }
  renderer.domElement.addEventListener('webglcontextrestored', invalidate)
  function stop() {
    if (visible && scene.onAfterRender === after) scene.onAfterRender = prev
    visible = false
    clearMaps()
    stats.calls = stats.maps = stats.lights = stats.triangles = stats.built = stats.actors = stats.blits = 0
    u.zScene.value = u.image.value = null
  }
  // 只借用現有網格和骨架畫深度，不搬移場景物件、不改日光陰影的投影清單。
  function collect(o) {
    if (o.isMesh && o.castShadow && !o.material.transparent) casters.children.push(o)
  }
  function actor(o, l) {
    if (o?.visible && (o.position.x - l.x) ** 2 + (o.position.z - l.z) ** 2 < (l.r - 0.6) ** 2)
      o.traverseVisible(collect)
  }
  function target() {
    return new T.WebGLRenderTarget(SIZE, SIZE, {
      depthTexture: new T.DepthTexture(SIZE, SIZE, T.UnsignedShortType),
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    })
  }
  // 只重畫移動投影。靜態深度用與 shadow206 相同的 WebGL2 深度複製，
  // READ_FRAMEBUFFER 經由 r128 state 切換，結束時還原到正在繪製的目標。
  function copyDepth(src, dst) {
    const gl = renderer.getContext(),
      bind = gl.READ_FRAMEBUFFER
    const a = renderer.properties.get(src).__webglFramebuffer
    const b = renderer.properties.get(dst).__webglFramebuffer
    renderer.state.bindFramebuffer(bind, a)
    try {
      gl.blitFramebuffer(0, 0, SIZE, SIZE, 0, 0, SIZE, SIZE, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
      stats.blits++
    } finally {
      renderer.state.bindFramebuffer(bind, b)
    }
  }
  function bake(s, l, c) {
    if (!s.cache) s.cache = target()
    for (const b of buildings) {
      const pos = b.root.position
      if (Math.abs(pos.x - l.x) > l.r + b.r || Math.abs(pos.z - l.z) > l.r + b.r) continue
      const lod = b.root.children[0]
      const part = lod?.levels?.[1]?.object
      if (part?.children.length) part.traverse(collect)
      else lod?.traverseVisible(collect)
    }
    for (const batch of data.scenery) {
      const o = batch.im
      if (!o.castShadow || !o.visible || !o.count || data.heads.includes(o.material)) continue
      for (const b of batch.balls)
        if (b.center.distanceToSquared(c.position) < 100) {
          casters.children.push(o)
          break
        }
    }
    renderer.setRenderTarget(s.cache)
    renderer.clear(false, true, false)
    renderer.render(casters, c)
    casters.children.length = 0
    s.ready = true
    stats.built++
  }
  function project(s, i) {
    const l = s.lamp
    if (!l || (!s.ready && stats.built)) return
    const c = lampCamera
    // 街燈的燈罩與上緣位在光源正下方，跳過燈罩厚度，保留燈桿與周圍遮擋。
    c.near = l.post ? 1.18 : 0.36
    c.updateProjectionMatrix()
    c.position.set(l.x + l.fx * 0.29, l.y, l.z + l.fz * 0.29)
    c.lookAt(l.x + l.fx, l.y - 3, l.z + l.fz)
    c.updateMatrixWorld()
    u['m' + i].value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
    casters.overrideMaterial = depth
    casters.children.length = 0
    if (!s.ready) bake(s, l, c)
    actor(hero, l)
    for (const m of npcs) actor(m.g, l)
    peers?.forEach(addPeer, l)
    let map = s.cache
    if (casters.children.length) {
      if (!s.map) s.map = target()
      map = s.map
      renderer.setRenderTarget(map)
      copyDepth(s.cache, map)
      const n = renderer.info.render.calls
      renderer.render(casters, c)
      stats.actors += renderer.info.render.calls - n
      casters.children.length = 0
    }
    u['z' + i].value = map.depthTexture
    stats.maps++
  }
  function addPeer(r) {
    actor(r.g, this)
  }

  // r128 在 onAfterRender 前已解析主場景的顏色與深度。讀單樣本貼圖，寫回獨立的
  // 多重取樣緩衝，完全避開同一貼圖同時採樣及寫入。後製仍沿用原來的目標。
  function after(r, sc, view) {
    prev?.call(sc, r, sc, view)
    const target = r.getRenderTarget()
    if (view !== camera || !target?.isWebGLMultisampleRenderTarget || !target.depthTexture) return
    const reset = r.info.autoReset,
      clear = r.autoClear,
      auto = r.shadowMap.autoUpdate
    const before = r.info.render.calls,
      tri = r.info.render.triangles
    stats.maps = stats.built = stats.actors = stats.blits = 0
    try {
      r.info.autoReset = false
      r.autoClear = false
      r.shadowMap.autoUpdate = false
      for (let i = 0; i < 3; i++) project(slots[i], i)
      r.setRenderTarget(target)
      u.image.value = target.texture
      u.zScene.value = target.depthTexture
      u.pixel.value.set(1 / target.width, 1 / target.height)
      r.render(stage, camera)
      stats.calls = r.info.render.calls - before
      stats.triangles = r.info.render.triangles - tri
    } finally {
      r.setRenderTarget(target)
      r.info.autoReset = reset
      r.autoClear = clear
      r.shadowMap.autoUpdate = auto
    }
  }
  function update(q, power, dt, avatar, remotes, hour = 22) {
    if (power <= 0 || !(q === 'extreme' || q === 'ultra')) return stop()
    if (count !== emitters.length + buildings.length) rebuild()
    hero = avatar
    peers = remotes
    player.copy(hero.position)
    // 00:30–01:00 漸熄，04:00–04:30 漸亮。時間來自共用遊戲時鐘。
    const late = smooth(Math.max(1 - hour, hour - 4) * 2)
    if (q === 'extreme') choose(slots, lights.project, player, dt, late)
    else if (slots.some(hasLight)) clearMaps()
    u.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    u.world.value.copy(camera.matrixWorld).setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse)
    u.power.value = power
    u.fogK.value = scene.fog.density
    clip.setFromProjectionMatrix(u.vp.value)
    const g = mesh.geometry,
      { lamp, axis, shape } = g.attributes
    let n = 0
    for (const l of lights.all) {
      sphere.center.set(l.x, l.y, l.z)
      sphere.radius = l.r
      if (!clip.intersectsSphere(sphere)) continue
      const fade = smooth((135 - camera.position.distanceTo(sphere.center)) / 45) * (l.sleep ? late : 1)
      if (!fade) continue
      lamp.setXYZW(n, l.x, l.y, l.z, l.r)
      axis.setXYZW(n, l.fx, l.fz, l.home, l.w * fade)
      shape.setXYZW(n, l.width, l.height, l.slot, l.slot < 0 ? 0 : smooth(slots[l.slot].t))
      n++
    }
    stats.lights = g.instanceCount = n
    if (!n) {
      // 背向城鎮時不必每格重建影圖，轉回原處仍可沿用。
      if (visible && scene.onAfterRender === after) scene.onAfterRender = prev
      visible = false
      stats.maps = stats.calls = stats.triangles = stats.built = stats.blits = stats.actors = 0
      return
    }
    lamp.needsUpdate = axis.needsUpdate = shape.needsUpdate = true
    if (!visible) {
      prev = scene.onAfterRender
      scene.onAfterRender = after
      visible = true
    }
  }
  function dispose() {
    renderer.domElement.removeEventListener('webglcontextrestored', invalidate)
    stop()
    mesh?.geometry.dispose()
    material.dispose()
    depth.dispose()
  }
  return { update, dispose, stats }
}
function hasLight(s) {
  return !!(s.lamp || s.cache)
}
