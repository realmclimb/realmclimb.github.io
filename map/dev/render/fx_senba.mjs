import {serverClock} from '../game/gametime.mjs'
import {wristLimit} from '../animation/weapon_gs.mjs'
import {paper} from './letter_mesh.mjs'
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
function gild(T,parent){
  const g=new T.BufferGeometry(),N=12288
  const attr=n=>new T.BufferAttribute(new Float32Array(N*n),n).setUsage(T.DynamicDrawUsage)
  const pos=attr(3),col=attr(4),style=attr(4)
  g.setAttribute('position',pos);g.setAttribute('dye',col);g.setAttribute('brush',style)
  const mat=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,toneMapped:false,depthWrite:false,
    vertexShader:`attribute vec4 dye,brush; varying vec4 tint;varying vec2 v;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);p.xy+=brush.zw; if(dot(brush.zw,brush.zw)>0.)p.z+=min(.37,-p.z*.08);
      gl_Position=projectionMatrix*p;tint=dye;v=brush.xy;}`,
    fragmentShader:`varying vec4 tint;varying vec2 v;
      void main(){float f=max(0.,1.-dot(v,v));gl_FragColor=vec4(tint.rgb,tint.a*f*f);
      #include <encodings_fragment>
      }`})
  const mesh=new T.Mesh(g,mat)
  parent.add(mesh);mesh.frustumCulled=false;mesh.renderOrder=18
  const [sun,gold,ink,cream,rain,blue,red]=[0xfff6c5,0xff9118,0x7c2d09,0xfffbee,0xdbfbff,0x4188ff,0xbf331d].map(k=>new T.Color(k))
  const pool=Array.from({length:128},()=>new T.Vector3())
  let j=0,n=0
  const off=(p,x,y,z)=>pool[j++%pool.length].set(p.x+x,p.y+y,p.z+z)
  const polar=(p,a,r,y)=>off(p,Math.sin(a)*r,y,Math.cos(a)*r)
  function put(p,c,k,x=0,y=0,w=0,h=0){
    pos.setXYZ(n,p.x,p.y,p.z);col.setXYZW(n,c.r,c.g,c.b,k);style.setXYZW(n++,x,y,w,h)
  }
  const corners=[[-1,-1],[-1,1],[1,1],[1,1],[1,-1],[-1,-1]]
  function glow(p,w,h,c,k,ground=false){
    for(const [x,y] of corners) put(ground?off(p,x*w,0,y*h):p,c,k,x,y,ground?0:x*w,ground?0:y*h)
  }
  function beam(p,q,w,b,c,k,e=k){
    const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,r=Math.hypot(dx,dz)
    const h=r>.001?-dy/(r*Math.hypot(r,dy)):0
    const x=r>.001?dx*h:1,y=r>.001?r/Math.hypot(r,dy):0,z=dz*h
    const a=off(p,x*w,y*w,z*w),d=off(p,-x*w,-y*w,-z*w),l=off(q,x*b,y*b,z*b),u=off(q,-x*b,-y*b,-z*b)
    put(a,c,k,0,-1);put(d,c,k,0,1);put(l,c,e,0,-1);put(d,c,k,0,1);put(u,c,e,0,1);put(l,c,e,0,-1)
  }
  function edge(l,r){beam(l,r,.034,.017,ink,.96)}
  function trail(path,k,fire){
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],u=i/(path.length-1),r=u*(fire?.29:.144)
      beam(a,b,r*1.26,r*1.35,ink,k*u*.88)
      beam(a,b,r*.85,r*.9,gold,k*u*.95)
      beam(a,b,r*.19,r*.24,sun,k*u*.92)
    }
  }
  function leaf(p,a,r,k){
    const l=polar(p,a,-r,-r*.6),b=polar(p,a,r,r*.37),c=off(l,0,r*.91,0),d=off(b,0,-r*.97,0)
    put(l,cream,k);put(c,gold,k);put(b,cream,k);put(l,sun,k);put(b,cream,k);put(d,gold,k)
  }
  // 一長一短、偏鋒與飛白，無字型與可辨讀文字。平放或立起的筆跡。
  function glyph(p,a,r,k,flat,seed){
    const dx=Math.cos(a)*r,dz=-Math.sin(a)*r
    const at=(x,y)=>off(p,x*dx-(flat?y*dz:0),flat?0:y*r,x*dz+(flat?y*dx:0))
    for(let i=0;i<3;i++){
      const x=Math.sin(seed*11+i*13)*.49,y=(1-i)*.47
      const v=at(x-.62,y-.23),u=at(x+.29,y+.31),q=at(x+.08,y-.12)
      for(const [b,c,w,h] of [[v,u,.31,.12],[u,q,.14,.024]]){
        const o=off(b,dx*w,flat?0:w*r,dz*w+(flat?w*r:0)),t=off(c,dx*h,flat?0:h*r,dz*h+(flat?h*r:0))
        put(b,ink,k);put(o,cream,k);put(c,gold,k);put(o,sun,k);put(t,gold,k);put(c,gold,k)
      }
    }
  }
  function halo(p,r,k,a,write=1,width=.096){
    for(let i=0;i<60*write;i++){
      const b=a+i*Math.PI/30,d=b+Math.PI/30
      const w=width+.025*Math.sin(i*.63)
      const l=polar(p,b,r,0),q=polar(p,d,r,0),h=polar(p,b,r-w,0),u=polar(p,d,r-w,0)
      put(l,sun,k);put(q,sun,k);put(h,ink,k*.88);put(h,ink,k*.88);put(q,sun,k);put(u,ink,k*.88)
    }
  }
  const base=new T.Vector3(),impact=new T.Vector3()
  function rite(p,o,t){
    const start=ease((t+.24)/.24),k=start*(1-ease((t-.44)/.93)),v=start*(1-ease((t-7.45)/.55))
    const floor=base.copy(p);floor.y+=.047
    glow(floor,2.12,2.12,gold,.26*v+.50*k,true)
    glow(off(p,0,1,0),.78,1.48,gold,.17*v)
    if(k>0){
      const r=2.91+.07*Math.sin(4*t),draw=ease((t+.24)/.65)
      halo(floor,r,k,t,draw,.14);halo(floor,r-.61,k,-t,draw,.09)
      for(let i=0;i<30;i++){
        const a=i*Math.PI/15+t*.64,w=ease(draw*30-i)
        if(w)glyph(polar(floor,a,r-.32,.004),a,.29,k*w,true,i)
        if(w)glyph(polar(floor,-a,r-.8,.006),-a,.135,k*w,true,i+4)
      }
      glow(off(o,0,.24,0),.84,.91,gold,k*.60)
      glow(off(o,0,.29,0),.39,.23,sun,k*.70)
      glow(off(p,0,1.57,0),.61,.48,gold,.55*k)
    }
    if(t<0)return
    for(let i=0;i<81;i++){
      const u=(i*.618+t*.71)%1,a=i*2.4+t*.43
      const b=polar(p,a,1.59+1.04*Math.sin(i*9),u*2.86),q=off(b,.067,.34+.27*Math.sin(i*17)**2,-.016)
      const f=v*Math.sin(u*Math.PI)
      beam(b,q,.009,.002,i%3?rain:blue,f*.54,0)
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
      glow(p,.64,.64,gold,bright);glow(p,.35,.35,cream,bright)
      for(let i=0;i<11;i++)leaf(polar(p,i*2.4,.14+time*(2.2+Math.sin(i)),time*(i%5-1)),i+time*8,.074,bright)
    }
    if(!q.burst||time<0||time>1.24)return
    const b=time-.12,x=Math.max(0,b),k=1-ease(x/1.1),f=1-ease(x/.44)
    const ground=base.copy(q.landed);ground.y+=.068-(q.m.cb.h||.6)
    if(b<0)return
    glow(p,2.15,2.2,gold,.77*f)
    glow(p,1.04,1.16,cream,1-ease(x/.23))
    const rise=ease(x/.14)
    glow(off(ground,0,rise*1.88,0),1.49,1+rise*2.7,gold,f*.83)
    glow(off(ground,0,rise*1.88,0),.72,1+rise*2.7,sun,f*.94)
    glow(ground,2.2,2.2,gold,k*.66,true)
    for(let i=0;i<12;i++){
      const a=i*2.4,tip=polar(p,a,(1.07+.92*Math.abs(Math.sin(i)))*rise,rise*(i%5-.62))
      beam(p,tip,.093,.007,sun,f,0)
      glow(tip,.125,.22,gold,f*.94)
    }
    const radius=C.burstR*(1-(1-clamp(x/.48))**3)
    const wave=1-ease((x-.34)/.28)
    if(wave&&radius>.24){
      halo(ground,radius,wave,x,1,.24)
      halo(ground,radius-.16,wave*.75,-x,1,.085)
      for(let i=0;i<34;i++)glow(polar(ground,i*Math.PI/17,radius-.17,.04),.48,.21,gold,.46*wave)
    }
    // 借用同一副摺面向上展翼，色彩隨光柱一起退。
    if(x<.66){
      const h=ease(x/.31),a=off(p,0,.32+1.73*h,0)
      const scale=1.31*rise,wing=.02+.93*h
      for(const side of [1,-1]){
        for(const face of paper.wing)for(let i=0;i<9;i+=3){
          const u=face[i]*scale
          put(off(a,face[i+2]*scale,u*Math.sin(wing)+face[i+1]*scale,side*u*Math.cos(wing)),i?sun:gold,.88*(1-ease((x-.25)/.41)))
        }
      }
      for(const face of paper.bird)for(let i=0;i<9;i+=3)
        put(off(a,face[i+2]*scale,face[i+1]*scale,face[i]*scale),face[9]===0?cream:gold,1-ease((x-.25)/.41))
    }
    for(let i=0;i<34;i++){
      const a=i*2.4,r=.9+.29*(i%3)
      glyph(polar(ground,a,r,.003),a,.34,k,true,i)
      const pos=polar(p,a+x*.52,.15+(1.45+.6*(i%4))*ease(x/.68),x*(3.7+(i%6)*.55-6*x))
      leaf(pos,a+5*x,.128+.053*Math.cos(i),k)
      if(i%2)glyph(off(pos,.13,.18,0),a+x,.13,k,false,i)
      glow(pos,.16,.2,gold,.48*k)
    }
  }
  function marks(s,C){
    for(const k of s.cranes){
      if(!k?.landed)continue
      const t=s.t-k.t-C.fly
      if(t<0)continue
      if(t<1.24)strike(k,t,C)
      if(k.burst||k.m.cb.st==='dead'||k.m.net?.gen!==k.gen)continue
      const same=q=>q?.landed&&(k.key!=null?q.key===k.key:q.m===k.m&&q.gen===k.gen)
      let num=0,next=null
      for(const q of s.cranes)if(same(q)){if(q.i<k.i)num=q.burst?0:num+1;else if(q.burst){next=q;break}}
      const age=next?s.t-next.t-C.fly:-1
      if(age>.14)continue
      // 以目標為錨，三筆錯開高度。面向鏡頭，側面也讀得出累積了幾枚。
      const p=off(k.m.g.position,0,(k.m.cb.h||.6)+.83,0)
      const c=(1-ease(age/.11))*ease((t+.04)/.14)
      const x=(num-1)*.48,y=(num===1?.23:0)+.047*Math.sin(t*6)
      const brush=(a,b,u,v,w,color,opacity)=>{
        const dot=(dx,dy,col)=>put(p,col,opacity,0,0,x+dx,y+dy)
        dot(a,b,color);dot(a+w,b+w,color);dot(u,v,sun)
        dot(u,v,sun);dot(a+w,b+w,color);dot(u+w*.23,v+w*.31,color)
      }
      for(const [a,b] of corners)put(p,ink,c*.94,a,b,x+a*.315,y+b*.338)
      for(const [a,b] of corners)put(p,gold,c*.69,a,b,x+a*.25,y+b*.273)
      const bend=.052*Math.cos(k.i*7)
      brush(-.14,-.013,.093,.14+bend,.062,cream,c)
      brush(.075,.137,-.055,-.17,.068,sun,c)
      brush(-.024,-.145,.136,-.071+bend,.044,cream,c)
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
  function finish(){
    mesh.visible=n>0;g.setDrawRange(0,n)
    if(n)for(const a of [pos,col,style]){a.updateRange.count=n*a.itemSize;a.needsUpdate=true}
    n=0
  }
  return {edge,rite,glow,trail,gather,marks,finish,sun,gold,dispose(){g.dispose();mat.dispose()}}
}

// 預烘的紙面同批畫，只有翼根和封口轉動。所有位置為場景公尺。
export function letterFlock(T,scene,C){
  const g=new T.BufferGeometry(),material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false})
  const N=3*(paper.paper.length+paper.seal.length+paper.lid.length+C.cranes*(paper.bird.length+2*paper.wing.length))
  const attr=()=>new T.BufferAttribute(new Float32Array(3*N),3).setUsage(T.DynamicDrawUsage)
  const pos=attr(),col=attr()
  g.setAttribute('position',pos);g.setAttribute('color',col)
  const mesh=new T.Mesh(g,material)
  mesh.name='senba-letter';mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)
  const foil=gild(T,mesh),path=Array.from({length:15},()=>new T.Vector3())
  const edge=new T.Color(0x9c4406)
  const colors=[0xfffdf4,0xe3aa62,0x87583b,0x4a212b,0xea3824,0x8f2533,0xae4706].map(k=>new T.Color(k))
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
  function orbit(i,t,p,out){
    const a=(i%2?-1:1)*t*1.7+i*Math.PI*2/C.cranes
    return out.set(p.x+Math.sin(a)*1.31,p.y+(i%2?2.33:1.02)+.19*Math.sin(t*3+i*1.51),p.z+Math.cos(a)*1.31)
  }
  function launch(k,p){
    orbit(k.i,k.t,p,point)
    k.sx=point.x;k.sy=point.y;k.sz=point.z
  }
  // 共用本人的蒙皮與骨架，背面外擴約一個像素，只描最外沿，不改原材質。
  let shell,source
  function rim(actor,t){
    const body=actor?.getObjectByName?.('Mesh_0')
    if(body!==source){
      if(shell){mesh.remove(shell);shell.material.dispose();shell=null}
      source=body
      if(body?.isSkinnedMesh){
        const mat=new T.MeshBasicMaterial({color:0xffcc62,side:T.BackSide,transparent:true,depthWrite:false,skinning:true})
        mat.onBeforeCompile=shader=>{
          shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
            #include <project_vertex>
            vec4 n0=bindMatrix*vec4(normal,0.);
            vec3 normalW=normalMatrix*(bindMatrixInverse*((boneMatX*n0)*skinWeight.x+(boneMatY*n0)*skinWeight.y+(boneMatZ*n0)*skinWeight.z+(boneMatW*n0)*skinWeight.w)).xyz;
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
      shell.visible=source.visible&&t>=0
      shell.material.opacity=.61*ease(t/.23)*(1-ease((t-C.dur+.38)/.38))
    }
  }
  function frame(p,yaw,s,pre,actor){
    count=0
    const t=s?.t??pre
    if(t==null||s&&!s.active){mesh.visible=false;rim(null,0);return}
    rim(actor,t)
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    if(t<.52){
      origin.set(p.x+sin*.68,p.y+.96+ease((t+.25)/.27)*.39,p.z+cos*.68)
      const facing=yaw+Math.PI+.59-.34*ease((t+.23)/.46),dx=Math.sin(facing),dz=Math.cos(facing)
      const size=.75*ease((t+.25)/.12)*(1-ease((t-.28)/.24))
      stamp('paper',origin,size,facing,-.18,0)
      const open=ease((t+.12)/.24)*2.96
      point.copy(origin);point.y+=size*.295;point.x-=size*.054*dx;point.z-=size*.054*dz
      stamp('lid',point,size,facing,-.18-open,0)
      point.copy(origin);point.y+=size*.02;point.x+=size*.067*dx;point.z+=size*.067*dz
      stamp('seal',point,size*(1-ease((t+.15)/.08)),facing,-.18,0)
    }
    if(t<.8){
      point.set(p.x+sin*.68,p.y+1.35,p.z+cos*.68)
      foil.rite(p,point,t)
    }
    else foil.rite(p,p,t)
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
      let a=(i%2?-1:1)*t*1.7+i*Math.PI*2/C.cranes+(i%2?-1:1)*Math.PI/2,tilt=.04,scale=.482
      if(k){
        // 留拍和收翼都在原飛行窗內，命中仍由規則決定。
        const u=clamp(((t-k.t)/C.fly-.18)/.82),end=k.m.g.position,y=end.y+(k.m.cb.h||.6)
        point.set(k.sx,k.sy,k.sz).lerp(end,u);point.y+=u*(y-end.y)+Math.sin(u*Math.PI)*.81
        const flown=s.cranes.filter(q=>q?.landed&&(k.key!=null?q.key===k.key:q.m===k.m&&q.gen===k.gen)).length
        if(flown%C.burstEvery===C.burstEvery-1){
          rootEdge.copy(end);rootEdge.y=y+.99
          foil.gather(rootEdge,u)
        }
        scale*=1-.86*ease(u/.61)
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
          orbit(i,t-.71*back,p,q)
          if(h<1)q.lerp(origin,1-h).y+=.46*Math.sin(h*Math.PI)
        }
      }
      foil.trail(path,k?ease(u/.23):h,!!k)
      if(k&&u>.15){
        const tail=path[path.length-5]
        foil.glow(point,.24,.24,foil.sun,.97)
        foil.edge(tail,point)
      }
      foil.glow(point,k?.45:.33,k?.35:.21,foil.gold,k?.66:.42)
      if(k)foil.glow(point,.18,.15,foil.sun,.93)
      const roll=.16*Math.sin(t*4+i),wing=k?.25+1.16*ease(u/.33):.39+.62*Math.sin(t*12+i*1.72)
      stamp('bird',point,scale,a,tilt,roll)
      for(const side of [-1,1])stamp('wing',point,scale,a,tilt,roll,side,wing)
    }
    foil.finish();g.setDrawRange(0,count);mesh.visible=!!count||mesh.children[0].visible
    if(count)pos.needsUpdate=col.needsUpdate=true
  }
  return {frame,launch,dispose(){rim(null,0);scene.remove(mesh);foil.dispose();g.dispose();material.dispose()}}
}

// 遠端只重播已發生的放飛。沒有目標資料時飛向送出的位置，絕不自行選怪或結算。
export function letterStart(){return Math.round(serverClock.now())}
export function flightPacket(k,localId){
  const p=k.m.g.position
  return [Math.round(p.x*100),Math.round((p.y+(k.m.cb.h||.6)-.6)*100),Math.round(p.z*100),
    k.m.net?.id??-1,k.gen??Math.max(0,localId??0),Math.round(k.t*1000),Math.round(k.sx*100),Math.round(k.sy*100),Math.round(k.sz*100)]
}
export function peerLetters(T,scene,C,peers,now=letterStart){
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
      live.set(id,{actor,seq,active:true,t,cranes:[],fx:letterFlock(T,scene,C)})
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
      if(s.t>=C.dur+C.fly||peers()?.get(id)!==s.actor||!s.actor.g?.visible||s.actor.anim?.n==='Death_A'){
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
      s.fx.frame(s.actor.g.position,s.actor.f,s,null,s.actor.g)
    }
  }
  return {read,step}
}
