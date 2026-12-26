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
  p.xy+=brush.w*vec2(-d.y,d.x)/max(.0001,length(d));
  if(brush.z>15.5)p.xyz*=max(.1,1.+.64/min(p.z,-.01));
  uvw=vec3(brush.xy,mod(brush.z,16.));color=tint;gl_Position=projectionMatrix*p;
}`
const fragmentShader=inkGLSL+`
varying vec3 uvw;
varying vec4 color;
void main(){
  float u=uvw.x,v=abs(2.*uvw.y-1.);
  vec4 c=color;
  if(uvw.z<.5){
    float r=length(2.*uvw.xy-1.);
    c.a*=pow(max(0.,1.-r*r),3.);
  }else if(uvw.z<1.5){
    vec4 b=inkLong(vec2(pow(clamp(u,0.,1.),1.36),uvw.y),1.);
    c*=inkTone(b,vec3(.97,1.,1.),vec3(.23,.91,1.),vec3(.015,.28,.43));
  }else if(uvw.z<2.5){
    float e=min(u*2.95-v,.63+.36*v-u);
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
export function tripleInk(T,scene,height,tier){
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
  // 斜向的風口在側面仍可見。弓前大圈向前收束為小圈。
  function iris(p,a,r,k,phase){
    const arc=u=>{
      const b=phase+(u-.5)*5.38
      return along(p,a,.33*r*Math.cos(b),r*Math.sin(b),r*Math.cos(b))
    }
    ribbon(arc,.067,k*.72,white,36)
    curve(arc,.024,k,3,blue,false,36,true)
  }
  function head(p,dir,k,col,scale=1){
    const heel=polar(p,dir,-.41*scale)
    glow(mix(p,heel,.62),.29*scale,.61*k,col)
    streak(p,heel,.118*scale,k,2,.118*scale,col)
    streak(heel,p,.026,k,3,0,col)
  }
  function draw(pose,t,at){
    if(!pose?.string||!pose.tip||!pose.base)return
    const {tip,string,base}=pose,u=sat(t/at),k=sat(4*u)
    const dir=Math.atan2(tip[0]-string[0],tip[2]-string[2])
    const foot=add(base,0,.045,0)
    glow(foot,1.17,.53*k,0x193c52,true)
    for(let j=0;j<2;j++){
      ribbon(v=>polar(foot,t*7+j*2.7+4.5*v,.76-.34*v,.04+.74*v*v),.105,k*.83)
    }
    for(let j=0;j<3;j++){
      const off=j-1,front=along(tip,dir,.31-.08*Math.abs(off),.122*off,.044*off)
      const end=mix(string,front,.12)
      streak(end,front,.029,k,3,.022,dyes[j])
      head(front,dir,k,dyes[j],.83)
      iris(along(tip,dir,.54+j*.54),dir,(.48+.31*j)*(.48+.52*u),sat(3*u-j*.45),.12*j)
    }
  }
  function fly(a,front,fade){
    const {dir,d}=a.q,i=a.i,col=dyes[i],start=a.pose.tip
    const dist=Math.hypot(start[0]-front.p[0],start[2]-front.p[2])
    const path=u=>{
      const p=mix(front.p,start,u*Math.min(1,5.6/Math.max(.001,dist)))
      const b=1.71*(d-u*Math.min(5.6,dist))+i*tau/3
      return along(p,dir,0,.17*Math.sin(b)+.12*(1-i),.19*Math.cos(b))
    }
    const k=fade**1.35
    if(dist>.06){
      ribbon(path,.081,k,col,32)
      curve(path,.034,k,3,col,false,32,true)
      if(!a.done)head(path(0),dir,1,col,1.15)
    }
    const air=sat(1-a.age/.33)
    if(air<=0)return
    const c=along(start,dir,.41+i*.62+a.age*2)
    iris(c,dir,.69-i*.11,air,.23*i)
    const foot=add(c,0,height(c[0],c[2])+.063-c[1],0)
    for(const sign of [-1,1]){
      ribbon(v=>along(foot,dir,v*1.45+.46*i,.03+.24*v*v,sign*(.11+.33*v)),.095,.68*air,0xffe1b1)
    }
  }
  function impact(e){
    const {i,t,dir,p}=e
    if(t>=.84)return false
    const hot=sat(1-t/.24),last=sat((.84-t)/.43)
    // 受擊姿勢的模型原點會抬高，三枚餘星以命中處的走面為準。
    const foot=e.foot??=[p[0],height(p[0],p[2])+.07,p[2]]
    const hit=along(foot,dir,.49*(1-i),[.61,.78,.91][i])
    if(i===2){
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
    // 只讓接觸星芒浮到受擊表面。羽屑與風痕仍受場景深度遮擋。
    surface=true
    const r=(.17+hot*(i===2 ? .82:.43))*last
    glow(hit,.7*r,last*.64)
    for(let j=0;j<8;j++){
      const a=j*tau/8+.14*i,l=r*(j%2 ? .43:.92)
      streak(hit,along(hit,dir,l*Math.cos(a),l*Math.sin(a)),.064*last,last,3,0,dyes[i])
    }
    glow(hit,.16*last,last,white)
    surface=false
    return true
  }
  return {draw,fly,impact,
    begin(){n=0;mesh.visible=false},
    finish(){g.setDrawRange(0,n/56*6);mesh.visible=n>0;if(n){data.updateRange.count=n;data.needsUpdate=true}},
    dispose(){scene.remove(mesh);g.dispose();mat.dispose()}
  }
}
