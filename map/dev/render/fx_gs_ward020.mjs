import {wardContact} from './ward_contact.mjs'
// 盾牆共用不可變幾何與圖集。每位施放者各自持有時鐘、姿勢和材質。
import {inkAtlas,inkGLSL} from './fx_ink020.mjs'

let pending,ready
export function wardKit(T,tier){
  if(tier<3||typeof document==='undefined')return null
  return pending??=loadWard(T).then(k=>ready=k).catch(()=>{pending=null;return null})
}

async function loadWard(T){
  const r=await fetch(new URL('./ward020.bin?v=f4d01d6ae5',import.meta.url))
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
  const ink=inkAtlas(T)
  if(!ink.image?.width)await new Promise((ok,fail)=>{
    let n=0
    function poll(){if(ink.image?.width)ok();else if(++n>200)fail();else setTimeout(poll,50)}
    poll()
  })
  const paint=[]
  for(let i=1;i<=4;i++){
    await new Promise(ok=>setTimeout(ok,0))
    paint.push(strokes(T,i))
  }
  return {map,mask,paint,wall:meta.wall.map(piece),shards:meta.shards.map(piece),
    open:pose('open'),close:pose('close'),break:pose('break'),ink}
}

const panelV=`
attribute float metal;
varying vec3 localPos;
varying vec2 st;
varying vec3 N;
varying float rim;
void main(){
  N=normalize(normalMatrix*normal);localPos=position;st=uv;rim=metal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const panelF=`
uniform sampler2D paper,mask;
uniform float phase,hit,broken,day,opacity;
uniform vec2 impacts[4];
varying vec3 localPos;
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
  float cracks=broken;
  for(int i=0;i<4;i++){
    if(float(i)<hit)cracks=max(cracks,1.-smoothstep(.07,.32+.09*hit,distance(localPos.xy,impacts[i])));
  }
  float seam=m.g*(.45+.67*wave)+m.r*(1.08+.11*hit)*max(cracks,hit*.25);
  vec3 amber=base*vec3(.83,.58,.39)*(.7+.33*day+.42*sun);
  amber+=vec3(.92,.5,.17)*(.12+seam+.24*side);
  amber+=vec3(.9,.8,.51)*smoothstep(.59,1.,seam);
  vec3 bronze=base*(.48+.63*sun+.17*day)+vec3(1.,.68,.34)*(.12+.63*side+.18*hit);
  // 日照下壓住透過盾的石板反光，保留受擊裂紋。夜間沿用原色。
  amber=mix(amber,amber*vec3(.86,.74,.34)+vec3(.5,.44,.26)*smoothstep(.54,1.,seam),day);
  bronze*=mix(vec3(1.),vec3(.48,.43,.36),day);
  float a=mix(.48+.22*day+.46*seam+.12*side,.94,rim);
  vec3 c=mix(amber,bronze,rim);
  gl_FragColor=vec4(c+broken*vec3(.17,.08,.01),opacity*mix(min(a,.99),.84,broken));
}`

const strokeV=`
uniform float clock,opacity,layer,progress;
attribute vec4 tint;
attribute float kind;
varying vec4 color;
varying vec3 key;
void main(){
  vec3 v=position;
  color=tint;key=vec3(uv,kind);
  color.a*=opacity;
  if(layer==1.){
    if(v.y>.075)v.y*=1.+.19*sin(11.*clock+v.x*3.)+progress*.7;
    else color.a*=.9+.1*sin(clock*10.+v.z*4.);
  }else if(layer==3.){
    float u=progress*1.55;
    color.a*=1.-smoothstep(u,u+.18,uv.x);
  }else if(layer==4.&&v.y>.09){
    v.xz*=.65+progress*.85;
    v.y+=progress*(1.4-2.1*progress);
  }
  vec4 p=modelViewMatrix*vec4(v,1.);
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

function strokes(T,stage){
  const V=(x,y,z)=>new T.Vector3(x,y,z)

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
  if(stage===1){
    const foot=V(0,.035,.55)
    pool(foot,3.3,3.2,0x30202a,.59)
    pool(V(0,.045,1),2.06,1.25,gold,.62)
    // 不閉合的斷筆，主筆旁分出向外的地裂。
    for(let i=0;i<8;i++){
      const r=1.55+.075*Math.sin(14*i),ang=t=>i*tau/8+(.82+.34*rand(i+22))*t
      const path=t=>polar(r+.037*Math.sin(7*t+i),ang(t),.064,.29)
      const brush=t=>Math.sin(Math.PI*t)**.55*(.09+.12*rand(i))
      arc(path,t=>polar(1.66*brush(t),ang(t),0),-2,gold,.44)
      arc(path,t=>polar(brush(t),ang(t),0),i%4,white,1)
      arc(path,t=>polar(.17*brush(t),ang(t),0),4+i%4,cream,1)
      let p=path(.38)
      for(let j=0;j<4;j++){
        const a=ang(.38)+.87*Math.sin(17*i+5*j)
        const q=p.clone().add(polar(.06+.19*rand(4*i+j),a,0))
        const cut=t=>p.clone().lerp(q,t)
        arc(cut,()=>polar(.047-.008*j,a+1.57,0),-1,brown,.89,2)
        arc(cut,()=>polar(.023-.004*j,a+1.57,0),4+i%4,cream,1,4)
        p=q
      }
      for(let j=0;j<5;j++){
        const u=i*5+j,l=.03+.15*rand(37+u)
        const ember=polar(r+.48*rand(u),ang(rand(u+81)),.08+.48*rand(u+22),.29)
        pool(ember,.105,.095,gold,.45,false)
        ray(ember,ember.clone().add(V(.052*ember.x,l,.03)),.014+.016*rand(u),i%4,white,1)
      }
    }
    for(let i=0;i<26;i++){
      const p=polar(1.44+rand(i)*.38,i*2.4,.07,.29)
      const z=rand(i+4)
      ray(p,p.clone().add(V(.22*p.x,.04+.55*z,.04)),.016+.038*z,i%4,white,.84)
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
      arc(puff,()=>V(0,.15+.29*h,0),-3,0xffcc85,.36,2)
      if(i%3!==1){
        pool(p,.19,.16,brown,.5)
        stone(p.clone().add(V(0,.07+h*.26,0)),.026+.066*rand(i+2),i)
      }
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
    const p=V(0,0,0)
    for(let j=0;j<9;j++){
      const angle=t=>j*tau/9+(.45+.32*rand(j))*t
      const rad=(t,r)=>V(Math.cos(angle(t))*r,Math.sin(angle(t))*r*.92,0)
      arc(t=>p.clone().add(rad(t,1.25+.12*rand(j)+.052*Math.sin(6*t+j))),t=>rad(t,(.09+.19*rand(j+5))*Math.sin(t*Math.PI)**.6),j%4,white,.96)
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
  return geo
}

const sat=x=>Math.max(0,Math.min(1,x))
const uniform=value=>({value})
export function createWard(T,scene,opt){
  if(!ready)return null
  const kit=ready,group=new T.Group(),pivot=new T.Group()
  group.name='GS_WARD';group.visible=false;scene.add(group)
  pivot.scale.setScalar(1.95);group.add(pivot)
  const hits=Array.from({length:4},()=>new T.Vector2())
  const u={paper:uniform(kit.map),mask:uniform(kit.mask),phase:uniform(0),day:uniform(1),
    impacts:uniform(hits),hit:uniform(0),broken:uniform(0),opacity:uniform(1)}
  const mat=new T.ShaderMaterial({vertexShader:panelV,fragmentShader:panelF,
    uniforms:u,transparent:true,depthWrite:false,side:T.FrontSide})
  const pieces=list=>list.map(geo=>{
    const m=new T.Mesh(geo,mat)
    m.renderOrder=13;pivot.add(m);return m
  })
  const wall=pieces(kit.wall),shards=pieces(kit.shards)
  const contact=wardContact(T,scene,wall,pivot,group)
  function stroke(layer){
    const material=new T.ShaderMaterial({vertexShader:strokeV,fragmentShader:strokeF,
      uniforms:{ink:uniform(kit.ink),layer:uniform(layer),clock:uniform(0),progress:uniform(0),opacity:uniform(1)},
      transparent:true,side:T.DoubleSide,depthWrite:false})
    const m=new T.Mesh(kit.paint[layer-1],material)
    m.renderOrder=15;m.visible=false;group.add(m);return m
  }
  const floor=stroke(1),sweep=stroke(3),ash=stroke(4),rings=hits.map(()=>stroke(2))
  const marks=[],other=new T.Quaternion()
  function sample(list,clip,seconds){
    const stride=list.length*10,t=Math.min(seconds*60,clip.length/stride-1)
    const frame=Math.floor(t),k=t-frame
    for(let i=0;i<list.length;i++){
      const m=list[i],a=stride*frame+i*10,b=k?a+stride:a
      const f=j=>(clip[a+j]*(1-k)+clip[b+j]*k)/8191
      m.position.set(f(0),f(1),f(2))
      m.scale.set(f(7),f(8),f(9))
      m.quaternion.fromArray(clip,a+3).normalize().slerp(other.fromArray(clip,b+3).normalize(),k)
    }
  }
  function layer(m,t,k,progress){
    m.visible=k>0
    const v=m.material.uniforms
    v.opacity.value=sat(k);v.clock.value=t;v.progress.value=sat(progress)
  }
  let last=0,notified=0
  function pulse(n,angle,t){
    if(n<=last)return
    for(let i=Math.max(last,n-4);i<n;i++){
      const index=i%4
      const x=Math.sin(angle)*1.05
      const y=1.05+[.03,.26,-.19,.13][index]
      hits[index].set(x/1.95,y/1.95)
      marks[index]={x,y,t}
    }
    last=n
  }
  // 三片展開（含展開過衝）後的半寬 1.24，最前 1.55，兩翼內緣 .62。
  // 從近往外取樣整個掃掠區，不能只驗盾面，否則會跨過薄圍欄。
  let fit=null,room=null,brace=0,tilt=0
  function clearance(s,sin,cos,depth){
    const {x,y,z}=s.p
    if(room && room.x===x && room.z===z && room.y===y && room.yaw===s.yaw && room.depth>=depth)return room
    const slices=[]
    for(let i=-10;i<=10;i++){
      const side=i*.126
      let top=0,limit=Infinity
      const rises=[]
      for(let j=3;j<=Math.ceil(depth*10);j++){
        const d=j*.1,X=x+sin*d+cos*side,Z=z+cos*d-sin*side
        const rise=(opt.height?.(X,Z)??y)-y
        if(rise>.65 || opt.wardSolid(X,y+Math.max(.22,rise+.06),Z) ||
           opt.wardSolid(X,y+.63,Z)||opt.wardSolid(X,y+1.08,Z)||
           opt.wardSolid(X,y+1.55,Z)||opt.wardSolid(X,y+1.98,Z)){
          limit=d-.11;break
        }
        top=Math.max(top,rise)
        rises[j]=top
      }
      slices.push({side:Math.abs(side),limit,rises})
    }
    return room={x,y,z,yaw:s.yaw,depth,slices}
  }
  function paint(B,s,dt=0){
    const t=s.age,c=s.c,now=t<0?c.t:c.time.at+t
    if(t>=(last ? .8 : .32)){finished=true;return false}
    const broken=last>0&&t>=0
    const close=last?0:sat((now-c.S.guard.win)/.1)
    const fade=sat(now/.09)*(last?sat((.8-t)/.33):1-close)
    group.visible=true;group.position.copy(s.p);group.rotation.y=s.yaw
    const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw)
    const forward=v=>(v.x-s.p.x)*sin+(v.z-s.p.z)*cos
    // 同格取樣，舉劍和收劍時把盾面推過劍尖。碎裂後脫離握把。
    if(t<0){
      const reach=Math.max(forward(s.tip),s.root?forward(s.root):0)
      // 中片內緣距角色 1.2m，兩側最窄 .65m。出刀前向外讓出劍路。
      const counter=last?sat((now-c.S.guard.win)/(c.time.at-c.S.guard.win)):0
      const push=.39*counter*counter*(3-2*counter)
      const side=Math.abs((s.tip.x-s.p.x)*cos-(s.tip.z-s.p.z)*sin)
      const inner=1.16-.54*sat((side-.22)/.76)
      pivot.position.z=.12+Math.max(push,reach-(counter?inner:.62))
      pivot.position.y=Math.max(-.04,Math.min(.08,(s.root?.y??s.p.y+1)-s.p.y-.98))
      if(opt.wardSolid){
        const {slices}=clearance(s,sin,cos,Math.max(1.8,pivot.position.z+1.56))
        // 縮小時也要避開本格的劍。回到空地時限速長回，不能先放大再試碰撞。
        const ceiling=fit===null?1:Math.min(1,fit+Math.max(0,dt)*3.6)
        const front=k=>Math.max(.55-.62*k,.12+Math.max(push*k,reach-(counter?inner:.62)*k))
        let k=1,lift=0
        for(;k>=.5;k-=.025){
          const end=front(k)+1.56*k
          let blocked=false
          lift=0
          for(const row of slices){
            if(row.side>1.25*k+.065)continue
            if(row.limit<end){blocked=true;break}
            lift=Math.max(lift,row.rises[Math.ceil(end*10)]??0)
          }
          if(!blocked)break
        }
        fit=k<.5?0:Math.min(k,ceiling)
        pivot.visible=fit>0
        pivot.scale.setScalar(1.95*fit)
        pivot.position.z=pivot.visible?front(fit):.12
        pivot.position.y=Math.max(pivot.position.y,lift>0?lift+.01:-.04,.98*(1-fit)-.04)
      }
      // 近身時把盾下緣收近、上緣向外傾。先沿用整片盾的牆面掃掠，縮小時照舊。
      brace=now<.05?1:Math.max(0,Math.min(1,brace+(contact.near?1:-1)*dt*9))
      const k=(fit??1)===1?brace:0
      // 撲擊先收盾頂，沿同一角度重算劍尖安全距離。
      tilt=sat(tilt+(contact.aerial?1:-1)*dt*6)
      pivot.rotation.x=k*(.12-.44*tilt)
      pivot.scale.z=pivot.scale.x*(1-.92*k)
      if(k>0){
        const lip=q=>forward(q)+.105-.62*.08-(q.y-s.p.y-pivot.position.y)*Math.tan(pivot.rotation.x)
        const z=Math.max(.35,lip(s.tip),s.root?lip(s.root):0)
        pivot.position.z+=(z-pivot.position.z)*k
      }
    }else if(broken){
      // 高幀率下可能多取到反砍前劍身已前伸的姿勢。碎塊不可退回盾牆原點。
      pivot.position.z=Math.max(pivot.position.z,.51+1.66*t)
    }
    for(const m of wall)m.visible=!broken&&fade>0
    for(const m of shards)m.visible=broken
    if(broken){
      sample(shards,kit.break,t)
      const scatter=sat(t/.12)
      for(const m of shards){
        m.position.x*=1+.32*scatter
        m.position.y=Math.max(.055,m.position.y+(m.position.y-.52)*.46*scatter)
        m.scale.multiplyScalar(1-.37*scatter-.24*sat((t-.12)/.55))
        if(room){
          const x=m.position.x*pivot.scale.x,d=pivot.position.z+m.position.z*pivot.scale.z
          const row=room.slices[Math.round(x/.126)+10]
          if(row && row.limit<d+.24)m.visible=false
        }
      }
    }else if(fade>0)sample(wall,close?kit.close:kit.open,close?close*.1:now)
    const travel=fit===1&&brace===1?Math.max(0,1.55-pivot.position.z-.45):0
    contact.set(!broken&&fade>0&&pivot.visible,c.time.at-now,travel,rings,.12+.88*sat(now/.185))
    u.phase.value=now*1.17;u.hit.value=Math.min(4,last);u.broken.value=+broken
    u.opacity.value=fade;u.day.value=1-sat(opt.night?.()??0)
    layer(floor,now,fade*(t<0?1:1-.76*sat(t/.46)),t/.38)
    layer(ash,now,broken?fade*sat((t-.1)/.14):0,t/.8)
    const swing=sat(t/.32)
    layer(sweep,now,t<0?0:sat((.32-t)/.17),.41+sat(t/.11))
    sweep.rotation.y=.22-1.24*swing
    sweep.position.z=.86*swing
    let peak=0
    for(let i=0;i<4;i++){
      const m=rings[i],q=marks[i]
      if(!q){m.visible=false;continue}
      const v=sat((now-q.t)/.24),k=(1-v*v)*fade
      layer(m,now,k,v)
      const size=pivot.visible?(fit??1):.4
      m.position.set(q.x*size,pivot.visible?q.y*size+pivot.position.y:q.y,(1.34-.29*q.x*q.x)*size+pivot.position.z)
      if(brace>0&&pivot.visible){
        const depth=(1.34-.29*q.x*q.x)*pivot.scale.z/1.95
        m.position.z=pivot.position.z+Math.tan(pivot.rotation.x)*q.y*size+depth/Math.cos(pivot.rotation.x)
      }
      m.scale.setScalar(.38+.84*Math.sqrt(v))
      m.rotation.z=i*1.61+.31*v
      peak=Math.max(peak,k)
    }
    if(notified!==last){notified=last;B.shake?.(.18,sin,cos);B.sound?.('guardPulse',1,1)}
    B.light.at.copy(s.p);B.light.at.x+=sin;B.light.at.z+=cos;B.light.at.y+=1
    B.light.col.set(0xffad43);B.light.k=(.26+Math.min(last,4)*.25+3*peak)*fade
    return true
  }
  let finished=false
  function hide(){
    if(finished)contact.finish()
    else contact.clear()
    finished=false
    last=notified=marks.length=0
    room=fit=null;tilt=brace=0;pivot.rotation.x=0
    pivot.visible=true;pivot.scale.setScalar(1.95)
    pivot.position.set(0,0,0)
    group.visible=false
  }
  return {paint,pulse,hide,dispose(){
    hide();contact.clear();scene.remove(group);mat.dispose()
    for(const m of [floor,sweep,ash,...rings])m.material.dispose()
  }}
}
