import { daylight } from './daylight.mjs'
import { ambient } from './ambient.mjs'
import { riverMirror, mirrorShader } from './river_mirror.mjs'
export { mirrorShader }

// 只處理 3D 場景。共用一次多重採樣與深度解析，介面仍直接由網頁繪製。
// 相反方向成對取樣，斜坡本身的深度差不應產生暗紋。
const fragmentShader = `
uniform sampler2D image;
// 斜面相鄰像素的深度差小，低精度取樣會把石板量化成一排排暗紋。
uniform highp sampler2D depth;
uniform vec2 pixel,clipRange;
uniform float extra, glowEnabled, solar, hasLight, rain188;
uniform vec3 rainTint,beamTint;
uniform sampler2D lightField, glowNear, glowFar, around;
uniform vec2 aroundCell,lens;
uniform highp sampler2D vistaZ;
uniform mat4 vistaFromEye,nearFromEye;
uniform vec4 heroEye;
uniform float vistaBias,hasVista,vistaTexel,mirrorGain;
uniform vec3 upEye,airTone;
uniform float hasAround,dark,bounceGain,shadeGain;
varying vec2 coord;
// 重招揮過的地方空氣扭一下（極致才有）。在合成這一步挪取樣點，不必多畫一次畫面；強度 0 時就是原本的座標。
uniform vec3 warpA,warpB;
uniform vec4 warpK;
uniform vec3 warpKeep; // 不准扭的範圍（主角和手上的劍）：畫面座標與半徑，半徑 0＝不管
float eye(vec2 p);
vec2 wavy(){
 if(warpK.y<=0.)return coord;
 vec2 k=vec2(pixel.y/pixel.x,1.),p=coord*k,line=(warpB.xy-warpA.xy)*k,to=p-warpA.xy*k;
 float along=clamp(dot(to,line)/max(dot(line,line),1e-6),0.,1.),off=length(to-line*along)/warpK.x;
 if(off>1.)return coord;
 float deep=mix(warpA.z,warpB.z,along),f=1.-off,calm=warpKeep.z>0.?smoothstep(1.,1.4,length((coord-warpKeep.xy)*k)/warpKeep.z):1.;
 if(calm<=0.)return coord;
 // 熱氣往上飄的細波，外緣慢慢歸零，看不到邊。
 vec2 q=(p-vec2(0.,warpK.z*warpK.w*.2))/warpK.x;
 vec2 wave=vec2(sin(q.y*9.+sin(q.x*5.+warpK.z*7.)*1.7),sin(q.x*7.+q.y*4.-warpK.z*9.)*.7);
 // 正中間那一道是刀芯，不扭；只扭刀光兩側的空氣，不然白色弧線會變成折線。
 vec2 to2=coord+wave*f*f*(3.-2.*f)*smoothstep(.16,.52,off)*1.5*calm*warpK.y*warpK.x/k;
 // 站在前面的人和怪不跟著晃。
 return min(eye(coord),eye(to2))<deep-.55?coord:to2;
}
vec2 bent;
#define coord bent
float eye(vec2 p){
 float z=texture2D(depth,p).x;
 return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
}
float cavity(vec2 off,float z){
 float a=z-eye(coord+off),b=z-eye(coord-off);
 float tolerance=.012+.002*z;
 return smoothstep(tolerance,4.*tolerance,a+b)*(1.-smoothstep(.16,.75,max(abs(a),abs(b))));
}
// 半解析的遮蔽與反彈，依深度挑鄰點放大，樹枝與屋角邊緣不會暈到天空。
vec4 surround(float z){
 vec2 base=(floor(coord/aroundCell-.5)+.5)*aroundCell;
 vec4 sum=vec4(0.);float n=0.;
 vec2 f=fract(coord/aroundCell-.5);
 for(int j=0;j<4;j++){
  vec2 o=vec2(mod(float(j),2.),floor(float(j)*.5));
  vec2 p=base+o*aroundCell,b=mix(1.-f,f,o);
  float w=(b.x*b.y+.02)/(.004+abs(eye(p)-z)/z);
  sum+=w*texture2D(around,p);n+=w;
 }
 return sum/n;
}
// 日光陰影圖範圍外的影子：樹、城牆、山坡投在遠處草原上。
float distantShade(float z){
 vec3 e=vec3((coord*2.-1.)*lens*z,-z);
 vec3 s=(nearFromEye*vec4(e,1.)).xyz;
 float inside=1.-smoothstep(.40,.49,max(abs(s.x-.5),abs(s.y-.5)));
 if(inside>.999)return 0.;
 vec3 p=(vistaFromEye*vec4(e,1.)).xyz;
 if(max(abs(p.x-.5),abs(p.y-.5))>.499)return 0.;
 float turn=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),hit=0.;
 for(int i=0;i<6;i++){
  // 前三點都在光裡或都在影裡，就不必再查；只有影子邊緣才取滿六點。
  if(i==3&&(hit<.5||hit>2.5))return hit/3.*(1.-inside)*(1.-smoothstep(170.,560.,z));
  // 前三點分散在外、中、內三圈且相隔一百二十度，三點一致時整圈幾乎必然一致。
  float a=turn+float(i)*2.0943951+(i>2?1.0471976:0.),r=sqrt(fract(.96+float(i)*.618034))*1.7;
  hit+=step(texture2D(vistaZ,p.xy+vec2(cos(a),sin(a))*r*vistaTexel).x,p.z-vistaBias);
 }
 return hit/6.*(1.-inside)*(1.-smoothstep(170.,560.,z));
}
// 石板與積水的倒影：沿反射方向在畫面深度裡走，碰到什麼就映出什麼；走出畫面改映天色。
vec3 pavement(vec3 c,vec3 avg,float z,float gloss){
 vec3 e=vec3((coord*2.-1.)*lens*z,-z),v=normalize(e);
 float fr=.05+.95*pow(1.-max(dot(-v,upEye),0.),4.);
 float amount=gloss*fr*mirrorGain;
 if(amount<.012)return c;
 // 石面不是玻璃：依顏色起伏微微擾動，越遠越散。
 float bump=dot(c-avg,vec3(.6));
 vec3 r=normalize(reflect(v,normalize(upEye+vec3(bump,0.,-bump)*.22*(1.-gloss*.7))));
 float t=.12+.05*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),last=0.,found=0.;
 vec2 q=coord;
 for(int i=0;i<22;i++){
  vec3 p=e+r*t;
  if(p.z>-.12)break;
  vec2 s=(p.xy/-p.z)/lens*.5+.5;
  if(s.x<0.||s.x>1.||s.y<0.||s.y>1.)break;
  float gap=-p.z-eye(s);
  if(gap>0.&&gap<.22+t*.30){
   float a=last,b=t;
   for(int k=0;k<5;k++){float m=(a+b)*.5;vec3 h=e+r*m;vec2 w=(h.xy/-h.z)/lens*.5+.5;if(-h.z-eye(w)>0.){b=m;q=w;}else a=m;}
   found=1.;t=b;break;
  }
  last=t;t*=1.29;
 }
 vec2 rim=smoothstep(vec2(0.),vec2(.09),q)*(1.-smoothstep(vec2(.91),vec2(1.),q));
 found*=rim.x*rim.y*(1.-smoothstep(16.,34.,t));
 vec3 hit=airTone;
 if(found>.01){
  float soft=(1.6+(1.-gloss)*26.*min(1.,t/z*1.6));
  vec2 o=vec2(.35,1.)*soft*pixel;
  hit=.28*texture2D(image,q).rgb+.18*(texture2D(image,q+o).rgb+texture2D(image,q-o).rgb+texture2D(image,q+vec2(o.x,-o.y)).rgb+texture2D(image,q-vec2(o.x,-o.y)).rgb);
  hit=mix(airTone,hit,found);
 }
 return mix(c,hit,min(.82,amount)*(1.-smoothstep(38.,60.,z)));
}
vec3 settle(vec3 c,vec4 a){
 // 直射陽光下的面只壓一點，背光面壓足。遮蔽帶一點物體本身的顏色，避免變成髒灰。
 float y=dot(c,vec3(.2126,.7152,.0722));
 // 夜裡天光本來就少，遮蔽減輕，暗處的人物和野獸仍看得清楚。
 float shade=mix(1.,a.a,mix(1.,.5,smoothstep(.42,.86,y))*(1.-.45*dark)*shadeGain);
 vec3 k=c*c;
 vec3 tint=mix(vec3(shade),pow(vec3(shade),vec3(1.18)-.42*c),.75);
 k*=tint;
 // 鄰近受光面的反彈：越暗的地方補越多，暖牆、石板、草地的顏色會染進陰影。
 k+=a.rgb*a.rgb*(.16+k/(.10+y*y))*bounceGain*(1.-.55*y);
 return sqrt(clamp(k,0.,1.));
}
void main(){
 bent=wavy();
 vec3 c=texture2D(image,coord).rgb;
 vec2 h=vec2(pixel.x,0.),v=vec2(0.,pixel.y);
 vec3 avg=.25*(texture2D(image,coord+h).rgb+texture2D(image,coord-h).rgb+
               texture2D(image,coord+v).rgb+texture2D(image,coord-v).rgb);
 vec3 fine=clamp(c-avg,vec3(-.08),vec3(.08));
 float z=eye(coord);
 float r=clamp(.088/(pixel.y*z),1.5,10.);
 float occ=cavity(h*r,z)+cavity(v*r,z)+cavity((h+v)*r*.707,z)+cavity((h-v)*r*.707,z);
 // 大半徑補桌腳、樹根與牆角，僅近場多讀深度。
 if(z<28.){
  occ+=.65*(cavity((h+2.*v)*r,z)+cavity((2.*h-v)*r,z));
 }
 if(extra>.5){
  occ+=cavity((h*2.+v)*r*.22,z)+cavity((h-v*2.)*r*.22,z)+cavity((h*2.-v)*r*.22,z)+cavity((h+v*2.)*r*.22,z);
 }
 float gloss=1.-texture2D(image,coord).a;
 if(mirrorGain>.01&&gloss>.02&&z<60.)c=pavement(c,avg,z,gloss);
 if(hasVista>.5&&z<680.){
  // 本來就背光的面已經夠暗，只壓受光面；夜裡和暗面不必查。
  float open=solar*smoothstep(.10,.38,dot(c,vec3(.2126,.7152,.0722))),far=open>.004?distantShade(z)*open:0.;
  c*=mix(vec3(1.),vec3(.50,.60,.72),far);
 }
 if(hasAround>.5){
  c=settle(c,surround(z));occ*=.45;
 }
 // 工具的無光測試場景只做深度接觸檢查，不套用日照分色。
 if(hasLight<.5){
   gl_FragColor=vec4(c*(1.-min(.36,(.082-.028*extra)*occ)),1.);
   return;
 }
 vec4 light=texture2D(lightField,coord);
 float matchDepth=1.-smoothstep(.007,.045,abs(light.a-z/(z+12.)));
 float nearby=1.-smoothstep(29.,56.,z);
 float lit=mix(.5,light.g,matchDepth);
 // 主角身上的影子已由近身影子圖畫好。這裡的四分之一解析度會在臉上疊出方塊，所以取中間值。
 if(heroEye.w>0.){
  vec3 own=vec3((coord*2.-1.)*lens*z,-z)-heroEye.xyz;
  float tall=dot(own,upEye),wide=length(own-tall*upEye);
  lit=mix(lit,.5,(1.-smoothstep(.6,.85,wide))*smoothstep(.05,.2,tall)*(1.-smoothstep(heroEye.w+.1,heroEye.w+.35,tall)));
 }
 float shadow=1.-lit;
 // 低解析陰影只補寬半影與雲隙對比，原本的全解析 PCF 保留接觸細節。
 float direct=solar*nearby;
 // 深度不連續處不把背景雲影抹到前景。地表與模型已吃過主光陰影。
 float cloudShade=rain188>.001?0.:matchDepth*(1.-light.b);
 c*=1.+direct*(mix(-.065,.098,lit)-.13*cloudShade);
 c*=mix(vec3(1.),vec3(.92,.975,1.045),shadow*direct);
 vec3 bloom=vec3(0.);
 if(glowEnabled>.5||extra>.5){
   // 陰影裡補一點天光；鄰近物件的反彈色已在環境光那一趟算好。
   float receive=smoothstep(.012,.34,dot(c,vec3(.2126,.7152,.0722)));
   c+=(1.-c)*(.25+shadow*.75)*nearby*receive*vec3(.078,.136,.21)*.11;
   if(glowEnabled>.5){
     vec2 t=12.*pixel;
     vec3 halo=.25*(texture2D(glowFar,coord+t).rgb+texture2D(glowFar,coord-t).rgb+
       texture2D(glowFar,coord+vec2(t.x,-t.y)).rgb+texture2D(glowFar,coord+vec2(-t.x,t.y)).rgb);
     bloom=.10*texture2D(glowNear,coord).rgb+.095*halo;
   }
 }
 // 保護輪廓與細葉，不在深色剪影周圍疊白邊。只調整場景，保留天空色。
 float geometry=1.-smoothstep(180.,480.,z);
 float contrast=1.-smoothstep(.04,.14,length(c-avg));
 c+=fine*contrast*(.22+.075*extra)*geometry;
 // 近景保留接觸點，稀疏的單向深度差多為草尖或岩面的小碎紋。
 float contact=smoothstep(.55,2.1,occ)*min(.18,(.050-.019*extra)*occ);
 c*=1.-contact*(1.-smoothstep(12.,30.,z));
 float y=dot(c,vec3(.2126,.7152,.0722));
 vec3 split=mix(vec3(.964,.985,1.025),vec3(1.036,1.015,.982),smoothstep(.12,.78,y));
 vec3 film=mix(vec3(y),c,1.035)*split;
 film+=.19*film*(1.-film)*(film-.48);
 vec3 scene=mix(c,film,geometry);
 if(extra>.5){
   // 以亮度曲線拉開日照和半影，保住暗部材質色，避免二次冷染。
   float luma=dot(scene,vec3(.2126,.7152,.0722));
   float lift=.28*(1.-luma)*(luma-.35);
   scene*=1.+geometry*lift;
 }
 // 用全解析度深度排除跨輪廓的低解析光束，月光不沿用白天的金色與強度。
 float airWeight=mix(.32,1.,smoothstep(30.,150.,z))*matchDepth;
 vec3 shafts=beamTint*light.r*(.74+.13*extra)*smoothstep(7.,34.,z)*airWeight;
 scene+=(1.-scene)*(bloom+shafts);
 if(rain188>.001)scene=mix(scene,rainTint,light.b*smoothstep(8.,45.,z)*(.86+.14*extra));
 // 夜裡最暗的一段稍微抬起來，樹蔭和牆角仍看得出形狀；加一點點抖動，避免抬亮後出現色階。
 if(dark>.01){
  float low=max(dot(scene,vec3(.2126,.7152,.0722)),.0008),raise=dark*geometry*.045*low/(low+.016)*(1.-smoothstep(.05,.26,low));
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  scene=mix(scene*(1.+raise/low),vec3(low+raise)*vec3(.80,.98,1.24),.25*min(1.,raise/low*.2))+grain*dark*geometry*.006;
 }
 gl_FragColor=vec4(clamp(scene,0.,1.),1.);
}`
// 主畫面的透明度欄位存「石板多像鏡子」。煙霧、光圈、粒子疊上去時只混顏色，不准改到這一欄，底下的倒影才不會忽明忽暗。
// 水面例外：水自己宣告（ONE, ONE）把這一欄推回「不是石板」，河底不會跟著反光。
export function keepMask(T, renderer) {
  const gl = renderer.getContext(), one = gl.blendFunc.bind(gl), two = gl.blendFuncSeparate.bind(gl)
  let on = false
  gl.blendFunc = (s, d) => on ? two(s, d, gl.ZERO, gl.ONE) : one(s, d)
  gl.blendFuncSeparate = (s, d, sa, da) => on && da !== gl.ONE ? two(s, d, gl.ZERO, gl.ONE) : two(s, d, sa, da)
  return {
    keep(v) {
      on = v
      // 清掉繪圖庫記住的混合狀態，下一個材質一定會重新設定
      renderer.state.setBlending(T.CustomBlending, T.AddEquation, T.OneFactor, T.ZeroFactor, T.AddEquation, T.OneFactor, T.ZeroFactor)
      renderer.state.setBlending(T.NoBlending)
    },
  }
}
export function finishPass(T, renderer, water, waters, trim = '') {
  const mirror = riverMirror(T, renderer, water, waters)
  const size = new T.Vector2(),
    camera = new T.Camera(),
    stage = new T.Scene()
  const uniforms = {
    image: { value: null },
    depth: { value: null },
    pixel: { value: new T.Vector2() },
    clipRange: { value: new T.Vector2() },
    extra: { value: 0 }, glowEnabled: { value:0 },
    beamTint: { value:new T.Color() },
    solar: { value:0 }, rain188:{value:0}, rainTint:{value:new T.Vector3()},
    hasLight: { value:0 }, heroEye: { value:new T.Vector4() },
    lightField: { value:null },
    glowNear: { value:null },
    glowFar: { value:null },
    around: { value:null }, aroundCell: { value:new T.Vector2(1,1) }, hasAround: { value:0 }, dark: { value:0 }, bounceGain: { value:.34 }, shadeGain: { value:1 }, lens: { value:new T.Vector2() },
    vistaZ: { value:null }, vistaFromEye: { value:new T.Matrix4() }, nearFromEye: { value:new T.Matrix4() },
    mirrorGain: { value:0 }, upEye: { value:new T.Vector3() }, airTone: { value:new T.Vector3(.6,.72,.85) },
    warpA: { value:new T.Vector3() }, warpB: { value:new T.Vector3() }, warpK: { value:new T.Vector4() }, warpKeep: { value:new T.Vector3() },
    vistaBias: { value:0 }, hasVista: { value:0 }, vistaTexel: { value:0 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: 'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,
  })
  const air = daylight(T,renderer,uniforms,material.vertexShader)
  const shade = ambient(T,renderer,uniforms,material.vertexShader)
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  stage.add(quad)
  const gl = renderer.getContext()
  const limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  const mask = keepMask(T, renderer)
  // 空氣扭曲：招式給世界座標的一段線，換成畫面座標與離鏡頭的距離
  function heat(w, view) {
    const k = uniforms.warpK.value, e = view.projectionMatrix.elements
    k.set(1, 0, 0, 0)
    if (!w) return
    for (const [u, p] of [[uniforms.warpA, w.a], [uniforms.warpB, w.b]]) {
      const v = u.value.copy(p).applyMatrix4(view.matrixWorldInverse), z = -v.z
      if (z < .4) return
      v.set(.5 + .5 * e[0] * v.x / z, .5 + .5 * e[5] * v.y / z, z)
    }
    const hold = uniforms.warpKeep.value.set(0, 0, 0)
    if (w.keep) {
      const v = hold.copy(w.keep).applyMatrix4(view.matrixWorldInverse), z = -v.z
      if (z < .4) return
      v.set(.5 + .5 * e[0] * v.x / z, .5 + .5 * e[5] * v.y / z, w.keepR * .5 * e[5] / z)
    }
    k.set(w.wide * e[5] / (uniforms.warpA.value.z + uniforms.warpB.value.z), w.k, w.t, w.up)
  }
  let target = null
  function release() {
    if (!target) return
    mirror.release()
    air.release()
    shade.release()
    uniforms.around.value=null;uniforms.hasAround.value=0
    target.dispose()
    uniforms.image.value = uniforms.depth.value = target = null
  }
  function draw(scene, view, q, sun, cloud, wx, guard) {
    renderer.getDrawingBufferSize(size)
    const w = size.x,
      h = size.y,
      caps = renderer.capabilities
    if (!caps.isWebGL2 || !caps.maxSamples || !w || !h || Math.max(w, h) > limit) {
      release()
      return renderer.render(scene, view)
    }
    const samples = q === 'high' ? 4 : 2
    if (
      !target ||
      target.samples !== Math.min(samples, caps.maxSamples) ||
      w !== target.width ||
      h !== target.height ||
      target.texture.encoding !== renderer.outputEncoding
    ) {
      release()
      // 僅 bench 的 single 對照停用 MSAA。和 water 一樣關閉依賴 MSAA 解析的倒影。
      const Buffer = trim === 'single' ? T.WebGLRenderTarget : T.WebGLMultisampleRenderTarget
      target = new Buffer(w, h, {
        depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType),
        encoding: renderer.outputEncoding,
      })
      // 超高、極限已用更細的解析度算再縮回來，每點取兩次就夠（合計仍有三次以上）；高畫質沒有超取樣，維持四次。
      target.samples = Math.min(samples, caps.maxSamples)
      uniforms.image.value = target.texture
      uniforms.depth.value = target.depthTexture
    }
    // 12-20 宣傳片逐格拍攝用超取樣（__filmPx＝倍數）：接觸陰影、銳利度的取樣距離照倍數放大，縮回成片後和遊戲一樣明顯；遊戲中一律是 1
    const px = globalThis.__filmPx || 1
    uniforms.pixel.value.set(px / w, px / h)
    uniforms.clipRange.value.set(view.near, view.far)
    uniforms.extra.value = q === 'extreme' && trim !== 'light' ? 1 : 0
    uniforms.glowEnabled.value = guard?.glow===false || q === 'high' || trim === 'light' ? 0 : 1
    if (trim === 'water' || trim === 'single' || q === 'high' || guard?.mirror===false) mirror.release()
    else { mirror.plane(scene, view); mirror.begin(target, view, q === 'extreme' ? 1 : 0) }
    const reset = renderer.info.autoReset
    renderer.setRenderTarget(target)
    mask.keep(true)
    try {
      renderer.render(scene, view)
    } finally {
      mask.keep(false)
      renderer.setRenderTarget(null)
    }
    renderer.info.autoReset = false
    try {
      uniforms.hasLight.value=sun?.shadow.map?1:0
      if(uniforms.hasLight.value){
        uniforms.beamTint.value.copy(sun.color).multiplyScalar(Math.min(1,sun.intensity))
        air.draw(view,sun,cloud?.lighting,wx,w,h,uniforms.glowEnabled.value)
      }
      const far=api.vista?.map.value&&uniforms.hasLight.value?api.vista:null, e=view.projectionMatrix.elements
      uniforms.lens.value.set(1/e[0],1/e[5])
      uniforms.dark.value=sun?Math.max(0,Math.min(1,(.85-sun.intensity)/.3)):0
      uniforms.hasVista.value=far?1:0
      uniforms.vistaZ.value=far?far.map.value:null
      if(far){
        uniforms.vistaFromEye.value.multiplyMatrices(far.matrix.value,view.matrixWorld)
        uniforms.nearFromEye.value.multiplyMatrices(sun.shadow.matrix,view.matrixWorld)
        uniforms.vistaBias.value=far.bias.value
        uniforms.vistaTexel.value=1/far.map.value.image.width
      }
      uniforms.mirrorGain.value=trim==='noglass'||guard?.glass===false||guard?.mirror===false?0:q==='extreme'?1.15:q==='ultra'?.5:0
      const i=view.matrixWorldInverse.elements, sky=scene.fog?.color
      uniforms.upEye.value.set(i[4],i[5],i[6])
      const own=api.hero
      if(own?.group.visible){
        const g=own.group.matrixWorld.elements
        uniforms.heroEye.value.set(g[12],g[13],g[14],1).applyMatrix4(view.matrixWorldInverse).w=own.height
      }else uniforms.heroEye.value.w=0
      if(sky)uniforms.airTone.value.set(sky.r,sky.g,sky.b)
      const over=px>1?1:w/Math.max(1,(globalThis.innerWidth||w)*(globalThis.devicePixelRatio||1))
      const near=trim==='noao'?null:shade.draw(view,guard?.ao||q,w,h,px,over)
      uniforms.bounceGain.value=q==='extreme'?.72:.36
      uniforms.shadeGain.value=q==='high'?.72:.92
      uniforms.around.value=near;uniforms.hasAround.value=near?1:0
      {const g=shade.grid(w,h,over);uniforms.aroundCell.value.set(1/g[0],1/g[1])}
      heat(scene.userData.fxWarp,view)
      renderer.render(stage, camera)
    } finally {
      renderer.info.autoReset = reset
    }
  }
  const api = { draw, release, vista: null }
  return api
}
