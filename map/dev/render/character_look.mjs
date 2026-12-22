// 沿用 r128 的底色、粗糙度、金屬度與頭髮切線。只改反射項，不乘受擊自發光。
// 紋理座標取蒙皮前位置，走動時不會在衣服上滑。縮到像素以下就只留絨邊。
const common = `
 vec3 al=diffuseColor.rgb, V=normalize(vViewPosition);
 vec3 L=mat3(viewMatrix)*rcLight.xyz;
 vec3 H=normalize(V+L+vec3(-.19,.32,.12));
 float side=dot(normal,L);
 float up=(normal*mat3(viewMatrix)).y;
 float edge=1.-clamp(dot(V,normal),0.,1.);
 float rim=edge*edge*smoothstep(-.65,.58,up+.56*side);
 float shine=max(dot(normal,H),0.);
 float energy=rcLight.w;
 vec3 diff=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
 float h=rcBind.y;
 float lum=dot(al,vec3(.28,.6,.12));

 vec3 silk=mix(vec3(.54,.73,1.),vec3(1.,.81,.54),smoothstep(-.3,.5,side));
`
const hair = `
 // 沿創角的髮束方向，讓光帶寬於既有兩道細高光，深髮仍保留本色。
 float t=dot(normalize(vHT+vec3(.00001)),H)-.13;
 float ribbon=max(0.,1.-t*t*10.);
 outgoingLight+=energy*(.32+.68*smoothstep(-.35,.8,side))*
   (.19*ribbon*ribbon+.12*rim)*(.54*silk+min(al,vec3(.4)))*smoothstep(.24,.93,dtl);
`
const fur = `
 // 以鬃毛的生長方向打散外輪廓，淺色吻部與平滑眼鼻不套毛紋。
 vec2 p=vec2(rcBind.x+.56*rcBind.z,h-.36*rcBind.z);
 vec2 strand=p*vec2(186.,47.);
 float broken=0.;
 #if __VERSION__ >= 300
 broken=sin(strand.x+2.*sin(strand.y))*(1.-smoothstep(.7,3.1,fwidth(strand.x)));
 #endif
 float coat=smoothstep(.21,.63,roughnessFactor)*(1.-smoothstep(.47,.95,lum));
 vec3 tips=mix(silk,sqrt(al),.38);
 float crest=smoothstep(-.22,.95,up+.38*side);
 outgoingLight+=energy*coat*tips*(rim*(.33+.155*broken)+.082*crest*edge+.016*crest);
 outgoingLight+=diff*coat*(.095*crest-.065+.048*broken);
 outgoingLight+=energy*pow(shine,64.)*.23*(1.-coat);
`
const metal = `
 outgoingLight+=energy*(.62*pow(shine,54.)+.22*rim)*silk*(.32+.68*(1.-roughnessFactor));
`
const person = `
 // 皮膚保護區含整張臉及裸露手臂。居民沒有粗糙度圖，靠暖色與高度辨認皮件。
 float face=smoothstep(.61,.73,h);
 float warm=smoothstep(.015,.13,al.r-al.b);
 float skin=warm*smoothstep(.09,.37,al.g)*smoothstep(.18,.4,h);
 float leather=warm*(1.-smoothstep(.14,.42,al.g))*(1.-face)*(1.-metalnessFactor);
 float cloth=(1.-max(face,skin))*(1.-leather)*(1.-metalnessFactor);
 float scatter=max(face*warm,skin);
 float wrap=1.-smoothstep(.0,.9,abs(side+.15));
 outgoingLight+=scatter*(diff*vec3(.12,.056,.036)*wrap+
    energy*al*vec3(.108,.072,.054)*(.44+wrap+edge));
 // 維持原畫的眼型與眼白，只在眼線高度收窄反射峰。
 float eyes=smoothstep(.76,.80,h)*(1.-smoothstep(.87,.91,h))*smoothstep(.32,.77,rcBind.z+.5);
 float glint=pow(max(dot(normal,normalize(V+vec3(-.54,.41,.06))),0.),120.);
 outgoingLight+=eyes*energy*(glint*.39*(1.-warm)+.11*smoothstep(.6,.92,lum));
 // 由斜紋反射、絨光、較寬的皮面反射和窄金屬峰分開材質。
 float weave=0.;
 #if __VERSION__ >= 300
 vec2 weaveUV=vec2(rcBind.x+.66*rcBind.z,h)*vec2(650.,610.);
 vec2 detail=1.-smoothstep(vec2(.85),vec2(3.),fwidth(weaveUV));
 vec2 yarn=detail*sin(weaveUV);
 weave=.085*yarn.y+.06*yarn.x+.08*yarn.x*yarn.y;
 #endif
 outgoingLight+=cloth*(diff*(weave-.065)+energy*silk*(.18*rim+.05*edge));
 outgoingLight+=energy*(leather*(pow(shine,16.)*.14+.09*rim)*vec3(1.,.68,.43)+
   metalnessFactor*silk*(pow(shine,62.)*.59+.21*rim));
 outgoingLight+=face*(1.-warm)*energy*.12*rim*silk;
`
function finish(sh, kind, light, bounds) {
  const at = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
  // 別的模組後來又包一層時，裡面那層已經加過，不能再加第二次，否則整件材質編譯失敗、直接消失。
  if (!sh.fragmentShader.includes(at) || sh.vertexShader.includes('rcBounds')) return
  const body =
    kind === 'hair'
      ? sh.fragmentShader.includes('varying vec3 vHT') && sh.fragmentShader.includes('float dtl=')
        ? hair
        : ''
      : kind === 'fur'
        ? fur
        : kind === 'blade'
          ? metal
          : person
  if (!body) return
  sh.uniforms.rcLight = light
  sh.uniforms.rcBounds = { value: bounds }
  sh.vertexShader =
    'uniform vec2 rcBounds; varying vec3 rcBind;\n' +
    sh.vertexShader.replace(
      'void main() {',
      'void main() {\n rcBind=(position-vec3(0.,rcBounds.x,0.))*rcBounds.y;',
    )
  sh.fragmentShader =
    'uniform vec4 rcLight; varying vec3 rcBind;\n' +
    sh.fragmentShader.replace(
      at,
      '{\n' +
        common +
        body +
        (kind === 'person' || kind === 'fur' ? 'outgoingLight-=diff*(1.-smoothstep(.0,.17,h))*.27;' : '') +
        '\n}\n' +
        at,
    )
}

// 一次畫全部軟陰影。大片是身體遮住天空的區域，小片依腳掌抬起量淡出。
// 貼地高度以角色站立面為主，棧板、橋面下的地形不可拿來算坡度。
export function createCharacterLook(T, scene, ground, walkTop) {
  const cap = 160,
    geo = new T.PlaneGeometry(2, 2)
  const alpha = new T.InstancedBufferAttribute(new Float32Array(cap), 1)
  geo.setAttribute('strength', alpha)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `attribute float strength; varying vec3 spot;
 void main(){spot=vec3(position.xy,strength);
 gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 spot;
 void main(){float w=max(0.,1.-dot(spot.xy,spot.xy));
 gl_FragColor=vec4(.018,.013,.024,spot.z*w*w);}`,
  })
  const batch = new T.InstancedMesh(geo, mat, cap)
  batch.name = '角色接地'
  batch.frustumCulled = false
  batch.renderOrder = -4
  batch.count = 0
  scene.add(batch)
  const matrix = new T.Matrix4(),
    point = new T.Vector3(),
    dir = new T.Vector3(),
    light = { value: new T.Vector4() }
  const active = new Map(),
    roots = new WeakMap()
  let frame = 0,
    eye,
    extreme
  function spot(x, y, z, c, s, w, d, a, dx, dz) {
    if (batch.count >= cap || a < 0.005) return
    matrix.set(
      w * c,
      -d * s,
      0,
      x,
      w * (dx * c - dz * s),
      -d * (dx * s + dz * c),
      1,
      y + 0.014,
      -w * s,
      -d * c,
      0,
      z,
      0,
      0,
      0,
      1,
    )
    batch.setMatrixAt(batch.count, matrix)
    alpha.array[batch.count++] = a
  }
  function restore(m, rec) {
    rec.live = false // 就算已被別的模組包在裡面拿不掉，也不再加任何東西
    if (m.onBeforeCompile === rec.hook) m.onBeforeCompile = rec.old
    if (m.customProgramCacheKey === rec.id) m.customProgramCacheKey = rec.key
    m.needsUpdate = true
    active.delete(m)
  }
  function tag(o, kind) {
    const m = o.material
    if (!m?.isMeshStandardMaterial) return
    const rec = active.get(m)
    if (rec && m.onBeforeCompile === rec.hook) {
      rec.frame = frame
      return
    }
    if (rec) restore(m, rec)
    const geom = o.geometry
    if (!geom.boundingBox) geom.computeBoundingBox()
    const { min, max } = geom.boundingBox
    const bounds = new T.Vector2(min.y, 1 / Math.max(0.01, max.y - min.y))
    const old = m.onBeforeCompile,
      key = m.customProgramCacheKey,
      state = { old, key, frame, live: true }
    const id = () => key.call(m) + (state.live ? '|character:' + kind : '')
    function hook(sh, r) {
      old.call(this, sh, r)
      if (state.live) finish(sh, kind, light, bounds)
    }
    state.id = id
    state.hook = hook
    active.set(m, state)
    m.onBeforeCompile = hook
    m.customProgramCacheKey = id
    m.needsUpdate = true
  }
  function actor(g, beast = false, air = false, scale = 1) {
    if (!g?.visible || !g.parent) return
    const { x, y, z } = g.position
    const dist = g.position.distanceToSquared(eye)
    if (dist > 42 * 42) return
    let data = roots.get(g)
    if (!data || frame >= data.scan) {
      const feet = []
      g.traverse((o) => {
        if (o.isBone && /^(mixamorig(Left|Right)Foot|(front|rear)Toe[LR])$/.test(o.name)) feet.push(o)
        if (!o.isMesh) return
        if (o.geometry.attributes.hairT) tag(o, 'hair')
        else if (o.isSkinnedMesh) tag(o, beast ? 'fur' : 'person')
        else if (/^SW\d/.test(o.name)) tag(o, 'blade')
      })
      data = { feet, scan: frame + 9 + (active.size % 5) }
      roots.set(g, data)
    }
    if (air || dist > 26 * 26 || !data.feet.length || batch.count >= cap) return
    const fade = Math.min(1, (676 - dist) / 320)
    const c = Math.cos(g.rotation.y),
      s = Math.sin(g.rotation.y)
    const h = ground(x, z),
      terrain = Math.abs(h - y) < 0.16
    // 遠端只傳插值後高度。離開地表時要核對架高的站立面，避免跳起時腳底帶著一塊黑影。
    if (!terrain && walkTop && Math.abs(walkTop(x + 600, 550 - z, y + 0.08) - y) > 0.1) return
    const dx = terrain ? (ground(x + 0.2, z) - ground(x - 0.2, z)) * 2.5 : 0
    const dz = terrain ? (ground(x, z + 0.2) - ground(x, z - 0.2)) * 2.5 : 0
    const base = terrain ? h : y
    spot(x, base, z, c, s, beast ? 0.75 * scale : 0.53, beast ? 1.26 * scale : 0.41, fade * 0.43, dx, dz)
    if (!extreme || dist > 324) return
    for (const bone of data.feet) {
      bone.getWorldPosition(point)
      const footY = terrain ? ground(point.x, point.z) : y
      const weight = 1 - Math.min(1, Math.max(0, point.y - footY - 0.11) / 0.21)
      spot(
        point.x,
        footY,
        point.z,
        c,
        s,
        beast ? 0.24 * scale : 0.16,
        beast ? 0.29 * scale : 0.22,
        weight * fade * 0.59 * Math.min(1, (324 - dist) / 100),
        dx,
        dz,
      )
    }
  }
  function peer(r) {
    actor(r.g)
  }
  function update(q, camera, sun, hero, npcs, mobs, peers, air) {
    frame++
    eye = camera.position
    extreme = q === 'extreme'
    dir.subVectors(sun.position, sun.target.position).normalize()
    light.value.set(dir.x, dir.y, dir.z, 0.38 + 0.62 * Math.min(1, sun.intensity))
    batch.count = 0
    actor(hero, false, air)
    peers?.forEach(peer)
    for (const n of npcs) actor(n.g)
    for (const b of mobs) actor(b.g, true, !!b.cb?.lift, b.sp === 'lynx' ? 1.55 : 1)
    batch.visible = batch.count > 0
    if (batch.visible) {
      alpha.needsUpdate = true
      batch.instanceMatrix.needsUpdate = true
    }
    if (frame % 60 === 0) for (const [m, rec] of active) if (frame - rec.frame > 80) restore(m, rec)
  }
  function dispose() {
    for (const [m, rec] of active) restore(m, rec)
    scene.remove(batch)
    batch.dispose()
    geo.dispose()
    mat.dispose()
  }
  return { update, dispose }
}
