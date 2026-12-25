import {inkGLSL,inkAtlas} from './fx_ink020.mjs'

// 背襲的高畫質層。圖集權重分成墨底、紫緣和刺光，皆保留原筆刷的透明缺口。
const vertexShader=`
attribute vec3 mark;
attribute vec4 dye;
varying vec3 m;
varying vec4 col;
void main(){
  m=mark; col=dye;
  vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
  if(m.z < -2.5 && p.w>0.)p=vec4(m.xy*2.-1.,-.98,1.);
  gl_Position=p;
}`
const fragmentShader=inkGLSL+`
varying vec3 m;
varying vec4 col;
void main(){
  vec4 c=col;
  if(m.z>12.5){
    // 刺光由根部向尖端收細，紫暈包著白芯。
    float d=abs(m.y*2.-1.);
    float hot=1.-smoothstep(.04,.31,d);
    c.rgb=mix(vec3(.41,.032,.91),vec3(.84,.48,1.),1.-smoothstep(.2,.7,d));
    c.rgb=mix(c.rgb,vec3(1.,.96,1.),hot);
    c.a*=(1.-smoothstep(.28,1.,d))*(1.-smoothstep(.78,1.,m.x));
  }else if(m.z>11.5){
    // 主筆連續，墨緣、飛白與撕尾取自同一張筆刷圖集。
    float x=m.x,y=m.y*2.-1.;
    vec4 b=inkLong(vec2(.1+.88*x,m.y),1.);
    float d=abs(y+.046*sin(19.*x)+.03*b.g);
    float split=smoothstep(.65,1.,x);
    float edge=.83+.13*b.a+.04*b.g;
    float ridge=1.-smoothstep(.19,.71,d);
    c.rgb=mix(vec3(.004,.001,.013),vec3(.21,.018,.43),ridge*(.65+.35*b.g));
    c.rgb+=vec3(.57,.23,.72)*(1.-smoothstep(.02,.18,d))*(.72+.28*b.r);
    c.a*=(1.-smoothstep(edge-.14,edge,d))*mix(1.,b.a,split);
  }else if(m.z>=0.){
    vec2 q=vec2(pow(clamp(m.x,0.,1.),1.45),m.y);
    vec4 b=m.z<4.?inkLong(q,m.z):inkChip(q,m.z-4.);
    vec4 s=inkTone(b,vec3(.98,.78,1.),vec3(.58,.105,.92),vec3(.054,.009,.102));
    c.rgb*=s.rgb;
    c.a*=s.a;
  }else if(m.z< -2.5){
    c.a*=.26+.74*smoothstep(.09,.63,length(m.xy-.5));
  }else{
    vec2 v=m.xy*2.-1.;
    c.a*=pow(max(0.,1.-dot(v,v)),2.4);
  }
  gl_FragColor=c;
  #include <encodings_fragment>
}`

export function backInk(T,scene,opt){
  const g=new T.BufferGeometry(),capacity=8192
  function attr(name,size){
    const a=new T.BufferAttribute(new Float32Array(capacity*size),size).setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,a);return a
  }
  const pos=attr('position',3),mark=attr('mark',3),dye=attr('dye',4),rgb=new T.Color()
  const mat=new T.ShaderMaterial({uniforms:{ink:{value:inkAtlas(T)}},vertexShader,fragmentShader,
    transparent:true,side:T.DoubleSide,toneMapped:false,depthWrite:false})
  const mesh=new T.Mesh(g,mat)
  mesh.name='TW_BACK';mesh.renderOrder=18;mesh.frustumCulled=false;mesh.visible=false
  scene.add(mesh)
  let count=0
  function point(p,u,v,id,k){
    pos.setXYZ(count,p.x,p.y,p.z);mark.setXYZ(count,u,v,id)
    dye.setXYZW(count++,rgb.r,rgb.g,rgb.b,k)
  }
  function quad(a,b,c,d,id,color,k,u=0,v=1){
    if(k<=0||count+6>capacity)return
    rgb.setHex(color)
    point(a,u,0,id,k);point(b,u,1,id,k);point(c,v,1,id,k)
    point(c,v,1,id,k);point(d,v,0,id,k);point(a,u,0,id,k)
  }
  return {quad,night:opt.night,remote:!!opt.who,
    clear(){count=0;mesh.visible=false},
    flush(){
      g.setDrawRange(0,count);mesh.visible=count>0
      if(count)for(const a of [pos,mark,dye]){
        if(a.addUpdateRange){a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize)}
        else a.updateRange.count=count*a.itemSize
        a.needsUpdate=true
      }
    },
    dispose(){scene.remove(mesh);mat.dispose();g.dispose()}
  }
}

const dark=0x0c0418,shadow=0x210b3a,plum=0x582083,iris=0xae62fc,white=0xffffff
const sat=x=>Math.min(1,Math.max(0,x))
const ease=x=>sat(x)**2*(3-2*sat(x))
const noise=i=>Math.sin(i*8.19+.7)*Math.cos(i*4.13)
export function paintBack(B,s){
  const {V,eye,ground,polar,light,back}=B,{quad}=back
  const {c,origin,exit,rear}=s,t=s.age<0?c.t-c.time.at:s.age
  if(t>=.79)return false
  const elapsed=t+c.time.at, blink=exit?elapsed-s.blink:-1
  const k=c.time.k,cam=B.camera?.(),right=V(1,0,0),up=V(0,1,0)
  if(cam){right.applyQuaternion(cam.quaternion);up.applyQuaternion(cam.quaternion)}
  const power=(1-.28*(s.backNight??=back.night?.()||0))*(back.remote ? .61 : 1)
  const add=(p,v,d)=>V().copy(p).addScaledVector(v,d)
  const screen=(p,x,y)=>add(p,right,x).addScaledVector(up,y)
  const floor=(p,h=.057)=>{p.y=(ground?.(p.x,p.z)??p.y)+h;return p}
  function glow(p,w,h,color,alpha,flat=false){
    if(alpha<=0)return
    const pt=(x,y)=>flat?floor(V(p.x+w*x,p.y,p.z+h*y)):screen(p,w*x,h*y)
    quad(pt(-1,1),pt(-1,-1),pt(1,-1),pt(1,1),-1,color,alpha)
  }
  function brush(curve,r,alpha,row,color,flat=false,n=24){
    if(alpha<=0)return
    const saved=B.save(),side=V(),tangent=V(),axis=flat?V(0,1,0):eye
    let last=curve(0),p=last,l,h
    for(let i=0;i<=n;i++){
      const u=i/n,q=i<n?curve((i+1)/n):p
      side.crossVectors(tangent.subVectors(q,last),axis).normalize()
      const w=r*Math.sin(Math.PI*u)**.57
      const a=add(p,side,w),b=add(p,side,-w)
      if(flat){floor(a);floor(b)}
      if(i&&(!flat||Math.abs(a.y-l.y)<.38))quad(l,h,b,a,row,color,alpha,(i-1)/n,u)
      l=a;h=b;last=p;p=q
    }
    B.rewind(saved)
  }
  function fleck(p,a,len,w,i,alpha,color){
    const x=Math.cos(a),y=Math.sin(a)
    const pt=(u,v)=>screen(p,len*u*x-w*v*y,len*u*y+w*v*x)
    quad(pt(1,1),pt(1,-1),pt(-1,-1),pt(-1,1),4+i%8,color,alpha)
  }
  // 兩處低伏墨影。升起的殘筆置於角色後方，避免遮住手和臉。
  function pool(p,age,fade,sign){
    if(fade<=0)return
    const size=.73+.39*ease(age/.16)
    glow(p,1.57*size,1.39*size,dark,.93*fade,true)
    glow(p,1.14*size,1.1*size,plum,.54*fade*power,true)
    for(let i=0;i<4;i++){
      const a=i*1.57+age*4*sign
      const swirl=u=>polar(p,size*(.72+.26*u),a-sign*u*2.76)
      brush(swirl,.23,.94*fade,i,dark,true)
      brush(swirl,.043,fade*power,i,iris,true)
    }
    for(let i=0;i<9;i++){
      const z=i*.235+age*2.4
      const tail=u=>screen(add(p,eye,-.54),sign*(.17+.7*z-.88*u+.23*Math.sin(u*4+i)),
        .13+(1-u)**2*(.39+.31*Math.sin(i*7)+z*.39))
      brush(tail,.09+.069*Math.abs(noise(i)),.87*fade,i%4,i%3?shadow:plum,false,13)
    }
  }
  const windup=ease(elapsed/(.045*k))
  pool(origin,elapsed,windup*(1-ease(blink/.24)),1)
  if(exit){
    const arrival=ease(blink/(.1*k))
    pool(exit,blink,arrival*(1-ease((t-.24)/.52)),-1)
    // 弧線只連接已確認的兩個腳點，不改動角色或怪物的位置。
    const delta=V().subVectors(exit,origin),length=Math.hypot(delta.x,delta.z)
    const head=.14+.86*arrival,tail=.38*ease((blink-.12)/.23)
    if(length>.12&&blink<.35){
      const normal=V(delta.z,0,-delta.x).normalize()
      if(normal.dot(eye)<0)normal.negate()
      const radius=Math.min(1.57,.34*length)
      const path=(u,offset)=>add(V().copy(origin).lerp(exit,u),normal,
        Math.sin(Math.PI*u)*(radius+offset+.16*Math.sin(2*Math.PI*u)))
      const opacity=1-ease((blink-.105)/.245)
      const arc=u=>head-(head-tail)*u
      brush(u=>path(arc(u),0),.294,opacity,12,white,true,56)
      for(const i of [-1,1]){
        brush(u=>path(arc(.54*u+.46),i*(.17+.2*u)),.105,opacity,1+i,dark,true,20)
        brush(u=>path(arc(.7*u+.3),i*(.16+.09*u)),.039,opacity*power,2,iris,true,24)
      }
      for(let i=0;i<17;i++){
        const q=path(tail+(head-tail)*(i+.5)/17,.55*noise(i))
        fleck(floor(q,.11+.51*Math.abs(noise(i+1))),.44+.53*noise(i),.16+.16*Math.abs(noise(i)),.071,i,opacity,dark)
      }
    }
  }
  // 收到實際背擊才點亮命中星與背上的短痕。
  if(t<0||!rear)return true
  const hit=1-ease((t-.034)/.205),ember=1-ease((t-.075)/.68)
  const anchor=V().copy(rear).lerp(exit||s.p,.37)
  anchor.y=rear.y+.14
  const focus=add(anchor,eye,.24),behind=add(anchor,eye,-1.23)
  if(hit>0){
    if(!back.remote)quad(anchor,anchor,anchor,anchor,-3,0x100927,.71*hit)
    glow(behind,2.86,1.54,shadow,hit*.94)
    // 從背後落點朝怪物正面投影，主刺隨怪物方位轉，不固定在畫面左右。
    const front=V().subVectors(rear,exit||s.p);front.y=0;front.normalize()
    const dx=front.dot(right),dy=front.dot(up),sign=dx<0?-1:1
    const aim=Math.atan2(dy+.19,dx)
    for(const [x,y,bend,w] of [[-1.93,.68,.42,.27],[-1.31,-.47,-.28,.18],[1.62,.49,-.29,.22],[.87,1.03,.27,.12]]){
      const shadowArc=u=>screen(behind,sign*x*u,y*u+bend*Math.sin(u*4.1+t*5))
      brush(shadowArc,w,hit,1,dark,false,14)
    }
    const flash=hit*power
    glow(focus,.56,.41,iris,flash*.84)
    for(const [turn,span,width] of [[0,2.5,.153],[.23,1.54,.091],[-.18,1.91,.082],
      [.61,1.13,.106],[-.73,.74,.069],[1.07,.64,.072],[1.84,.87,.086],
      [2.47,1.16,.09],[3.06,.69,.068],[3.92,.55,.07],[4.76,.39,.052]]){
      const a=aim+sign*turn,x=Math.cos(a),y=Math.sin(a)
      const tip=screen(focus,x*span,y*span)
      quad(screen(focus,-y*width,x*width),screen(focus,y*width,-x*width),tip,tip,13,white,flash)
    }
    glow(focus,.24,.2,white,hit)
    glow(focus,.125,.115,white,hit)
    light.at.copy(anchor).addScaledVector(eye,.62);light.col.setHex(0xbc62ff);light.k=.63*hit*power;light.far=2.3
  }
  const seam=u=>screen(focus,(u-.5)*.74,(u-.5)*.21+.064*Math.sin(u*3.14))
  brush(seam,.088,ember*power,2,iris)
  brush(seam,.031,ember*power,1,white)
  glow(focus,.29,.17,iris,.38*ember*power)
  for(let i=0;i<15;i++){
    const a=i*2.4,r=.36+t*(1.42+noise(i))
    const q=screen(behind,Math.cos(a)*r*1.48,Math.sin(a)*r*.58+t*.91)
    fleck(q,a+t*.44,.18*ember,.06*ember,i,ember,i%4?dark:iris)
  }
  return true
}
