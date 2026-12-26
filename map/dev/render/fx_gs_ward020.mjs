// 鐵壁迎擊構圖稿。只供靜幀檢視，尚未掛入技能時間軸。
import {inkAtlas,inkGLSL} from './fx_ink020.mjs'

let pending
export function wardKit(T,tier){
  if(tier<3||typeof document==='undefined')return null
  return pending??=loadWard(T).catch(()=>{pending=null;return null})
}

async function loadWard(T){
  const r=await fetch(new URL('./ward020.bin?v=1',import.meta.url))
  if(!r.ok)throw Error(r.status)
  const buf=await r.arrayBuffer(),n=new DataView(buf).getUint32(0,true)
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n)))
  const bytes=([o,len])=>new Uint8Array(buf,4+n+o,len)
  async function texture(key){
    const url=URL.createObjectURL(new Blob([bytes(meta[key])],{type:'image/webp'}))
    try{
      const map=await new T.TextureLoader().loadAsync(url)
      map.flipY=false;map.anisotropy=4
      return map
    }finally{URL.revokeObjectURL(url)}
  }
  const [map,mask]=await Promise.all([texture('ward'),texture('ward_mask')])
  function piece([data,index]){
    const v=new DataView(buf,4+n+data[0],data[1]),size=data[1]/14
    const p=new Float32Array(size*3),norm=new Int8Array(size*3)
    const uv=new Uint16Array(size*2),metal=new Uint8Array(size)
    for(let i=0;i<size;i++){
      for(let j=0;j<3;j++){
        p[3*i+j]=v.getInt16(14*i+2*j,true)/16384
        norm[3*i+j]=v.getInt8(14*i+6+j)
      }
      metal[i]=v.getUint8(14*i+9)
      for(let j=0;j<2;j++)uv[i*2+j]=v.getUint16(14*i+10+2*j,true)
    }
    const geo=new T.BufferGeometry()
    geo.setIndex(new T.BufferAttribute(new Uint16Array(buf,4+n+index[0],index[1]/2),1))
    geo.setAttribute('position',new T.BufferAttribute(p,3))
    geo.setAttribute('normal',new T.BufferAttribute(norm,3,true))
    geo.setAttribute('uv',new T.BufferAttribute(uv,2,true))
    geo.setAttribute('metal',new T.BufferAttribute(metal,1))
    return geo
  }
  const pose=key=>new Int16Array(buf,4+n+meta[key][0],meta[key][1]/2)
  return {map,mask,wall:meta.wall.map(piece),shards:meta.shards.map(piece),
    open:pose('open'),close:pose('close'),break:pose('break'),ink:inkAtlas(T)}
}

const panelV=`
attribute float metal;
varying vec2 st;
varying vec3 N;
varying float rim;
void main(){
  N=normalize(normalMatrix*normal);st=uv;rim=metal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const panelF=`
uniform sampler2D paper,mask;
uniform float phase,hit,broken,day;
varying vec2 st;
varying vec3 N;
varying float rim;
void main(){
  vec3 m=texture2D(mask,st).rgb;
  vec3 base=texture2D(paper,st).rgb;
  vec3 n=normalize(N);
  float side=pow(1.-abs(n.z),2.);
  float sun=.5+.5*dot(n,normalize(vec3(-.4,.75,.48)));
  float wave=pow(.5+.5*cos(6.283*(m.b-phase)),4.);
  float seam=m.g*(.45+.67*wave)+m.r*hit;
  vec3 amber=base*vec3(.83,.58,.39)*(.7+.33*day+.42*sun);
  amber+=vec3(.92,.5,.17)*(.12+seam+.24*side);
  amber+=vec3(.9,.8,.51)*smoothstep(.59,1.,seam);
  vec3 bronze=base*(.48+.63*sun+.17*day)+vec3(1.,.68,.34)*(.12+.63*side+.18*hit);
  // 日照下壓住透過盾的石板反光，保留受擊裂紋。夜間沿用原色。
  amber=mix(amber,amber*vec3(.81,.62,.36)+vec3(.5,.44,.26)*smoothstep(.54,1.,seam),day);
  bronze*=mix(vec3(1.),vec3(.48,.43,.36),day);
  float a=mix(.48+.22*day+.46*seam+.12*side,.94,rim);
  vec3 c=mix(amber,bronze,rim);
  gl_FragColor=vec4(c+broken*vec3(.17,.08,.01),mix(min(a,.99),.84,broken));
}`

const strokeV=`
attribute vec4 tint;
attribute float kind;
varying vec4 color;
varying vec3 key;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  color=tint;key=vec3(uv,kind);
  gl_Position=projectionMatrix*p;
}`
const strokeF=inkGLSL+`
varying vec4 color;
varying vec3 key;
void main(){
  vec2 q=key.xy*2.-1.;
  vec4 c=color;
  if(key.z<0.){
    float r=dot(q,q);
    if(key.z< -2.5){
      float f=sin(14.*q.x+sin(8.*q.y))*cos(8.*q.y+sin(11.*q.x));
      r+=.14*f;
    }
    c.a*=pow(max(0.,1.-r),key.z< -1.5?2.:3.5);
  }else{
    vec4 b=inkLong(key.xy,mod(key.z,4.));
    float edge=1.-smoothstep(.75,1.,abs(q.y));
    if(key.z<4.){
      vec4 brush=inkTone(b,vec3(1.28,1.17,.91),vec3(1.,.64,.14),vec3(.57,.21,.024));
      c*=brush;
    }else c.a*=b.a;
    c.a*=edge;
  }
  gl_FragColor=c;
}`

// 四張獨立姿勢，取交付模型的原始格。換姿勢時整組回收。
export function wardStill(T,kit,{stage,night=false}){
  if(!kit)return null
  const group=new T.Group(),V=(x,y,z)=>new T.Vector3(x,y,z)
  group.name='GS_WARD_STILL'
  const broken=stage>=3,parts=broken?kit.shards:kit.wall
  const frame=[0,8,9,7,29][stage],poses=broken?kit.break:kit.open
  const mat=new T.ShaderMaterial({vertexShader:panelV,fragmentShader:panelF,
    uniforms:{paper:{value:kit.map},mask:{value:kit.mask},phase:{value:stage*.29},
      day:{value:+!night},hit:{value:stage===1?0:1.42},broken:{value:+broken}},
    transparent:true,depthWrite:false,side:T.FrontSide})
  const pivot=new T.Group()
  pivot.scale.setScalar(1.95)
  pivot.position.z=stage===3?.36:stage===4?1.27:.12
  group.add(pivot)
  parts.forEach((g,i)=>{
    const o=new T.Mesh(g,mat),offset=(frame*parts.length+i)*10
    const f=k=>poses[offset+k]/8191
    o.position.set(f(0),f(1),f(2));o.quaternion.set(f(3),f(4),f(5),f(6)).normalize()
    o.scale.set(f(7),f(8),f(9))
    if(stage===3){
      o.position.x*=1.32
      o.position.y=.52+(o.position.y-.52)*1.46
      o.scale.multiplyScalar(.63)
    }
    if(stage===4)o.scale.multiplyScalar(.49)
    o.renderOrder=13;pivot.add(o)
  })
  const xyz=[],uv=[],tint=[],kind=[],idx=[]
  const gold=0xffaf35,cream=0xffedac,white=0xfffdea,brown=0x482214
  const tau=2*Math.PI,rand=i=>.5+.5*Math.sin(76.72*i+Math.cos(i*43)*4)
  const polar=(r,a,y=.048,z=0)=>V(Math.sin(a)*r,y,Math.cos(a)*r+z)
  const edge=(p,w,t,k,c,a)=>{
    const i=kind.length
    for(const sign of [-1,1]){
      xyz.push(p.x+w.x*sign,p.y+w.y*sign,p.z+w.z*sign)
      uv.push(t,(sign+1)/2);kind.push(k)
      tint.push((c>>16)/255,(c>>8&255)/255,(c&255)/255,a)
    }
    if(t>0)idx.push(i-2,i-1,i,i,i-1,i+1)
  }
  function arc(path,wide,k,c,a,N=26){
    for(let j=0;j<=N;j++){
      const t=j/N
      edge(path(t),wide(t),t,k,c,a)
    }
  }
  function pool(p,w,h,c,a,ground=true){
    arc(t=>p.clone().add(V((t*2-1)*w,0,0)),()=>ground?V(0,0,h):V(0,h,0),-1,c,a,1)
  }
  function ray(p,q,w,k,c,a){
    const d=q.clone().sub(p),v=V(-d.y,d.x,0).normalize().multiplyScalar(w)
    arc(t=>p.clone().lerp(q,t),t=>v.clone().multiplyScalar(1-.82*t),k,c,a,5)
  }
  const foot=V(0,.035,.55)
  pool(foot,3.3,3.2,0x30202a,night?.38:.64)
  pool(V(0,.045,1),2.06,1.25,gold,stage===4?.22:.62)
  // 不閉合的斷筆，主筆旁分出向外的地裂。
  const heat=stage===4?.39:1
  for(let i=0;i<11;i++){
    const r=1.55+.075*Math.sin(14*i),ang=t=>i*tau/11+(.31+.38*rand(i+22))*t
    const path=t=>polar(r+.037*Math.sin(7*t+i),ang(t),.064,.29)
    const brush=t=>Math.sin(Math.PI*t)**.55*(.11+.14*rand(i))
    arc(path,t=>polar(1.66*brush(t),ang(t),0),-2,gold,.44*heat)
    arc(path,t=>polar(brush(t),ang(t),0),i%4,white,heat)
    arc(path,t=>polar(.17*brush(t),ang(t),0),4+i%4,cream,heat)
    let p=path(.38)
    for(let j=0;j<4;j++){
      const a=ang(.38)+.87*Math.sin(17*i+5*j)
      const q=p.clone().add(polar(.06+.19*rand(4*i+j),a,0))
      const cut=t=>p.clone().lerp(q,t)
      arc(cut,()=>polar(.047-.008*j,a+1.57,0),-1,brown,.89*heat,2)
      arc(cut,()=>polar(.023-.004*j,a+1.57,0),4+i%4,cream,heat,4)
      p=q
    }
    for(let j=0;j<5;j++){
      const u=i*5+j,l=.03+.15*rand(37+u)
      const ember=polar(r+.48*rand(u),ang(rand(u+81)),.08+.48*rand(u+22),.29)
      pool(ember,.105,.095,gold,.45*heat,false)
      ray(ember,ember.clone().add(V(.052*ember.x,l,.03)),.014+.016*rand(u),i%4,white,heat)
    }
  }
  for(let i=0;i<26;i++){
    const p=polar(1.44+rand(i)*.38,i*2.4,.07,.29)
    const z=rand(i+4)
    if(stage!==4)ray(p,p.clone().add(V(.22*p.x,.04+.55*z,.04)),.016+.038*z,i%4,white,.84)
    if(i%2===0)pool(p,.35,.26,gold,.48)
  }
  // 浮石用同一批幾何，頂面接琥珀反光，背光面留石色。
  function stone(p,r,i){
    const turn=i*3.79
    const top=p.clone().add(V(.29*r,r,0)),bottom=p.clone().add(V(-.32*r,-r,0))
    const corner=j=>p.clone().add(polar(r,turn+j*tau/5,r*.37*Math.sin(i+j)))
    function face(a,b,c,color){
      const start=kind.length
      for(const u of [a,b,c]){
        xyz.push(u.x,u.y,u.z);kind.push(-1);uv.push(.5,.5)
        tint.push((color>>16)/255,(color>>8&255)/255,(color&255)/255,1)
      }
      idx.push(start,start+1,start+2)
    }
    for(let j=0;j<5;j++){
      face(top,corner(j),corner(j+1),[0xeead57,0x82604a,0xffdb85,0xc6874e,0x745043][j])
      face(bottom,corner(j),corner(j+1),j%2?0x61443b:0x432c28)
    }
  }
  for(let i=0;i<33;i++){
    const a=i*2.4,r=1.38+.68*rand(i+9),h=rand(i+22)
    const p=polar(r,a,.075,.36)
    const puff=t=>p.clone().add(polar(t*.6,a,.32*t*h))
    arc(puff,()=>V(0,.15+.29*h,0),-3,0xffcc85,stage===4?.19:.36,2)
    if(i%3!==1&&stage!==4){
      pool(p,.19,.16,brown,.5)
      stone(p.clone().add(V(0,.07+h*(broken?.63:.26),0)),.026+.066*rand(i+2),i)
    }
  }
  function flare(p,n,r){
    pool(p,1.12*r,1.06*r,gold,.52,false)
    for(let i=0;i<n;i++){
      const a=2.4*i,l=(.32+rand(i)*1.19)*r
      ray(p,p.clone().add(V(Math.sin(a)*l,Math.cos(a)*l*.85,.18*rand(i+4))),(.024+.049*rand(i+3))*r,i%4,white,1)
    }
    pool(p,.52*r,.51*r,cream,.98,false)
    pool(p,.24*r,.32*r,white,1,false)
    for(let i=0;i<4;i++){
      const a=i*tau/4+.19
      ray(p,p.clone().add(V(Math.cos(a)*r,Math.sin(a)*r,0)),.066*r,4,white,1)
    }
  }
  if(stage===2){
    const p=V(.44,1.08,1.39)
    for(let j=0;j<4;j++){
      const angle=t=>j*1.57+2.05*t
      const rad=(t,r)=>V(Math.cos(angle(t))*r,Math.sin(angle(t))*r*.92,0)
      arc(t=>p.clone().add(rad(t,1.31+.05*Math.sin(6*t+j))),t=>rad(t,.134),j,white,.82)
    }
    flare(p,32,.86)
  }
  if(stage===3){
    // 反砍格的劍根與劍尖（角色局部座標），把劍刃仰角帶到掃掠平面。
    const root=V(-.34,.88,.34),tip=V(-.22,1.09,1.54)
    const blade=tip.clone().sub(root),rise=blade.y/Math.hypot(blade.x,blade.z)
    const theta=Math.atan2(tip.x,tip.z)
    function sweep(off,w,k,c,opacity,skew=0){
      const angle=t=>theta-1.04+3.24*t+skew
      const shape=t=>Math.sin(Math.PI*t)**1.06
      const point=t=>{
        const a=angle(t),r=1.84+.84*off*shape(t)
        return polar(r,a,tip.y+rise*(r*Math.cos(a)-tip.z)-.37*Math.sin(a-theta))
      }
      arc(point,t=>polar(.85*w*shape(t),angle(t),rise*w*shape(t)*Math.cos(angle(t))),k,c,opacity,58)
    }
    sweep(.09,1.04,-2,gold,.65)
    sweep(.28,.91,5,0x32141a,.83)
    sweep(.22,.77,6,0x672207,.84)
    sweep(.05,.65,4,0xff760d,1)
    sweep(-.04,.51,2,white,1)
    sweep(-.18,.34,5,cream,1)
    sweep(-.17,.21,7,white,1)
    for(let j=0;j<17;j++){
      const off=rand(j)*1.92-.83
      sweep(off,.014+.069*rand(j+5),4+j%4,off>.6?brown:j%2?gold:white,.92,.21*Math.sin(3*j))
    }
    flare(V(.38,1.01,1.81),20,.54)
  }
  if(stage===4){
    for(let i=0;i<67;i++){
      const p=polar(.2+rand(i)*1.59,2.4*i,.12+rand(i+8)*2.35,1.65)
      const h=.035+.139*rand(i*5)
      pool(p,.18,.18,gold,.35,false)
      ray(p,p.clone().add(V(p.x*h,h,.036)),h*.24,i%4,white,1)
    }
    for(let i=0;i<8;i++){
      const a=i*2.4
      let p=polar(1.54,a,.072,.29)
      for(let j=0;j<4;j++){
        const q=polar(1.54+(j+1)*.27,a+.13*rand(i+j),.072,.29)
        arc(t=>p.clone().lerp(q,t),()=>polar(.037,a+1.57,0),4,cream,.96,5)
        p=q
      }
    }
  }
  const geo=new T.BufferGeometry()
  for(const [name,list,size] of [['position',xyz,3],['uv',uv,2],['kind',kind,1],['tint',tint,4]])
    geo.setAttribute(name,new T.Float32BufferAttribute(list,size))
  geo.setIndex(idx)
  const ink=new T.ShaderMaterial({vertexShader:strokeV,fragmentShader:strokeF,uniforms:{ink:{value:kit.ink}},
    transparent:true,side:T.DoubleSide,depthWrite:false})
  const light=new T.Mesh(geo,ink);light.renderOrder=15;group.add(light)
  return {group,dispose(){group.parent?.remove(group);mat.dispose();geo.dispose();ink.dispose()}}
}
