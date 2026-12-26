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
  }else if(uvw.z>9.5){
    float r=uvw.y;
    c.a*=(.71+.29*smoothstep(.74,.96,r))*(1.-smoothstep(.987,1.,r));
  }else if(uvw.z>8.5){
    // 石屑的上切面、側面、背光面。
    vec2 q=uvw.xy*2.-1.;
    float edge=max(abs(q.x+.28*q.y),abs(q.y-.17*q.x));
    c.a*=1.-smoothstep(.84,.97,max(edge,.74*abs(q.x-q.y)));
    c.rgb*=q.x+.48*q.y>.35?vec3(1.,.93,.83):q.y>.18*q.x?vec3(.42,.33,.29):vec3(.7,.55,.43);
  }else if(uvw.z>7.5){
    // 箭羽內側沿軸留白，外側斜切成三瓣。
    float b=clamp((u-.21*v)*6.,0.,1.);
    float edge=min(b,1.-.13*fract(u*4.-v))-.08*u;
    c.a*=smoothstep(-.04,.04,edge-v)*smoothstep(-.05,.02,.66+.34*v-u);
    c.rgb=mix(vec3(1.,.63,.12),vec3(.42,.12,.01),smoothstep(edge-.24,edge-.04,v));
    c.rgb=mix(c.rgb,vec3(1.,1.,.9),1.-smoothstep(.07,.23,v));
  }else if(uvw.z>6.5){
    // 寬菱形鏃，兩側倒鉤、白金中脊和深琥珀刃。
    float edge=min(1.36*u-v,.61+.39*v-u);
    c.a*=smoothstep(-.035,.025,edge);
    c.rgb=mix(vec3(.39,.096,.004),vec3(1.,.68,.12),smoothstep(.035,.13,edge));
    c.rgb=mix(c.rgb,vec3(1.,1.,.92),smoothstep(.045,.13,edge)*(1.-smoothstep(.08,.42,v)));
  }else if(uvw.z>5.5){
    float rim=v+.15*(inkLong(uvw.xy,2.).g-.5);
    c.rgb=mix(vec3(1.,.7,.16),vec3(.39,.091,.006),smoothstep(.39,.69,rim));
    c.rgb=mix(c.rgb,vec3(1.,1.,.9),1.-smoothstep(.06,.31,rim));
    c.a*=1.-smoothstep(.79,1.,rim);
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
export function rainInk(T,scene,height,tier,night){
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
  function arrow(p,x,y,z,k,planted=false,travel=4){
    // 升空箭束從弓前長出，尾光最遠只到離弦點。
    const at=l=>{l=Math.min(l,travel);return add(p,l*x,l*y,l*z)}
    const length=planted?1.03:1.62
    if(!planted){
      if(travel>1.29)streak(at(1.29),at(3.92),.154,k*.94,5,0)
      glow(at(.27),.44,k*.58)
    }
    streak(at(planted?0:.26),at(length),planted?.041:.058,k,6)
    if(travel>length-.38)streak(at(length-.38),at(length+.14),planted?.13:.167,k,8)
    if(!planted)streak(p,at(.62),.231,k,7)
  }
  function crown(sky,r,t,k){
    const at=(a,w)=>polar(sky,a,r+w,.105*Math.sin(3*a+t*4))
    for(let i=0;i<64;i++){
      const a=t*1.22+i*tau/64,b=a+tau/64
      quad(at(a,-.27),at(a,.27),at(b,-.27),at(b,.27),6,white,k,zero,0,0,(i%8)/8,(i%8+1)/8)
    }
    for(let j=0;j<8;j++){
      const a=t*1.22+j*tau/8
      swirl(sky,r+.16,.26,a,1.59,.34,k)
      swirl(sky,r-.15,.17,a,1.7,-.23,k)
      glow(at(a,0),1.1,k*.61)
    }
  }
  function shatter(p,a,d,burst){
    if(d<.48){
      const u=d/.48
      for(let j=0;j<4;j++){
        const b=a+j*2.4,r=.15+u*(.63+.21*Math.sin(b))
        glow(polar(p,b,r,.09+.21*u),.32+.56*u,.65*(1-u),j%2?0xe3b485:0xb28e72)
        const h=.05+Math.abs(Math.sin(4.13*u))*(.36+.24*Math.sin(9*b))*(1-u)
        const rock=polar(p,b,r,h),s=(.057+.035*Math.cos(b*7))*(1-u*u)
        streak(polar(rock,b,-s,-s*.6),polar(rock,b,s,s*.6),s,1-u*u,9,s,0xe3d5c2)
      }
    }
    if(burst<=0)return
    glow(p,.68,burst)
    for(let j=0;j<9;j++){
      const b=a+j*2.4,l=.69+.31*Math.cos(b*7)
      streak(p,polar(p,b,l*(1-.23*(j%3)),.08+l*(j%3)*.57),.104,burst,4,0,gold)
    }
    glow(p,.34,burst,white)
  }
  function draw(pose,u,t){
    if(!pose?.tip)return
    const k=sat(u*1.8),p=pose.tip
    glow(p,.61,k*.86);glow(p,.2,k,white)
    if(pose.string)streak(p,pose.string,.12,k,2)
    if(!pose.base)return
    const foot=[pose.base[0],height(pose.base[0],pose.base[2])+.04,pose.base[2]]
    glow(foot,1.46,.73*k,gold,true)
    for(let j=0;j<3;j++){
      swirl(add(pose.base,0,.08,0),.82+j*.09,.123,j*2.1+6*t,3.42,.4+j*.47,k)
      glow(polar(foot,t*5+j*2,.78,0),.48,.4*k,0xf6c58a,true)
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
        arrow(add(pose.tip,dx*l,l,dz*l),-dx,-1,-dz,sat((.32-t)/.14),false,l)
      }
      for(let j=0;j<2;j++)swirl(pose.tip,.49+j*.13,.12,6*t+j*3,4.7,.75,sat(1-t/.32))
      glow(pose.tip,.97,sat(1-t/.27))
    }
    const fade=sat((end+1.14-t)/.86),pulse=1-sat(Math.abs((t-S.delay)/S.gap-Math.round((t-S.delay)/S.gap))*4)
    // 白天才在原範圍和落點下面鋪琥珀褐色，與金色箭光分開繪製。
    const day=night?.()===0
    if(day){
      for(let j=0;j<ring.length;j++)
        quad(center,ring[j],center,ring[(j+1)%ring.length],10,0x371b0b,.69*fade)
    }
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
    const sky=add(center,-x*2.4,6,-y*2.4)
    const k=sat(t*9)*sat((end+.08-t)*4)
    if(k>0)crown(sky,2.52*(1-.84*(1-sat(t/.24))**3),t,k)
    // 所有暗底先畫，避免後一支箭的陰影蓋掉前一支星芒。
    if(day)for(const [seed,foot] of arrows){
      const wave=Math.floor(seed/17),age=t-S.delay-wave*S.gap
      const d=age-(seed%17 ? .107*Math.sin(seed*2.4*1.82):0)
      const shade=sat((d+.15)*9)*sat((end+1.18-t)/.48)
      glow(foot,.81+.42*sat(1-Math.abs(d)/.29),.78*shade,0x261006,true)
    }
    // 每一波沿用原時鐘。插地後不再分波刪除，末波結束才一起退光。
    for(let wave=0;wave<S.n;wave++){
      const age=t-S.delay-wave*S.gap
      if(age<-.44)continue
      for(let i=0;i<(tier===4?9:7);i++){
        const seed=wave*17+i,a=seed*2.4
        let foot=arrows.get(seed)
        if(!foot){
          const radius=i ? .94+2.78*((seed*.618034)%1):.59
          foot=polar(center,a,radius);foot[1]=height(foot[0],foot[2])+.048
          arrows.set(seed,foot)
        }
        const d=age-(i ? .107*Math.sin(seed*1.82):0)
        const dx=-.4*x+.075*(z.x-foot[0]),dz=-.4*y+.075*(z.y-foot[2])
        if(d<0){
          const h=-d*(16.4+2*Math.sin(a))
          arrow(add(foot,h*dx,h,h*dz),dx,1,dz,sat((6.12-h)*2))
          continue
        }
        const f=sat((end+1.18-t)/.48),burst=sat(1-(d-.045)/.26)
        glow(foot,.42+burst,.75*f,gold,true)
        shatter(foot,a,d,burst)
        arrow(foot,.58*dx,.81+.14*Math.cos(a),.58*dz,f*(.67+.33*burst),true)
        if(d>.16&&d<1.18){
          const q=polar(foot,a,.35*d,d*(.83+.51*Math.sin(a)))
          streak(q,add(q,.09*Math.sin(a),.21,.09*Math.cos(a)),.052,f*.87*sat((1.18-d)/.38),1)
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
