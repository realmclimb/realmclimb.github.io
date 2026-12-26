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
      rgb+=vec3(1.,.68,.3)*polish*(1.-occ)*(.25+.75*fleck)*(.17*pow(align,19.)+.83*streak);
    #endif
`
const grade = `
 {
  vec3 viewPos=vec3((coord*2.-1.)*lens*z,-z);
  vec3 wn=cross(dFdx(viewPos),dFdy(viewPos));
  wn=nightView*wn*inversesqrt(max(1e-12,dot(wn,wn)));
  vec3 ray=normalize(viewPos);
  vec3 wr=nightView*ray;
  float moon=max(0.,dot(wn,vec3(.21,.67,.71)));
  float edge=pow(1.-clamp(dot(wn,-wr),0.,1.),2.);
  float flame=smoothstep(.014,.26,scene.r-scene.b);
  vec3 base=scene*mix(vec3(.98,1.02,1.075),vec3(1.075,1.025,.96),flame);
  vec3 cool=vec3(.14,.185,.255);
  base+=cool*(.088+.27*moon+.32*edge*moon)*(1.-flame);
  vec3 heroDelta=viewPos-avatarEye;
  float actor=1.-smoothstep(.7,1.1,length(heroDelta));
  float brick=smoothstep(.025,.2,base.r-base.g)*(1.-smoothstep(.44,.74,base.g));
  base=mix(base,vec3(dot(base,vec3(.38,.5,.12))),.24*brick);
  base+=actor*(vec3(.24,.185,.123)*(.55+moon)+vec3(.17,.24,.29)*edge);
  base*=1.-.2*smoothstep(.6,2.3,occ);
  float farK=smoothstep(12.,62.,z);
  vec3 skyBlue=vec3(.116,.257,.436);
  vec3 result=mix(scene+skyBlue*(.09+.45*exp(-6.*abs(wr.y))),base,geometry);
  result+=bloom*.57;
  #ifdef PLAZA_FULL
    result=mix(result,skyBlue,(farK*.48+.12*smoothstep(14.,32.,z))*geometry*(1.-flame));
    result+=cool*moon*(.16+.63*edge)*geometry*(1.-flame);
    // 光暈沿視線到燈芯的距離，前景遮擋以深度裁去。
    for(int j=0;j<6;j++){
     vec3 l=wicks[j];
     if(l.z>=0.)continue;
     float t=dot(ray,l);
     vec3 delta=ray*t-l;
     float r2=dot(delta,delta);
     float glow=.46*exp(-r2*4.9)+.165*exp(-r2*.55);
     result+=vec3(1.,.515,.15)*glow*smoothstep(-.65,.42,z+l.z)*step(0.,t);
    }
    result+=bloom*.5;
    // 薄葉與有色織物以色度及輪廓估算逆光，保留表面的明暗。
    float fabric=smoothstep(.04,.14,scene.r-scene.g)*smoothstep(.02,.12,scene.g-scene.b);
    float leaf=smoothstep(.005,.08,scene.g-max(scene.r,scene.b));
    result+=(leaf*vec3(.07,.155,.11)+fabric*vec3(.23,.145,.04))*edge*geometry;
    result+=actor*(vec3(.118,.081,.04)*moon+vec3(.18,.165,.132)*edge);
    // 燈火在水面沿視線拉開。以場景深度限定在燈前的水平水層。
    for(int j=0;j<6;j++){
     vec3 l=wicks[j];
     if(l.z>=0.)continue;
     vec3 worldL=nightView*l;
     float along=dot(worldL.xz,wr.xz)/max(.001,length(worldL.xz)*length(wr.xz));
     float water=smoothstep(.035,.12,scene.b-scene.r)*(1.-smoothstep(.06,.34,abs(1.-wn.y)))
                 *smoothstep(.04,.22,-wr.y)*(1.-smoothstep(.8,3.3,abs((nightView*viewPos+eyeWorld).y-.6)));
     vec2 ripple=(nightView*viewPos+eyeWorld).xz;
     float rA=sin(dot(ripple,vec2(12.4,8.1))+1.3*sin(ripple.y*3.1));
     float rB=sin(9.4*z+2.1*rA+sin(ripple.x*7.2));
     float glint=(.23+.35*rB+.23*rA)*(1.-smoothstep(.06,.4,fwidth(z)))+.08;
     result+=vec3(.81,.47,.16)*water*pow(max(0.,along),460.)*max(0.,glint)*smoothstep(0.,2.,-l.z-z)*geometry;
    }
  #endif
  if(dark<1.){
   float green=smoothstep(.008,.125,scene.g-scene.b)*smoothstep(-.14,.06,scene.g-scene.r);
   float soft=smoothstep(.13,.66,y);
   vec3 sunlit=scene*mix(vec3(.84,.96,1.09),vec3(1.04,1.,.925),soft);
   sunlit*=mix(vec3(1.),vec3(.72,.915,1.12),green);
   sunlit*=1.-.14*smoothstep(.55,2.6,occ);
   sunlit+=bloom*.51+actor*vec3(.11,.079,.053)*(.46+moon);
   #ifdef PLAZA_FULL
    vec3 wp=nightView*viewPos+eyeWorld;
    vec2 grove=wp.xz;
    float sway=.38*sin(dot(grove,vec2(.68,.34))+1.25*sin(grove.y*.73))
              +.31*cos(dot(grove,vec2(-.45,.56))+sin(grove.x*1.23))
              +.2*sin(grove.y*1.71+sin(grove.x*2.75))+.11*cos(dot(grove,vec2(3.1,2.33)));
    float mottled=smoothstep(-.44,.61,sway);
    float cloth=smoothstep(.08,.29,scene.r-scene.g)*(1.-smoothstep(.4,.8,scene.g));
    sunlit*=mix(vec3(1.),vec3(.64,.79,.96),green*(1.-mottled)*.76);
    sunlit+=(green*vec3(.164,.138,.048)+cloth*vec3(.19,.085,.033))*(.12+.82*edge)*(.15+mottled)*soft;
    sunlit=mix(sunlit,vec3(.394,.65,.78),.29*farK);
    sunlit+=actor*edge*vec3(.32,.26,.16);
   #endif
   result=mix(mix(scene,sunlit,geometry),result,dark);
  }
  vec3 over=max(result-.77,0.);
  scene=min(result,vec3(.77))+.23*(1.-exp(-over/.23));
 }
`

export function previewNight(T,d){
 const {renderer:r,camera,heroRoot}=d,original=r.render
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
  d.scene.add(motes)
 }
 fillDust()
 const u={eyeWorld:{value:camera.position},nightView:{value:new T.Matrix3()},avatarEye:{value:new T.Vector3()},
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
 const sideLights=[]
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
 const huts=[]
 for(const b of window.__v6.FOOT){
  if(!b.door||Math.abs(b.h-4.68)>.01||b.root.position.distanceTo(camera.position)>60)continue
  for(const sign of [-1,1]){
   const f=new T.Vector3(-Math.cos(b.rot)*sign,0,Math.sin(b.rot)*sign)
   const center=b.root.position.clone().addScaledVector(f,b.hx*.8)
   center.y=b.base+1.64
   if(tmp.subVectors(camera.position,center).dot(f)<0)continue
   huts.push({center,f,r:.53,windowType:1})
  }
 }
 sideLights.push(...huts)
 function panes(g){
  const {lamp,axis,shape}=g.attributes
  for(const {center:v,f,r,windowType=2} of sideLights){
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
 function draw(sc,cam){
  const m=sc.children[0],b=m?.material,q=d.quality
  if(sc===d.scene&&cam===camera){
   motes.visible=q==='extreme'&&d.sun.intensity<.85
   dustMat.uniforms.phase.value=performance.now()*.001
  }
  const street=m?.geometry?.attributes?.lamp&&b?.uniforms?.zScene
  const finish=b?.uniforms?.glowNear&&b.uniforms.vistaZ
  if((q!=='extreme'&&q!=='ultra')||(!street&&!finish))return original.apply(this,arguments)
  if(street)update(m)
  else{
   if(huts.length){
    u.wicks.value.forEach((v,i)=>{if(i<huts.length)v.copy(huts[i].center).applyMatrix4(camera.matrixWorldInverse)})
   }
   u.nightView.value.setFromMatrix4(camera.matrixWorld)
   heroRoot.getWorldPosition(u.avatarEye.value)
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
    :'uniform mat3 nightView;uniform vec3 eyeWorld,avatarEye,wicks[6];\n'+b.fragmentShader.replace('gl_FragColor=vec4(clamp(scene',grade+'gl_FragColor=vec4(clamp(scene')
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
