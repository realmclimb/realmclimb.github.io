import {serverClock,nightness} from '../game/gametime.mjs'
import {wristLimit} from '../animation/weapon_gs.mjs'
import {paper} from './letter_mesh.mjs'
import {createSenba,senbaKit} from './fx_senba020.mjs'
const clamp=v=>Math.max(0,Math.min(1,v))
const ease=v=>clamp(v)**2*(3-2*clamp(v))

// 從當前身形已重定向的動作取樣。收信、翻開、放手分三拍，右手稍後離開。
// 腳和骨盆固定在原施法起點，不把原招的提踵帶進來。
export function openLetter(T,acts,mix){
  if(acts.SENBA_OPEN||!acts.Spellcast_Raise||!mix)return
  const limit=wristLimit(T,19)
  const source=acts.Spellcast_Raise.getClip()
  const times=Float32Array.from({length:31},(_,i)=>i/60)
  const tracks=source.tracks.map(t=>{
    const out=t.clone(),v=t.createInterpolant(),values=[],q=new T.Quaternion(),add=new T.Quaternion()
    const left=t.name.includes('Left'),sign=left?1:-1
    for(let i=0;i<=30;i++){
      const a=(i-(left?0:1))/15
      const lift=.414*ease(a/1.05)*(1-ease((a-1.05)/.9))
      const u=/Arm|Hand|Shoulder|Spine|Head|Neck/.test(t.name)?lift:0
      const value=v.evaluate(source.duration*u)
      if(value.length!==4){values.push(...value);continue}
      q.fromArray(v.evaluate(0)).slerp(new T.Quaternion().fromArray(v.evaluate(source.duration*.46)),u/.46)
      const hold=Math.sin(Math.PI*clamp(i/16))
      if(/(Left|Right)Arm\.quaternion$/.test(t.name))
        q.multiply(add.setFromAxisAngle(new T.Vector3(0,0,1),sign*.24*hold))
      if(/Spine2\.quaternion$/.test(t.name))
        q.multiply(add.setFromEuler(new T.Euler(.12*hold,-.16*hold+.15*Math.sin(Math.PI*clamp((i-10)/20)),0)))
      if(/Hand\.quaternion$/.test(t.name))limit(q,sign)
      values.push(...q.toArray())
    }
    out.times=times;out.values=new Float32Array(values);return out
  })
  acts.SENBA_OPEN=mix.clipAction(new T.AnimationClip('SENBA_OPEN',.5,tracks))
}

// 一個透明批次。uv.y 橫跨光帶，面片用徑向衰減。光暈按視角展開，不增燈或改場景曝光。
// 多人同時施放時共用圖集，最後一個批次離場才釋放。
let atlas,users=0
function gild(T,parent){
  if(typeof document!=='undefined'){
    atlas??=new T.TextureLoader().load(new URL('./senba_ink.webp?v=7e57951b27',import.meta.url).href)
    users++
  }
  const g=new T.BufferGeometry(),N=18432
  const attr=n=>new T.BufferAttribute(new Float32Array(N*n),n).setUsage(T.DynamicDrawUsage)
  const pos=attr(3),col=attr(4),style=attr(4)
  g.setAttribute('position',pos);g.setAttribute('dye',col);g.setAttribute('brush',style)
  const mat=new T.ShaderMaterial({uniforms:{atlas:{value:atlas||null}},transparent:true,side:T.DoubleSide,toneMapped:false,depthWrite:false,
    vertexShader:`attribute vec4 dye,brush; varying vec4 tint;varying vec2 v;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);p.xy+=brush.zw; if(brush.x < -5.)p.z-=1.1;else if(brush.x>=-1.&&dot(brush.zw,brush.zw)>0.)p.z+=min(.37,-p.z*.08);
      v=brush.xy;
      // 光柱與白芯置於落點後，保留目標已寫入的深度。
      if(v.x>2.){v.x-=5.;p.z-=1.75;}
      gl_Position=projectionMatrix*p;tint=dye;}`,
    fragmentShader:`uniform sampler2D atlas;varying vec4 tint;varying vec2 v;
      void main(){float f=max(0.,1.-dot(v,v));gl_FragColor=vec4(tint.rgb,tint.a*f*f);
      if(v.x < -5.)gl_FragColor=tint;
      else if(v.x < -1.5){
        vec4 paper=texture2D(atlas,vec2(-v.x-2.,3.+v.y));
        gl_FragColor=vec4(pow(paper.rgb,vec3(2.2))*tint.rgb,paper.a*tint.a);
      }
      #include <encodings_fragment>
      }`})
  const mesh=new T.Mesh(g,mat)
  parent.add(mesh);mesh.frustumCulled=false;mesh.renderOrder=18
  const [sun,gold,ink,cream,rain]=[0xfffbe2,0xffc453,0x92551e,0xfffbee,0xdbfbff].map(k=>new T.Color(k))
  const pool=Array.from({length:128},()=>new T.Vector3())
  let j=0,n=0
  const off=(p,x,y,z)=>pool[j++%pool.length].set(p.x+x,p.y+y,p.z+z)
  const polar=(p,a,r,y)=>off(p,Math.sin(a)*r,y,Math.cos(a)*r)
  let behind=false,day=0
  function put(p,c,k,x=0,y=0,w=0,h=0){
    pos.setXYZ(n,p.x,p.y,p.z);col.setXYZW(n,c.r,c.g,c.b,k);style.setXYZW(n++,behind?x+5:x,y,w,h)
  }
  const corners=[[-1,-1],[-1,1],[1,1],[1,1],[1,-1],[-1,-1]]
  function glow(p,w,h,c,k,ground=false){
    for(const [x,y] of corners) put(ground?off(p,x*w,0,y*h):p,c,k,x,y,ground?0:x*w,ground?0:y*h)
  }
  const white=new T.Color(0xffffff),ash=new T.Color(0x241e2a),sky=new T.Color(0x172746)
  const giant=[0,0,1024,640],open=[0,640,384,384],mail=[384,640,320,320],star=[704,640,320,320]
  function print(p,[u,v,w,h],size,a,k,dx=0,dy=0){
    const c=Math.cos(a),s=Math.sin(a)
    if(day&&u===0&&v===640)for(let j=0;j<8;j++){
      const t=j*Math.PI/4
      for(const [x,y] of corners){
        const X=x*size*.5,Y=y*size*.5*h/w
        put(p,amber,day*k,-2-(u+.5+(w-1)*(1+x)*.5)/1024,-2-(v+.5+(h-1)*(1-y)*.5)/1024,dx+X*c-Y*s+.023*Math.cos(t),dy+X*s+Y*c+.023*Math.sin(t))
      }
    }
    for(const [x,y] of corners){
      const X=x*size*.5,Y=y*size*.5*h/w
      put(p,white,k,-2-(u+.5+(w-1)*(1+x)*.5)/1024,-2-(v+.5+(h-1)*(1-y)*.5)/1024,dx+X*c-Y*s,dy+X*s+Y*c)
    }
  }
  function beam(p,q,w,b,c,k,e=k){
    const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,r=Math.hypot(dx,dz)
    const h=r>.001?-dy/(r*Math.hypot(r,dy)):0
    const x=r>.001?dx*h:1,y=r>.001?r/Math.hypot(r,dy):0,z=dz*h
    const a=off(p,x*w,y*w,z*w),d=off(p,-x*w,-y*w,-z*w),l=off(q,x*b,y*b,z*b),u=off(q,-x*b,-y*b,-z*b)
    put(a,c,k,0,-1);put(d,c,k,0,1);put(l,c,e,0,-1);put(d,c,k,0,1);put(u,c,e,0,1);put(l,c,e,0,-1)
  }
  const amber=new T.Color(0x733710)
  function edge(l,r){beam(l,r,.034+.035*day,.017+.027*day,day>.5?amber:ink,.96)}
  function trail(path,k,fire){
    for(let m=fire?-1:0;m<=(fire?1:0);m++){
      for(let i=1;i<path.length;i++){
        const u=i/(path.length-1),r=u*(fire?(m?.13:.24):.065)
        const a=off(path[i-1],0,m*(1.14-u)*.43,0),b=off(path[i],0,m*(1.07-u)*.43,0)
        beam(a,b,r*1.26,r*1.35,fire?ink:gold,k*u*.72)
        beam(a,b,r*.94,r,gold,k*u)
        beam(a,b,r*.32,r*.4,sun,k*u)
      }
    }
  }
  function leaf(p,a,r,k){
    const l=polar(p,a,-r,-r*.6),b=polar(p,a,r,r*.37),c=off(l,0,r*.91,0),d=off(b,0,-r*.97,0)
    put(l,cream,k);put(c,gold,k);put(b,cream,k);put(l,sun,k);put(b,cream,k);put(d,gold,k)
  }
  function halo(p,r,k,a,write=1,width=.096){
    // 短筆由粗至細，分叉飛白，最外緣不超出判定半徑。
    const count=14,step=Math.PI*2/count
    for(let i=0;i<count*write;i++){
      const start=a+i*step,d=Math.min(1,count*write-i)
      const w=width*(.84+.16*Math.sin(i*32))
      for(let j=0;j<6;j++){
        const u=j/6,v=(j+1)/6
        const at=(t,f)=>polar(p,start+t*1.43*step*d,r-w*((.54+.36*Math.sin(7*t+i))*(1-t)+f*(1-t*t)*ease(t*4)),0)
        const strip=(l,h,color,alpha,beta)=>{
          const A=at(u,l),B=at(u,h),C=at(v,l),D=at(v,h)
          put(A,color,k*alpha);put(B,color,k*beta);put(C,color,k*alpha)
          put(C,color,k*alpha);put(B,color,k*beta);put(D,color,k*beta)
        }
        strip(-.085,.44,day>.5?ink:gold,0,.98)
        strip(.44,1.86,gold,.98,0)
        if(day>.05&&j<3)strip(.85,1.85,ink,day*.88,0)
        strip(.24,.68,sun,.99,.66)
        if(j>1)strip(1.34,1.88,sun,.8,0)
      }
      glow(polar(p,start+.15,r-w,.012),.88,.88,gold,.41*k,true)
    }
    // 外緣收在判定半徑，內部兩道長掃筆反向流動。
    for(let i=0;i<2;i++){
      const at=(u,f)=>polar(p,-a*(1+i*.28)+i*3+u*3.9*write,Math.max(.01,r-width*(1.95+i*1.4+.65*Math.sin(6*u+i)+f*Math.sin(Math.PI*u))),0)
      for(let j=0;j<22;j++){
        const u=j/22,v=(j+1)/22
        const A=at(u,0),B=at(u,1),C=at(v,0),D=at(v,1)
        for(const q of [A,B,C,C,B,D])put(q,sun,q===B||q===D?0:k*.69)
      }
    }
  }
  const base=new T.Vector3(),impact=new T.Vector3()
  function rite(p,o,t,d){
    day=d
    const start=ease((t+.24)/.24),k=start*(1-ease((t-.44)/.93)),v=start*(1-ease((t-7.45)/.55))
    const floor=base.copy(p);floor.y+=.047
    glow(floor,6.25+day,6.25+day,ash,v*(.67+.32*day),true)
    if(day)glow(floor,5.9,5.9,ash,v*day*.6,true)
    glow(floor,2.1,2.1,gold,.28*v+.7*k,true)
    glow(floor,1.19,1.19,sun,.77*k,true)
    glow(off(p,0,1,0),.78,1.48,gold,.17*v)
    if(v>0){
      const draw=ease((t+.24)/.65)
      halo(floor,3.84,.72*v+.28*k,t*.38,draw,.27)
      if(k)halo(floor,2.14,k,-t*.8,draw,.18)
      if(t<.68){
        const a=k*(1-ease((t-.29)/.39))
        glow(o,1.17,1.12,gold,a*.46)
        glow(off(p,0,1.57,0),.61,.48,gold,.17*a)
        print(off(o,0,.04,0),open,.98,-.07,ease((t+.21)/.09)*(1-ease((t-.38)/.18)))
      }
    }
    if(t<0)return
    for(let i=0;i<81;i++){
      const u=(i*.618+t*.71)%1,a=i*2.4+t*.43
      const b=polar(p,a,1.59+1.04*Math.sin(i*9),(1-u)*3.42),q=off(b,.001,.64+.57*Math.sin(i*17)**2,0)
      const f=v*Math.sin(u*Math.PI)
      for(const [x,y] of corners)put(y<0?b:q,rain,y<0?f*.68:0,0,0,x*.0029,0)
      glow(b,.016,.027,rain,.66*f)
      if(i%4===0){
        const spark=polar(p,a,.36+.13*Math.sin(i),1.87*u)
        glow(spark,.036,.059,sun,f*.94)
      }
      if(i%6===0)leaf(polar(p,-a,1.52,2.5-2.38*u),i+t*2,.051,f)
    }
  }
  function strike(q,time,C){
    const p=impact.copy(q.landed),bright=1-ease(time/.33)
    p.y+=q.burst?.99:.43
    if(bright>0&&!q.burst){
      print(p,star,2.46,.2,bright);glow(p,.64,.64,gold,bright);glow(p,.35,.35,cream,bright)
      for(let i=0;i<11;i++)leaf(polar(p,i*2.4,.14+time*(2.2+Math.sin(i)),time*(i%5-1)),i+time*8,.074,bright)
    }
    if(!q.burst||time<0||time>1.24)return
    const b=time-.12,x=Math.max(0,b),k=1-ease(x/1.1),f=1-ease(x/.44)
    const ground=base.copy(q.landed);ground.y+=.068-(q.m.cb.h||.6)
    if(b<0)return
    if(x<.5)for(const [u,v] of corners)put(p,sky,.46*(1-ease(x/.5)),-6,0,u*60,v*45)
    glow(off(ground,0,-.01,0),6,6,ash,.7*k,true)
    if(day){
      glow(ground,9,9,ash,.93*k*day,true)
      glow(ground,6.7,6.7,amber,.73*f*day,true)
      glow(ground,4.9,4.9,gold,.96*f*day,true)
    }
    behind=true
    glow(ground,2.42,2.28,cream,f)

    glow(p,2.15,2.2,gold,.21*f)
    glow(p,1.04,1.16,cream,1-ease(x/.23))
    const rise=ease(x/.14)
    glow(off(ground,0,rise*1.88,0),1.49,1+rise*2.7,gold,f*.83)
    glow(off(ground,0,rise*1.88,0),.72,1+rise*2.7,sun,f*.94)

    for(let i=0;i<7;i++){
      const a=i*2.4,tip=polar(p,a,(1.07+.92*Math.abs(Math.sin(i)))*rise,rise*(i%5-.62))
      if(day){
        beam(ground,tip,.52,.11,amber,day*f,.23*f*day)
        beam(ground,tip,.41,.07,gold,day*f,.17*f*day)
      }
      beam(ground,tip,.28,.038,day>.5?ink:gold,f,0)
      beam(ground,tip,.14+.085*day,.016+.022*day,white,f,.18*f)
      glow(tip,.125,.22,gold,f*.94)
    }
    behind=false
    glow(ground,2.24+day,2.28+day,white,k*.81,true)
    const radius=C.burstR*(1-(1-clamp(x/.48))**3)
    const end=q.t+C.fly>=C.dur-.61
    const wave=end?1-ease((x-.34)/.63):1-ease((x-.34)/.28)
    if(wave&&radius>.24){
      halo(ground,radius,wave,x,1,.24)
      halo(ground,radius-.16,wave*.75,-x,1,.085)
      for(let i=0;i<34;i++)glow(polar(ground,i*Math.PI/17,radius-.17,.04),.48,.21,gold,.46*wave)
    }
    const h=ease(x/.42)

    // 左右分流，信封在展翼外側，避免從任一觀戰方向遮到怪物預備動作。
    for(let i=0;i<12;i++){
      const a=i*2.4+x*.4,u=ease((x-.024*(i%4))/.43)
      const dx=(i%2?-1:1)*(1.13+u*(.73+.39*(i%5)))
      const dy=1.6+.54*(i%3)+x*(2.1+i%4-4.5*x)
      print(ground,i%3?mail:giant,(i%3?.55:.81)*u,.45*Math.sin(a*3),k,dx,dy)
    }
    const lift=end?ease((x-.36)/.6):0
    print(off(ground,0,1.83+.85*h+lift*1.18,0),giant,3.28*rise*(1-.35*lift),0,end?1-ease(lift/.83):1-ease((x-.45)/.6))
    if(lift)for(let i=0;i<24;i++){
      const a=i*2.4,r=.09+lift*.34
      const page=polar(ground,a,(.32+1.51*lift)*Math.sin(i*7),2.58+lift*(.65+.43*(i%5)))
      const alpha=Math.sin(lift*Math.PI)
      print(page,mail,r,a+lift*3.6,alpha,Math.cos(a)*(.87+lift),0)
    }
  }
  function marks(s,C,only){
    for(const k of s.cranes){
      if(!k?.landed)continue
      const t=s.t-k.t-C.fly
      if(t<0)continue
      if(t<1.24&&!only)strike(k,t,C)
      if(k.burst||k.m.cb.st==='dead'||k.m.net?.gen!==k.gen)continue
      const same=q=>q?.landed&&(k.key!=null?q.key===k.key:q.m===k.m&&q.gen===k.gen)
      let num=0,next=null
      for(const q of s.cranes)if(same(q)){if(q.i<k.i)num=q.burst?0:num+1;else if(q.burst){next=q;break}}
      const age=next?s.t-next.t-C.fly:-1
      if(age>.14)continue
      // 以目標為錨，三筆錯開高度。面向鏡頭，側面也讀得出累積了幾枚。
      const p=off(k.m.g.position,0,(k.m.cb.h||.6)+.83,0)
      const c=(1-ease(age/.11))*ease((t+.04)/.14)
      const x=(num-1)*.38,y=(num===1?.23:0)+.047*Math.sin(t*6)
      const brush=(a,b,u,v,w,color,opacity)=>{
        const dot=(dx,dy,col)=>put(p,col,opacity,0,0,x+dx,y+dy)
        dot(a,b,color);dot(a+w,b+w,color);dot(u,v,sun)
        dot(u,v,sun);dot(a+w,b+w,color);dot(u+w*.23,v+w*.31,color)
      }
      for(const [a,b] of corners)put(p,ink,c*.94,a,b,x+a*.315,y+b*.338)
      for(const [a,b] of corners)put(p,gold,c*.69,a,b,x+a*.25,y+b*.273)
      const bend=.052*Math.cos(k.i*7)
      brush(-.13,-.24,.12,.25+bend,.12,ink,c)
      brush(-.13,-.24,.12,.25+bend,.084,gold,c)
      brush(-.13,-.24,.12,.25+bend,.035,cream,c)
      if(next&&num<2)brush(0,0,.48,num?-.23:.23,.031,sun,c)

    }
  }
  function gather(p,u){
    const h=1-ease(u)
    for(let j=0;j<13;j++){
      const r=1-ease((u-j*.037)/.55)
      if(r>0)leaf(polar(p,2.4*j+r,2.21*r,(j%5-1)*r*.61),j+u*3,.18,1-r*.36)
    }
    glow(p,.92,.97,gold,.24*(1-h))
  }
  function finish(t){
    // 末次爆裂也在原定結束前柔退，不延長護身。
    if(t>0)for(let i=0;i<n;i++)col.setW(i,col.getW(i)*(1-ease(t)))
    mesh.visible=n>0;g.setDrawRange(0,n)
    if(n)for(const a of [pos,col,style]){a.updateRange.count=n*a.itemSize;a.needsUpdate=true}
    n=0
  }
  return {edge,rite,strike,glow,trail,gather,marks,finish,sun,gold,dispose(){g.dispose();mat.dispose();if(atlas&&!--users){atlas.dispose();atlas=null}}}
}

// 預烘的紙面同批畫，只有翼根和封口轉動。所有位置為場景公尺。
export function letterFlock(T,scene,C,view=null){
  // 超高、極致換成 CC2 的紙鶴模型與筆刷。模型沒到、或這輪已用舊畫法起手，就照舊
  let ink=null,level=-1,mode=0
  const land=new T.Vector3(),hitAt=new T.Vector3()
  const g=new T.BufferGeometry(),material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false})
  const N=3*(paper.paper.length+paper.seal.length+paper.lid.length+C.cranes*(paper.bird.length+2*paper.wing.length))
  const attr=()=>new T.BufferAttribute(new Float32Array(3*N),3).setUsage(T.DynamicDrawUsage)
  const pos=attr(),col=attr()
  g.setAttribute('position',pos);g.setAttribute('color',col)
  const mesh=new T.Mesh(g,material)
  mesh.name='senba-letter';mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)
  const foil=gild(T,mesh),path=Array.from({length:15},()=>new T.Vector3())
  const edge=new T.Color(0xffc95c)
  const colors=[0xfffdf8,0xbcbac7,0x808295,0x4a212b,0xea3824,0x8f2533,0xeeb348].map(k=>new T.Color(k))
  const vellum=[0xc27730,0x964313,0x7a3612,0xffdf9c,0xe53b0d,0x801c14].map(k=>new T.Color(k))
  const v=new T.Vector3(),origin=v.clone(),point=v.clone(),rot=new T.Euler(),m=new T.Matrix4()
  let count=0
  function stamp(part,p,scale,yaw,pitch,roll,side=0,wing=0){
    m.makeRotationFromEuler(rot.set(pitch,yaw,roll,'YXZ'))
    const a=Math.sin(wing),b=Math.cos(wing)
    const start=count
    for(const f of paper[part]){
      const c=(side||part==='bird'?colors:vellum)[f[9]]
      for(let j=0;j<9;j+=3){
        const x=f[j],y=f[j+1]
        if(side)v.set(side*(.08+(x-.08)*b-(y-.1)*a),.1+(x-.08)*a+(y-.1)*b,f[j+2])
        else v.set(x,y,f[j+2])
        v.applyMatrix4(m).multiplyScalar(scale).add(p)
        pos.setXYZ(count,v.x,v.y,v.z);const dye=side&&x>.72?edge:c
        col.setXYZ(count++,dye.r,dye.g,dye.b)
      }
    }
    if(side){
      const tip=pointEdge.fromBufferAttribute(pos,start+1)
      foil.edge(rootEdge.fromBufferAttribute(pos,start),tip)
      foil.edge(rootEdge.fromBufferAttribute(pos,start+3),tip)
    }
  }
  const pointEdge=v.clone(),rootEdge=v.clone()
  // 每層依序從對徑兩側離隊。下方三對在上方三對的空隙間起飛。
  const slots=[0,7,6,1,2,9,8,3,4,11,10,5]
  const angle=(i,t)=>(i%2?-1:1)*t*1.7+slots[i]*Math.PI*2/C.cranes
  function orbit(i,t,p,out){
    const a=angle(i,t)
    const r=ink?1.78:1.31
    return out.set(p.x+Math.sin(a)*r,p.y+(i%2?2.04:1.03)+.19*Math.sin(t*3+i*1.51),p.z+Math.cos(a)*r)
  }
  function launch(k,p){
    orbit(k.i,k.t,p,point)
    k.sx=point.x;k.sy=point.y;k.sz=point.z
  }
  // 共用本人的蒙皮與骨架，背面外擴約一個像素，只描最外沿，不改原材質。
  let shell,source
  const warm={value:0},letter={value:new T.Vector3()}
  function rim(actor,t,anchor,yaw){
    const body=actor?.getObjectByName?.('Mesh_0')
    if(body!==source){
      if(shell){mesh.remove(shell);shell.material.dispose();shell=null}
      source=body
      if(body?.isSkinnedMesh){
        const mat=new T.MeshBasicMaterial({color:0xffd275,side:T.DoubleSide,transparent:true,depthWrite:false,skinning:true})
        mat.onBeforeCompile=shader=>{
          shader.uniforms.letter=letter;shader.uniforms.warm=warm
          shader.fragmentShader='varying float lit;\n'+shader.fragmentShader.replace('#include <encodings_fragment>',`
            if(gl_FrontFacing){
              gl_FragColor=vec4(1.,.56,.15,lit);
            }
            #include <encodings_fragment>`)
          shader.vertexShader='uniform vec3 letter;uniform float warm;varying float lit;\n'+shader.vertexShader.replace('#include <project_vertex>',`
            #include <project_vertex>
            vec4 n0=bindMatrix*vec4(normal,0.);
            vec3 normalW=normalMatrix*(bindMatrixInverse*((boneMatX*n0)*skinWeight.x+(boneMatY*n0)*skinWeight.y+(boneMatZ*n0)*skinWeight.z+(boneMatW*n0)*skinWeight.w)).xyz;
            vec3 toPaper=(viewMatrix*vec4(letter,1.)).xyz-mvPosition.xyz;
            lit=warm*max(0.,dot(normalize(normalW),normalize(toPaper)))/(1.+dot(toPaper,toPaper)*2.);
            gl_Position.z-=.000025*gl_Position.w;
            gl_Position.xy+=normalW.xy/max(length(normalW),.001)*vec2(.0024,.0042)*gl_Position.w;`)
        }
        shell=new T.SkinnedMesh(body.geometry,mat)
        shell.bind(body.skeleton,body.bindMatrix)
        shell.frustumCulled=false;shell.matrixAutoUpdate=false;shell.renderOrder=17
        mesh.add(shell)
      }
    }
    if(shell){
      source.updateWorldMatrix(true,false);shell.matrix.copy(source.matrixWorld);shell.matrixWorldNeedsUpdate=true
      letter.value.set(anchor.x+.73*Math.sin(yaw),anchor.y+1.43,anchor.z+.73*Math.cos(yaw))
      warm.value=.91*ease((t+.25)/.18)*(1-ease((t-.21)/.46))
      shell.visible=source.visible
      shell.material.opacity=.61*ease(t/.23)*(1-ease((t-C.dur+.38)/.38))
    }
  }
  const folds=[0xbcbac7,0x808295,0x615971,0x322942].map(c=>new T.Color(c))
  // 只留落點、落地高度和時刻。不保留怪物、施法狀態或命中回呼。
  let tail=null
  // 每一輪開始時決定用哪一版。遠端晚到也照樣用新版；模型還沒載好就整輪用舊版，中途不跳換。
  let round=null,plain=false
  function paint(p,yaw,s,t,dt,day){
    ink.begin(p,t,dt,day>.5)
    ink.rite(p,t,C.dur)
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    if(t<.62){
      origin.set(p.x+sin*.62,p.y+.98+ease((t+.25)/.27)*.32,p.z+cos*.62)
      const k=ease((t+.25)/.09)*(1-ease((t-.42)/.18))
      ink.letter(origin,.62*k,yaw+Math.PI+.42,-.34,0,t>-.06)
      ink.halo(origin,1.25,.95*k*ease((t+.12)/.14));ink.halo(origin,.5,.9*k*ease((t+.1)/.14))
    }
    for(let i=0;i<C.cranes;i++){
      const k=s?.cranes[i]?.t<=t+1e-9?s.cranes[i]:null
      if(k?.done||k&&(k.m.cb.st==='dead'||k.gen!==k.m.net?.gen)||!k&&t>=C.dur)continue
      const h=clamp((t-.05-i*.035)/.42)
      if(!h)continue
      if(k){
        const u=clamp(((t-k.t)/C.fly-.10)/.90),end=k.m.g.position,top=end.y+(k.m.cb.h||.6)
        rootEdge.set(k.sx,k.sy,k.sz);land.set(end.x,top,end.z)
        point.copy(rootEdge).lerp(land,u);point.y+=Math.sin(u*Math.PI)*.81
        ink.trail(rootEdge,land,u,.98,.62)
        ink.crane(point,.54*(1+.35*ease(u/.4)),Math.atan2(end.x-k.sx,end.z-k.sz),-Math.atan2(top-k.sy+2.54*Math.cos(u*Math.PI),Math.hypot(end.x-k.sx,end.z-k.sz)),.12*Math.sin(t*9+i),u,'dive')
        continue
      }
      orbit(i,t,p,point)
      const a=angle(i,t)+(i%2?-1:1)*Math.PI/2,out=ease(h)
      if(h<1){origin.set(p.x+sin*.62,p.y+1.3,p.z+cos*.62);point.lerp(origin,1-out);point.y+=.5*Math.sin(out*Math.PI)}
      const size=.54*Math.min(1,.35+.65*out)*(1-ease((t-C.dur+.25)/.25))
      if(h<.999)ink.crane(point,size,a,.04,0,h,'fold')
      else ink.crane(point,size,a,.05*Math.sin(t*2+i),(i%2?-1:1)*-.26,t*1.55+i*.31)
    }
    if(s)for(const k of s.cranes){
      if(!k?.landed)continue
      const x=t-k.t-C.fly
      if(x<0||x>1.6)continue
      hitAt.copy(k.landed)
      if(k.burst){land.copy(k.landed);land.y-=k.m.cb.h||.6;hitAt.y+=.5;ink.burst(k.i,hitAt,land,x,C.burstR)}
      else if(x<.34){hitAt.y+=.1;ink.hit(k.i,hitAt,x)}
    }
    if(s)foil.marks(s,C,true)
    foil.finish(s?0:1);g.setDrawRange(0,0);mesh.visible=true
    ink.end()
  }
  function frame(p,yaw,s,pre,actor,dt=0){
    count=0
    const want=view?.grade?.()??0
    if(ink&&want!==level){ink.dispose();ink=null}
    const kit=want>=3&&senbaKit(T)
    if(s&&s!==round){round=s;plain=!ink&&!kit}else if(!s)round=null
    if(!ink&&kit&&(s?!plain:pre!=null)){ink=createSenba(T,scene,{tier:want,camera:view.camera,height:view.height});level=want}
    const t=s?.t??pre
    if(s&&s.t>=C.dur&&dt>0&&!tail){
      const q=s.cranes.find(k=>k?.landed&&k.burst&&k.t+C.fly>=C.dur-.61)
      if(q)tail={landed:q.landed.clone(),burst:true,t:q.t,m:{cb:{h:q.m.cb.h}},clock:s.t}
    }else if(tail&&dt>0&&(s?.t>=C.dur||!s&&pre==null))tail.clock=s?.t??tail.clock+dt
    else tail=null
    if(t==null||s&&!s.active||tail){
      mesh.visible=false;rim(null,0)
      if(ink){
        const x=tail?tail.clock-tail.t-C.fly:9
        if(tail&&x<1.6){
          land.copy(tail.landed);land.y-=tail.m.cb.h||.6;hitAt.copy(tail.landed);hitAt.y+=.5
          ink.begin(p,tail.clock,dt,!((globalThis.__gameTime?.hour??12)<6||(globalThis.__gameTime?.hour??12)>19));ink.burst('tail'+tail.t,hitAt,land,x,C.burstR);ink.end()
        }else{ink.hide();tail=null}
        return
      }
      if(tail&&tail.clock<C.dur+.6){
        foil.strike(tail,tail.clock-tail.t-C.fly,C)
        foil.finish((tail.clock-C.dur)/.6)
        g.setDrawRange(0,0);mesh.visible=mesh.children[0].visible
      }else tail=null
      return
    }
    const hour=globalThis.__gameTime?.hour
    const day=Number.isFinite(hour)?1-nightness(hour):0
    for(let i=0;i<2;i++)colors[1+i].copy(folds[i]).lerp(folds[i+2],day)
    rim(actor,t,p,yaw)
    if(ink){paint(p,yaw,s,t,dt,day);return}
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    if(t<.52){
      origin.set(p.x+sin*.68,p.y+.96+ease((t+.25)/.27)*.39,p.z+cos*.68)
      const facing=yaw+Math.PI+.59-.34*ease((t+.23)/.46),dx=Math.sin(facing),dz=Math.cos(facing)
      const size=.68*ease((t+.25)/.09)*(1-ease((t+.21)/.09))
      stamp('paper',origin,size,facing,-.18,0)
      const open=ease((t+.12)/.24)*2.96
      point.copy(origin);point.y+=size*.295;point.x-=size*.054*dx;point.z-=size*.054*dz
      stamp('lid',point,size,facing,-.18-open,0)
      point.copy(origin);point.y+=size*.02;point.x+=size*.067*dx;point.z+=size*.067*dz
      stamp('seal',point,size*(1-ease((t+.15)/.08)),facing,-.18,0)
    }
    if(t<.8){
      point.set(p.x+sin*.68,p.y+1.35,p.z+cos*.68)
      foil.rite(p,point,t,day)
    }
    else foil.rite(p,p,t,day)
    if(s){
      foil.marks(s,C)
      // 落點上方是有厚度的信封，封口與火漆沿實際信紙局部座標翻轉。
      for(const k of s.cranes){
        if(!k?.burst||!k.landed)continue
        const dt=t-k.t-C.fly
        if(dt<0||dt>.194)continue
        const size=1.38*(1-ease((dt-.12)/.074)),u=ease(dt/.094)
        const y=yaw+Math.PI-1.31+1.14*u,x=-.15-.21*u,r=.24-.48*u
        origin.copy(k.landed);origin.y+=.99+.1*u
        stamp('paper',origin,size,y,x,r)
        point.set(0,.30,-.014).applyMatrix4(m).multiplyScalar(size).add(origin)
        stamp('lid',point,size,y,x-(1-u)*1.78,r)
        m.makeRotationFromEuler(rot.set(x,y,r,'YXZ'))
        point.set(0,.01,.076).applyMatrix4(m).multiplyScalar(size).add(origin)
        stamp('seal',point,size*(.64+.54*u),y,x,r)
        foil.glow(point,.158,.158,foil.gold,.55*ease((dt-.075)/.04))
      }
    }
    if(s)for(let i=0;i<C.cranes;i++){
      const k=s.cranes[i]?.t<=t+1e-9?s.cranes[i]:null
      if(k&&!k.done&&(k.m.cb.st==='dead'||k.gen!==k.m.net?.gen))continue
      if(k?.done){
        continue
      }
      if(!k&&t>=C.dur)continue
      const h=ease((t-i*.031)/.24)
      if(!h)continue
      let a=angle(i,t)+(i%2?-1:1)*Math.PI/2,tilt=.04,scale=.58
      if(k){
        // 留拍和收翼都在原飛行窗內，命中仍由規則決定。
        const u=clamp(((t-k.t)/C.fly-.18)/.82),end=k.m.g.position,y=end.y+(k.m.cb.h||.6)
        point.set(k.sx,k.sy,k.sz).lerp(end,u);point.y+=u*(y-end.y)+Math.sin(u*Math.PI)*.81
        const flown=s.cranes.filter(q=>q?.landed&&(k.key!=null?q.key===k.key:q.m===k.m&&q.gen===k.gen)).length
        if(flown%C.burstEvery===C.burstEvery-1){
          rootEdge.copy(end);rootEdge.y=y+.99
          foil.gather(rootEdge,u)
        }
        scale*=1+.82*ease(u/.44)
        a=Math.atan2(end.x-k.sx,end.z-k.sz)
        tilt=-Math.atan2(y-k.sy+2.54*Math.cos(u*Math.PI),Math.hypot(end.x-k.sx,end.z-k.sz))
      }else{
        orbit(i,t,p,point)
        if(h<1){point.lerp(origin,1-h);point.y+=.46*Math.sin(h*Math.PI)}
        scale*=h*(1-ease((t-C.dur+.2)/.2))
      }
      // 以軌跡回推尾光，長度不依螢幕格率。離手後沿同一拋物弧。
      const u=k?clamp(((t-k.t)/C.fly-.18)/.82):0
      for(let j=0;j<path.length;j++){
        const back=1-j/(path.length-1)
        const q=path[j]
        if(k){
          const r=Math.max(0,u-.86*back)
          q.set(k.sx,k.sy,k.sz).lerp(k.m.g.position,r)
          q.y+=r*(k.m.cb.h||.6)+Math.sin(r*Math.PI)*.81
        }else{
          orbit(i,t-.6*back,p,q)
          if(h<1)q.lerp(origin,1-h).y+=.46*Math.sin(h*Math.PI)
        }
      }
      foil.trail(path,k?ease(u/.23):h,!!k)
      if(k&&u>.15){
        const tail=path[path.length-5]
        foil.glow(point,.24,.24,foil.sun,.15)
        foil.edge(tail,point)
      }
      foil.glow(point,k?.45:.33,k?.35:.21,foil.gold,k?.21:.12)

      const roll=.16*Math.sin(t*4+i),wing=k?.25+.31*ease(u/.33):.39+.62*Math.sin(t*12+i*1.72)
      stamp('bird',point,scale,a,tilt,roll)
      for(const side of [-1,1])stamp('wing',point,scale,a,tilt,roll,side,wing)
    }
    foil.finish(s?.cranes.some(k=>k?.burst&&k.landed&&k.t+C.fly>=C.dur-.61)?0:(t-C.dur+.17)/.17);g.setDrawRange(0,count);mesh.visible=!!count||mesh.children[0].visible
    if(count)pos.needsUpdate=col.needsUpdate=true
  }
  return {frame,launch,dispose(){ink?.dispose();rim(null,0);scene.remove(mesh);foil.dispose();g.dispose();material.dispose()}}
}

// 遠端只重播已發生的放飛。沒有目標資料時飛向送出的位置，絕不自行選怪或結算。
export function letterStart(){return Math.round(serverClock.now())}
export function flightPacket(k,localId){
  const p=k.m.g.position
  return [Math.round(p.x*100),Math.round((p.y+(k.m.cb.h||.6)-.6)*100),Math.round(p.z*100),
    k.m.net?.id??-1,k.gen??Math.max(0,localId??0),Math.round(k.t*1000),Math.round(k.sx*100),Math.round(k.sy*100),Math.round(k.sz*100)]
}
export function peerLetters(T,scene,C,peers,now=letterStart,view=null){
  const live=new Map(),seen=new WeakMap()
  function read(id,seq,k,value,mobs){
    const actor=peers()?.get(id)
    if(!actor?.g||!Number.isSafeInteger(seq)||seq<1)return
    const s=live.get(id)
    if(k===0){
      if(!Number.isSafeInteger(value)||value<0||seq<=(seen.get(actor)||0))return
      const t=value?Math.max(0,(now()-value)/1000):0
      if(t>=C.dur||value>now()+2000)return
      seen.set(actor,seq)
      s?.fx.dispose()
      live.set(id,{actor,seq,active:true,t,cranes:[],fx:letterFlock(T,scene,C,view)})
      return
    }
    if(!s||s.actor!==actor||seq!==s.seq)return
    if(k===-1&&value===0){s.fx.dispose();live.delete(id);return}
    if(Number.isInteger(k)&&k>C.cranes&&k<=2*C.cranes){
      const q=s.cranes[k-C.cranes-1]
      if(!q||q.done||q.m.net)return
      if(value===0){q.done=true;return}
      if(Array.isArray(value)&&value.length===3&&value.every(Number.isSafeInteger)){
        const to=new T.Vector3().fromArray(value).multiplyScalar(.01)
        if(to.distanceTo(actor.g.position)<=C.range+7)q.m.g.position.copy(to)
      }
      return
    }
    if(!Number.isInteger(k)||k<1||k>C.cranes||s.cranes[k-1])return
    if(!Array.isArray(value)||![3,9].includes(value.length)||!value.every(Number.isSafeInteger))return
    const end=new T.Vector3().fromArray(value).multiplyScalar(.01)
    if(end.distanceTo(actor.g.position)>C.range+7)return
    const [,,,index=-1,gen=0,ms]=value
    const t=ms==null?s.t:ms/1000
    if(index< -1||index>199||gen<0||t<0||t>=C.dur||t>s.t+1.5)return
    const shared=index>=0?mobs?.[index]:null
    const m=shared||{g:{position:end},cb:{h:.6}}
    const crane={i:k-1,t,m,gen:shared?gen:undefined,key:index+'/'+gen}
    if(value.length===9){
      const at=new T.Vector3().fromArray(value,6).multiplyScalar(.01)
      if(at.distanceTo(actor.g.position)>10)return
      crane.sx=at.x;crane.sy=at.y;crane.sz=at.z
    }else s.fx.launch(crane,actor.g.position)
    if(index>=0&&(!shared?.g||shared.net?.gen!==gen))crane.done=true
    s.cranes[k-1]=crane
  }
  function step(dt){
    for(const [id,s] of live){
      s.t+=dt
      if(s.t>=C.dur+(s.cranes.some(k=>k?.burst&&k.landed&&k.t+C.fly>=C.dur-.61)?.6:C.fly)||peers()?.get(id)!==s.actor||!s.actor.g?.visible||s.actor.anim?.n==='Death_A'){
        s.fx.dispose();live.delete(id);continue
      }
      for(const k of s.cranes){
        if(!k||k.done)continue
        if(k.m.cb.st==='dead'||k.m.net?.gen!==k.gen){k.done=true;continue}
        if(s.t+1e-9<k.t+C.fly)continue
        k.done=true
        k.landed=k.m.g.position.clone();k.landed.y+=k.m.cb.h||.6
        k.burst=s.cranes.filter(q=>q?.landed&&q.key===k.key).length%C.burstEvery===0
      }
      s.fx.frame(s.actor.g.position,s.actor.f,s,null,s.actor.g,dt)
    }
  }
  return {read,step}
}
