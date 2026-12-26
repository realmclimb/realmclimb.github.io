// 展示用，僅在兩個夜間高檔位套用。沿用 town_lights 的燈位、窗格、動態遮蔽與衰減。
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
      rgb+=vec3(1.,.54,.19)*polish*(1.-occ)*radial*pow(align,16.)*.36;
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
  vec3 base=scene*mix(vec3(.81,.97,1.19),vec3(1.15,1.04,.93),flame);
  vec3 cool=vec3(.11,.19,.34);
  base+=cool*(.088+.27*moon+.32*edge*moon)*(1.-flame);
  vec3 heroDelta=viewPos-avatarEye;
  float actor=1.-smoothstep(.7,1.1,length(heroDelta));
  base+=actor*(vec3(.17,.11,.07)*(.29+moon)+vec3(.17,.24,.29)*edge);
  base*=1.-.2*smoothstep(.6,2.3,occ);
  float farK=smoothstep(13.,75.,z);
  vec3 skyBlue=vec3(.09,.26,.54);
  vec3 result=mix(scene+skyBlue*(.09+.45*exp(-6.*abs(wr.y))),base,geometry);
  result+=bloom*.57;
  #ifdef PLAZA_FULL
    result=mix(result,skyBlue,farK*geometry*.37*(1.-flame));
    result+=cool*moon*(.16+.63*edge)*geometry*(1.-flame);
    // 光暈沿視線到燈芯的距離，前景遮擋以深度裁去。
    for(int j=0;j<6;j++){
     vec3 l=wicks[j];
     float t=dot(ray,l);
     vec3 delta=ray*t-l;
     float r2=dot(delta,delta);
     float glow=.46*exp(-r2*4.9)+.165*exp(-r2*.55);
     result+=vec3(1.,.515,.15)*glow*smoothstep(-.65,.42,z+l.z)*step(0.,t);
    }
    result+=bloom*.5;
  #endif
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
    gl_PointSize=clamp(44./max(.01,-mv.z),1.,5.);
    intensity=(.5+.46*sin(phase*2.+seed))*(1.-smoothstep(11.,30.,-mv.z));
   }`,
  fragmentShader:`
   varying float intensity;
   void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,.78,.34,intensity*(1.-smoothstep(.1,.5,r)));}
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
 const u={nightView:{value:new T.Matrix3()},avatarEye:{value:new T.Vector3()},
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
 function panes(g){
  const {lamp,axis,shape}=g.attributes
  for(const {center:v,f,r} of sideLights){
   if(v.distanceToSquared(camera.position)>80*80||tmp.subVectors(camera.position,v).dot(f)<0)continue
   const i=g.instanceCount
   if(i>=lamp.count)break
   lamp.setXYZW(i,v.x,v.y,v.z,3.7)
   axis.setXYZW(i,f.x,f.z,2,.87)
   shape.setXYZW(i,r,r,-1,0)
   g.instanceCount++
  }
  for(const a of [lamp,axis,shape])a.needsUpdate=true
 }
 function draw(sc,cam){
  const m=sc.children[0],b=m?.material,q=d.quality
  if(sc===d.scene&&cam===camera){
   motes.visible=q==='extreme'
   dustMat.uniforms.phase.value=performance.now()*.001
  }
  const street=m?.geometry?.attributes?.lamp&&b?.uniforms?.zScene
  const finish=b?.uniforms?.glowNear&&b.uniforms.vistaZ
  if((q!=='extreme'&&q!=='ultra')||(!street&&!finish))return original.apply(this,arguments)
  if(street)update(m)
  else{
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
    :'uniform mat3 nightView;uniform vec3 avatarEye,wicks[6];\n'+b.fragmentShader.replace('gl_FragColor=vec4(clamp(scene',grade+'gl_FragColor=vec4(clamp(scene')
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
