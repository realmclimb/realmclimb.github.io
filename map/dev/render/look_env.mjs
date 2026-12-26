// 展示用，僅在超高與極致套用。沿用 town_lights 的燈位、窗格、動態遮蔽與衰減。
const bounce = `
    vec3 sunlit=albedo/(albedo+.15);

    vec3 amber=vec3(1.,.51,.155);
    vec3 diffuse=(.24+1.36*sunlit)*mix(1.28,.81,floorK);
    rgb=amber*diffuse*(a+.052*radial*radial)*(1.-occ);
    #ifdef PLAZA_FULL
      // 粗石微反光，倒影沿觀察方向拉長，縫隙留暗。
      vec3 V=normalize(-eye);
      vec3 reflected=reflect(-V,vec3(0.,1.,0.));
      float align=max(0.,dot(normalize(toL),reflected));
      float polish=smoothstep(.024,.16,albedo.r)*floorK;
      // 用原石紋控制亮度，燈的倒影在石縫斷開。
      float fleck=smoothstep(.04,.21,albedo.g+.025*sin(13.*p.z+sin(p.x*21.)));
      vec3 Ldir=normalize(toL);
      float column=dot(Ldir.xz,reflected.xz)/max(.001,length(Ldir.xz)*length(reflected.xz));
      float streak=pow(max(0.,column),180.)*pow(align,5.);
      rgb+=vec3(1.,.68,.3)*polish*(1.-occ)*(.25+.75*fleck)*(.085*pow(align,19.)+.415*streak);
    #endif
`
const noise = `
float gardenHash(vec2 p){
 vec3 f=fract(p.xyx*vec3(.1031,.1030,.0973));
 f+=dot(f,f.yzx+33.33);
 return fract((f.x+f.y)*f.z);
}
float gardenNoise(vec2 p){
 vec2 i=floor(p),a=fract(p);
 a=a*a*(3.-2.*a);
 return mix(mix(gardenHash(i),gardenHash(i+vec2(1.,0.)),a.x),
            mix(gardenHash(i+vec2(0.,1.)),gardenHash(i+1.),a.x),a.y);
}
`
// 天空與水面共用同一個世界方向函式。只在晨昏加入薄雲，夜色沿用原色。
const horizon = `
uniform vec4 climate;
uniform vec3 sunWay,hours;
vec3 paintedHorizon(vec3 ray){
 float h=max(0.,ray.y);
 float light=smoothstep(-.32,-.06,sunWay.y);
 float sunrise=smoothstep(.0,.36,sunWay.x);
 float towards=.5+.5*dot(ray.xz,sunWay.xz);
 float sunward=smoothstep(.07,1.,towards);
 float gold=exp(-4.8*h)*sunward;
 vec3 low=mix(vec3(.94,.62,.43),vec3(.99,.80,.56),sunrise);
 vec3 pink=mix(vec3(.85,.57,.59),vec3(.91,.76,.70),sunrise);
 vec3 blue=mix(vec3(.295,.369,.65),vec3(.33,.57,.79),sunrise);
 vec3 air=mix(low,pink,smoothstep(.0,.235,h));
 air=mix(air,blue,smoothstep(.045,.55,h));
 air=mix(mix(vec3(.57,.55,.66),blue*.87,smoothstep(.0,.46,h)),air,.18+.82*sunward);
 air+=gold*vec3(.085,.061,.018);
 vec3 night=mix(mix(vec3(.38,.205,.335),vec3(.14,.15,.35),smoothstep(.06,.182,h)),
                vec3(.056,.083,.235),smoothstep(.13,.35,h));
 // 細雲用方向取樣，不對場景亮度微分，以免把樹冠剪影當成雲邊。
 vec2 uv=ray.xz/(.085+h)*vec2(1.25,1.7);
 float streak=gardenNoise(uv)*.64+gardenNoise(uv*2.33)*.26+gardenNoise(uv*6.1)*.10;
 float cloud=smoothstep(.54,.81,streak)*smoothstep(.022,.105,h)*(1.-smoothstep(.27,.52,h));
 air=mix(air,vec3(1.,.825,.655),cloud*(.18+.52*sunward));
 return mix(night,air,light);
}
`
const grade = `
 {
  vec3 viewPos=vec3((coord*2.-1.)*lens*z,-z);
  vec3 wp=nightView*viewPos+eyeWorld;
  vec3 ray=normalize(viewPos),wr=nightView*ray;
  float farK=smoothstep(320.,1250.,z);
  // 只降低主角附近的染色，補光在實際人物材質上完成。
  float protect=1.-smoothstep(.68,1.13,length(viewPos-avatarEye));
  vec3 result=scene;
  if(dark>.001){
   float flame=smoothstep(.014,.26,scene.r-scene.b);
   vec3 base=scene*mix(vec3(.98,1.02,1.075),vec3(1.075,1.025,.96),flame);
   float brick=smoothstep(.025,.2,base.r-base.g)*(1.-smoothstep(.44,.74,base.g));
   base=mix(base,vec3(dot(base,vec3(.38,.5,.12))),.24*brick);
   // 月色只用緩變的天空光和亮度，避免草葉與細枝的深度不連續形成白邊。
   float shelter=smoothstep(.015,.17,y);
   base+=vec3(.036,.049,.067)*(.51+.66*shelter)*(1.-flame);
   vec3 skyBlue=vec3(.116,.257,.436);
   result=mix(scene+skyBlue*(.09+.45*exp(-6.*abs(wr.y))),base,geometry)+bloom*.57;
   #ifdef PLAZA_FULL
    result*=mix(vec3(1.),vec3(.89,.96,1.05),farK*(1.-flame));
    result+=vec3(.016,.028,.042)*geometry*(1.-flame)*shelter+bloom*.5;
    for(int j=0;j<6;j++){
     vec3 l=wicks[j];
     if(l.z>=0.)continue;
     if(j<hutCount){
      vec2 uv=.5+.5*l.xy/(-l.z*lens);
      if(abs(eye(uv)+l.z)>.58)continue;
     }
     float t=dot(ray,l);
     vec3 delta=ray*t-l;
     float r2=dot(delta,delta);
     float glow=.46*exp(-r2*4.9)+.165*exp(-r2*.55);
     result+=vec3(1.,.515,.15)*glow*smoothstep(-.65,.42,z+l.z)*step(0.,t);
    }
    // 以水面交點計算波紋。不同方向、尺度與相速打散燈柱，避免等距條紋。
    float water=smoothstep(.025,.105,scene.b-scene.r)*smoothstep(.04,.19,-wr.y)
       *(1.-smoothstep(.14,.29,wp.y-waterY))*(1.-smoothstep(1.65,3.3,waterY-wp.y))*geometry;
    if(water>.001 && waterY>-100. && eyeWorld.y>waterY){
     float distanceToWater=(eyeWorld.y-waterY)/max(.035,-wr.y);
     vec2 surface=eyeWorld.xz+wr.xz*distanceToWater;
     vec2 dir=wr.xz/max(.01,length(wr.xz));
     vec2 jitter=vec2(gardenNoise(surface*vec2(2.3,3.2)+vec2(phase*.36,0.)),
        gardenNoise(mat2(2.6,4.2,-5.1,3.1)*surface-vec2(0.,phase*.52)))-.5;
     float glint=smoothstep(-.27,.45,jitter.x+jitter.y*.76);
     float moon=pow(max(0.,dot(dir,vec2(.83,-.557))),16.);
     result+=water*vec3(.105,.154,.205)*(.065+glint*(.25+.66*moon));
     for(int j=0;j<6;j++){
      vec3 l=wicks[j];
      if(l.z>=0.)continue;
      vec2 uv=.5+.5*l.xy/(-l.z*lens);
      if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))continue;
      float dz=eye(uv)+l.z;
      if(j<hutCount?abs(dz)>.58:dz<-.65)continue;
      vec3 lamp=nightView*l;
      float dist=max(.01,length(lamp.xz));
      vec2 axis=lamp.xz/dist;
      float side=dot(vec2(-axis.y,axis.x),dir)+.079*jitter.x+.049*jitter.y;
      // 光源對水面鏡射後的視線交點決定亮帶中心。
      float span=length(surface-eyeWorld.xz)/dist;
      float mirror=(eyeWorld.y-waterY)/max(.01,2.*(eyeWorld.y-waterY)+lamp.y);
      float weight=smoothstep(.15*mirror,.79*mirror,span)*(1.-smoothstep(mirror,1.,span));
      float stripe=exp(-side*side*610.)*(.23+.77*glint);
      result+=vec3(.94,.49,.14)*water*weight*stripe*smoothstep(.8,.985,dot(dir,axis));
     }
    }
   #endif
   result=mix(result,scene,.87*protect);
  }
  if(dark<1.){
   float green=smoothstep(.008,.125,scene.g-scene.b)*smoothstep(-.14,.06,scene.g-scene.r);
   float soft=smoothstep(.13,.66,y);
   vec3 sunlit=scene*mix(vec3(.84,.96,1.09),vec3(1.02,1.,.963),soft);
   sunlit*=mix(vec3(1.),vec3(.72,.915,1.12),green);
   sunlit*=1.-.1*smoothstep(.55,2.6,occ);
   sunlit+=bloom*.5;
   #ifdef PLAZA_FULL
    // 沿光向投影疏密兩層樹冠，地面和枝葉使用同一世界座標。
    vec2 grove=wp.xz+wp.y*vec2(.4,-.32);
    float canopy=.6*gardenNoise(grove*.61)+.28*gardenNoise(grove*1.82)+.12*gardenNoise(grove*4.7);
    float gap=smoothstep(.47,.665,canopy)*(1.-climate.x);
    float cloth=smoothstep(.08,.29,scene.r-scene.g)*(1.-smoothstep(.4,.8,scene.g));
    float warm=smoothstep(.17,.88,.56*lit+.23*soft+.42*gap);
    float foliage=green*(1.-protect)*(1.-smoothstep(28.,61.,z));
    sunlit=mix(sunlit*mix(vec3(.77,.91,1.17),vec3(1.065,1.02,.92),warm),sunlit,climate.x);
    sunlit*=mix(vec3(1.),vec3(.72,.79,.92),foliage*(1.-gap)*.63*(1.-climate.x));
    sunlit+=foliage*gap*vec3(.145,.098,.042)*(.52+.48*soft);
    sunlit+=green*vec3(.045,.042,.008)*warm*(1.-smoothstep(12.,62.,z));
    sunlit+=cloth*vec3(.053,.022,.012)*warm;
    sunlit*=mix(vec3(1.),vec3(.91,.98,1.045),farK);
    sunlit=mix(vec3(dot(sunlit,vec3(.26,.62,.12))),sunlit,1.075);
   #endif
   // 淺石面保留材質本色。亮草只收高光，林蔭仍有透光落差。
   const vec3 luma=vec3(.2126,.7152,.0722);
   float source=dot(scene,luma);
   float stone=smoothstep(.19,.52,source)*(1.-smoothstep(.12,.35,abs(scene.r-scene.b)));
   sunlit=mix(sunlit,scene,.94*stone);
   float limitY=source+(1.-smoothstep(.09,.39,source))*.059;
   sunlit*=min(1.,limitY/max(.0001,dot(sunlit,luma)));
   vec3 daylight=mix(scene*vec3(.81,.965,1.14),sunlit,geometry);
   result=mix(daylight,result,dark);
  }
  // 時間沿用演出中的日照權重。地平線偏桃金，高處靛藍，陰面保冷色。
  float cloud=climate.x,wet=climate.y,mist=climate.z;
  float evening=hours.x,morning=hours.y,solar=hours.z;
  vec3 normal=normalize(cross(dFdx(viewPos),dFdy(viewPos))+vec3(0.,0.,1e-7));
  vec3 worldN=nightView*normal;
  float horizontal=smoothstep(.68,.96,abs(worldN.y))*geometry;
  float twi=evening+morning;

  float openSky=1.-smoothstep(110.,280.,z);
  // 天空用清空的深度辨認。保留原雲紋和太陽，不讓地平線的餘光越過樹冠。
  if(texture2D(depth,coord).r>=1. && climate.w>.001){
   vec3 sky=paintedHorizon(wr);
   result=mix(result,sky,climate.w*.93);
  }
  // 遠水下的地形已吃滿原場景霧色。視線與水面相交才延續地平線倒影。
  if(z>130. && climate.w>.001 && waterY>-100. && eyeWorld.y>waterY && wp.y<waterY+12. && wr.y<.002){
   float reach=(eyeWorld.y-waterY)/max(.0001,-wr.y);
   float seaLimit=5.+7.*smoothstep(750.,1200.,wp.z);
   float farWater=smoothstep(95.,218.,reach)*smoothstep(-seaLimit,4.-seaLimit,waterY-wp.y)*smoothstep(130.,175.,z);
   vec3 sky=paintedHorizon(vec3(wr.x,-wr.y,wr.z));
   // 只補外海（海面止於地圖 Y=170），內陸的低地不套用。
   farWater*=smoothstep(380.,400.,eyeWorld.z+wr.z*min(reach,length(viewPos)));
   result=mix(result,sky*.985,farWater*climate.w*smoothstep(-.36,-.12,sunWay.y)*.91);
  }
  // 暖光只落在朝陽立面，地面沿用原本的石色。
  float wall=twi*geometry*(1.-horizontal)*(1.-protect);
  float exposed=smoothstep(-.08,.74,dot(worldN,sunWay))*smoothstep(.1,.55,y);
  result*=1.+mix(vec3(-.075,.006,.09),vec3(.15,.042,-.045),exposed)*wall;
  result*=1.+vec3(.034,.008,-.027)*solar*openSky;
  result=mix(result,result*vec3(.93,1.,1.06),cloud*.5);
  result=mix(result,vec3(.5,.615,.695)*mix(1.,.29,dark),smoothstep(.45,.78,mist)*smoothstep(8.,95.,z)*.42);
  // 濕石板按像素法線與觀察角度混入上方景物的短倒影。
  if(wet>.001 && horizontal>.01 && wr.y<-.02){
   float pool=gardenNoise(wp.xz*.83);
   float wave=gardenNoise(wp.xz*7.+phase*.6)-.5;
   vec2 uv=coord+vec2(wave*.018,min(.29,-wr.y*.62)+.032*wave);
   vec3 reflected=texture2D(image,clamp(uv,.002,.998)).rgb;
   float gleam=horizontal*wet*smoothstep(.1,.76,pool)*(1.-protect);
   result=mix(result,reflected+vec3(.035,.058,.079),gleam*(.18+.38*pow(1.+wr.y,3.)));
  }
  vec3 spill=vec3(0.);
  for(int j=0;j<4;j++){
   if(j>=beaconCount)break;
   vec3 to=beacons[j].xyz-wp;
   float w=max(0.,1.-dot(to,to)*beacons[j].w);
   spill+=vec3(.89,.43,.105)*beaconGain[j]*w*w*(.16+.48*dark)*(.36+.64*horizontal);
  }
  #ifdef PLAZA_FULL
   for(int j=0;j<3;j++){
    if(j>=pulseCount)break;
    vec3 to=pulses[j].xyz-wp;
    float w=max(0.,1.-dot(to,to)/13.);
    // 腳邊用漫反射，身上只調制已有顏色。光源偏到刀與目標的接觸側。
    float ground=1.-smoothstep(.08,.42,wp.y-pulseFloor[j]);
    float facing=max(0.,dot(worldN,to)*inversesqrt(max(.008,dot(to,to))));
    vec3 flux=pulseColors[j]*w*w*pulses[j].w*facing;
    spill+=flux*ground;
    result*=1.+flux*(1.-ground)*.38*(1.-smoothstep(.24,.68,y));
   }
  #endif
  // 保護高飽和提示圈，按剩餘亮度限制疊光。
  float mark=smoothstep(.22,.56,max(scene.r,max(scene.g,scene.b))-min(scene.r,min(scene.g,scene.b)));
  result+=min(spill,vec3(.42))*(1.-mark)*max(vec3(0.),1.-result);
  vec3 over=max(result-.77,0.);
  vec3 mapped=min(result,vec3(.77))+.23*(1.-exp(-over/.23));
  scene=mix(result,mapped,max(geometry,dark));
 }
`
export function previewNight(T,d,source={}){
 const {renderer:r,camera}=d,original=r.render
 const cache=new Map()
 const dust=new T.BufferGeometry(),coords=new Float32Array(6*14*3)
 dust.setAttribute('position',new T.BufferAttribute(coords,3))
 const dustMat=new T.ShaderMaterial({
  uniforms:{phase:{value:0},glimmer:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
   uniform float phase,glimmer;
   varying float intensity;
   void main(){
    float seed=position.x*19.7+position.z*5.3;
    vec3 p=position+vec3(.18*sin(phase+seed),.16*cos(phase*1.5+seed),.14*cos(phase+seed));
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;
    gl_PointSize=clamp(83./max(.01,-mv.z),1.,9.);
    intensity=glimmer*(.5+.46*sin(phase*2.+seed))*(1.-smoothstep(11.,30.,-mv.z));
   }`,
  fragmentShader:`
   varying float intensity;
   void main(){vec2 uv=gl_PointCoord-.5;float r=length(vec2(abs(uv.x)-.16,uv.y+.66*abs(uv.x))*1.52);gl_FragColor=vec4(1.,.78,.34,intensity*(1.-smoothstep(.1,.5,r)));}
  `
 })
 const motes=new T.Points(dust,dustMat)
 motes.frustumCulled=false
 function fillDust(){
  const a=d.scene.children.find(o=>o.geometry?.attributes?.radial&&o.material?.uniforms?.lit)?.geometry.attributes
  if(!a)return
  const lights=[]
  for(let i=24;i<a.position.count;i+=49){
   const p=new T.Vector3().fromBufferAttribute(a.position,i)
   p.y+=a.radial.getZ(i)<.34?1.1:3.3
   if(p.distanceToSquared(camera.position)<900&&(a.radial.getZ(i)<.34||ready.has('A35')))lights.push(p)
  }
  lights.sort((a,b)=>a.distanceToSquared(camera.position)-b.distanceToSquared(camera.position))
  let j=0
  for(const p of lights.slice(0,6))for(let k=0;k<14;k++){
   const s=k*2.4+p.x,rad=.32+.94*(k%5)/4
   coords[j++]=p.x+Math.sin(s)*rad;coords[j++]=p.y+1.15*Math.cos(s*4.1);coords[j++]=p.z+Math.cos(s)*rad
  }
  dust.setDrawRange(0,j/3);dust.attributes.position.needsUpdate=true
  if(!motes.parent)d.scene.add(motes)
 }
 const last=new T.Vector3(1e5,1e5,1e5)
 const u={hutCount:{value:0},phase:dustMat.uniforms.phase,waterY:{value:-1000},eyeWorld:{value:camera.position},nightView:{value:new T.Matrix3()},avatarEye:{value:new T.Vector3()},
  wicks:{value:Array.from({length:6},()=>new T.Vector3())}}
 const vecs=(n,make)=>({value:Array.from({length:n},make)})
 Object.assign(u,{
  climate:{value:new T.Vector4()},hours:{value:new T.Vector3()},sunWay:{value:new T.Vector3()},
  beacons:vecs(4,()=>new T.Vector4()),beaconCount:{value:0},beaconGain:{value:new T.Vector4()},
  pulseFloor:{value:new Float32Array(3)},pulses:vecs(3,()=>new T.Vector4()),pulseColors:vecs(3,()=>new T.Vector3()),pulseCount:{value:0}
 })
 const smooth=T.MathUtils.smoothstep
 const hemi=d.scene.children.find(o=>o.isHemisphereLight)
 const sites=source.PH?[...source.PH.sig,...source.PH.lamp,...source.PH.ped]:[]
 // 模型按視錐剔除，受光區域則跨出模型。只查資源就緒與世界物件的開關，
 // 不依賴當格實例數。城鎮燈、火堆、一般窗仍由 town_lights 按光球剔除。
 const batches=[],ready=new Set(),levels=new Map()
 let nChildren=-1,lastTime,trees
 const gain=(key,on)=>{
  const prev=levels.get(key)??(first&&on?1:0)
  const level=on?Math.min(1,prev+step):Math.max(0,prev-step)
  levels.set(key,level)
  return smooth(level,0,1)
 }
 let first,step
 function lightBatches(){
  const now=performance.now()
  first=lastTime===undefined
  step=first?1:Math.min(32,Math.max(0,now-lastTime))/480
  lastTime=now
  if(nChildren!==d.scene.children.length||batches.some(b=>b.mesh.parent!==d.scene)){
   nChildren=d.scene.children.length
   batches.length=0
   for(const m of d.scene.children){
    if(m.name==='遠景樹看板')trees=m
    if(!m.isInstancedMesh)continue
    const key=/^(SG1|LP1|A35|A21B|HU1)[nf]?_/.exec(m.material.map?.name||'')?.[1]
    if(key)batches.push({mesh:m,key})
   }
  }
  ready.clear()
  for(const {mesh:m,key} of batches){
   if(!ready.has(key)&&m.material.visible&&m.material.map?.image&&m.layers.test(camera.layers))ready.add(key)
  }
  gain('A35',ready.has('A35'))
 }
 const slots=[],nearby=[],sources=sites.map(site=>({lamp:site.gl[0],key:source.PH.lamp.includes(site)?'LP1':'SG1',weight:0,d2:0}))
 function weather(){
  const w=window.RC_WEATHER||{},day=source.clock,L=day?.L
  const cloud=Math.max(smooth(w.cloud||0,.24,.68),smooth(w.fog||0,.16,.62))
  u.climate.value.set(cloud,Math.min(1,Math.max(w.wet||0,(w.rain||0)*2)),w.fog||0,0)
  const twilight=(L?.warm||0)*(day?.weight||0)*(1.-.87*cloud)
  const dir=L?.sunDir
  if(dir){
   u.sunWay.value.fromArray(dir).normalize()
   u.climate.value.w=smooth(dir[1],-.59,-.36)*(1-smooth(dir[1],.056,.29))*(1-cloud)*(day.weight||0)
  }
  u.hours.value.set(L?.dawn?0:twilight,L?.dawn?twilight:0,(dir?.[0]||0)*(1-cloud)*(1-(L?.night||0)))
  lightBatches()
  nearby.length=0
  for(const s of sources){
   const lamp=s.lamp
   s.d2=lamp.position.distanceToSquared(camera.position)
   if(s.d2>=8100)continue
   if(lamp.parent&&lamp.visible&&lamp.material.visible&&lamp.material.opacity>0&&ready.has(s.key))nearby.push(s)
  }
  nearby.sort((a,b)=>a.d2-b.d2)
  // 固定四個光位。輪替時先把舊燈退到零，再讓新燈接手。
  if(nearby.length>4)nearby.length=4
  for(let j=slots.length-1;j>=0;j--){
   const s=slots[j]
   s.weight=gain(s,nearby.includes(s))
   if(!s.weight)slots.splice(j,1)
  }
  for(const s of nearby){
   if(slots.length===4)break
   if(!slots.includes(s)){s.weight=gain(s,true);slots.push(s)}
  }
  u.beaconCount.value=slots.length
  for(let j=0;j<slots.length;j++){
   const {lamp,weight,d2}=slots[j],v=lamp.position,h=v.y-d.gridH(v.x+600,550-v.z)
   u.beacons.value[j].set(v.x,v.y,v.z,1/(h*h+61))
   u.beaconGain.value.setComponent(j,weight*(1-smooth(d2,3600,8100)))
  }
 }
 // 只採用既有施放與受擊表演。每幀最近的三處，命中優先，不產生額外光源或陰影圖。
 const starts=new WeakMap(),rank=new Float32Array(3)
 function pulse(p,k,id,hit,dir){
  if(!p||!(k>.001))return
  const dist=p.distanceToSquared(camera.position)
  if(dist>625)return
  const score=k*(hit?2:1)/(16+dist)
  let i=0
  while(i<3&&rank[i]>=score)i++
  if(i===3)return
  const points=u.pulses.value,colors=u.pulseColors.value
  for(let j=2;j>i;j--){
   u.pulseFloor.value[j]=u.pulseFloor.value[j-1]
   points[j].copy(points[j-1]);colors[j].copy(colors[j-1]);rank[j]=rank[j-1]
  }
  rank[i]=score
  u.pulseFloor.value[i]=p.y
  points[i].set(p.x,p.y+(hit ? .78 : 1.05),p.z,k)
  if(hit&&dir){
   points[i].x+=dir.x*.92
   points[i].z+=dir.z*.92
  }else{
   const a=dir??0
   points[i].x+=Math.sin(a)*.75
   points[i].z-=Math.cos(a)*.75
  }
  if(/ice|frost|chain|thunder|missile/i.test(id))colors[i].set(.21,.72,1.)
  else if(/^tw/.test(id))colors[i].set(.85,.26,1.)
  else if(/^gs(Sever|Wave|Lunge)/.test(id))colors[i].set(.20,.96,.76)
  else colors[i].set(1.,.56,.18)
  u.pulseCount.value=Math.min(3,u.pulseCount.value+1)
 }
 function combat(){
  u.pulseCount.value=0
  if(d.quality!=='extreme')return
  rank.fill(0)
  const c=d.CB.cast
  if(c)pulse(d.hero?.position,.34*(1-smooth(c.t,0,.24)),c.id,false,d.P.head)
  const now=performance.now()
  const others=window.RCMP?.remotes
  if(others)for(const r of others.values()){
   const cast=r.show20
   if(!cast||!r.root?.visible||!r.g?.visible)continue
   if(!starts.has(cast))starts.set(cast,now)
   pulse(r.g.position,.27*(1-smooth(now-starts.get(cast),0,240)),cast.id,false,Math.PI-r.g.rotation.y)
  }
  for(const m of d.MOBS)if(m.cb?.flash>0&&m.g?.visible&&!m.hide)
   pulse(m.g.position,.52*smooth(m.cb.flash,0,.65),c?.id||'',true,m.cb.rimSide)
 }
 const near=[],muted=[],tmp=new T.Vector3()
 function update(obj){
  const g=obj.geometry,{lamp,shape,axis}=g.attributes
  near.length=0
  for(let i=0;i<g.instanceCount;i++){
   if(shape.getX(i)||axis.getX(i)||axis.getY(i))continue
   tmp.fromBufferAttribute(lamp,i)
   if(lamp.getW(i)>8&&levels.get('A35')<1){
    muted.push(i,axis.getW(i))
    axis.setW(i,axis.getW(i)*smooth(levels.get("A35"),0,1))
    if(!levels.get("A35"))continue
   }
   tmp.applyMatrix4(camera.matrixWorldInverse)
   if(tmp.z<0&&Math.abs(tmp.x)<-tmp.z)near.push(i)
  }
  const dist=i=>tmp.fromBufferAttribute(lamp,i).distanceToSquared(camera.position)
  near.sort((a,b)=>dist(a)-dist(b))
  u.wicks.value.forEach((v,i)=>i<near.length?v.fromBufferAttribute(lamp,near[i]).applyMatrix4(camera.matrixWorldInverse):v.set(0,0,1000))
 }
 // A21B 木屋的側牆圓窗。沿用同一批窗燈、朝向、深度和遮擋。
 const sideLights=[],huts=[]
 let buildingCount=-1
 function refresh(){
 buildingCount=window.__v6.FOOT.length
 sideLights.length=huts.length=0
 for(const b of window.__v6.FOOT){
  if(!b.door||Math.abs(b.hx/b.hz-.8736)>.005||Math.abs(b.h/b.hx-2.618)>.01)continue
  const f=new T.Vector3(-Math.cos(b.rot),0,Math.sin(b.rot))
  for(const h of [.263,.595]){
   const center=b.root.position.clone().addScaledVector(f,b.hx*.824)
   center.x+=f.z*b.hz*(-.127);center.z-=f.x*b.hz*(-.127)
   center.y=b.base+b.h*h
   sideLights.push({center,f,r:b.h*.063,house:b.root})
  }
 }
 // 霍姆洲棚屋側窗。每戶只取向水的一面，不改任務燈號。

 for(const b of window.__v6.FOOT){
  if(!b.door||Math.abs(b.h-4.68)>.01)continue
  for(const sign of [-1,1]){
   const f=new T.Vector3(-Math.cos(b.rot)*sign,0,Math.sin(b.rot)*sign)
   const center=b.root.position.clone().addScaledVector(f,b.hx*.736)
   center.y=b.base+1.64

   huts.push({center,f,r:.56,windowType:1,root:b.root})
  }
 }
 sideLights.push(...huts)
 }
 // 離開鏡頭的側窗仍可投光；只在模型未載入或物件確實隱藏時退光。
 function collectHuts(){
  for(const s of sideLights){
   const root=s.root||s.house
   s.weight=gain(s,root.visible&&ready.has(s.root?'HU1':'A21B'))
  }
 }
 function panes(g){
  const {lamp,axis,shape}=g.attributes
  for(const {center:v,f,r,weight,windowType=2} of sideLights){
   if(!weight)continue
   const d2=v.distanceToSquared(camera.position)
   if(d2>=6400)continue
   const facing=tmp.subVectors(camera.position,v).dot(f)
   if(facing<=-3.7)continue
   const i=g.instanceCount
   if(i>=lamp.count)break
   lamp.setXYZW(i,v.x,v.y,v.z,3.7)
   axis.setXYZW(i,f.x,f.z,windowType,.87*weight*smooth(facing,-3.7,0)*(1-smooth(d2,3600,6400)))
   shape.setXYZW(i,r,r,-1,0)
   g.instanceCount++
  }
  for(const a of [lamp,axis,shape])a.needsUpdate=true
 }
 // 只在繪製角色時乘上無色補光。與地表共用的後製不外加任何人物亮度。
 const colors=new Map()
 function character(obj){
  if(!obj.isMesh||!obj.isSkinnedMesh)return
  const mat=obj.material
  if(!mat?.color||colors.has(mat))return
  colors.set(mat,mat.color.clone())
  mat.color.multiplyScalar(1+.26*T.MathUtils.smoothstep(.85-d.sun.intensity,0,.3))
 }
 // 水面不寫深度，在水材質內依實際波面法線取樣，保留岸景與泡沫。
 const mirrored=[]
 function dressWater(){
  const make=d.gfx?.make,b=make?.waterMat
  if(!b||u.climate.value.w<.001||u.sunWay.value.y<-.36)return
  let item=cache.get('water')
  if(!item||item.shader!==b.fragmentShader){
   item?.sample.dispose()
   const sample=b.clone()
   sample.uniforms={...b.uniforms,climate:u.climate,hours:u.hours,sunWay:u.sunWay}
   sample.fragmentShader=noise+horizon+b.fragmentShader.replace('#include <fog_fragment>',`
    #include <fog_fragment>
    vec3 reflection=reflect(-V,normalize(mix(vec3(0.,1.,0.),N,.38)));
    float openWater=smoothstep(.09,.48,max(col.r,max(col.g,col.b)));
    float clearSky=climate.w*smoothstep(-.36,-.12,sunWay.y);
    float share=clearSky*max(openWater,smoothstep(65.,130.,cd))*(.45+.48*smoothstep(.0,.5,F))*(1.-shoreMask*.7);
    vec3 reflectedSky=paintedHorizon(reflection);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,pow(reflectedSky,vec3(2.2))*(.61+.17*F+.12*l1),share);
   `)
   item={shader:b.fragmentShader,sample}
   cache.set('water',item)
  }
  for(const {m} of make.waters)if(m.visible&&m.material===b){
   mirrored.push(m)
   m.material=item.sample
  }
 }
 // 遠樹圖集已烘進白天光。只調看板頂點，在原交疊帶跟近樹一起換級；
 // 材質與霧仍共用原貼圖及深度，低中高完全走原路徑。
 function dressTrees(){
  const b=trees?.material
  if(!trees?.visible||!b?.uniforms?.treeBand)return
  const night=source.clock?.L.night||0
  const amount=Math.max(night,.42*u.hours.value.x,.35*u.hours.value.y,.26*u.climate.value.x)
  if(amount<=.001)return
  let item=cache.get('trees')
  if(!item||item.base!==b){
   item?.sample.dispose()
   const sample=new T.ShaderMaterial({
    fog:true,defines:{...b.defines},uniforms:{...b.uniforms,duskTint:{value:new T.Vector4()}},
    vertexShader:'uniform vec4 duskTint;\n'+b.vertexShader.replace('tint=instanceColor;',`
     float farTree=smoothstep(treeBand.x,treeBand.y+180.,length(eye));
     tint=instanceColor*duskTint.rgb*(1.-duskTint.a*farTree);
    `),fragmentShader:b.fragmentShader
   })
   cache.set('trees',item={base:b,sample})
  }
  item.sample.uniforms.duskTint.value.set(1-.84*amount,1-.884*amount,1-.76*amount,.32*amount)
  trees.material=item.sample
  return b
 }
 function draw(sc,cam){
  const m=sc.children[0],b=m?.material,q=d.quality
  if(sc===d.scene&&cam===camera){
   const fade=smooth(.85-d.sun.intensity,0,.22)
   dustMat.uniforms.glimmer.value=fade
   motes.visible=q==='extreme'&&fade>0
   if(q==='ultra'||q==='extreme'){
    if(buildingCount!==window.__v6.FOOT.length)refresh()
    weather();combat()
    if(motes.visible&&(last.distanceToSquared(camera.position)>16||!motes.parent)){
     last.copy(camera.position)
     fillDust()
    }
    collectHuts()
    u.hutCount.value=0
    for(const v of u.wicks.value)v.set(0,0,1000)
    u.phase.value=performance.now()*.001
    const cover=u.climate.value.x
    // 晨光和晴夜不額外套引擎的近距離晨霧。下雨、起霧時交還原天氣。
    const fog=d.scene.fog,density=fog?.density
    const clear=Math.max(u.hours.value.y,source.clock?.L.night||0,cover)
      *(1-smooth(u.climate.value.z,.15,.45))*(1-smooth(u.climate.value.y,0,.2))
    if(cover>0||d.sun.intensity<.85||clear>0||u.climate.value.w>.001){
     dressWater()
     const treeBase=dressTrees()
     if(density)fog.density*=1-.78*clear
     if(d.sun.intensity<.85)d.heroRoot?.traverseVisible(character)
     const sun=d.sun.intensity,sky=hemi?.intensity
     d.sun.intensity*=1-cover
     if(hemi)hemi.intensity+=sun*.57*cover
     try{return original.apply(this,arguments)}finally{
      if(treeBase)trees.material=treeBase
      for(const mesh of mirrored)mesh.material=d.gfx.make.waterMat
      mirrored.length=0
      if(density)fog.density=density
      d.sun.intensity=sun
      if(hemi)hemi.intensity=sky
      for(const [mat,c] of colors)mat.color.copy(c)
      colors.clear()
     }
    }
   }
  }
  const street=m?.geometry?.attributes?.lamp&&b?.uniforms?.zScene
  const finish=b?.uniforms?.glowNear&&b.uniforms.vistaZ
  if((q!=='extreme'&&q!=='ultra')||(!street&&!finish))return original.apply(this,arguments)
  if(street)update(m)
  else{
   if(huts.length){
    let i=0
    for(const {center,f,weight} of huts){
     if(!weight)continue
     if(i>=6||center.distanceToSquared(camera.position)>3600||tmp.subVectors(camera.position,center).dot(f)<0)continue
     tmp.copy(center).applyMatrix4(camera.matrixWorldInverse)
     if(tmp.z<0&&Math.abs(tmp.x*camera.projectionMatrix.elements[0])<-tmp.z&&Math.abs(tmp.y*camera.projectionMatrix.elements[5])<-tmp.z){
      for(let j=5;j>i;j--)u.wicks.value[j].copy(u.wicks.value[j-1])
      u.wicks.value[i++].copy(tmp)
     }
    }
    u.hutCount.value=i
   }
   u.nightView.value.setFromMatrix4(camera.matrixWorld)
   u.waterY.value=window.__v6.waterAt(d.P.X,d.P.Y)
   if(d.heroRoot)d.heroRoot.getWorldPosition(u.avatarEye.value)
   else u.avatarEye.value.set(1e5,1e5,1e5)
   u.avatarEye.value.y+=.95
   u.avatarEye.value.applyMatrix4(camera.matrixWorldInverse)
  }
  const key=q+(street?'lamp':'finish')
  let out=cache.get(key)
  if(!out||out.base!==b){
   out?.sample.dispose()
   const sample=b.clone()
   sample.uniforms={...b.uniforms,...u}
   if(q==='extreme')sample.defines={...b.defines,PLAZA_FULL:1}
   sample.fragmentShader=street?b.fragmentShader
    .replace('rgb=warm*(a*(1.-occ))*bounce;',bounce)
    .replace('rgb*strength','rgb*strength*(S.x>0.?1.76:2.12)')
    .replace('smoothstep(.08,.15,abs(h))','smoothstep(.14,.31,abs(h))')
    :noise+horizon+'uniform float pulseFloor[3];uniform vec4 beaconGain,beacons[4],pulses[3];uniform vec3 pulseColors[3];uniform int beaconCount,pulseCount,hutCount;uniform float phase,waterY;uniform mat3 nightView;uniform vec3 eyeWorld,avatarEye,wicks[6];\n'+b.fragmentShader.replace('gl_FragColor=vec4(clamp(scene',grade+'gl_FragColor=vec4(clamp(scene')
   cache.set(key,out={base:b,sample})
  }
  const count=m.geometry.instanceCount
  if(street)panes(m.geometry)
  m.material=out.sample
  try{return original.apply(this,arguments)}finally{
   m.material=b
   if(street){
    m.geometry.instanceCount=count
    const axis=m.geometry.attributes.axis
    for(let j=0;j<muted.length;j+=2)axis.setW(muted[j],muted[j+1])
    if(muted.length)axis.needsUpdate=true
    muted.length=0
   }
  }
 }
 r.render=draw
 const dispose=()=>{d.scene.remove(motes);dust.dispose();dustMat.dispose();if(r.render===draw)r.render=original;for(const item of cache.values())item.sample.dispose()}
 return Object.assign(dispose,{source})
}
