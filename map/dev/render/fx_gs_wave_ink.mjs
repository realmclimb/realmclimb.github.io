import {inkAtlas,inkGLSL} from './fx_ink020.mjs'

// 石板碎塊的頂面比底面窄，五側各有不同的切角。顏色是頂點線性色。
function chip({polar,band,vertex},p,r,angle,alpha,moon){
  const dark=moon>.5?0x110e0e:0x211815,mid=moon>.5?0x241c19:0x4e392d
  const lit=moon>.5?0x48352c:0x926c4a,cap=moon>.5?0x644937:0xb78f66
  const top=polar(p,r*.14,angle,r*.63),bottom=polar(p,r*.09,angle+3,-r*.54)
  let first,prev
  for(let i=0;i<=5;i++){
    const a=angle+i*Math.PI*.4
    const w=r*(1+.19*Math.cos(i*5+angle))
    const q=i===5?first:{
      hi:polar(top,w*.85,a,r*.23*Math.sin(a)),
      lo:polar(bottom,w,a+.12)
    }
    if(prev){
      const face=Math.sin(a+.5)>.35?lit:Math.cos(a)<0?dark:mid
      band(prev.hi,q.hi,q.lo,prev.lo,face,alpha)
      vertex(top,cap,alpha);vertex(prev.hi,cap,alpha);vertex(q.hi,cap,alpha)
      vertex(bottom,dark,alpha);vertex(prev.lo,dark,alpha);vertex(q.lo,dark,alpha)
    }else first=q
    prev=q
  }
}


// 超高、極致。所有風筆、溝壁和碎石共用一個透明批次。
const vs=`
attribute vec3 mark;
attribute vec4 dye;
varying vec3 uvw;
varying vec4 col;
void main(){
  uvw=mark;col=dye;
  vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
  if(mark.z < -2.5 && p.w>0.) p=vec4(mark.xy*2.-1.,-.98,1.);
  gl_Position=p;
}`
const fs=inkGLSL+`
varying vec3 uvw;
varying vec4 col;
void main(){
  vec4 q=col;
  vec2 p=uvw.xy*2.-1.;
  if(uvw.z>=0.){
    vec2 uv=vec2(pow(clamp(uvw.x,0.,1.),1.45),uvw.y);
    vec4 s=inkLong(uv,uvw.z);
    vec4 b=inkTone(s,vec3(.96,1.,1.),vec3(.024,.64,1.),vec3(.003,.058,.24));
    q.rgb*=b.rgb;
    q.a*=b.a;
  }else if(uvw.z< -2.5){
    q.a*=.54+.46*smoothstep(.16,1.1,length(p));
  }else if(uvw.z> -1.5){
    q.a*=pow(max(0.,1.-dot(p,p)),2.7);
  }
  gl_FragColor=q;
  #include <encodings_fragment>
}`
const sat=x=>Math.max(0,Math.min(1,x))
const ease=x=>sat(x)**2*(3-2*sat(x))
const white=0xffffff,sky=0x31cfff,blue=0x0974d8,ice=0xa2efff
const noise=i=>Math.sin(i*7.21+1.7)*Math.cos(i*18.93)

export function waveInk(base,T,scene,{camera,height,night,who,tier,sound=()=>{},shake=()=>{}}){
  const geo=new T.BufferGeometry(),capacity=12288
  function attr(name,size){
    const a=new T.BufferAttribute(new Float32Array(size*capacity),size).setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name,a);return a
  }
  const pos=attr('position',3),mark=attr('mark',3),dye=attr('dye',4),rgb=new T.Color()
  const mat=new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,uniforms:{ink:{value:inkAtlas(T)}},
    side:T.DoubleSide,depthWrite:false,transparent:true,toneMapped:false})
  const mesh=new T.Mesh(geo,mat)
  mesh.name='GS_WAVE';mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=17
  scene.add(mesh)
  const vec=()=>new T.Vector3(),pool=[],origin=vec(),forward=vec(),across=vec(),up=vec().set(0,1,0)
  const right=vec(),vertical=vec(),eye=vec(),strike=vec()
  const pulse={at:vec(),col:new T.Color(sky),far:4,k:0}
  const gust={from:vec(),to:vec(),r:1.18,k:0}
  let used=0,count=0,cast,shot,clock,depth,hold,beat,moon,power,primed
  function V(){return pool[used++]??(pool[used-1]=vec())}
  const add=(p,v,k)=>V().copy(p).addScaledVector(v,k)
  const polar=(p,r,a,y=0)=>V().set(p.x+r*Math.sin(a),p.y+y,p.z+r*Math.cos(a))
  const screen=(p,x,y)=>add(p,right,x).addScaledVector(vertical,y)
  const path=(d,x=0,h=0)=>add(origin,forward,d).addScaledVector(across,x).addScaledVector(up,h)
  function floor(d,x=0,h=.05){
    const p=path(d,x);p.y=(height?.(p.x,p.z)??origin.y)+h;return p
  }
  function vertex(p,c,k,u=0,v=0,id=-2){
    if(count>=capacity)return
    rgb.setHex(c);pos.setXYZ(count,p.x,p.y,p.z)
    mark.setXYZ(count,u,v,id);dye.setXYZW(count++,rgb.r,rgb.g,rgb.b,sat(k))
  }
  function band(a,b,c,d,color,k,id=-2,u=0,v=1){
    if(k<=0||count+6>capacity)return
    vertex(a,color,k,u,0,id);vertex(b,color,k,u,1,id);vertex(c,color,k,v,1,id)
    vertex(c,color,k,v,1,id);vertex(d,color,k,v,0,id);vertex(a,color,k,u,0,id)
  }
  const stones={polar,band,vertex}
  function glow(p,w,h,c,k,ground=false){
    if(k<=0)return
    const q=(a,b)=>ground?add(p,across,a*w).addScaledVector(forward,b*h):screen(p,a*w,b*h)
    band(q(-1,1),q(-1,-1),q(1,-1),q(1,1),c,k,-1)
  }
  // 用相鄰取樣的切向量展開筆寬；即使從近正面看也保留弧刃輪廓。
  function brush(curve,width,k,row=2,n=28,color=white,bias=0){
    if(k<=0)return
    let a,b,prev=curve(0),p=prev
    const tangent=V(),normal=V()
    for(let i=0;i<=n;i++){
      const u=i/n,next=i===n?p:curve((i+1)/n)
      normal.crossVectors(tangent.subVectors(next,prev),eye).normalize()
      const w=width*Math.sin(Math.PI*u)**.56
      const l=add(p,normal,w*(1+bias)),r=add(p,normal,w*(bias-1))
      if(i)band(a,b,r,l,color,k,row,(i-1)/n,u)
      a=l;b=r;prev=p;p=next
    }
  }
  function leaf(p,a,size,k){
    const tip=polar(p,size,a,size*.5),tail=polar(p,-size,a,-size*.35)
    band(tip,polar(p,size*.41,a+1.57),tail,p,0x86a640,k)
    band(tip,p,tail,polar(p,size*.47,a-1.57,size*.26),0x445524,k)
  }
  function wind(t,k,release){
    const f=k*power*(1-ease(release/.28)),spin=t*5.6
    glow(floor(0),2.78,2.78,0x15172b,.78*f,true)
    glow(floor(0),1.94,1.94,blue,.56*f,true)
    for(let i=0;i<7;i++){
      const a=i*2.4+spin
      brush(u=>{
        const r=(2.08-.94*u+.12*Math.sin(a))*(.8+.2*k)+release*2
        return polar(origin,r,a-u*3.6,.1+.065*i+u*u*(.24+i*.32))
      },i%3?.052:.14,f*(i%3?.84:.39),i%4)
      leaf(polar(origin,1.69+.33*Math.sin(a),a,.18+.33*(1+Math.cos(a))),a*2,.092,f)
    }
  }
  function charge(c,b){
    const t=c.t,k=ease(t/c.S.charge),flash=t>=c.S.charge?Math.exp(-27*(t-c.S.charge)):0
    wind(t,Math.min(1,t*5),0)
    if(!b||!b.root||!b.tip)return
    const v=V().subVectors(b.tip,b.root),n=V().crossVectors(v,eye).normalize()
    for(let i=-2;i<=2;i++){
      const a=i*1.26+11*t
      brush(u=>add(b.tip,v,.16+.12*k-1.34*u).addScaledVector(n,i*.18*u*Math.sin(a+u*4)),
        i?.077:.23,(i?.69:1)*power*sat(t*6),i+2===4?1:i+2,20)
    }
    glow(b.tip,.87,.87,sky,(.52*k+.45*flash)*power)
    glow(b.tip,.22+.61*flash,.22+.61*flash,white,(.67*k+flash)*power)
    pulse.at.lerpVectors(b.root,b.tip,.55);pulse.k=(k*2+flash*5)*power
  }
  // 沿實際射線鋪設。靠近起點的溝先冷卻，未到達之處不預畫。
  function trench(d,t,G){
    let last
    for(let i=0;i<=72;i++){
      const z=i*G.range/72
      if(z>d)break
      const age=Math.max(0,t-z/G.speed)
      const fade=1-ease((age-.59)/.49)
      const heat=1-ease((age-.11)/.84)
      const k=fade*sat((d-z)*3.7)*sat(z*1.7)
      const w=(.138+.067*noise(i))*k,x=.049*noise(i+17)
      const q={l:floor(z,x-w),r:floor(z,x+w),m:floor(z,x),g:floor(z,x+.37*w)}
      if(last&&Math.abs(q.m.y-last.m.y)<.38){
        band(last.l,last.r,q.r,q.l,0x100e12,.85*fade)
        band(last.m,last.g,q.g,q.m,ice,heat*power)
        band(last.r,last.g,q.g,q.r,blue,.58*heat*power)
        if(i%6===2){
          const a=i%12===2?1:-1,v=floor(z+.14,a*.32),end=floor(z+.41,a*.49)
          band(q.m,last.m,v,v,0x251d1c,.55*k)
          band(v,floor(z+.16,a*.32),end,end,0x251d1c,.68*k)
        }
      }
      last=q
      if(!k||i%2)continue
      glow(q.m,.64,.42,sky,.35*heat*k*power,true)
      const f=sat(age/(.47+.1*noise(i))),side=i%4?1:-1
      const r=(.14+f*(1.08+.48*noise(i+3)))*side
      const stone=floor(z,r,.055+4*f*(1-f)*(.46+.31*noise(i+6)))
      chip(stones,stone,(.088+.047*noise(i+5))*k,i*2.4+f*5,k,moon)
      const dust=floor(z,r*1.14,.12+.19*f)
      glow(dust,.43+.58*f,.25+.28*f,0xe7d2b3,.42*(1-f)*k*power)
    }
  }
  function crescent(d,G,k){
    // 下端掠地，頂端後掠。筆面分成三股，另有順著飛行方向剝落的飛白。
    const w=G.w,span=Math.min(1,d/1.6)
    const edge=(u,lag=0,x=0)=>path(d-span*w*(.68+1.32*u-1.08*Math.sin(Math.PI*u)+lag),x,w*(2.35*u+.022))
    const nearHit=beat>=0&&beat<.25
    function behind(p){
      if(nearHit)p.addScaledVector(eye,-1.14*(1-ease((beat-.055)/.195)))
      return p
    }
    const pt=(u,lag,x)=>behind(edge(u,lag,x))
    glow(pt(.43,.04),1.25,2.1,blue,.52*k)
    brush(u=>pt(u,.32,.12),.71*w,k*.53,3,46)
    brush(u=>pt(u,.08,0),.44*w,k,2,50)
    brush(u=>pt(u,-.045,-.045),.22*w,k,0,46)
    for(let i=0;i<(tier===4?15:10);i++){
      const a=.025+.69*((i*17)%29)/29,l=.65+.92*Math.abs(noise(i+4))
      brush(u=>pt(a+u*(.98-a)*(.38+.4*Math.abs(noise(i))),u*l,.18*noise(i+7)),
        .055+.048*Math.abs(noise(i+5)),k*.78,i%4,14)
    }
    for(let i=0;i<6;i++){
      const a=i*2.4+clock*14
      brush(u=>{
        const phi=a+u*3.6,r=(.86+.28*Math.cos(a))*(1-u*.57)
        return behind(path(d-u*Math.min(4.7,d)-.31,r*Math.cos(phi),1.05+r*Math.sin(phi)))
      },i%2?.042:.105,k*(i%2?.82:.45),i%4,25,0xc9edff)
    }
    const foot=floor(d-.62*span*w)
    glow(foot,1.75,1.45,sky,k*.85,true)
    glow(foot,.71,.53,white,k)
    for(let i=0;i<10;i++){
      const a=i*2.4
      glow(add(foot,across,1.1*Math.sin(a)).addScaledVector(forward,-.58+.51*Math.cos(a)),.68,.33,0xffebcd,k*.44)
    }
  }
  function impact(){
    const f=(1-ease((beat-.044)/.26))*power
    const back=add(strike,eye,-1.24),front=add(strike,eye,.74)
    if(!who)band(strike,strike,strike,strike,0x08152c,.49*(1-ease((beat-.046)/.13)),-3)
    glow(back,3.2,1.64,blue,.65*f)
    for(let i=0;i<18;i++){
      const a=i*2.4,r=(1.23+2.32*Math.abs(noise(i+41)))*(.81+.44*ease(beat/.14))
      const x=Math.cos(a)*r,y=Math.sin(a)*r*.63
      brush(u=>screen(back,x*(1-u*.95),y*(1-u*.95)-.15*Math.sin(Math.PI*u)),
        .04+.1*Math.abs(noise(i)),f,i%4,10)
    }
    const cross=1-ease((beat-.05)/.12)
    for(const sign of [-1,1]){
      const axis=u=>screen(front,(u-.5)*2.32,(u-.5)*sign*2.02)
      brush(axis,.13,cross*power,1,22)
      brush(u=>axis(1-u),.053,cross,2,22)
    }
    glow(front,.46,.46,white,.9*cross)
    glow(front,.18,.18,white,cross)
    pulse.at.copy(strike).addScaledVector(eye,.74);pulse.k=2.1*f
  }
  function clear(){
    cast=shot=null;clock=depth=hold=0;beat=-1;primed=mesh.visible=false;gust.k=pulse.k=0
    geo.setDrawRange(0,0)
  }
  clear()
  const fx=Object.create(base)
  Object.defineProperties(fx,{
    live:{get:()=>!!(primed||cast||shot||base.live)},
    blast:{get:()=>gust.k>0?gust:base.blast},
    lamp:{get:()=>pulse.k>0?pulse:base.lamp}
  })
  return Object.assign(fx,{
    supports:id=>id==='gsWave'||base.supports(id),
    warm(rocks){
      base.warm(rocks)
      if(rocks&&!base.gone&&!cast&&!shot)primed=mesh.visible=true
    },
    cue(name,c,q,at,yaw){
      if(c?.id!=='gsWave')return base.cue(name,c,q,at,yaw)
      if(base.gone)return false
      if(name==='start'){
        clear();cast=c;origin.copy(at);forward.set(Math.sin(yaw),0,Math.cos(yaw))
        across.set(forward.z,0,-forward.x)
        moon=night?.()||0;power=(1-.26*moon)*(who?.6:1)
      }
      if(cast!==c)return false
      if(name==='full')sound('cut',.45,1.4)
      if(name==='shot'){
        shot={c,q};origin.copy(at)
        const a=q?Math.PI-q.dir:yaw
        forward.set(Math.sin(a),0,Math.cos(a));across.set(forward.z,0,-forward.x)
        sound('cut',1,.68);shake(.09,forward.x,forward.z)
      }
      if(name==='end')cast=null
      return true
    },
    waveContact(m){
      if(!shot||beat>=0&&beat<.055)return
      strike.set(m.X-600,(m.g?.position.y??origin.y)+.86,550-m.Y)
      const G=shot.c.S.shape
      // 命中在判定外緣發生，把彎曲的筆芯移到受擊點。只凍結畫面，不停射線。
      hold=Math.max(depth,Math.min(G.range,V().subVectors(strike,origin).dot(forward)+G.w*.23))
      beat=0
    },
    update(dt,blades,at,yaw){
      base.update(dt,blades,at,yaw)
      if(primed){primed=false;return}
      if(!cast&&!shot){mesh.visible=false;return}
      count=used=pulse.k=gust.k=0
      const cam=typeof camera==='function'?camera():camera
      right.set(1,0,0);vertical.set(0,1,0);eye.set(0,0,1)
      if(cam)for(const v of [right,vertical,eye])v.applyQuaternion(cam.quaternion)
      if(!shot)charge(cast,blades?.[0])
      else{
        const {c,q}=shot,G=c.S.shape
        const d=Math.min(G.range,Math.max(0,q?q.d:(c.t-c.time.at)*G.speed))
        clock=Math.max(clock,d/G.speed)
        const actual=beat<0?d:hold+Math.max(0,d-hold)*ease((beat-.055)/.093)
        depth=Math.max(depth,actual)
        if(clock<.28)wind(c.S.charge,1,clock)
        const end=q?.over||d>=G.range
        const k=1-ease((depth-G.range+.88)/.88)
        if(!end||beat>=0&&beat<.095){
          crescent(depth,G,power*Math.max(k,beat>=0?.7:0))
          gust.to.copy(floor(depth));gust.from.copy(floor(Math.max(0,depth-1.8)));gust.k=k
          pulse.at.copy(path(depth,0,.76));pulse.k=k*2.4*power
        }
        trench(depth,clock,G)
        if(beat>=0){
          if(beat<.31)impact()
          beat+=dt
        }
        clock+=dt
        if(end&&clock>d/G.speed+1.12){clear();return}
      }
      mesh.visible=count>0;geo.setDrawRange(0,count)
      for(const a of [pos,mark,dye]){
        if(a.addUpdateRange){a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize)}
        else a.updateRange.count=count*a.itemSize
        a.needsUpdate=true
      }
    },
    interrupt(){cast=null;if(!shot)clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();scene.remove(mesh);geo.dispose();mat.dispose();base.dispose()}
  })
}
