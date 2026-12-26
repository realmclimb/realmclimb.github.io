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
const grade = `
 {
  vec3 viewPos=vec3((coord*2.-1.)*lens*z,-z);
  vec3 wp=nightView*viewPos+eyeWorld;
  vec3 ray=normalize(viewPos),wr=nightView*ray;
  float farK=smoothstep(12.,62.,z);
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
    result=mix(result,skyBlue,(farK*.48+.12*smoothstep(14.,32.,z))*geometry*(1.-flame));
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
    float gap=smoothstep(.47,.665,canopy);
    float cloth=smoothstep(.08,.29,scene.r-scene.g)*(1.-smoothstep(.4,.8,scene.g));
    float warm=smoothstep(.17,.88,.56*lit+.23*soft+.42*gap);
    float foliage=green*(1.-protect)*(1.-smoothstep(28.,61.,z));
    sunlit*=mix(vec3(.77,.91,1.17),vec3(1.065,1.02,.92),warm);
    sunlit*=mix(vec3(1.),vec3(.72,.79,.92),foliage*(1.-gap)*.63);
    sunlit+=foliage*gap*vec3(.145,.098,.042)*(.52+.48*soft);
    sunlit+=green*vec3(.045,.042,.008)*warm*(1.-farK);
    sunlit+=cloth*vec3(.053,.022,.012)*warm;
    sunlit=mix(sunlit,vec3(.27,.57,.74),.175*farK);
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
  vec3 over=max(result-.77,0.);
  vec3 mapped=min(result,vec3(.77))+.23*(1.-exp(-over/.23));
  scene=mix(result,mapped,max(geometry,dark));
 }
`
export function previewNight(T,d){
 const {renderer:r,camera}=d,original=r.render
 const cache=new Map()
 const dust=new T.BufferGeometry(),coords=new Float32Array(6*14*3)
 dust.setAttribute('position',new T.BufferAttribute(coords,3))
 const dustMat=new T.ShaderMaterial({
  uniforms:{phase:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
   uniform float phase;
   varying float intensity;
   void main(){
    float seed=position.x*19.7+position.z*5.3;
    vec3 p=position+vec3(.18*sin(phase+seed),.16*cos(phase*1.5+seed),.14*cos(phase+seed));
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;
    gl_PointSize=clamp(83./max(.01,-mv.z),1.,9.);
    intensity=(.5+.46*sin(phase*2.+seed))*(1.-smoothstep(11.,30.,-mv.z));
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
   if(p.distanceToSquared(camera.position)<900)lights.push(p)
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
 const near=[],tmp=new T.Vector3()
 function update(obj){
  const g=obj.geometry,{lamp,shape,axis}=g.attributes
  near.length=0
  for(let i=0;i<g.instanceCount;i++){
   if(shape.getX(i)||axis.getX(i)||axis.getY(i))continue
   tmp.fromBufferAttribute(lamp,i).applyMatrix4(camera.matrixWorldInverse)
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
   sideLights.push({center,f,r:b.h*.063})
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
 // FOOT 先於模型到達。只認分級系統這一幀提交的棚屋牆身實例。
 const shown=new Set()
 function collectHuts(){
  shown.clear()
  if(!huts.some(h=>h.center.distanceToSquared(camera.position)<3600))return
  for(const mesh of d.scene.children){
   if(!mesh.isInstancedMesh||!mesh.visible||!mesh.layers.test(camera.layers))continue
   const tex=mesh.material.map
   if(!tex?.image||!/^HU1f?_0[.]jpg$/.test(tex.name))continue
   const a=mesh.instanceMatrix.array
   for(let k=12;k<mesh.count*16;k+=16)for(const {root} of huts){
    if(root.visible&&Math.abs(root.position.x-a[k])<.1&&Math.abs(root.position.z-a[k+2])<.1)shown.add(root)
   }
  }
 }
 function panes(g){
  const {lamp,axis,shape}=g.attributes
  for(const {center:v,f,r,root,windowType=2} of sideLights){
   if(root&&!shown.has(root))continue
   if(v.distanceToSquared(camera.position)>80*80||tmp.subVectors(camera.position,v).dot(f)<0)continue
   const i=g.instanceCount
   if(i>=lamp.count)break
   lamp.setXYZW(i,v.x,v.y,v.z,3.7)
   axis.setXYZW(i,f.x,f.z,windowType,.87)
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
 function draw(sc,cam){
  const m=sc.children[0],b=m?.material,q=d.quality
  if(sc===d.scene&&cam===camera){
   motes.visible=q==='extreme'&&d.sun.intensity<.85
   if(q==='ultra'||q==='extreme'){
    if(buildingCount!==window.__v6.FOOT.length)refresh()
    if(last.distanceToSquared(camera.position)>16){
     last.copy(camera.position)
     fillDust()
    }
    collectHuts()
    u.hutCount.value=0
    for(const v of u.wicks.value)v.set(0,0,1000)
    u.phase.value=performance.now()*.001
    if(d.heroRoot&&d.sun.intensity<.85){
     d.heroRoot.traverseVisible(character)
     try{return original.apply(this,arguments)}finally{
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
    for(const {center,f,root} of huts){
     if(!shown.has(root))continue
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
    :noise+'uniform int hutCount;uniform float phase,waterY;uniform mat3 nightView;uniform vec3 eyeWorld,avatarEye,wicks[6];\n'+b.fragmentShader.replace('gl_FragColor=vec4(clamp(scene',grade+'gl_FragColor=vec4(clamp(scene')
   cache.set(key,out={base:b,sample})
  }
  const count=m.geometry.instanceCount
  if(street)panes(m.geometry)
  m.material=out.sample
  try{return original.apply(this,arguments)}finally{m.material=b;if(street)m.geometry.instanceCount=count}
 }
 r.render=draw
 return ()=>{d.scene.remove(motes);dust.dispose();dustMat.dispose();if(r.render===draw)r.render=original;for(const item of cache.values())item.sample.dispose()}
}
