// 在水面第一筆繪製前解析一次當幀的場景。畫面邊界、遮擋斷層和背向鏡頭
// 都漸退至原本的高度圖與天色。波紋調制反射方向，不動岸邊泡沫和高光。
const trace = `
uniform sampler2D bankScene;
uniform highp sampler2D bankZ;
uniform vec2 lens,nearFar;
uniform float mirrorTier,mirrorGamma,riverSun;
uniform sampler2D riverDepth,rippleMap;
uniform mat4 riverVP;
uniform vec4 riverPiers[6],riverLights[4];
uniform sampler2D planeMap;uniform mat4 planeVP;uniform vec2 planeAt;
// 偏移量只在柱邊作用，流向座標原點保持不動，避免流場在轉角跳相。
vec2 current(vec2 p,vec2 along,vec2 across,inout float foam){
 vec2 offset=vec2(0.);
 for(int i=0;i<6;i++){
  vec4 post=riverPiers[i];
  vec2 delta=p-post.xy;
  if(post.w<=0.||dot(delta,delta)>12.)continue;
  float x=dot(delta,across),y=dot(delta,along);
  float edge=length(delta)-post.z;
  float side=abs(x)-post.z-.26*max(0.,y);
  float wake=exp(-side*side*17.)*smoothstep(-.3,.6,y)*(1.-smoothstep(.5,3.2,y));
  float bow=1.-smoothstep(.04,.42,abs(edge));
  float curl=sin(7.*y-uT*5.+x*3.);
  offset+=vec2(-clamp(x*4.,-1.,1.)*.29,.17*curl)*(bow+wake)*post.w;
  foam=max(foam,post.w*(bow*.69+wake*(.38+.24*curl)));
 }
 return offset;
}
float reflectedLamp(vec2 p,vec2 wave){
 float energy=0.;
 for(int i=0;i<4;i++){
  vec4 l=riverLights[i];
  if(l.w<=0.)continue;
  vec2 d=p-cameraPosition.xz;
  float t=dot(d,l.xy);
  float width=.23+.046*t;
  float side=(dot(d,vec2(-l.y,l.x))+wave.x*width*2.)/max(.1,width);
  float u=t/l.z;
  energy+=l.w*max(0.,1.-side*side)*smoothstep(.12,.55,u)*(1.-smoothstep(.8,1.65,u));
 }
 return energy*smoothstep(-.09,.14,wave.y+.45*wave.x);
}
vec2 projectBank(vec3 p){
 return .5+.5*lens*p.xy/max(.001,-p.z);
}
float gapBank(vec3 p){
 float z=texture2D(bankZ,projectBank(p)).x;
 return -p.z-nearFar.x*nearFar.y/mix(nearFar.y,nearFar.x,z);
}
vec3 riverMirror(vec3 water, vec3 V, vec3 N, float F, float dep){
 vec3 origin=(viewMatrix*vec4(vW,1.)).xyz;
 // 同一張解析後的色彩與深度，不追加場景 pass。偏移到前景或螢幕外時退回原水色。
 if(dep<3.6 && origin.z> -38.){
  vec3 bent=origin+mat3(viewMatrix)*vec3(N.x,0.,N.z)*min(dep,1.7)*1.45;
  vec2 sampleUV=projectBank(bent);
  float vis=1.-smoothstep(.46,.5,max(abs(sampleUV.x-.5),abs(sampleUV.y-.5)));
  if(vis>0. && gapBank(bent)<-.03){
   vec3 bed=texture2D(bankScene,sampleUV).rgb;
   if(mirrorGamma>.5)bed=sRGBToLinear(vec4(bed,1.)).rgb;
   float pass=vis*(1.-smoothstep(.2,3.6,dep))*(1.-smoothstep(23.,38.,-origin.z));
   water=mix(water,bed*vec3(.19,.55,.53),.48*pass*(1.-F));
  }
 }
 // 整面倒影：從水面下方的對稱鏡頭另畫一張。畫面邊緣、被擋住的岸和遠山都照得到，不會左右兩側突然變回藍水
 vec3 base=water;   // 兩種倒影都從原本的水色算起再按比例相加，先算的那層才不會被後面蓋淡
 float rest=1.;   // 兩種倒影的交接：整面倒影淡出多少，下面的逐點倒影才補多少，水位略高的那一段不會整塊變深
 if(planeAt.y>.01){
  float same=(1.-smoothstep(.25,1.1,abs(vW.y-planeAt.x)))*planeAt.y;
  if(same>0.){
   float d=length(cameraPosition-vW),slant=1.-max(0.,normalize(cameraPosition-vW).y);
   vec4 q=planeVP*vec4(vW.x,planeAt.x,vW.z,1.);
   vec2 at=q.xy/q.w,room=min(at,1.-at);
   // 靠近倒影圖邊緣時不再推移，否則取到圖外，畫面下緣會拉出一條條直紋
   at+=N.xz*vec2(.045,.10)*(.35+.65*smoothstep(1.,14.,d))*smoothstep(0.,.09,min(room.x,room.y));
   vec3 c=texture2D(planeMap,clamp(at,.002,.998)).rgb;
   // 遠處的波紋一格像素蓋好幾道，上下拉開多取兩點，倒影自然變長變柔
   vec2 soft=vec2(0.,.0016+.010*smoothstep(20.,120.,d));
   c=c*.5+.25*(texture2D(planeMap,clamp(at+soft,.002,.998)).rgb+texture2D(planeMap,clamp(at-soft,.002,.998)).rgb);
   if(mirrorGamma>.5)c=sRGBToLinear(vec4(c,1.)).rgb;
   float w=(.10+.80*pow(slant,2.4))*smoothstep(.02,.55,dep)*same;
   water=mix(water,c*vec3(.80,.92,.97),w);
   if(same>.98)return water;
   rest=1.-same;
  }
 }
 vec3 ray=mat3(viewMatrix)*reflect(-V,normalize(mix(vec3(0.,1.,0.),N,mirrorTier>1.5?.105:.19)));
 if(dep<.065||ray.z>-.05||origin.z< -125.)return water;
 vec2 uv=projectBank(ray);
 float weight=0.;
 float steps=mirrorTier>1.5?16.:12.;
 float lo=.08;
 for(int j=1;j<=16;j++){
  if(float(j)>steps)break;
  float f=float(j)/steps;
  float hi=.1+145.*f*f;
  vec3 pos=origin+ray*hi;
  vec2 at=projectBank(pos);
  if(any(greaterThan(abs(at-.5),vec2(.5))))return water;
  if(gapBank(pos)>=0.){
   for(int k=0;k<4;k++){
    float mid=(lo+hi)*.5;
    if(gapBank(origin+ray*mid)>0.)hi=mid;else lo=mid;
   }
   vec3 hit=origin+ray*hi;
   uv=projectBank(hit);
   weight=(1.-smoothstep(.65,2.5,gapBank(hit)))*smoothstep(.08,.55,hi);
   break;
  }
  lo=hi;
 }
 // 未碰到岸時，只接受天空或遠景，避免把前景人物拉成大片拖影。
 if(lo>145.)weight=smoothstep(145.,250.,-gapBank(ray));
 float edge=max(abs(uv.x-.5),abs(uv.y-.5));
 weight*=(1.-smoothstep(.43,.5,edge))*(1.-smoothstep(85.,125.,-origin.z));
 weight*=rest*smoothstep(.0,.65,dep)*min(.84,.13+.22*mirrorTier+.32*F);
 vec3 c=texture2D(bankScene,uv).rgb;
 // 極致保留實際岸景，波紋在水平面散開高光，降低斷續的單像素反射。
 if(mirrorTier>1.5&&weight>.001){
   vec2 d=vec2(.00065+.0025*abs(N.x),.00035);
   c=c*.52+.24*(texture2D(bankScene,uv-d).rgb+texture2D(bankScene,uv+d).rgb);
   weight=min(.79,weight*1.09);
 }
 if(mirrorGamma>.5)c=sRGBToLinear(vec4(c,1.)).rgb;
 return water+(c*vec3(.76,.91,.98)-base)*weight;
}
`
export function mirrorShader(base) {
  return (
    base
      .replace('void main(){', trace + 'void main(){')
      .replace(
        'vec2 q1=vec2',
        `
 float wake=0., caustic=0.;
 vec2 warp=current(p,fd,nd,wake);
 vec2 q1=warp+vec2`,
      )
      // pp 已是橫流、順流的局部座標。每層相位也必須跟著座標旋轉。
      .replace(
        'for(int o=0;',
        `
 pp+=warp;
 drift=uT*vec2(.035,.15+sp*1.75);
 for(int o=0;`,
      )
      // 細波在遠處振幅已歸零，略過整個雜訊計算。近處最細只到第五層。
      .replace('if(float(o)>=2.+uQ)break;', 'if(o>=5||float(o)>=2.+uQ||frq*cd>=60.)break;')
      .replace(
        'vec3 n=noised(pp*frq-drift*frq*(1.+.4*float(o))+float(o)*7.3);',
        `
    vec2 waveAt=pp*frq-drift*frq*(1.+.4*float(o))+float(o)*7.3;
    vec3 n=(texture2D(rippleMap,waveAt/32.).rgb-.5)*vec3(2.,4.9,4.9);`,
      )
      .replace('frq*=2.13;', 'drift=mat2(.8,.6,-.6,.8)*drift;frq*=2.13;')
      .replace(
        'a*=smoothstep(0.,.18,dep)',
        `
 // 石牆與水面的交線不取偏移後的倒影，以接觸陰影及斷續白沫收邊。
 if(mirrorTier>.5 && cd<50.){
  vec3 origin=(viewMatrix*vec4(vW,1.)).xyz;
  float contact=(1.-smoothstep(.04,.44,abs(gapBank(origin))))*smoothstep(.45,1.,dep)*(1.-smoothstep(34.,50.,cd));
  col*=1.-.64*contact;
  wake=max(wake,contact*.42);
 }
 float white=min(.64,wake*smoothstep(.18,.71,fm+.29*fm2));
 col=mix(col,vec3(.69,.85,.84)*(1.-.85*riverNight),white);
 a=max(a,white);
 if(uQ>3.5){
  // 第三層頻率 1.45，相對舊的 .55 約 38% 尺度。直接重用波面，陰影只取一次。
  if(riverSun>0. && dep>.07 && dep<1.5 && cd<19. && uWc<.88 && falls<.01){
   vec3 light=(riverVP*vec4(vW,1.)).xyz;
   if(max(abs(light.x-.5),abs(light.y-.5))<.498 && light.z>0. && light.z<1.){
    float z=dot(texture2D(riverDepth,light.xy),vec4(1./16777216.,1./65536.,1./256.,1.)*(255./256.));
    float sunlit=smoothstep(-.00021,.00004,z-light.z);
    float filigree=1.-smoothstep(.003,.036+.0016*cd,abs(caustic));
    float glowMask=smoothstep(.28,.69,l1*.6+l2*.4);
    col+=vec3(.047,.091,.067)*filigree*(.14+.86*glowMask)*sunlit*riverSun*(1.-smoothstep(.06,.88,uWc))
     *smoothstep(.07,.39,dep)*(1.-smoothstep(.78,1.5,dep))*(1.-smoothstep(7.,19.,cd));
   }
  }
  float rainRing=length(N.xz-dryNormal);
  col+=vec3(.54,.72,.78)*min(.48,rainRing*1.65)*(1.-.68*riverNight);
  if(riverNight>.01)col+=vec3(1.,.49,.17)*reflectedLamp(p,N.xz)*riverNight;
 }
 a*=smoothstep(0.,.18,dep)`,
      )
      // 遠岸反射的射線會放大高頻水紋，細浪只保留一小部分，其餘仍用在高光與泡沫。
      .replace('vec2 gsum=vec2(0.);', 'vec2 gsum=vec2(0.),bankWaves=vec2(0.);')
      .replace(
        'gsum+=n.yz*amp*frq*fade;',
        'gsum+=n.yz*amp*frq*fade;if(o==1)bankWaves=gsum;if(o==2)caustic=n.x;if(o==3)caustic+=n.x*.48;',
      )
      .replace('vec2 gw=gsum.x*nd+gsum.y*fd;', 'vec2 gw=gsum.x*nd+gsum.y*fd;bankWaves=(bankWaves.x*nd+bankWaves.y*fd)*calm;caustic=mix(1.,caustic,calm);')
      .replace(
        'float hl=smoothstep(.62',
        `if(mirrorTier>.5){
        vec3 broad=normalize(vec3(-bankWaves.x*str,1.,-bankWaves.y*str));
        col=riverMirror(col,V,mix(broad,N,.42-.26*near),F,dep);
      }
      float hl=smoothstep(.62`,
      )
  )
}

// 32 × 32 週期梯度場，每格 8 像素。將高度、兩個偏導數一起烘進 256 KiB，
// 細波不再每個像素算四個角的雜湊與導數。整張水面與各畫質共用。
function rippleField(T) {
  const n = 256,
    data = new Uint8Array(n * n * 4),
    g = new Float32Array(2048)
  let seed = 17459
  for (let i = 0; i < g.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    g[i] = seed / 2147483648 - 1
  }
  const encode = (v) => Math.max(0, Math.min(255, Math.round(v)))
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i % 8) + 0.5) / 8,
        y = ((j % 8) + 0.5) / 8
      const u = x * x * x * (x * (6 * x - 15) + 10),
        v = y * y * y * (y * (6 * y - 15) + 10)
      let h = 0,
        dx = 0,
        dy = 0
      for (let a = 0; a <= 1; a++)
        for (let b = 0; b <= 1; b++) {
          const k = 2 * ((((i >> 3) + a) & 31) + 32 * (((j >> 3) + b) & 31))
          const wx = a ? u : 1 - u,
            wy = b ? v : 1 - v,
            d = g[k] * (x - a) + g[k + 1] * (y - b)
          h += wx * wy * d
          dx += wy * (wx * g[k] + (a ? 1 : -1) * 30 * x * x * (1 - x) * (1 - x) * d)
          dy += wx * (wy * g[k + 1] + (b ? 1 : -1) * 30 * y * y * (1 - y) * (1 - y) * d)
        }
      const o = (j * n + i) * 4
      data[o] = encode(127.5 + 127 * h)
      data[o + 1] = encode(127.5 + 52 * dx)
      data[o + 2] = encode(127.5 + 52 * dy)
      data[o + 3] = 255
    }
  const t = new T.DataTexture(data, n, n, T.RGBAFormat)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.generateMipmaps = t.needsUpdate = true
  return t
}

// 對稱鏡頭：和主鏡頭以水面為界上下相反，水面以下用斜切的近平面切掉
export function flip(T, view, level, out, bias = 0.04) {
  const eye = new T.Vector3().setFromMatrixPosition(view.matrixWorld), rot = new T.Matrix4().extractRotation(view.matrixWorld)
  const aim = new T.Vector3(0, 0, -1).applyMatrix4(rot), up = new T.Vector3(0, 1, 0).applyMatrix4(rot)
  out.position.set(eye.x, 2 * level - eye.y, eye.z)
  out.up.set(up.x, -up.y, up.z)
  out.lookAt(eye.x + aim.x, 2 * level - eye.y - aim.y, eye.z + aim.z)
  out.near = view.near
  out.far = view.far
  out.updateMatrixWorld(true)
  out.matrixWorldInverse.copy(out.matrixWorld).invert()
  out.projectionMatrix.copy(view.projectionMatrix)
  const full = new T.Matrix4().multiplyMatrices(out.projectionMatrix, out.matrixWorldInverse)
  const cut = new T.Plane(new T.Vector3(0, 1, 0), -(level - bias)).applyMatrix4(out.matrixWorldInverse), m = out.projectionMatrix.elements
  const c = new T.Vector4(cut.normal.x, cut.normal.y, cut.normal.z, cut.constant)
  const q = new T.Vector4((Math.sign(c.x) + m[8]) / m[0], (Math.sign(c.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]), along = c.dot(q)
  // 仰頭時水面和視錐角幾乎平行，斜切會把深度放大到不能用；那時看不到水，保留原本的近平面就好
  if (Math.abs(along) > 0.02) {
    c.multiplyScalar(2 / along)
    m[2] = c.x; m[6] = c.y; m[10] = c.z + 1; m[14] = c.w
  }
  out.projectionMatrixInverse.copy(out.projectionMatrix).invert()
  return full
}
function planar(T, renderer, water, waters) {
  const u = water.uniforms, cam = new T.PerspectiveCamera(), half = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), size = new T.Vector2(), hidden = []
  let target = null, lastView = null, ease = 0, held = 0
  const eye = new T.Vector3(), turn = new T.Quaternion(), was = { level: NaN, w: 0, h: 0, p0: 0, p5: 0 }
  function clearView() {
    if (lastView) lastView.on = false
    lastView = null
    u.planeAt.value.y = 0
  }
  // 水、貼片、草、雨霧光暈不進倒影：草一叢只有幾個像素，畫了只會閃
  const skip = (o) => o.isSprite || o.isPoints || o.userData.noMirror || /^樹影|^遠景草簇/.test(o.name) || (o.isMesh && (o.material?.alphaTest > 0 && o.isInstancedMesh && !o.userData.quayMirror && !/reed|樹|tree/i.test(o.name) || (o.material?.transparent && !o.userData.quayMoss && o.name !== 'sky')))
  function draw(scene, view, visible = true) {
    const seen = scene.userData.mirrorView
    let level = NaN
    try { level = water.userData.level?.() } catch (e) { clearView(); if (seen) seen.on = false; throw e }
    // 水面整片被牆、山坡擋住時不必畫倒影；重新看到水時約八幀淡入
    if (!visible || !(level > -50) || view.position.y < level + 0.05) {
      clearView()
      if (seen) seen.on = false
      ease = held = 0
      was.level = NaN
      return
    }
    renderer.getDrawingBufferSize(size)
    const k = Math.min(0.45, 1100 / size.x), w = Math.max(2, Math.round(size.x * k)), h = Math.max(2, Math.round(size.y * k)), e = view.projectionMatrix.elements
    ease = Math.min(1, ease + 0.13)
    // 鏡頭幾乎沒動就沿用上一張（查表用的是那一張自己的視角，位置仍然對得上），每兩幀重畫一次
    if (lastView === (seen ?? lastView) && u.planeAt.value.y > 0 && held < 1 && was.level === level && was.w === w && was.h === h && was.p0 === e[0] && was.p5 === e[5] && eye.distanceTo(view.position) < 0.2 && turn.angleTo(view.quaternion) < 0.0175) {
      held++
      u.planeAt.value.y = ease
      return
    }
    clearView()
    if (seen) seen.on = false
    held = 0
    eye.copy(view.position)
    turn.copy(view.quaternion)
    Object.assign(was, { level, w, h, p0: e[0], p5: e[5] })
    if (!target || target.width !== w || target.height !== h) {
      target?.dispose()
      target = new T.WebGLRenderTarget(w, h, { encoding: renderer.outputEncoding })
      u.planeMap.value = target.texture
    }
    const full = flip(T, view, level, cam)
    if (seen) seen.fr.setFromProjectionMatrix(full)
    u.planeVP.value.multiplyMatrices(half, full)
    const keep = {
      pre: scene.userData.pre, auto: scene.autoUpdate, shadow: renderer.shadowMap.autoUpdate, wants: renderer.shadowMap.needsUpdate, clear: renderer.autoClear,
      target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace?.() ?? 0, mip: renderer.getActiveMipmapLevel?.() ?? 0,
    }
    hidden.length = 0
    try {
      for (const o of scene.children) if (o.visible && skip(o)) { o.visible = false; hidden.push(o) }
      for (const o of scene.userData.noMirror || []) if (o.visible) { o.visible = false; hidden.push(o) }
      for (const x of waters) if (x.m.visible) { x.m.visible = false; hidden.push(x.m) }
      scene.userData.pre = []
      // 位置沿用上一幀算好的，不必把上千個物件再更新一遍
      scene.autoUpdate = false
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false
      renderer.autoClear = true
      renderer.setRenderTarget(target)
      renderer.render(scene, cam)
    } finally {
      for (const o of hidden) o.visible = true
      scene.userData.pre = keep.pre
      scene.autoUpdate = keep.auto
      renderer.shadowMap.autoUpdate = keep.shadow
      renderer.shadowMap.needsUpdate = keep.wants
      renderer.autoClear = keep.clear
      renderer.setRenderTarget(keep.target, keep.face, keep.mip)
    }
    // 畫完且還原成功才讓主畫面使用這一幀的視錐與貼圖。
    u.planeAt.value.set(level, ease)
    if (seen) { lastView = seen; seen.on = true }
  }
  return { draw, release() { clearView(); ease = held = 0; was.level = NaN; target?.dispose(); target = null; u.planeMap.value = null } }
}

export function riverMirror(T, renderer, water, waters) {
  const gl = renderer.getContext()
  const u = water.uniforms
  Object.assign(u, {
    bankScene: { value: null },
    bankZ: { value: null },
    nearFar: { value: new T.Vector2() },
    lens: { value: new T.Vector2() },
    mirrorTier: { value: 0 },
    mirrorGamma: { value: 0 },
    riverDepth: { value: null },
    riverVP: { value: u.tW ? new T.Matrix4() : null },
    rippleMap: { value: u.tW ? rippleField(T) : null },
    riverSun: { value: 0 },
    planeMap: { value: null },
    planeVP: { value: u.tW ? new T.Matrix4() : null },
    planeAt: { value: new T.Vector2() },
  })
  let plane = null
  let active = null,
    tier = 0,
    installed = 0
  // 問顯示卡「水面有沒有任何一點真的露出來」。每片水面各問各的、各記各的答案：
  // 共用一條隊伍的話，前面幾片被擋住的水會占滿名額，後面真正看得到的那片永遠問不到
  const slots = [], spare = []
  let frame = 0, lastSeen = 0, asking = null
  function ask(slot) {
    if (frame - slot.drawn > 2) slot.seen = null // 剛回到鏡頭裡：舊答案不算數
    slot.drawn = frame
    if (!gl.beginQuery || asking || slot.query) return
    slot.query = spare.pop() || gl.createQuery()
    if (!slot.query) return
    asking = slot
    gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, slot.query)
  }
  function answer() {
    if (!asking) return
    gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE)
    asking = null
  }
  function waterSeen() {
    let on = false, unsure = false
    for (const s of slots) {
      if (s.query && gl.getQueryParameter(s.query, gl.QUERY_RESULT_AVAILABLE)) {
        s.seen = !!gl.getQueryParameter(s.query, gl.QUERY_RESULT)
        spare.push(s.query)
        s.query = null
      }
      if (frame - s.drawn > 2) continue
      if (s.seen) on = true
      else if (s.seen === null) unsure = true
    }
    const was = frame - lastSeen < 12
    frame++
    // 顯示卡還沒回答就維持原狀：慢的機器不會誤判成看不到水，城裡轉頭也不會白畫
    if (on) lastSeen = frame
    else if (unsure && was) lastSeen++
    return !gl.beginQuery || frame - lastSeen < 12
  }
  function resolve() {
    const target = active
    if (!target || renderer.getRenderTarget() !== target) return
    active = null
    // r128 的多重採樣寫入 renderbuffer，解析後的貼圖在另一個 FBO，
    // 所以水面可安全讀取。與 WebGLTextures.updateMultisampleRenderTarget 同步。
    const p = renderer.properties.get(target)
    const ms = p.__webglMultisampledFramebuffer,
      single = p.__webglFramebuffer
    if (!ms || !single || ms === single) return
    const { width: w, height: h } = target
    const state = renderer.state
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, ms)
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, single)
    try {
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    } finally {
      state.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
      state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, ms)
    }
    u.mirrorTier.value = tier
  }
  return {
    // 主畫面之前先畫倒影；附近沒有水就不畫
    plane(scene, view) { if (water.userData?.level) (plane ??= planar(T, renderer, water, waters)).draw(scene, view, waterSeen()) },
    begin(target, view, extra) {
      while (installed < waters.length) {
        const m = waters[installed++].m, slot = { m, drawn: -9, seen: null, query: null, before: m.onBeforeRender, after: m.onAfterRender }
        slots.push(slot)
        m.onBeforeRender = () => { resolve(); ask(slot) }
        m.onAfterRender = answer
      }
      active = target
      tier = 1 + extra
      u.mirrorTier.value = 0
      u.mirrorGamma.value = target.texture.encoding === T.sRGBEncoding ? 1 : 0
      u.bankScene.value = target.texture
      u.bankZ.value = target.depthTexture
      const p = view.projectionMatrix.elements
      u.lens.value.set(p[0], p[5])
      u.nearFar.value.set(view.near, view.far)
    },
    release() {
      plane?.release()
      active = u.bankScene.value = u.bankZ.value = null
      u.mirrorTier.value = 0
      answer() // 畫到一半被中斷時，問題還開著，要先收掉
      for (const s of slots) {
        s.m.onBeforeRender = s.before ?? T.Object3D.prototype.onBeforeRender
        s.m.onAfterRender = s.after ?? T.Object3D.prototype.onAfterRender
        if (s.query) spare.push(s.query)
      }
      slots.length = installed = 0
      lastSeen = frame
    },
  }
}

// 橋樁、涉水與燈影共用已有的碰撞格、角色和場景光源。水花只在第一次踩水時建立。
export function waterActivity(T, { scene, camera, WU, emitters, COLS, CELL, waterAt, gridH, ring, P, MOBS }) {
  const eye = camera.position,
    posts = WU.riverPiers.value,
    lights = WU.riverLights.value
  const near = new Set(),
    feet = new WeakMap()
  let lastTide,
    x0 = Infinity,
    z0 = Infinity,
    mode,
    now = 0,
    next = 0,
    generation = 0
  function obstructions() {
    const x = eye.x + 600,
      y = 550 - eye.z
    near.clear()
    for (let a = Math.floor((x - 32) / CELL); a <= Math.floor((x + 32) / CELL); a++)
      for (let b = Math.floor((y - 32) / CELL); b <= Math.floor((y + 32) / CELL); b++) {
        const cell = COLS.get(a * 1000 + b)
        if (cell) for (const c of cell) if ((c.circle || c.mesh) && c.r < 3) near.add(c)
      }
    const found = []
    for (const c of near) {
      const d = Math.hypot(c.x - x, c.y - y)
      if (d > 32) continue
      const h = waterAt(c.x, c.y)
      if (h <= gridH(c.x, c.y) || c.top < h || c.base > h) continue
      found.push({ c, d })
    }
    found.sort((a, b) => a.d - b.d)
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i],
        hit = found[i]
      if (!hit) p.w = 0
      else p.set(hit.c.x - 600, 550 - hit.c.y, hit.c.r * 0.76, Math.min(1, (32 - hit.d) / 10))
    }
    x0 = eye.x
    z0 = eye.z
  }
  function reflections(lit, signals, tower, thresholds) {
    for (const l of lights) l.w = 0
    if (lit <= 0) return
    const add = (x, h, z, power) => {
      const dx = x - eye.x,
        dz = z - eye.z,
        d = Math.hypot(dx, dz)
      if (d < 0.5 || d > 120 || power <= 0) return
      // 反射軸在相機與燈的連線上，水面交點按兩端離水高度內分。
      const level = waterAt(eye.x + 600 + dx * 0.5, 550 - eye.z - dz * 0.5)
      const y = level < -100 ? 0 : level
      if (eye.y <= y || h <= y) return
      const reach = (d * (eye.y - y)) / (eye.y + h - 2 * y)
      const strength = (power * lit) / (1 + 0.0016 * d * d)
      let slot = lights[0]
      for (const l of lights) if (l.w < slot.w) slot = l
      if (slot.w < strength) slot.set(dx / d, dz / d, Math.max(0.8, reach), strength)
    }
    if (tower && thresholds?.x < 1e4) {
      const mid = (thresholds.x + thresholds.y) * 0.5
      add(
        tower.x,
        mid + (thresholds.x - thresholds.y) * (lastTide === 'high' ? 1 : lastTide === 'low' ? -1 : 0),
        tower.z,
        3.4,
      )
    }
    for (const [x, h, z, k] of emitters) {
      if (signals?.some((l) => l.halo.parent.position.x === x && l.halo.parent.position.z === z)) continue
      add(x, h, z, k * 0.46)
    }
    if (signals)
      for (const l of signals) {
        const p = l.halo.parent.position
        add(p.x, p.y, p.z, 3.5 * l.size * l.lvl)
      }
  }
  const count = 72,
    xyz = new Float32Array(count * 3),
    speed = new Float32Array(count * 3)
  const age = new Float32Array(count).fill(1)
  let drops,
    cursor = 0
  function splash(x, y, z) {
    if (!drops) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(xyz, 3))
      drops = new T.Points(
        g,
        new T.PointsMaterial({ color: 0xc2ebef, size: 0.055, transparent: true, opacity: 0.68, depthWrite: false }),
      )
      drops.renderOrder = 3
      drops.frustumCulled = false
      scene.add(drops)
    }
    for (let i = 0; i < 6; i++) {
      const j = cursor++ % count,
        a = j * 2.4
      age[j] = 0
      xyz[3 * j] = x
      xyz[3 * j + 1] = y
      xyz[3 * j + 2] = z
      speed[3 * j] = Math.sin(a)
      speed[3 * j + 1] = 1.2 + 0.27 * (j % 4)
      speed[3 * j + 2] = Math.cos(a)
    }
  }
  function foot(key, x, y, z) {
    if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > 28 * 28) return
    let s = feet.get(key)
    if (!s || s.generation !== generation || now - s.t > 0.35) {
      feet.set(key, { x, z, t: now, step: now, generation })
      return
    }
    const d = Math.hypot(x - s.x, z - s.z)
    s.x = x
    s.z = z
    s.t = now
    if (d < 0.012 || d > 2 || now < s.step) return
    const h = waterAt(x + 600, 550 - z)
    if (h < y - 0.02 || h > y + 1.65 || h <= gridH(x + 600, 550 - z)) return
    s.step = now + 0.32
    if (key !== P || h - gridH(x + 600, 550 - z) <= 0.25) ring(x + 600, 550 - z, h, 0.12, 0.78, 0.72, 0.35)
    splash(x, h + 0.04, z)
  }
  return (dt, q, tide, lit, remotes, signals, tower, thresholds) => {
    const reset = tide !== lastTide || mode !== q
    if (reset) {
      lastTide = tide
      mode = q
      generation++
      age.fill(1)
      if (drops) drops.visible = false
      next = 0
    }
    if (q !== 'extreme' && q !== 'ultra') return
    if (reset || Math.abs(x0 - eye.x) + Math.abs(z0 - eye.z) > 1) obstructions()
    if (q !== 'extreme') return
    now += dt
    reflections(lit, signals, tower, thresholds)
    if (now >= next) {
      next = now + 0.065
      foot(P, P.X - 600, P.y, 550 - P.Y)
      for (const m of MOBS)
        if (m.g?.visible && !m.hide && !m.cb?.dead) {
          const p = m.g.position
          foot(m, p.x, p.y, p.z)
        }
      if (remotes)
        for (const r of remotes.values())
          if (r.g?.visible) {
            const p = r.g.position
            foot(r, p.x, p.y, p.z)
          }
    }
    if (!drops) return
    let active = false
    for (let i = 0; i < count; i++) {
      const k = i * 3
      if (age[i] >= 1 || (age[i] += dt) > 0.204 * speed[k + 1]) {
        xyz[k + 1] = -1e4
        continue
      }
      active = true
      xyz[k] += dt * speed[k]
      xyz[k + 1] += dt * (speed[k + 1] - 9.8 * (age[i] - 0.5 * dt))
      xyz[k + 2] += dt * speed[k + 2]
    }
    drops.visible = active
    if (active) drops.geometry.attributes.position.needsUpdate = true
  }
}
