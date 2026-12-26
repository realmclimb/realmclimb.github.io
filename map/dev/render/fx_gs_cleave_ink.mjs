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

// 地裂的兩岸共用折點，末端沿裂口縮窄。石片在弧刃經過時離地。
function rubble(B,s,t,front,moon){
  const {V,polar,band,vertex,tier,ground,ink}=B
  const heat=1-Math.min(1,Math.max(0,(t-.14)/.89))
  const {yaw,p}=s,N=30+6*tier,side=yaw+Math.PI/2
  const shade=moon>.5?[0x473c39,0x785949,0x977665]:[0x75584b,0xb99379,0xffdfae]
  const dry=Math.max(0,Math.min(1,(1.32-t)/.48))
  // 延用裂天劍的暗縫、內壁和窄綠芯。母縫兩端收尖，支縫從母縫內延伸。
  const noise=i=>Math.sin(i*13.7+3)*Math.sin(i*7.1+.4)
  function banks(m,b,w,a,i){
    const offset=x=>polar(m,x*w,b)
    return {l:offset(1+.52*noise(i+3)),h:offset(-.9-.61*noise(i+6)),m,
      g:offset((ink ? .52 : .23)+.15*noise(i+1)),a}
  }
  function join(q,r){
    if(!q||!(q.a||r.a)||Math.abs(q.m.y-r.m.y)>.38)return
    if(ink){
      band(q.l,q.h,r.h,r.l,0x160f0c,.81*q.a,0x160f0c,.81*r.a)
      band(q.l,r.l,r.m,q.m,0x029970,0,0x03c590,heat*.88*Math.min(q.a,r.a))
      band(q.h,r.h,r.g,q.g,0x016351,0,0x009a71,heat*.74*Math.min(q.a,r.a))
      band(q.m,q.g,r.g,r.m,0x73ffcb,heat*q.a,0x16daa0,heat*r.a)
      return
    }
    band(q.l,q.h,r.h,r.l,0x030201,q.a,0x030201,r.a)
    band(q.l,q.m,r.m,r.l,0x241004,.33*q.a,0x140902,.08*r.a)
    band(q.m,q.g,r.g,r.m,0x75ffd5,.94*q.a,0x12bc96,.9*r.a)
  }
  let prev
  for(let i=0;i<=N;i++){
    const u=2*i/N-1,k=Math.sqrt(1-u*u),x=u*3.85
    const d=3.04-.8*u*u+.116*Math.sin(i*17)+.067*Math.cos(i*9)
    const m=polar(p,d,yaw);m.x+=Math.sin(side)*x;m.z+=Math.cos(side)*x
    m.y=(ground?.(m.x,m.z)??p.y)+.047
    const a=dry*k*Math.max(0,Math.min(1,(front-Math.hypot(x,d))/.6))
    const w=(ink ? .5 : 1)*(.285+.079*noise(i))*a*(1-.45*Math.abs(u))
    const row=banks(m,yaw,w,Math.sqrt(a),i)
    join(prev,row)
    prev=row
    if(a&&i%6===3){
      let q=banks(m,(i%12===3?side:side-Math.PI),w*.45,a,i)
      for(let j=1;j<=4;j++){
        const b=yaw+(i%12===3?0:Math.PI)+.5*noise(i+j)
        const v=polar(q.m,k*(.255+.087*noise(i-j)),b)
        v.y=(ground?.(v.x,v.z)??p.y)+.047
        const r=banks(v,b+Math.PI/2,w*.62*(1-j/4)**1.35,a*(1-(j/4)**5),i+j)
        join(q,r);q=r
      }
    }
    if(!a||i%2&&!tier)continue
    const f=Math.min(1,Math.max(0,(t-.075-.04*u*u)/(.38+.13*Math.cos(i))))
    const b=Math.sin(Math.PI*f)
    const size=(.103+.046*Math.sin(i*4.16))*k*a
    const mid=polar(m,(i%2?-1:1)*(.14+.56*f)*k,yaw,b*(.42+.25*Math.sin(i*7)))
    mid.y+=(ground?.(mid.x,mid.z)??p.y)-m.y+.04
    const angle=3.7*i+f*4
    if(ink){
      if(i%3!==1)chip(B,mid,size*(.73+.19*noise(i)),angle,a,moon)
      continue
    }
    const top=polar(mid,size*.52,angle,size*(1.42+b)),base=polar(mid,size*.5,angle+3,-size*.6)
    let v=polar(mid,size,angle)
    for(let j=1;j<=4;j++){
      const z=polar(mid,size*(j%2?1.18:1),angle+j*Math.PI/2)
      const color=shade[j===1?2:1]
      vertex(top,color,a);vertex(v,color,a);vertex(z,color,a)
      vertex(v,shade[0],a);vertex(z,shade[0],a);vertex(base,shade[0],a)
      v=z
    }
  }
}
export function severPaint(B,s){
  if(B.ink)return paintSever(B,s)
  const {V,polar,band,tier,flash,light,streak,shake,sound}=B
  const {age:t,p,yaw,c}=s
  if(t<0)return true
  if(t>1.32)return false
  const {range,arc}=c.S.shape,n=36+12*tier,moon=s.moon??=B.night?.()||0
  if(s.first)sound?.('impact',.66,.89)
  if(s.seams?.length&&s.contact==null){
    s.contact=t
    shake?.(.22,Math.sin(yaw),Math.cos(yaw))
  }
  // 只讓光刃在命中時頓三格，戰鬥時鐘不變。
  const age=t-(s.contact==null?0:Math.min(.05,t-s.contact))
  const u=Math.min(1,age/.22),fade=Math.max(0,1-(Math.max(0,age-.14)/.34))**1.25
  const r=range-(range-2.52)*(1-u)**2
  const sea=0x02514e,jade=moon>.5?0x15d091:0x22ffae,ice=moon>.5?0xa9ffde:0xfaffed
  rubble(B,s,t,Math.max(4.36,r),moon)
  if(fade){
    // 以落刀的劍尖決定側偏，整道筆鋒由頭頂捲至落地點。
    const side=yaw+Math.PI/2, dx=Math.sin(side),dz=Math.cos(side)
    const offset=Math.max(-.38,Math.min(.38,(s.tip.x-p.x)*dx+(s.tip.z-p.z)*dz))
    const spot=polar(p,2.65,yaw,.068)
    const spread=(a,k)=>polar(spot,k,a,0)
    for(let j=0;j<32;j++){
      const a=j*Math.PI/16,b=a+Math.PI/16
      band(spot,spot,spread(a,5),spread(b,5),0x100b18,.93*fade,0x100b18,0)
      band(spot,spot,spread(a,2),spread(b,2),jade,.53*fade,sea,0)
    }
    let prev
    for(let i=0;i<=n;i++){
      const f=i/n,a=f*2.06-.49,k=Math.sin(Math.PI*f)**.66
      const d=1.42+1.74*Math.sin(a)+.46*u
      const y=.09+3.02*Math.cos(a)
      const x=offset-.26+.54*f
      const w=(.82+.046*Math.sin(i*1.65)+.037*Math.cos(i*.68))*k
      const cut=z=>{
        const h=polar(p,d+z*w*Math.sin(a),yaw,y+.66*z*w*Math.cos(a))
        h.x+=x*dx;h.z+=x*dz
        return h
      }
      const row=[-1,-.74,-.39,-.17,.18,.42,.58].map(cut)
      if(prev){
        for(let j=0;j<6;j++){
          const col=j===3?ice:j===2||j===4?jade:sea
          band(prev[j],row[j],row[j+1],prev[j+1],col,fade*(j?.97:.23),col,fade*(j===5?.51:1))
        }
        const dry=Math.sin(f*53)+Math.cos(f*98)
        if(dry<1.3)streak(prev[1],row[1],.023*k,ice,.84*fade,.018*k,ice,.66*fade)
        if(dry>-.9){
          const at=polar(cut(-.59),.18+.22*k,yaw+Math.PI,(1-f)*.27-.12)
          streak(prev[1],at,.021*k,jade,.85*fade,0,sea,0)
        }
      }
      prev=row
    }
    light.at.copy(spot);light.k=fade*(.84-.35*moon);light.col.set(jade)
  }
  for(const q of s.seams||[]){
    const v=Math.max(0,t-q.t),k=Math.max(0,1-v/.26)
    if(!k)continue
    const center=V().copy(q.p);center.y+=1.15
    for(const j of [-2,-1,0,1,2]){
      const a=polar(center,j*(.44+v),yaw+Math.PI/2,-1.09+.23*Math.abs(j))
      streak(center,a,.122*k,jade,k);streak(center,a,.046*k,ice,k)
    }
    flash(center,.28*k,jade,.38*k)
  }
  return true
}

// 超高與極致共用一張八筆圖集。每位持劍者一個動態批次，刀弧與命中花共用。
let atlas, users=0
export function severInk(T,scene,opt){
  atlas??=new T.TextureLoader().load(new URL('./sever_emerald.webp?v=24e092efc7',import.meta.url).href)
  users++
  const g=new T.BufferGeometry(),capacity=4096
  function attribute(name,n){
    const a=new T.BufferAttribute(new Float32Array(capacity*n),n).setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,a);return a
  }
  const pos=attribute('position',3),uv=attribute('mark',3),tint=attribute('dye',4)
  const mat=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,
    uniforms:{ink:{value:inkAtlas(T)},paper:{value:atlas}},
    vertexShader:`
      attribute vec3 mark;attribute vec4 dye;
      varying vec3 m;varying vec4 c;
      void main(){
        m=mark;c=dye;
        vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
        if(mark.z < -3.5 && p.w>0.){
          p.xy=(mark.xy*2.-1.)*p.w;
          p.z=-.98*p.w;
        }
        gl_Position=p;
      }`,
    fragmentShader:inkGLSL+`
      varying vec3 m;varying vec4 c;uniform sampler2D paper;
      void main(){
        vec4 q=c;
        if(m.z< -1.5 && m.z> -2.5){
          // 此處 u 由筆頭走向筆尾，對應 inkCross 的 1.-st.x。
          vec4 b=inkLong(vec2(pow(clamp(m.x,0.,1.),1.45),m.y),2.);
          vec4 brush=inkTone(b,vec3(1.,1.,.94),vec3(.006,.77,.48),vec3(.001,.091,.066));
          q=vec4(brush.rgb,brush.a*c.a);
        }else if(m.z>=0.){
          vec2 cell=vec2(mod(m.z,2.),floor(m.z*.5));
          vec2 st=(cell+.014+.972*m.xy)*vec2(.5,.25);
          vec4 b=texture2D(paper,vec2(st.x,1.-st.y));
          q.rgb*=vec3(b.r*.92,b.g,mix(b.b,b.g,.38));
          q.a*=b.a;
        }else if(m.z> -1.5){
          vec2 p=2.*m.xy-1.;
          q.a*=pow(max(0.,1.-dot(p,p)),2.6);
        }else if(m.z< -2.5 && m.z> -3.5){
          float d=abs(2.*m.x-1.);
          float width=1.-d*d;
          q.a*=(1.-smoothstep(.55,1.,d))*(1.-smoothstep(.48,1.,abs(2.*m.y-1.)/max(.001,width)));
        }else if(m.z< -3.5){
          q.a*=.53+.47*smoothstep(.16,.7,length(m.xy-.5));
        }
        gl_FragColor=q;
        #include <encodings_fragment>
      }`
  })
  const mesh=new T.Mesh(g,mat)
  mesh.name='GS_SEVER';mesh.frustumCulled=false;mesh.renderOrder=18;mesh.visible=false
  scene.add(mesh)
  let n=0
  const rgb=new T.Color()
  function quad(a,b,c,d,index,col,k,u=0,v=1){
    if(k<=0||n+6>capacity)return
    rgb.setHex(col)
    function point(p,x,y){
      pos.setXYZ(n,p.x,p.y,p.z);uv.setXYZ(n,x,y,index)
      tint.setXYZW(n++,rgb.r,rgb.g,rgb.b,Math.min(1,k))
    }
    point(a,u,0);point(b,u,1);point(c,v,1)
    point(c,v,1);point(d,v,0);point(a,u,0)
  }
  return {quad,night:opt.night,remote:!!opt.who,
    reset(){n=0;mesh.visible=false},
    flush(){
      g.setDrawRange(0,n);mesh.visible=n>0
      if(n)for(const a of [pos,uv,tint]){
        if(a.addUpdateRange){a.clearUpdateRanges();a.addUpdateRange(0,n*a.itemSize)}
        else a.updateRange.count=n*a.itemSize
        a.needsUpdate=true
      }
    },
    dispose(){scene.remove(mesh);g.dispose();mat.dispose();if(!--users){atlas.dispose();atlas=null}}
  }
}

const petals=[
  [5,-155,2.4,.57],[4,-129,2.1,.72],[0,-107,1.58,.58],[7,-76,2.49,.74],
  [2,-56,3.3,1.03],[3,-42,2.29,.5],[6,-23,5.25,.82],[4,-17,3.14,.65],
  [1,-9,5.58,.6],[3,12,4.22,.89],[5,29,2.85,.57],[7,44,1.72,.48],
  [2,146,1.93,.67],[1,172,2.3,.67]
]
function paintSever(B,s){
  const {V,polar,ink,eye,ground,light,band,streak}=B
  const {quad}=ink,{c,p,yaw}=s,{arc,range}=c.S.shape
  const t=s.age<0?c.t-c.time.at:s.age
  if(t>=1.32)return false
  const night=s.moon??=ink.night?.()||0
  const sat=x=>Math.min(1,Math.max(0,x)),ease=x=>sat(x)**2*(3-2*sat(x))
  const power=(1-night*.28)*(ink.remote ? .61 : 1)
  const jade=0x14d7ac,ice=0xb2ffec,gold=0xffed99
  const cam=B.camera?.(),right=V(1,0,0),up=V(0,1,0)
  if(cam){right.applyQuaternion(cam.quaternion);up.applyQuaternion(cam.quaternion)}
  const move=(a,axis,d)=>V().copy(a).addScaledVector(axis,d)
  const screen=(a,x,y)=>move(a,right,x).addScaledVector(up,y)
  const surface=(a,h=.055)=>V(a.x,(ground?.(a.x,a.z)??p.y)+h,a.z)
  function stamp(a,w,h,col,k,flat=false,id=-1,angle=0){
    if(k<=0)return
    const dx=Math.cos(angle),dy=Math.sin(angle)
    const corner=(i,j)=>{
      const x=(w*i*dx-h*j*dy)*.5,y=(w*i*dy+h*j*dx)*.5
      return flat?surface(V(a.x+x,a.y,a.z+y)):screen(a,x,y)
    }
    quad(corner(-1,1),corner(-1,-1),corner(1,-1),corner(1,1),id,col,k)
  }
  const focus=polar(p,range*.51,yaw)
  const load=ease(c.t/Math.max(.001,c.time.at*.58))
  const cool=1-ease((t-.19)/.9)
  stamp(p,5.4,5.4,0x151022,.81*load*(1-ease((t+.04)/.42)),true)
  stamp(focus,8.9,8.9,0x131224,.78*load*cool,true)
  const wind=Math.min(.135,c.time.at*.39)
  const cast=ease((t+wind)/wind)
  const contact=s.seams?.[0]
  if(s.first)B.sound?.('impact',.66,.89)
  if(contact&&s.contact==null){
    s.contact=t;B.shake?.(.22,Math.sin(yaw),Math.cos(yaw))
  }
  const age=t-(contact?Math.min(.055,t-s.contact):0)
  const fade=1-ease((age-.014)/.15)
  if(t<0){
    const k=load*(1-.8*cast)*power
    const a=s.hilt||polar(p,.45,yaw,.9),b=s.tip
    streak(a,b,.17,jade,k*.57,.14,jade,.34*k)
    streak(a,b,.035,ice,k,.021,ice,k)
    stamp(b,.88,.88,jade,k*.58)
    stamp(p,3.1,3.1,jade,k*.47,true)
    for(let i=0;i<9;i++){
      const theta=2.4*i+4*c.t, r=.84+.26*Math.sin(i*7)
      const point=(u,j)=>polar(p,r,theta+u*1.62,.13+(i%3)*.19+u*(.19+.22*(i%4))+j*.075)
      for(let j=0;j<9;j++){
        const u=j/9,v=(j+1)/9
        quad(point(u,1),point(u,-1),point(v,-1),point(v,1),i%8,0xffffff,k,u,v)
      }
      const stone=polar(p,r+.39,theta*.6,.06+load*(.25+.19*Math.cos(i)))
      chip(B,stone,.066,theta,k,night)
      stamp(stone,.7,.43,0xe5ceae,k*.22)
    }
    light.at.lerpVectors(a,b,.44);light.col.setHex(jade);light.k=3.1*k
  }
  // 只用一條乾筆。圓心在持劍者，前端略低，筆頭從左後越過正前方。
  if(cast>0&&fade>0){
    const radius=range*.5
    const height=a=>.98-.26*Math.cos(a)
    const center=a=>polar(p,radius,yaw+a,height(a))
    // 從正前方往兩端找安全邊界。先收短弧長，再沿弧長收尖，不在畫面邊裁切。
    const limit=end=>{
      if(!cam?.projectionMatrix)return end
      const visible=a=>{
        const v=center(a).applyMatrix4(cam.matrixWorldInverse)
        if(v.z>-.6)return false
        v.applyMatrix4(cam.projectionMatrix)
        return Math.max(Math.abs(v.x),Math.abs(v.y))<.89
      }
      if(!visible(0))return end
      let last=0
      for(let i=1;i<=24;i++){
        const a=end*i/24
        if(!visible(a)){
          let outside=a
          for(let j=0;j<6;j++){
            const mid=(last+outside)*.5
            if(visible(mid))last=mid
            else outside=mid
          }
          return last
        }
        last=a
      }
      return end
    }
    const left=limit(1.94),rightEnd=limit(-1.6)
    const head=left+(rightEnd-left)*cast
    const strength=fade*power*ease(cast*4)
    let prev
    for(let i=0;i<=80;i++){
      const u=i/80,a=head+(left-head)*u
      const width=.73*Math.sin(Math.PI*u)**.53*Math.sqrt(cast)*(.7+.3*fade)
      const row={inner:polar(p,radius-width,yaw+a,height(a)-width*.26),
        outer:polar(p,radius+width,yaw+a,height(a)+width*.26)}
      if(prev)quad(prev.outer,prev.inner,row.inner,row.outer,-2,0xffffff,strength,(i-1)/80,u)
      prev=row
    }
  }
  if(t<0)return true
  const loc=contact?.p||focus
  const when=t-(s.contact??0)
  const burst=(1-ease((when-.052)/.27))*power
  const pulse=ease((t+.016)/.075)*cool*power
  stamp(loc,5.8,5.8,0x0cb894,.6*pulse,true)
  stamp(loc,3.3,3.3,ice,.55*pulse,true)
  light.at.copy(loc).addScaledVector(eye,.87);light.at.y+=.57
  light.k=power*(contact?2.35:1.3)*(1-ease(t/.44))
  light.col.setHex(jade)
  if(contact&&burst>0){
    const at=V().copy(loc);at.y+=.74
    const face=move(at,eye,.7)
    const back=move(at,eye,-1.12)
    const size=.75+.32*ease(when/.07)+when*.68
    const flash=1-ease((when-.047)/.098)
    // 夜間減光。暗幕和橫線只在本機真正擊中時出現。
    if(!ink.remote&&flash){
      quad(at,at,at,at,-4,0x08182c,.53*flash*(1-.44*night))
    }
    stamp(back,7,4,0x006652,.58*burst)
    stamp(back,5.4,2.8,jade,.54*burst)
    for(const [i,degrees,length,w] of petals){
      const a=-degrees*Math.PI/180,L=length*size
      const center=screen(back,(L*.5+.15)*Math.cos(a),(L*.5+.15)*Math.sin(a))
      stamp(center,L*1.32,w*1.42,jade,.22*burst,false,-1,a)
      stamp(center,L,w,0xffffff,.92*burst,false,i,a)
    }
    for(let i=0;i<26;i++){
      const a=i*2.4,r=(.68+2.54*Math.abs(Math.sin(i*34)))*size
      const spark=screen(back,r*Math.cos(a),.63*r*Math.sin(a))
      streak(spark,screen(spark,.13*Math.cos(a),.13*Math.sin(a)),.019,gold,burst)
    }
    const center=screen(face,-.21,0)
    for(let i=0;i<12;i++){
      const a=i*2.4,r=(.15+.24*Math.sin(i*13)**2)*size
      const end=screen(center,r*Math.cos(a),r*Math.sin(a))
      streak(center,end,.026,gold,burst);streak(center,end,.014,0xffffff,burst)
    }
    stamp(center,.95,.87,0xffcc69,.66*burst)
    stamp(center,.39,.38,0xfffcef,burst)
    stamp(center,.21,.21,0xffffff,burst)
    if(!ink.remote&&flash){
      for(const [width,col,alpha] of [[.085,jade,.16],[.032,ice,.48],[.012,0xffffff,1]]){
        // 以命中星芒為中心，沿鏡頭右向各延伸兩公尺，保留場景遮擋。
        quad(screen(center,-2,width),screen(center,-2,-width),
             screen(center,2,-width),screen(center,2,width),-3,col,alpha*flash*power)
      }
    }
  }
  // 餘韻只留在揮刀時的世界座標，玩家收招後可自由離開。
  rubble(B,s,t+.065,range,night)
  for(let i=0;i<21;i++){
    const a=yaw+arc*(2*i/20-1),r=3.05+.17*Math.sin(i*9)
    const point=surface(polar(p,r,a))
    stamp(point,1.13,1.13,jade,.38*pulse*(1-ease(t/.83)),true)
    const f=sat(t/.78),dust=surface(polar(p,r+.35+1.83*f,a),.1+.16*Math.sin(f*Math.PI))
    stamp(dust,.77+.91*f,.39+.53*f,0xe3c7a2,.31*(1-f)*power)
    if(i%3===0&&t<.57){
      const trail=polar(point,.9*f,a,.39+.64*f)
      stamp(trail,1.15,.17,0xffffff,.59*(1-t/.57)*power,false,i%8,.43*Math.cos(i))
    }
  }
  return true
}
