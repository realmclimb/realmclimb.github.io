// 箭雨的超高／極致演出。世界座標與 zone 共用，所有箭鏃、風環和餘燼合一批。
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
    vec4 b=inkLong(uvw.xy,2.);
    c*=inkTone(b,vec3(1.,1.,.93),vec3(1.,.62,.18),vec3(.53,.18,.032));
  }else if(uvw.z<2.5){
    // 有倒鉤的寬箭鏃、白金羽軸與琥珀刃。外側光暈不覆蓋鏃心。
    float w=min(.97,u*3.25);
    float cut=1.-smoothstep(.174+.16*v,.191+.16*v,u);
    float blade=(1.-smoothstep(w-.08,w,v))*max(cut,1.-smoothstep(.08,.16,v));
    float hot=1.-smoothstep(.04,.14,v);
    vec3 metal=mix(vec3(1.,.72,.22),vec3(.78,.31,.03),smoothstep(.57,.92,v/max(.01,w)));
    c.rgb=mix(vec3(1.,.55,.13),metal,blade);
    c.rgb=mix(c.rgb,vec3(1.,1.,.95),max(hot,blade*.39));
    c.a*=max(blade,.35*pow(1.-v,2.))*(1.-smoothstep(.76,1.,u));
  }else if(uvw.z<3.5){
    c.rgb=mix(vec3(1.,.97,.73),vec3(.63,.21,.02),smoothstep(.23,.72,v));
    c.a*=(1.-smoothstep(.68,.99,v))*(.81+.19*inkLong(uvw.xy,1.).a);
  }else if(uvw.z>4.5){
    vec4 s=inkLong(uvw.xy,1.);
    c.rgb=mix(vec3(1.,.52,.11),vec3(1.,.99,.82),s.r);
    c.a*=s.a*(1.-smoothstep(.31,1.,u));
  }else{
    c.rgb=mix(vec3(1.,1.,.94),c.rgb,smoothstep(.08,.56,v));
    c.a*=(1.-smoothstep(.21,1.,v))*(1.-smoothstep(.66,1.,u));
  }
  gl_FragColor=c;
}`
const tau=2*Math.PI,white=0xffffff,gold=0xffac37,sat=x=>Math.max(0,Math.min(1,x))
const add=(p,x,y,z)=>[p[0]+x,p[1]+y,p[2]+z]
const polar=(p,a,r,y=0)=>add(p,r*Math.sin(a),y,r*Math.cos(a))
export function rainInk(T,scene,height,tier){
  const g=new T.BufferGeometry(),buf=new Float32Array(14*4*2304)
  const data=new T.InterleavedBuffer(buf,14).setUsage(T.DynamicDrawUsage)
  for(const [name,n,i] of [['position',3,0],['axis',3,3],['brush',4,6],['tint',4,10]])
    g.setAttribute(name,new T.InterleavedBufferAttribute(data,n,i))
  const idx=[]
  for(let i=0;i<buf.length/14;i+=4)idx.push(i,i+1,i+2,i+2,i+1,i+3)
  g.setIndex(idx)
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{ink:{value:inkAtlas(T)}},
    side:T.DoubleSide,transparent:true,depthWrite:false})
  const mesh=new T.Mesh(g,mat)
  mesh.name='BO_RAIN';mesh.visible=false;mesh.renderOrder=8;mesh.frustumCulled=false
  scene.add(mesh)
  let n=0
  const zero=[0,0,0]
  function quad(a,b,c,d,id,col,k,axis=zero,w=0,h=w,u=0,v=1){
    if(k<=0||n+56>buf.length)return
    function vertex(p,x,y,width){
      buf[n++]=p[0];buf[n++]=p[1];buf[n++]=p[2]
      buf[n++]=axis[0];buf[n++]=axis[1];buf[n++]=axis[2]
      buf[n++]=x;buf[n++]=y;buf[n++]=id;buf[n++]=width
      buf[n++]=(col>>16)/255;buf[n++]=(col>>8&255)/255;buf[n++]=(col&255)/255;buf[n++]=k
    }
    vertex(a,u,0,w);vertex(b,u,1,-w);vertex(c,v,0,h);vertex(d,v,1,-h)
  }
  function streak(p,q,w,k,id=1,end=w,col=white){
    quad(p,p,q,q,id,col,k,[q[0]-p[0],q[1]-p[1],q[2]-p[2]],w,end)
  }
  function glow(p,r,k,col=gold,flat=false){
    if(flat)quad(add(p,-r,0,-r),add(p,-r,0,r),add(p,r,0,-r),add(p,r,0,r),0,col,k)
    else streak(add(p,0,-r,0),add(p,0,r,0),r,k,0,r,col)
  }
  function swirl(p,r,w,a,span,dy,k,steps=20){
    let A,B
    for(let i=0;i<=steps;i++){
      const u=i/steps,b=a+span*u,h=w*(.5+.5*Math.sin(Math.PI*u))
      const C=polar(p,b,r-h,u*dy),D=polar(p,b,r+h,u*dy)
      if(i)quad(A,B,C,D,1,white,k,zero,0,0,(i-1)/steps,u)
      A=C;B=D
    }
  }
  function arrow(p,x,y,z,k){
    const at=l=>add(p,l*x,l*y,l*z)
    streak(at(.27),at(3.68),.115,k*.86,5,.034)
    streak(p,at(1.62),.19,k,2)
    glow(at(.23),.32,k*.39)
  }
  function draw(pose,u,t){
    if(!pose?.tip)return
    const k=sat(u*1.8),p=pose.tip
    glow(p,.61,k*.86);glow(p,.2,k,white)
    if(pose.string)streak(p,pose.string,.12,k,2)
    if(!pose.base)return
    glow(add(pose.base,0,.065,0),1.46,.73*k,gold,true)
    for(let j=0;j<3;j++){
      swirl(add(pose.base,0,.08,0),.82+j*.09,.123,j*2.1+6*t,3.42,.4+j*.47,k)
      glow(polar(pose.base,t*5+j*2,.78,.13),.48,.4*k,0xf6c58a)
    }
  }
  function shower(state,S,t,end){
    const {z,pose,ring,arrows}=state,r=S.shape.r
    const center=state.center??=[z.x,height(z.x,z.y)+.062,z.y]
    const dir=state.dir??=Math.atan2(z.x-pose.tip[0],z.y-pose.tip[2])
    const x=Math.sin(dir),y=Math.cos(dir)
    if(t<.32){
      for(let j=-2;j<=2;j++){
        const l=t*(19+j*.92),dx=.56*x+.13*j*y,dz=.56*y-.13*j*x
        arrow(add(pose.tip,dx*l,l,dz*l),-dx,-1,-dz,sat((.32-t)/.14))
      }
      for(let j=0;j<2;j++)swirl(pose.tip,.49+j*.13,.12,6*t+j*3,4.7,.75,sat(1-t/.32))
      glow(pose.tip,.97,sat(1-t/.27))
    }
    const fade=sat((end+1.14-t)/.86),pulse=1-sat(Math.abs((t-S.delay)/S.gap-Math.round((t-S.delay)/S.gap))*4)
    // 判定圓上的箭頭向內，外緣不越過四公尺。
    for(let j=0;j<32;j++){
      const a=ring[j],b=ring[(j+1)%32]
      const at=(p,d)=>[p[0]+(z.x-p[0])*d/r,p[1],p[2]+(z.y-p[2])*d/r]
      quad(a,at(a,.185),b,at(b,.185),3,gold,fade)
      if(j%3!==2)quad(at(a,.2),at(a,.26),at(b,.2),at(b,.26),3,gold,.76*fade)
      if(j%4===0){
        streak(at(a,.55),a,.16,fade,2)
        glow(at(a,.12),.57,.77*fade,gold,true)
      }
    }
    glow(center,r,fade*(.34+.13*pulse),0x34162a,true)
    const sky=add(center,-x*1.65,4.23,-y*1.65)
    const k=sat((t-.05)*7)*sat((end+.08-t)*4)
    if(k>0){
      for(let j=0;j<6;j++){
        const a=t*1.6+j*tau/6
        swirl(sky,2.06+.12*Math.sin(j*7),.34,a,2.59,.15,k)
        swirl(sky,1.92,.17,a,2.34,.12,k)
        glow(polar(sky,a+.41,2.12),.71,k*.44,0xffd489)
        glow(polar(sky,a,2.05),.92,k*.52)
      }
    }
    for(let wave=0;wave<S.n;wave++){
      const age=t-S.delay-wave*S.gap
      if(age<-.36||age>1.32)continue
      for(let i=0;i<(tier===4?15:11);i++){
        const seed=wave*17+i,a=seed*2.4
        let foot=arrows.get(seed)
        if(!foot){
          const radius=i ? .94+2.78*((seed*.618034)%1):.59
          foot=polar(center,a,radius);foot[1]=height(foot[0],foot[2])+.048
          arrows.set(seed,foot)
        }
        const d=age-(i ? .107*Math.sin(seed*1.82):0)
        const dx=-.56*x+.1*(z.x-foot[0]),dz=-.56*y+.1*(z.y-foot[2])
        if(d<0){
          const h=-d*(16.4+2*Math.sin(a))
          arrow(add(foot,h*dx,h,h*dz),dx,1,dz,sat((4.55-h)*2))
          continue
        }
        const f=sat((1.18-d)/.45),burst=sat(1-(d-.045)/.26)
        glow(foot,.56+.52*burst,.86*f,gold,true)
        if(burst>0){
          glow(foot,.57,burst)
          for(let j=0;j<5;j++){
            const b=a+j*2.4,l=.4+.29*Math.cos(b)
            streak(foot,polar(foot,b,l,l*(j%3)*.66),.084,burst,4,0,gold)
          }
          glow(polar(foot,a,.18+d,.09+d*.75),.47+d,.52*burst,0xce9967)
        }
        const shaft=add(foot,.29*dx,.63+.13*Math.cos(a),.29*dz)
        streak(foot,shaft,.031,f,3)
        for(const side of [-1,1])streak(add(shaft,0,-.24,0),add(shaft,.084*side*y,.09,-.084*side*x),.066,f,1)
        if(d>.16){
          const q=polar(foot,a,.35*d,d*(.83+.51*Math.sin(a)))
          streak(q,add(q,.09*Math.sin(a),.21,.09*Math.cos(a)),.052,f*.87,1)
        }
      }
    }
  }
  function impact(e){
    const k=sat(1-(e.t-.045)/.19)
    if(k>0){
      glow(e.p,.46,.51*k)
      for(let i=0;i<7;i++)streak(e.p,polar(e.p,i*2.4,.46,.43*Math.sin(i*4)),.08,k,4,0,gold)
    }
    return k>0
  }
  return {draw,shower,impact,
    begin(){n=0;mesh.visible=false},
    finish(){g.setDrawRange(0,n/56*6);mesh.visible=n>0;if(n){data.updateRange.count=n;data.needsUpdate=true}},
    dispose(){scene.remove(mesh);g.dispose();mat.dispose()}
  }
}
