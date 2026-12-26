// 獨立展示模組，不匯入或改動戰鬥程式。輸入已套用姿勢的 GS1、目標與遊戲秒數。
import {lightPass} from './light.mjs?v=7'
import {forge} from './steel.mjs'

export function capture(T,renderer,scene,hero) {
  const target=new T.WebGLCubeRenderTarget(96,{minFilter:T.LinearFilter,generateMipmaps:false})
  const camera=new T.CubeCamera(.12,130,target)
  camera.position.copy(hero.position).add(new T.Vector3(0,1.6,-1))
  const visible=hero.visible,auto=renderer.shadowMap.autoUpdate
  renderer.shadowMap.autoUpdate=false
  hero.visible=false
  try {camera.update(renderer,scene)}
  finally {hero.visible=visible;renderer.shadowMap.autoUpdate=auto}
  return target
}

const trail=`
varying vec2 q;
uniform float fade;
void main(){
 float u=q.x,v=q.y;
 float stripe=sin(v*139.+u*12.)*.5+sin(v*71.-u*4.)*.45;
 float grain=fract(sin(dot(floor(vec2(u*16.,v*137.)),vec2(19.,41.)))*8493.45);
 float rag=.075*stripe+.07*grain;
 float cut=smoothstep(.0,.22,u+rag)*smoothstep(.0,.34,v+rag);
 float hot=1.-smoothstep(.037,.102,abs(v-.85));
 float wire=1.-smoothstep(.003,.014,abs(v-.972+.013*sin(u*7.)));
 float comb=1.-smoothstep(.003,.018,abs(v-.54-.085*cos(u*3.)));
 float edge=1.-smoothstep(.94,1.,v);
 vec3 color=mix(vec3(.009,.11,.21),vec3(.035,.76,1.),smoothstep(.15,.88,v+rag));
 color=mix(color,vec3(.96,1.,1.),hot)+vec3(.20,.84,1.)*wire;
 color+=vec3(.66,.41,.09)*comb;
 float a=(.31+.26*stripe+.68*smoothstep(.30,.82,v)+.52*hot)*edge+wire+comb*.83;
 gl_FragColor=vec4(color,clamp(a,0.,1.)*cut*fade*smoothstep(.0,.38,u)*(1.-smoothstep(.92,1.,u)));
 #include <encodings_fragment>
}`
const sat=x=>Math.max(0,Math.min(1,x))
const rnd=i=>Math.abs(Math.sin(i*32.174+6.209)*127.737)%1
export function look(T,{scene,sword,probe,night,ground,renderer,hero}){
 const light=lightPass(T,renderer,hero,night,scene)
 const steel=forge(T,sword,probe,night),socket=sword.parent
 const V=()=>new T.Vector3(),group=new T.Group()
 group.name='GS1-look';scene.add(group)
 // 光源只供這個樣品用，預先建好，命中不重新編譯材質。
 const lamp=new T.PointLight(0x8ddaff,0,1.85,2)
 group.add(lamp)
 const strip=new T.BufferGeometry(),samples=36
 const verts=new T.BufferAttribute(new Float32Array((samples+1)*6),3).setUsage(T.DynamicDrawUsage)
 const uv=[],idx=[]
 for(let i=0;i<=samples;i++){
  const j=i*2;uv.push(i/samples,0,i/samples,1)
  if(i)idx.push(j-2,j-1,j,j,j-1,j+1)
 }
 strip.setAttribute('position',verts);strip.setAttribute('uv',new T.Float32BufferAttribute(uv,2));strip.setIndex(idx)
 const mat=new T.ShaderMaterial({uniforms:{fade:{value:1}},transparent:true,depthWrite:false,side:T.DoubleSide,
   vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',fragmentShader:trail})
 const arc=new T.Mesh(strip,mat);arc.frustumCulled=false;arc.renderOrder=15;group.add(arc)
 // 一批有折面的雙錐。用各面頂點亮度區分背光，避免以發光方片代替碎晶。
 const geo=new T.OctahedronGeometry(1),colors=[]
 for(const k of [1,.32,.79,.45,.34,.65,.17,.94])for(let j=0;j<3;j++)colors.push(k,k,k)
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 const crystals=new T.InstancedMesh(geo,new T.ShaderMaterial({
   vertexColors:true,side:T.FrontSide,transparent:true,depthWrite:false,
   vertexShader:`
    varying vec3 tint;
    varying vec3 facet;
    void main(){
      facet=position;
      tint=instanceColor*color;
      gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
    }`,
   fragmentShader:`
    varying vec3 tint;
    varying vec3 facet;
    void main(){
      float r=min(abs(facet.x),min(abs(facet.y),abs(facet.z)));
      float rim=1.-smoothstep(.01,.10,r);
      vec3 c=tint*.6+tint*tint*.48+rim*tint*.65;
      if(tint.r>tint.b)c+=vec3(.76,.21,.03)+rim*vec3(.27,.33,.16);
      else c+=rim*vec3(.19,.4,.5);
      if(tint.b<0.)c=vec3(tint.r,tint.g,tint.r*.46)*(1.28+.4*rim);
      gl_FragColor=vec4(c,1.);
    }`
  }),104)
 crystals.instanceColor=new T.InstancedBufferAttribute(new Float32Array(104*3),3)
 crystals.renderOrder=17;crystals.frustumCulled=false;group.add(crystals)
 const parts=Array.from({length:104},(_,i)=>({p:V(),v:V(),i,life:0}))
 const obj=new T.Object3D(),tint=new T.Color(),a=V(),b=V(),dir=V(),velocity=V(),hitPos=V()
 const delta=V(),birth=V(),smoothTip=V()
 let carry=0
 const history=Array.from({length:13},()=>({a:V(),b:V(),time:-10}))
 let last=-1,contact=-10,clock=0,was=0,cursor=0,enabled=true
 function emit(p,j,hit){
  const part=parts[cursor++%parts.length],angle=rnd(j+3)*6.283,vel=.55+rnd(j)*3.55
  part.debris=false;part.p.copy(p);part.age=0;part.life=hit?.37+rnd(j+2)*.38:.14+rnd(j+2)*.19
  part.gold=hit?j%6!==0:j%4===0
  part.v.set(Math.cos(angle)*vel,hit?rnd(j+5)*5.1-.8:rnd(j)*2-.75,Math.sin(angle)*vel)
  if(hit){
   // 在刃口兩側破開，避免所有碎晶都在獸身內出生。
   part.p.addScaledVector(part.v,.11+.16*rnd(j+4))
   part.p.y+=.065
   part.p.y=Math.max(part.p.y,ground(part.p.x,part.p.z)+.025)
  }else part.v.multiplyScalar(.65)
  part.size=(part.gold?.010:.023)*(.31+1.18*rnd(j+9))
  part.floor=ground(part.p.x,part.p.z)
 }
 function set(on){enabled=group.visible=on;light.set(on);steel.set(on)}
 function update(dt,attack,impact){
  clock+=dt
  const t=attack??-1
  if(t>=0&&(last<0||t<last)){for(const h of history)h.time=-10;contact=-10;carry=0}
  last=t
  socket.updateWorldMatrix(true,false)
  a.set(0,.41,0).applyMatrix4(socket.matrixWorld)
  b.set(0,1.405,0).applyMatrix4(socket.matrixWorld)
  const age=clock-contact
  if(impact&&age>.35){
   contact=clock;hitPos.copy(impact).lerp(a,.55);hitPos.y-=.08
   for(let i=0;i<26;i++)emit(hitPos,i+81,true)
   // 刃口通過後帶起泥土和斷葉，沿橫掃方向向外翻飛。
   for(let i=0;i<19;i++){
    const e=parts[cursor++%parts.length],j=i+212
    e.debris=true;e.gold=false;e.leaf=!night&&i%3!==0
    e.p.copy(hitPos);e.p.x+=rnd(j+1)-.6;e.p.z+=rnd(j+2)-.45
    e.floor=ground(e.p.x,e.p.z);e.p.y=e.floor+.06
    e.age=0;e.life=.31+.38*rnd(j+6);e.size=.018+.028*rnd(j+4)
    e.v.set(.65+4.3*rnd(j),1.5+3.4*rnd(j+7),rnd(j+8)*5-2.5).applyQuaternion(hero.quaternion)
   }
  }
  const since=clock-contact,flash=sat(1-since/.155)**2
  lamp.position.copy(hitPos);lamp.intensity=flash*(night?.75:1.15)
  const swing=(t>=0&&t<=.58)||since<.32
  const power=Math.max(swing?sat(t/.115)*sat((.6-t)/.19):0,sat(1-since/.49))
  light.update(b,hitPos,flash,power)
  steel.update(clock,power,since<.7?1.23-1.34*sat((since-.18)/.39):sat(t/.171)*1.12)
  if(swing&&(history[12].time<0||history[12].b.distanceToSquared(b)>.0036)){
    // 按刃口走過的長度撒晶，前一幀到這一幀之間取樣，停格不吐粒子。
    const old=history[12]
    if(old.time>=0){
     delta.subVectors(b,old.b)
     const length=delta.length()
     delta.normalize()
     carry+=length
     while(carry>=.24){
      carry-=.24
      const f=1-carry/length
      birth.copy(old.b).lerp(b,f).lerp(a,.07+.67*rnd(was+67))
      emit(birth,++was,false)
      const flake=parts[(cursor-1)%parts.length]
      flake.v.addScaledVector(delta,1.25+2.2*rnd(was+14))
      flake.life=.19+.20*rnd(was+7)
     }
    }
    const row=history.shift();row.a.copy(a);row.b.copy(b);row.time=clock;history.push(row)

  }
  const first=history.findIndex(row=>clock-row.time<.265)
  arc.visible=first>=0&&first<12&&power>.01&&(since<.46||swing)
  if(arc.visible){
   const start=Math.max(first,2),n=12-start
   // 以相鄰劍尖的中點為控制點。沿刀路逐段平滑，換向時壓到筆尖寬度。
   for(let i=0;i<=samples;i++){
    const u=i/samples,j=u*n,k=Math.min(n-1,Math.floor(j)),f=j-k,m=start+k
    const l=history[m],r=history[m+1],prev=history[Math.max(start,m-1)],next=history[Math.min(12,m+2)]
    const w0=(1-f)**3/6,w3=f**3/6,w1=(4-6*f*f+3*f*f*f)/6,w2=1-w0-w1-w3
    smoothTip.copy(l.b).multiplyScalar(w1).addScaledVector(r.b,w2)
      .addScaledVector(prev.b,w0).addScaledVector(next.b,w3)
    if(m===11)smoothTip.lerp(r.b,f*f)
    const from=dir.subVectors(l.b,prev.b).normalize()
    const along=velocity.subVectors(r.b,l.b).normalize()
    const left=m===start?1:sat((from.dot(along)+.13)*1.22)
    const right=m===11?1:sat((delta.subVectors(next.b,r.b).normalize().dot(along)+.13)*1.22)
    const width=(.025+.41*sat(u*2.1))*(.08+.92*(left+(right-left)*f))*(1-.88*u**12)
    const root=obj.position.copy(l.a).lerp(r.a,f)
    root.lerp(smoothTip,1-width)
    const v=i*2
    verts.setXYZ(v,root.x,root.y,root.z)
    verts.setXYZ(v+1,smoothTip.x,smoothTip.y,smoothTip.z)
   }
   verts.needsUpdate=true;mat.uniforms.fade.value=power*sat((.31-clock+history[12].time)/.22)
  }
  let count=0
  for(const e of parts){
   if(!e.life||e.age>=e.life)continue
   const {p,v,i,size,gold}=e
   e.age+=dt;v.y-=14*dt;p.addScaledVector(v,dt)
   if(p.y<e.floor+.009&&v.y<0){
    e.floor=ground(p.x,p.z)
    if(p.y<=e.floor+.009){p.y=e.floor+.009;v.y*=-.44;v.x*=.71;v.z*=.71}
   }
   const k=size*sat((e.life-e.age)*8)*(gold?1+.31*sat(1-e.age/.16):1)
   obj.position.copy(p);obj.scale.set(k,k,gold?k*(3+v.length()*1.45):k*2.6)
   if(gold)obj.quaternion.setFromUnitVectors(dir.set(0,0,1),velocity.copy(v).normalize())
   else obj.rotation.set(i*.52+e.age*10,i*3.9+e.age*6,i*2.4)
   if(e.debris)obj.scale.set(k*.73,k*.29,k*(e.leaf?3.5:1.46))
   obj.updateMatrix();crystals.setMatrixAt(count,obj.matrix)
   tint.setHex(gold?0xff8b21:0x3acbff).multiplyScalar(gold?2.06:1.82)
   if(e.debris)tint.setRGB(e.leaf?.41:.46,e.leaf?.71:.29,-.1)
   crystals.setColorAt(count++,tint)
  }
  crystals.count=count;crystals.visible=count>0
  if(count){crystals.instanceMatrix.needsUpdate=true;crystals.instanceColor.needsUpdate=true}
  if(!enabled)group.visible=false
 }
 return {set,update,group,dispose(){light.dispose();steel.dispose();scene.remove(group);strip.dispose();mat.dispose();geo.dispose();crystals.dispose();crystals.material.dispose()}}
}

// 僅供開發頁手動呼叫。正式客戶端沒有匯入這個檔案。
export function preview(d=window.__dbg,T=window.THREE){
 const {scene,renderer,hero,camera,CB}=d
 const sword=hero.getObjectByName('GS1')
 if(!sword||d.quality!=='extreme')throw Error('請先在極致檔拔出雙手劍 GS1')
 const probe=capture(T,renderer,scene,hero)
 const sample=look(T,{scene,sword,renderer,hero,probe:probe.texture,night:window.__gameTime.night,
  ground:(x,z)=>d.gridH(x+600,550-z)})
 const original=scene.onBeforeRender,tip=new T.Vector3(),body=new T.Vector3()
 let last=performance.now(),mob=null,hp=0
 function follow(r,s,view,...args){
  original?.call(this,r,s,view,...args)
  if(view!==camera)return
  const now=performance.now(),dt=Math.min(.1,(now-last)*.001)
  last=now
  const m=CB.lock||CB.target,health=m?.cb?.hp
  let impact=null
  if(CB.atk&&m===mob&&health<hp&&m?.g){
   sword.parent.localToWorld(tip.set(0,1.32,0))
   body.copy(m.g.position);body.y+=.68
   impact=tip.lerp(body,.27)
  }
  sample.update(dt,CB.atk?.t,impact)
  hp=health;mob=m
 }
 sample.set(true)
 sample.update(0,null,null)
 scene.onBeforeRender=follow
 return {set:sample.set,dispose(){
  if(scene.onBeforeRender===follow)scene.onBeforeRender=original
  sample.dispose();probe.dispose()
 }}
}
