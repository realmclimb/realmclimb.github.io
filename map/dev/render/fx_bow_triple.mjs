import {inkAtlas,inkGLSL} from './fx_ink020.mjs'

const vertexShader=`
attribute vec3 axis;
attribute vec4 brush;
attribute vec4 tint;
varying vec3 uvw;
varying vec4 color;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  vec2 d=(modelViewMatrix*vec4(axis,0.)).xy;
  if(brush.z==2.){
    // 後視角也保留箭鏃的投影長度，不讓它縮成一塊亮斑。
    vec2 f=normalize(d+vec2(0.,.00001));
    p.xy+=vec2(-f.y,f.x)*brush.w+f*brush.x*max(0.,abs(brush.w)*3.6-length(d));
  }else if(brush.z==10.){
    // 風口垂直於箭路，正側仍留出可辨識的環寬。
    vec3 flight=mat3(modelViewMatrix)*axis;
    vec2 hor=length(d)>.001?normalize(d):vec2(1.,0.);
    vec2 q=brush.xy*2.-1.;
    p.xy+=abs(brush.w)*(hor*q.x*mix(.47,1.,abs(flight.z))+vec2(-hor.y,hor.x)*q.y);
  }else p.xy+=brush.w*vec2(-d.y,d.x)/max(.0001,length(d));
  if(brush.z>15.5)p.xyz*=max(.1,1.+.64/min(p.z,-.01));
  uvw=vec3(brush.xy,mod(brush.z,16.));color=tint;gl_Position=projectionMatrix*p;
  if(brush.z==11.)gl_Position=vec4(brush.xy*2.-1.,-.98,1.);
}`
const fragmentShader=inkGLSL+`
varying vec3 uvw;
varying vec4 color;
void main(){
  float u=uvw.x,v=abs(2.*uvw.y-1.);
  vec4 c=color;
  if(uvw.z>11.5){
    float y=uvw.y*2.-1.+.09*sin(11.*u);
    c.a*=smoothstep(0.,.18,u)*(1.-smoothstep(.65,1.,u))*exp(-5.*y*y)
        *(.8+.2*sin(17.*u+4.*y))*(1.-smoothstep(.78,1.,v));
  }else if(uvw.z>10.5){
    c.a*=.26+.74*smoothstep(.08,.63,length(uvw.xy-.5));
  }else if(uvw.z>9.5){
    vec2 q=2.*uvw.xy-1.;
    // 取 240° 弧長映射單筆，缺口隨風向偏轉。內外緣沿同一條弧收尖。
    float a=atan(q.y,q.x)-c.r*6.2831853;
    float t=fract(a*.159155+.5)*1.5-.25;
    float tip=smoothstep(0.,.19,t)*(1.-smoothstep(.70,1.,t));
    float w=(.034+.031*(1.-t)+.013*sin(13.*t))*tip*(1.+.55*c.g);
    float y=length(q)-.775-.019*sin(8.*t);
    vec2 uv=vec2(clamp(t,0.,1.),.5+.5*y/max(w,.002));
    vec4 brush=inkLong(uv,2.);
    float halo=exp(-abs(y)*29.)*.17*tip;
    vec4 paint=inkTone(brush,vec3(.96,1.,1.),vec3(.21,.91,1.),vec3(.018,.28,.40));
    c.rgb=mix(vec3(.22,.87,1.),paint.rgb,paint.a);
    c.a*=max(halo,paint.a*tip*(1.-smoothstep(.85,1.,abs(uv.y*2.-1.))));
  }else if(uvw.z>8.5){
    // 三支箭各取一行乾筆。沿尾端拆開纖維，退光先從箭尾開始。
    float row=floor(c.r*255.+.5);
    float w=(1.-.64*u)*(.91+.09*sin(13.*u+row*2.));
    float y=(uvw.y-.5)*2./w;
    float split=smoothstep(.46,.92,u);
    float s=y/(1.+split*.64);
    float x=pow(clamp(u,0.,1.),.83);
    vec4 brush=inkLong(vec2(x,.5+.5*s),row);
    float dry=sin(s*18.+row+u*2.)*.5+.5;
    float edge=1.-smoothstep(.78,1.,abs(s));
    float fade=c.a*smoothstep(0.,.25,c.a+.32-.87*u);
    vec4 paint=inkTone(brush,vec3(.97,1.,1.),vec3(.14,.91,1.),vec3(.008,.25,.39));
    // 深青襯色只在日照下沿筆畫下緣散開，不另畫一道實心帶。
    float body=paint.a*edge*(1.-split*dry*.94);
    float base=c.g*.40*(1.-smoothstep(.08,.98,abs(s-.14)))*smoothstep(0.,.14,u)*(1.-smoothstep(.56,.90,u));
    float alpha=body+base*(1.-body);
    c.rgb=mix(vec3(.006,.16,.22),paint.rgb,body/max(.001,alpha));
    c.a=alpha*fade*(1.-smoothstep(.81,1.,u));
  }else if(uvw.z<.5){
    float r=length(2.*uvw.xy-1.);
    c.a*=pow(max(0.,1.-r*r),3.);
  }else if(uvw.z<1.5){
    vec4 b=inkLong(vec2(pow(clamp(u,0.,1.),1.36),uvw.y),1.);
    c*=inkTone(b,vec3(.97,1.,1.),vec3(.23,.91,1.),vec3(.015,.28,.43));
  }else if(uvw.z<2.5){
    float e=min(u*2.35-v,.63+.36*v-u);
    c.rgb=mix(vec3(.016,.31,.46),c.rgb,smoothstep(.01,.15,e));
    c.rgb=mix(c.rgb,vec3(.98,1.,1.),smoothstep(.04,.22,e)*(1.-smoothstep(.18,.86,v)));
    c.a*=smoothstep(-.045,.012,e);
  }else if(uvw.z<3.5){
    c.rgb=mix(vec3(.98,1.,1.),c.rgb,smoothstep(.04,.47,v));
    c.a*=(1.-smoothstep(.17,1.,v))*(1.-smoothstep(.45,1.,u));
  }else{
    vec4 b=inkChip(uvw.xy,mod(uvw.z,8.));
    c*=inkTone(b,vec3(.99,1.,1.),vec3(.35,.96,1.),vec3(.05,.45,.63));
  }
  gl_FragColor=c;
}`
const tau=Math.PI*2,white=0xffffff,blue=0x53ecff,sat=x=>Math.min(1,Math.max(0,x))
const add=(p,x,y,z)=>[p[0]+x,p[1]+y,p[2]+z]
const polar=(p,a,r,y=0)=>add(p,r*Math.sin(a),y,r*Math.cos(a))
const mix=(p,q,u)=>[p[0]+u*(q[0]-p[0]),p[1]+u*(q[1]-p[1]),p[2]+u*(q[2]-p[2])]
// 三重箭只讀取原本的飛箭和命中收據。風環與殘筆共用一批。
export function tripleInk(T,scene,height,tier,night){
  const g=new T.BufferGeometry(),buf=new Float32Array(14*4*2048)
  const data=new T.InterleavedBuffer(buf,14).setUsage(T.DynamicDrawUsage)
  for(const [name,n,i] of [['position',3,0],['axis',3,3],['brush',4,6],['tint',4,10]])
    g.setAttribute(name,new T.InterleavedBufferAttribute(data,n,i))
  const idx=[]
  for(let i=0;i<buf.length/14;i+=4)idx.push(i,i+1,i+2,i+2,i+1,i+3)
  g.setIndex(idx)
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{ink:{value:inkAtlas(T)}},
    side:T.DoubleSide,transparent:true,depthWrite:false})
  const mesh=new T.Mesh(g,mat)
  mesh.name='BO_TRIPLE';mesh.visible=false;mesh.renderOrder=8;mesh.frustumCulled=false
  scene.add(mesh)
  let n=0,surface=false
  const zero=[0,0,0]
  function quad(a,b,c,d,id,col,k,axis=zero,w=0,h=w,u=0,v=1,tip=axis){
    if(k<=0||n+56>buf.length)return
    function vertex(p,x,y,width,axis){
      buf[n++]=p[0];buf[n++]=p[1];buf[n++]=p[2]
      buf[n++]=axis[0];buf[n++]=axis[1];buf[n++]=axis[2]
      buf[n++]=x;buf[n++]=y;buf[n++]=surface?16+id:id;buf[n++]=width
      buf[n++]=(col>>16)/255;buf[n++]=(col>>8&255)/255;buf[n++]=(col&255)/255;buf[n++]=k
    }
    vertex(a,u,0,w,axis);vertex(b,u,1,-w,axis);vertex(c,v,0,h,tip);vertex(d,v,1,-h,tip)
  }
  function streak(p,q,w,k,id=1,end=w,col=white){
    quad(p,p,q,q,id,col,k,[q[0]-p[0],q[1]-p[1],q[2]-p[2]],w,end)
  }
  function glow(p,r,k,col=blue,flat=false){
    if(flat)quad(add(p,-r,0,-r),add(p,-r,0,r),add(p,r,0,-r),add(p,r,0,r),0,col,k)
    else streak(add(p,0,-r,0),add(p,0,r,0),r,k,0,r,col)
  }
  function curve(at,w,k,id=1,col=white,ground=false,steps=18,smooth=false){
    if(k<=0)return
    let p=at(0),last=p,a,b,prev
    for(let i=0;i<=steps;i++){
      const u=i/steps,q=i===steps?p:at((i+1)/steps)
      const dx=q[0]-last[0],dz=q[2]-last[2]
      const width=w*(id===1?Math.sin(Math.PI*u)**.48:1)
      const s=width/Math.max(.0001,Math.hypot(dx,dz))
      const c=ground?add(p,-s*dz,0,s*dx):p,d=ground?add(p,s*dz,0,-s*dx):p
      if(i||smooth){
        const axis=ground?zero:[q[0]-last[0],q[1]-last[1],q[2]-last[2]]
        if(i)quad(a,b,c,d,id,col,k,smooth?prev:axis,ground?0:w,ground?0:width,(i-1)/steps,u,axis)
        prev=axis
      }
      a=c;b=d;last=p;p=q
    }
  }
  const dyes=[0x61dfff,0xb1ffff,0x6bffe9]
  const along=(p,a,d,h=0,s=0)=>polar(polar(p,a,d,h),a+tau/4,s)
  function ribbon(path,w,k,col=white,steps=24){
    curve(path,w,k,1,col,false,steps,true)
  }
  function iris(p,a,r,k,j,t){
    const tilt=[-.31,.41,-.58,.19][j]+t*1.32
    // 風弧的頂點色 R 傳角度，筆色由共用圖集決定。
    const phase=(Math.round(255*(1+tilt/tau)%255)<<16)|(j===1?0:0xff00)
    quad(p,p,p,p,10,phase,k,[Math.sin(a),0,Math.cos(a)],r)
  }
  function shade(p,r,k){
    if(night?.()===0)glow(p,r,.82*k,0x36212b,true)
  }
  function head(p,dir,k,col,scale=1,heel=polar(p,dir,-.41*scale)){
    glow(mix(p,heel,.62),.19*scale,.37*k,col)
    streak(p,heel,.09*scale,k,2,.09*scale,col)
    streak(heel,p,.026,k,3,0,col)
  }
  function draw(pose,t,at){
    if(!pose?.string||!pose.tip||!pose.base)return
    const {tip,string,base}=pose,u=sat(t/at),k=sat(7*u)
    const dir=Math.atan2(tip[0]-string[0],tip[2]-string[2])
    const foot=add(base,0,.045,0)
    shade(foot,2.02,k)
    glow(foot,1.17,.53*k,0x193c52,true)
    for(let j=0;j<2;j++){
      const gust=v=>polar(foot,t*9+j*3.14+6.6*v,1.02-.51*v,.06+.92*v*v)
      ribbon(gust,.155,k,white,36)
      curve(gust,.048,k,3,blue,false,36,true)
    }
    for(let j=0;j<3;j++){
      const off=j-1,front=along(tip,dir,.31-.08*Math.abs(off),.122*off,.044*off)
      const end=mix(string,front,.12)
      streak(end,front,.029,k,3,.022,dyes[j])
      head(front,dir,k,dyes[j],.83)
      const c=along(tip,dir,.58+j*.86,.06+.08*j)
      shade([c[0],foot[1],c[2]],1.35,k*.69)
      if(j!==1)iris(polar(c,dir,.19*u),dir,(.54+.39*j)*(.84+.16*u),k,j,t)
    }
  }
  // 跟著實際箭頭開風口，沙塵在各支箭共用的路徑下方只畫一次。
  function wind(shots){
    const a=shots[0],dir=a.q.dir,start=a.pose.tip
    // 同束固定第一箭的弓尖，避免鬆弦後手部下沉讓兩股尾光疊合。
    for(const shot of shots)shot.origin??=a.origin??start
    const len=Math.min(6.4,Math.max(0,a.q.d-.9))
    const k=sat((.55-a.age)*5)
    if(!k||len<.1)return
    const ground=u=>{
      const c=along(start,dir,u*len)
      c[1]=height(c[0],c[2])+.06
      return c
    }
    // 一條沿地表取樣的塵帶，兩側與首尾皆歸零，避免直立貼片被地面截斷。
    const nightDust=night?.()>0
    for(let i=0;i<=6;i++)shade(ground(i/6),1.57,k*.62)
    for(let j=-1;j<=1;j++){
      const path=u=>along(ground(u),dir,0,.008*(j+1),.26*j+.11*Math.sin(7*u+j+a.age*7))
      curve(path,j ? .49 : .85,k*(nightDust ? .18 : .29),12,0xeac799,true,20)
    }
    {
      const d=1.55
      const t=Math.max(0,a.age-d/46)
      const drift=1-(1-sat(t/.36))**2
      if(!a.i)iris(along(start,dir,d+.62*drift,.09),dir,.80*(1+.16*drift),
        sat((len-d+.36)*3)*sat((.36-t)/.19)*.54,1,t)
    }
  }
  function fly(a,front,fade){
    const {dir}=a.q,i=a.i,col=dyes[i],start=a.origin??a.pose.tip
    // 由弓尖出發，沿射線消化弓尖和判定起點的差距，避免首格先往身後折返。
    const d=front.d
    if(d<=0)return
    const base=along([a.q.x,start[1],a.q.y],dir,-a.q.d)
    const advance=Math.max(0,(start[0]-base[0])*Math.sin(dir)+(start[2]-base[2])*Math.cos(dir))
    const side=Math.abs((start[0]-base[0])*Math.cos(dir)-(start[2]-base[2])*Math.sin(dir))
    const settle=Math.max(3,advance*2.5,advance+side*3)
    const end=a.impact?.slice()??along(mix(start,base,sat(d/settle)),dir,d)
    end[1]=Math.max(front.p[1],height(end[0],end[2])+.26)
    const dist=Math.hypot(end[0]-start[0],end[2]-start[2])
    const width=sat(dist/1.48)
    // 合回判定軸後，末端切線也要對準它。修正項最大 4/27 × 弦長的 1/3。
    const tangent=d<settle?start:along(end,dir,-dist)
    const correction=tangent.map((x,j)=>j===1?0:x-start[j])
    // 側弧最多 7%，連同切線修正低於 1/8。
    const path=u=>{
      const arch=Math.sin(Math.PI*u)**2*Math.min(.54,.07*dist)*width
      const p=mix(end,start,u).map((x,j)=>x+correction[j]*u*(1-u)**2)
      const v=along(p,dir,0,i===1?arch:0,(i-1)*arch)
      v[1]=Math.max(v[1],height(v[0],v[2])+.26)
      return v
    }
    // 前兩箭到達後留六成筆色，沿用原本的留筆與退光時間。
    const opacity=a.done&&i<2 ? .6 : 1
    const row=(i<<16)|(night?.()===0?0xff00:0)
    curve(path,.264*width,fade*opacity,9,row,false,48,true)
    if(!a.done&&dist>0){
      const size=1.34*width
      head(end,dir,1,col,size,path(Math.min(1,.41*size/dist)))
    }
  }
  function star(p,dir,i,r,k){
    surface=true
    glow(p,.7*r,k*.64)
    for(let j=0;j<8;j++){
      const a=j*tau/8+.14*i,l=r*(j%2 ? .49:.96)
      streak(p,along(p,dir,l*Math.cos(a),l*Math.sin(a)),(.043+.057*r)*k,k,3,0,dyes[i])
    }
    glow(p,.16*k,k,white)
    surface=false
  }
  function impact(e){
    const {i,t,dir,p}=e
    if(t>=.84)return false
    const hot=sat(1-t/.24),last=sat((.84-t)/.43)
    // 受擊姿勢的模型原點會抬高，三枚餘星以命中處的走面為準。
    const foot=e.foot??=[p[0],height(p[0],p[2])+.07,p[2]]
    const hit=along(foot,dir,.49*(1-i),[.61,.78,.91][i])
    if(i===2){
      shade(foot,2.87,last)
      const flash=sat((.245-t)/.16)
      if(flash>0)quad(hit,hit,hit,hit,11,0x10162e,.68*flash)
      glow(foot,1.96,.64*last,0x183544,true)
      glow(foot,1.46,.48*last,0x33e3ff,true)
      for(let j=0;j<3;j++){
        curve(u=>polar(foot,dir+j*2.09+t*2+u*2.6,.48+.64*u+.85*(1-hot)),.135,last,1,white,true,24)
      }
    }
    const life=sat(1-t/.51)
    if(i===2&&life>0){
      for(let j=0;j<5;j++){
        const a=dir+1.8*j,r=.32+1.12*(1-life)
        glow(polar(foot,a,r,.09+.13*(1-life)),.38+.24*r,.48*life,0xf3d9b3)
      }
    }
    if(life){
      const n=tier===4?9:6
      for(let j=0;j<n;j++){
        const a=2.4*j+i*.96,r=(1-life*life)*(.76+.81*(.5+.5*Math.sin(j*7)))
        const at=v=>along(hit,dir,r*v,.76*r*v*Math.sin(a)+.48*r*v-.65*t*t,r*v*Math.cos(a))
        streak(at(1),at(.68),.076,life,4+j%4,0,j%4?white:0xffda86)
      }
      const tail=u=>along(hit,dir,-u*(1.3+1.6*t),u*(.34+.38*i)+.35*Math.sin(u*Math.PI),.31*Math.sin(4*u+i))
      ribbon(tail,.078,life*.66)
    }
    // 只有末箭的命中收據能觸發穿出的碎光與三點齊亮。
    if(i===2 && life>0){
      for(let j=0;j<(tier===4?11:8);j++){
        const a=2.4*j,travel=(1-life*life)*(1.57+.61*Math.sin(j*13))+1.19+.84*(.5+.5*Math.sin(j*7))
        const beam=v=>along(hit,dir,v*travel,v*travel*(.38+.57*Math.sin(a))-.46*t*t,.71*v*Math.cos(a))
        streak(beam(1),beam(.39),.083,life,1,0,white)
        streak(beam(1),beam(.69),.097,life,2,.097,blue)
        glow(beam(.83),.24,.55*life)
      }
      for(let j=0;j<2;j++)
        star(along(foot,dir,.49*(1-j),j ? .78:.61),dir,j,(.77+.26*j)*hot,hot)
    }
    star(hit,dir,i,(.17+hot*(i===2 ? 1.38:.43))*last,last)
    return true
  }
  return {draw,wind,fly,impact,
    begin(){n=0;mesh.visible=false},
    finish(){g.setDrawRange(0,n/56*6);mesh.visible=n>0;if(n){data.updateRange.count=n;data.needsUpdate=true}},
    dispose(){scene.remove(mesh);g.dispose();mat.dispose()}
  }
}
