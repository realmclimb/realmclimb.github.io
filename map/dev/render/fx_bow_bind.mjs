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
  uvw=brush.xyz;color=tint;gl_Position=projectionMatrix*p;
  if(brush.z>7.5 && p.z<0.)gl_Position=vec4(brush.xy*2.-1.,-.98,1.);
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
    vec4 b=inkLong(vec2(pow(clamp(u,0.,1.),1.23),uvw.y),2.);
    c*=inkTone(b,vec3(.44,.39,.91),vec3(.115,.066,.29),vec3(.027,.018,.075));
  }else if(uvw.z<2.5){
    float r=length(2.*uvw.xy-1.);
    c.a*=1.-smoothstep(.53,1.,r);
  }else if(uvw.z<3.5){
    c.rgb=mix(vec3(.035,.018,.105),c.rgb,smoothstep(.41,.72,v));
    c.a*=1.-smoothstep(.78,1.,v);
  }else if(uvw.z<4.5){
    c.rgb=mix(vec3(.94,1.,1.),c.rgb,smoothstep(.04,.48,v));
    c.a*=(1.-smoothstep(.19,1.,v))*(1.-smoothstep(.61,1.,u));
  }else if(uvw.z<5.5){
    float edge=min(1.28*u-v,.63+.35*v-u);
    c.rgb=mix(vec3(.05,.04,.18),c.rgb,smoothstep(.018,.15,edge));
    c.a*=smoothstep(-.04,.02,edge);
  }else if(uvw.z<6.5){
    float edge=min(u-.29*v,.64+.33*v-u);
    c.rgb=mix(c.rgb,vec3(.06,.025,.14),smoothstep(.02,.115,min(edge,1.-v)));
    c.a*=smoothstep(-.03,.03,edge);
  }else if(uvw.z<7.5){
    c.rgb=mix(c.rgb,vec3(.87,1.,1.),1.-smoothstep(.08,.44,v));
    c.a*=1.-smoothstep(.43,.99,v);
  }else{
    c.a*=.18+.82*smoothstep(.06,.58,length(uvw.xy-.5));
  }
  gl_FragColor=c;
}`
const tau=Math.PI*2,white=0xffffff,blue=0x63ecff,black=0x0c0821,sat=x=>Math.min(1,Math.max(0,x))
const add=(p,x,y,z)=>[p[0]+x,p[1]+y,p[2]+z]
const polar=(p,a,r,y=0)=>add(p,r*Math.sin(a),y,r*Math.cos(a))
const mix=(p,q,u)=>[p[0]+u*(q[0]-p[0]),p[1]+u*(q[1]-p[1]),p[2]+u*(q[2]-p[2])]
// 束縛由命中收據驅動，分段只改畫面，不另計定身秒數。
export function bindInk(T,scene,height,tier){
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
  mesh.name='BO_BIND_INK';mesh.visible=false;mesh.renderOrder=8;mesh.frustumCulled=false
  scene.add(mesh)
  let n=0
  const zero=[0,0,0]
  function quad(a,b,c,d,id,col,k,axis=zero,w=0,h=w,u=0,v=1,tip=axis){
    if(k<=0||n+56>buf.length)return
    function vertex(p,x,y,width,axis){
      buf[n++]=p[0];buf[n++]=p[1];buf[n++]=p[2]
      buf[n++]=axis[0];buf[n++]=axis[1];buf[n++]=axis[2]
      buf[n++]=x;buf[n++]=y;buf[n++]=id;buf[n++]=width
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
  function shadow(p,r,k){
    quad(add(p,-r,0,-r),add(p,-r,0,r),add(p,r,0,-r),add(p,r,0,r),2,black,k)
  }
  function arrow(p,q,k,stuck){
    streak(p,q,.043,k,3,.035,blue)
    streak(mix(p,q,.65),q,.095,k,6,.119,blue)
    if(!stuck)streak(p,mix(p,q,.41),.121,k,5,.121,blue)
    glow(p,.32,.65*k)
    glow(p,.116,k,white)
  }
  function draw(pose,t,at){
    if(!pose?.tip||!pose.string)return
    const u=sat(t/at),k=sat(u*2.1)
    const p=pose.tip,q=pose.string
    if(pose.base){
      const foot=add(pose.base,0,.051,0)
      shadow(foot,.95,k*.6)
      for(let j=0;j<3;j++){
        curve(v=>polar(foot,v*3.8+t*7+j*2.1,.88-.41*v,.03+v*v*.39),.144,k)
      }
    }
    for(let j=0;j<3;j++){
      const a=t*8+j*tau/3
      curve(v=>polar(mix(p,q,v),a+4*v,.36*v,.21*v*Math.sin(a+v*5)),.126,k)
    }
    arrow(p,q,k,false)
  }
  function fly(a,front,fade,landed){
    if(landed)return
    const p=front.p,dir=a.q.dir
    const x=Math.sin(dir),z=Math.cos(dir),l=Math.min(3.6,front.d)
    const path=(u,b)=>add(p,-x*u*l+z*b,.16*u+.13*Math.sin(7*u)*u,-z*u*l-x*b)
    for(let i=-2;i<=2;i++)
      curve(u=>path(u,u*(i*.16+.13*Math.sin(a.age*21+i+8*u))),i ? .142:.23,fade)
    arrow(p,add(p,-.96*x,.24,-.96*z),fade,false)
  }
  function spark(p,r,k){
    glow(p,r*.66,k*.82)
    glow(p,r*.21,k,white)
    for(let j=0;j<9;j++){
      const a=j*2.4,l=r*(.52+.36*Math.sin(7*j))
      streak(p,polar(p,a,l,l*.72*Math.sin(j*5)),.067,k,4,0,blue)
    }
  }
  // 骨點在場景座標，弓技批次使用地圖座標。只在命中時取一次骨骼參照。
  function harness(e,m,base,dir,t){
    const g=m?.g
    const bones=e.bones??={}
    function joint(name,fallback){
      if(!g?.getObjectByName)return fallback
      if(!(name in bones))bones[name]=g.getObjectByName(name)
      const v=bones[name]?.matrixWorld.elements
      return v?[v[12]+600,v[13],550-v[14]]:fallback
    }
    const yaw=g?Math.PI-g.rotation.y:dir+Math.PI
    const at=(p,x,y,z)=>polar(polar(p,yaw,z,y),yaw-Math.PI/2,x)
    const chest=joint('spine_03',at(base,0,.85,.45))
    const spine=joint('spine2',at(base,0,.92,.14))
    const back=mix(chest,spine,.47)
    const pull=sat((t-.015)/.22),loose=(1-pull)**2
    const release=sat((t-e.life)/.26),alpha=1-sat(release*3)
    const knot=sat((t-.115)/.09)*alpha
    const band=(path,w=.087)=>{
      curve(path,w,alpha,3,0x814ade,false,26,true)
      curve(path,w*.84,alpha,1,0xc5aaff,false,26,true)
    }
    const light=(path,k)=>{
      curve(path,.066,k,3,0x0d5eac,false,24,true)
      curve(path,.036,k,7,0x24faff,false,24,true)
    }
    function shed(p,j){
      if(!release)return
      for(let i=0;i<4;i++){
        const a=(j*4+i)*2.4,r=release*(.36+.28*Math.sin(a*5))
        const feather=u=>polar(p,a+.6*u,r+u*.24,release*(.65+.36*Math.cos(a))-release**2*.38+.15*u*u)
        curve(feather,.058,1-release,1,0xb8bfff,false,8)
        curve(feather,.012,1-release,7,blue,false,8)
      }
    }
    // 從箭向兩側分流，走體外，沿兩肩交叉扣上背脊。
    const pin=e.pin,side=.574+.22*loose
    for(const sign of [-1,1]){
      const end=at(back,side*sign,.012,0)
      const forward=(pin[0]-base[0])*Math.sin(yaw)+(pin[2]-base[2])*Math.cos(yaw)
      const elbow=at(base,sign*(.97+.35*loose),.30,forward>=0?1.52:-1.35)
      band(u=>{
        const v=u*pull
        return mix(mix(pin,elbow,v),mix(elbow,end,v),v)
      })
      const wrap=u=>{
        const a=(Math.PI/2)*u*sat((pull-.35)/.65)
        return at(back,side*sign*Math.cos(a),.012+(.526+.15*loose)*Math.sin(a),.105*sign*Math.sin(2*a))
      }
      band(wrap,.099)
      // 斜紮的雙環與發亮結心，位在肩外，不遮臉。
      const rune=u=>{
        const a=tau*u
        return at(end,.035*sign,.15*Math.sin(2*a)+.09*Math.cos(a),.19*Math.cos(a))
      }
      shed(end,sign)
      for(const front of [true,false]){
        const key=(front?'front':'rear'),suffix=sign>0?'L':'R'
        const foot=joint(key+'Foot'+suffix,at(base,.32*sign,.064,front ? .51:-.57))
        const ankle=joint(key+'Horselink'+suffix,add(foot,0,.22,0))
        const cuff=mix(foot,ankle,.54)
        const edge=at(cuff,.16*sign,0,0)
        const via=at(back,sign*(.73+.21*loose),-.36,front ? .21:-.69)
        band(u=>{
          const v=u*sat(pull*1.5)
          return mix(mix(end,via,v),mix(via,edge,v),v)
        },.061)
        light(u=>polar(cuff,tau*u,.17+.08*loose,.034*Math.sin(tau*u+.8)),knot)
        glow(edge,.21,knot*.46)
        shed(cuff,sign*(front?2:3))
      }
      light(rune,knot)
      glow(end,.33,knot*.53);spark(end,.22,knot)
    }
  }
  function impact(e){
    const m=e.extra.target
    const pos=m?.g?[m.X,m.g.position.y,m.Y]:e.extra.anchor?.()??e.p
    if(!pos?.every(Number.isFinite)||e.extra.ended?.()||e.t>=e.life+.26)return false
    if(m && (m.g?.visible===false||m.cb?.hp<=0||m.g!==(e.model??=m.g)||(e.gen??=m.net?.gen)!==m.net?.gen))return false
    const t=e.t,dir=e.dir??0,k=sat((e.life-t)/.22)
    const base=[pos[0],height(pos[0],pos[2])+.064,pos[2]]
    const pin=e.pin??=polar(base,dir,-1.38)
    pin[1]=height(pin[0],pin[2])+.068
    const burst=sat(1-t/.34),lock=sat((t-.09)/.21)
    const snap=lock*sat((.56-t)/.25)
    if(snap>0)quad(pin,pin,pin,pin,8,0x13112e,.63*snap)
    const center=mix(base,pin,.43)
    shadow(base,1.2,k*.96)
    shadow(pin,.96,k*.87)
    shadow(center,1.65,k*.76)
    for(let j=0;j<5;j++){
      const a=dir+j*tau/5+t*.45
      curve(u=>polar(center,a+u*2.58,1.44+.36*u+.12*Math.sin(6*u+j)),.175,k,1,0x837aaa,true)
    }
    if(burst>0){
      const r=1.74*(1-(1-sat(t/.26))**3)
      curve(u=>polar(pin,u*tau,r),.054,burst,7,blue,true,56)
      glow(pin,1.65,.73*burst,0x472681,true)
    }
    // 釘點的飛墨低貼地面，短暫襯托束帶。
    for(let j=0;j<(tier===4?11:8);j++){
      const a=j*2.4+dir,h=.42+.37*Math.sin(j*7)
      const f=sat(t/.12)*(1-sat((t-.16)/.39))
      const arm=u=>polar(pin,a+u*.87,tau*.31*u*(.81+.18*Math.sin(j*13)),
        f*(h*.42*u*u+.29*Math.sin(u*Math.PI))+.04)
      curve(arm,.21,.34*f)
    }
    harness(e,m,base,dir,t)
    for(let i=0;i<(tier===4?18:12);i++){
      const a=i*2.4+t*.59,b=(t*.63+i*.618)%1
      const bit=u=>polar(center,a+u*.21,1.44+.57*b+.22*Math.sin(i),.12+b*(.68+.71*snap)+.21*u*u)
      curve(bit,.062,k*Math.sin(b*Math.PI),1,0x9084b2,false,7)
    }
    arrow(pin,polar(pin,dir,-.19,.87),k,true)
    spark(pin,.39+.71*burst+.47*snap,k)
    return true
  }
  return {draw,fly,impact,
    begin(){n=0;mesh.visible=false},
    finish(){g.setDrawRange(0,n/56*6);mesh.visible=n>0;if(n){data.updateRange.count=n;data.needsUpdate=true}},
    dispose(){scene.remove(mesh);g.dispose();mat.dispose()}
  }
}
